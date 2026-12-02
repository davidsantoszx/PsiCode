import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma.js";
import { signToken } from "../config/token.js";
import {
  MINUTE,
  blockedMessage,
  clearHits,
  recordHit,
  secondsUntilUnblocked,
} from "../config/rateLimit.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * CONTROLE DE ACESSO
 *
 * Todas as rotas agem sobre o PROPRIO usuario autenticado:
 * o id vem sempre do token, nunca do corpo da requisicao.
 */
router.use(authenticateToken);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MIN_NAME = 2;
const MAX_NAME = 120;
const MAX_EMAIL = 120;
const MAX_PHONE = 30;

const MIN_PASSWORD = 8;

/*
 * O bcrypt ignora tudo depois de 72 bytes, entao senhas
 * maiores dariam uma falsa sensacao de seguranca.
 */
const MAX_PASSWORD = 72;

/*
 * Erros de senha atual (ao trocar a senha ou o e-mail)
 * contam juntos: 5 erros a cada 15 minutos por usuario.
 */
const PASSWORD_WINDOW = 15 * MINUTE;
const PASSWORD_LIMIT = 5;

const ACCOUNT_SELECT = {
  id: true,
  name: true,
  email: true,
  phone: true,
  role: true,
  createdAt: true,
} as const;

function guardKey(userId: string) {
  return `account-password:${userId}`;
}

/*
 * MEUS DADOS
 *
 * GET /api/account
 */
router.get("/", async (req: AuthRequest, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: {
        id: req.user!.userId,
      },
      select: ACCOUNT_SELECT,
    });

    if (!user) {
      return res.status(404).json({
        message: "Usuario nao encontrado",
      });
    }

    return res.json(user);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar dados da conta",
    });
  }
});

/*
 * ATUALIZAR PERFIL
 *
 * PATCH /api/account
 *
 * Corpo: { name?, email?, phone?, currentPassword? }
 *
 * Atualiza so os campos enviados. Trocar o e-mail (que e o
 * login) exige a senha atual em currentPassword. O e-mail e
 * sempre salvo em minusculas.
 */
router.patch("/", async (req: AuthRequest, res) => {
  try {
    const body = req.body ?? {};

    const user = await prisma.user.findUnique({
      where: {
        id: req.user!.userId,
      },
    });

    if (!user) {
      return res.status(404).json({
        message: "Usuario nao encontrado",
      });
    }

    const data: {
      name?: string;
      email?: string;
      phone?: string | null;
    } = {};

    if (body.name !== undefined) {
      const name =
        typeof body.name === "string" ? body.name.trim() : "";

      if (name.length < MIN_NAME || name.length > MAX_NAME) {
        return res.status(400).json({
          message: `O nome deve ter entre ${MIN_NAME} e ${MAX_NAME} caracteres`,
        });
      }

      data.name = name;
    }

    if (body.phone !== undefined) {
      if (body.phone === null) {
        data.phone = null;
      } else if (typeof body.phone === "string") {
        const phone = body.phone.trim();

        if (phone.length > MAX_PHONE) {
          return res.status(400).json({
            message: `O telefone aceita no maximo ${MAX_PHONE} caracteres`,
          });
        }

        data.phone = phone === "" ? null : phone;
      } else {
        return res.status(400).json({
          message: "Telefone invalido",
        });
      }
    }

    if (body.email !== undefined) {
      const email =
        typeof body.email === "string"
          ? body.email.trim().toLowerCase()
          : "";

      if (
        email.length > MAX_EMAIL ||
        !EMAIL_PATTERN.test(email)
      ) {
        return res.status(400).json({
          message: "Informe um e-mail valido",
        });
      }

      if (email !== user.email.toLowerCase()) {
        if (
          typeof body.currentPassword !== "string" ||
          body.currentPassword === ""
        ) {
          return res.status(400).json({
            message:
              "Informe a senha atual para alterar o e-mail",
          });
        }

        const key = guardKey(user.id);

        const wait = secondsUntilUnblocked(
          key,
          PASSWORD_LIMIT,
        );

        if (wait > 0) {
          res.setHeader("Retry-After", String(wait));

          return res.status(429).json({
            message: blockedMessage(wait),
          });
        }

        const passwordValid = await bcrypt.compare(
          body.currentPassword,
          user.password,
        );

        /*
         * 403 (e nao 401): o frontend trata 401 como sessao
         * expirada e voltaria ao login.
         */
        if (!passwordValid) {
          recordHit(key, PASSWORD_WINDOW);

          return res.status(403).json({
            message: "Senha atual incorreta",
          });
        }

        clearHits(key);

        const taken = await prisma.user.findFirst({
          where: {
            email: {
              equals: email,
              mode: "insensitive",
            },
            id: {
              not: user.id,
            },
          },
          select: {
            id: true,
          },
        });

        if (taken) {
          return res.status(409).json({
            message: "Este e-mail ja esta em uso",
          });
        }

        data.email = email;
      }
    }

    if (Object.keys(data).length === 0) {
      const unchanged = await prisma.user.findUnique({
        where: {
          id: user.id,
        },
        select: ACCOUNT_SELECT,
      });

      return res.json(unchanged);
    }

    const updated = await prisma.user.update({
      where: {
        id: user.id,
      },
      data,
      select: ACCOUNT_SELECT,
    });

    return res.json(updated);
  } catch (error) {
    console.error(error);

    /*
     * Dois pedidos simultaneos com o mesmo e-mail: o banco
     * recusa o segundo (indice unico).
     */
    if ((error as { code?: string }).code === "P2002") {
      return res.status(409).json({
        message: "Este e-mail ja esta em uso",
      });
    }

    return res.status(500).json({
      message: "Erro ao atualizar perfil",
    });
  }
});

