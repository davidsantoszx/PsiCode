import { Router } from "express";
import bcrypt from "bcryptjs";
import { prisma } from "../config/prisma.js";
import { signToken } from "../config/token.js";
import { isRealDate } from "../config/time.js";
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

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MIN_NAME = 2;
const MAX_NAME = 120;
const MAX_EMAIL = 120;
const MAX_PHONE = 30;
const MIN_PASSWORD = 8;

/*
 * O bcrypt ignora tudo depois de 72 bytes.
 */
const MAX_PASSWORD = 72;

/*
 * Regra de negocio: atendimento somente para adultos.
 */
const MIN_AGE = 18;
const MIN_BIRTH_DATE = "1900-01-01";

/*
 * Limites de tentativas.
 *
 * Login: o bloqueio por IP + e-mail impede que um atacante
 * tranque a conta de outra pessoa, porque so afeta a
 * combinacao dele. O bloqueio so por IP contem varreduras de
 * muitos e-mails.
 */
const LOGIN_WINDOW = 15 * MINUTE;
const LOGIN_PAIR_LIMIT = 5;
const LOGIN_IP_LIMIT = 30;

const REGISTER_WINDOW = 60 * MINUTE;
const REGISTER_LIMIT = 10;

/*
 * Hash falso: quando o e-mail nao existe, a senha e
 * comparada com ele para o tempo de resposta nao revelar
 * quais e-mails tem conta.
 */
const DUMMY_HASH = bcrypt.hashSync("psicode-dummy-password", 10);

function readString(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

/*
 * Data de hoje em Brasilia ("YYYY-MM-DD"), sem depender do
 * fuso do servidor. O Brasil nao tem horario de verao.
 */
function todayInBrazil() {
  return new Date(Date.now() - 3 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

/*
 * Data de nascimento mais recente aceita (hoje menos 18
 * anos), como texto. A comparacao de textos "YYYY-MM-DD"
 * funciona porque o formato e ordenavel.
 */
function latestAdultBirthDate() {
  const today = todayInBrazil();
  const year = Number(today.slice(0, 4)) - MIN_AGE;

  return `${year}${today.slice(4)}`;
}

router.post("/register", async (req, res) => {
  try {
    const ip = req.ip ?? "unknown";
    const registerKey = `register:${ip}`;

    const wait = secondsUntilUnblocked(
      registerKey,
      REGISTER_LIMIT,
    );

    if (wait > 0) {
      res.setHeader("Retry-After", String(wait));

      return res.status(429).json({
        message: blockedMessage(wait),
      });
    }

    /*
     * Toda tentativa de cadastro conta, com ou sem sucesso.
     */
    recordHit(registerKey, REGISTER_WINDOW);

    const body = req.body ?? {};

    const name = readString(body.name);
    const email = readString(body.email).toLowerCase();
    const password =
      typeof body.password === "string" ? body.password : "";
    const phone = readString(body.phone);
    const birthDateText = readString(body.birthDate);

    if (!name || !email || !password) {
      return res.status(400).json({
        message: "Nome, email e senha sao obrigatorios",
      });
    }

    if (name.length < MIN_NAME || name.length > MAX_NAME) {
      return res.status(400).json({
        message: `O nome deve ter entre ${MIN_NAME} e ${MAX_NAME} caracteres`,
      });
    }

    if (email.length > MAX_EMAIL || !EMAIL_PATTERN.test(email)) {
      return res.status(400).json({
        message: "Informe um e-mail valido",
      });
    }

    if (
      password.length < MIN_PASSWORD ||
      password.length > MAX_PASSWORD
    ) {
      return res.status(400).json({
        message: `A senha deve ter entre ${MIN_PASSWORD} e ${MAX_PASSWORD} caracteres`,
      });
    }

    if (phone.length > MAX_PHONE) {
      return res.status(400).json({
        message: `O telefone aceita no maximo ${MAX_PHONE} caracteres`,
      });
    }

    /*
     * Atendimento somente para adultos: a data de nascimento
     * e obrigatoria e a pessoa precisa ter 18 anos completos.
     */
    if (!birthDateText) {
      return res.status(400).json({
        message: "Informe a data de nascimento",
      });
    }

    if (
      !isRealDate(birthDateText) ||
      birthDateText < MIN_BIRTH_DATE
    ) {
      return res.status(400).json({
        message: "Data de nascimento invalida",
      });
    }

    if (birthDateText > latestAdultBirthDate()) {
      return res.status(400).json({
        message: `O atendimento e somente para maiores de ${MIN_AGE} anos`,
      });
    }

    const birthDate = new Date(`${birthDateText}T00:00:00Z`);

    const existingUser = await prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
      select: {
        id: true,
      },
    });

    if (existingUser) {
      return res.status(409).json({
        message: "Email ja cadastrado",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
        phone: phone || undefined,
        birthDate,
      },
    });

    return res.status(201).json({
      message: "Usuario criado com sucesso",
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error(error);

    /*
     * Dois cadastros simultaneos com o mesmo e-mail: o banco
     * recusa o segundo (indice unico).
     */
    if ((error as { code?: string }).code === "P2002") {
      return res.status(409).json({
        message: "Email ja cadastrado",
      });
    }

    return res.status(500).json({
      message: "Erro ao criar usuario",
    });
  }
});

router.post("/login", async (req, res) => {
  try {
    const body = req.body ?? {};

    const email = readString(body.email).toLowerCase();

    const password =
      typeof body.password === "string" ? body.password : "";

    if (!email || !password) {
      return res.status(400).json({
        message: "Email e senha sao obrigatorios",
      });
    }

    const ip = req.ip ?? "unknown";
    const pairKey = `login:${ip}:${email}`;
    const ipKey = `login-ip:${ip}`;

    const wait = Math.max(
      secondsUntilUnblocked(pairKey, LOGIN_PAIR_LIMIT),
      secondsUntilUnblocked(ipKey, LOGIN_IP_LIMIT),
    );

    if (wait > 0) {
      res.setHeader("Retry-After", String(wait));

      return res.status(429).json({
        message: blockedMessage(wait),
      });
    }

    /*
     * A busca ignora maiusculas, entao contas antigas
     * cadastradas com letras maiusculas continuam entrando.
     */
    const user = await prisma.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
    });

    const passwordValid = await bcrypt.compare(
      password,
      user?.password ?? DUMMY_HASH,
    );

    if (!user || !passwordValid) {
      recordHit(pairKey, LOGIN_WINDOW);
      recordHit(ipKey, LOGIN_WINDOW);

      return res.status(401).json({
        message: "Email ou senha invalidos",
      });
    }

    clearHits(pairKey);

    const token = signToken({
      id: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
    });

    return res.json({
      message: "Login realizado com sucesso",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao realizar login",
    });
  }
});

router.get("/me", authenticateToken, async (req: AuthRequest, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        birthDate: true,
        role: true,
        createdAt: true,
      },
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
      message: "Erro ao buscar usuario",
    });
  }
});

export default router;