/*
 * ALTERAR SENHA
 *
 * PUT /api/account/password
 *
 * Corpo: { currentPassword, newPassword }
 *
 * Alem de trocar a senha, soma 1 a versao da sessao: os
 * tokens emitidos antes (outros aparelhos) deixam de valer.
 * A resposta traz um token novo para a sessao atual
 * continuar aberta.
 */
router.put("/password", async (req: AuthRequest, res) => {
  try {
    const { currentPassword, newPassword } = req.body ?? {};

    if (
      typeof currentPassword !== "string" ||
      typeof newPassword !== "string" ||
      currentPassword === "" ||
      newPassword === ""
    ) {
      return res.status(400).json({
        message: "Informe a senha atual e a nova senha",
      });
    }

    if (
      newPassword.length < MIN_PASSWORD ||
      newPassword.length > MAX_PASSWORD
    ) {
      return res.status(400).json({
        message: `A nova senha deve ter entre ${MIN_PASSWORD} e ${MAX_PASSWORD} caracteres`,
      });
    }

    if (newPassword === currentPassword) {
      return res.status(400).json({
        message: "A nova senha deve ser diferente da atual",
      });
    }

    const user = await prisma.user.findUnique({
      where: {
        id: req.user!.userId,
      },
    });

    if (!user) {
      return res.status(404).json({
        message: "Usuario nao encontrado",
      });
    }

    const key = guardKey(user.id);

    const wait = secondsUntilUnblocked(key, PASSWORD_LIMIT);

    if (wait > 0) {
      res.setHeader("Retry-After", String(wait));

      return res.status(429).json({
        message: blockedMessage(wait),
      });
    }

    const passwordValid = await bcrypt.compare(
      currentPassword,
      user.password,
    );

    if (!passwordValid) {
      recordHit(key, PASSWORD_WINDOW);

      return res.status(403).json({
        message: "Senha atual incorreta",
      });
    }

    clearHits(key);

    const hashedPassword = await bcrypt.hash(newPassword, 10);

    const updated = await prisma.user.update({
      where: {
        id: user.id,
      },
      data: {
        password: hashedPassword,
        tokenVersion: {
          increment: 1,
        },
      },
      select: {
        id: true,
        role: true,
        tokenVersion: true,
      },
    });

    return res.json({
      message: "Senha alterada com sucesso",
      token: signToken(updated),
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao alterar senha",
    });
  }
});

/*
 * ENCERRAR AS OUTRAS SESSOES
 *
 * POST /api/account/logout-all
 *
 * Soma 1 a versao da sessao: todos os tokens emitidos antes
 * (inclusive o desta requisicao) deixam de valer. A resposta
 * traz um token novo para o aparelho atual continuar aberto.
 */
router.post("/logout-all", async (req: AuthRequest, res) => {
  try {
    const updated = await prisma.user.update({
      where: {
        id: req.user!.userId,
      },
      data: {
        tokenVersion: {
          increment: 1,
        },
      },
      select: {
        id: true,
        role: true,
        tokenVersion: true,
      },
    });

    return res.json({
      message: "Outras sessoes encerradas",
      token: signToken(updated),
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao encerrar as sessoes",
    });
  }
});

export default router;