import { Router, type NextFunction, type Response } from "express";
import { prisma } from "../config/prisma.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

const MAX_TEXT_LENGTH = 10000;

/*
 * CONTROLE DE ACESSO
 *
 * Todas as rotas deste arquivo manipulam dado clinico.
 * O guard abaixo vale para o arquivo inteiro: qualquer
 * rota adicionada aqui no futuro ja nasce protegida.
 */
function requirePsychologist(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (req.user?.role !== "PSYCHOLOGIST") {
    return res.status(403).json({
      message: "Acesso permitido apenas para psicologa",
    });
  }

  next();
}

router.use(authenticateToken, requirePsychologist);

/*
 * Le um campo de texto do corpo da requisicao.
 *
 * - ausente, nulo ou so espacos: retorna null
 * - texto valido: retorna o texto sem espacos nas pontas
 * - tipo invalido (numero, objeto...): retorna undefined
 */
function readText(value: unknown): string | null | undefined {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  return trimmed === "" ? null : trimmed;
}

/*
 * SESSOES AGUARDANDO REGISTRO
 *
 * GET /api/clinical/pending
 *
 * Consultas que ja comecaram, nao foram canceladas e
 * ainda nao tem registro clinico. Nao traz texto clinico.
 */
router.get("/pending", async (_req: AuthRequest, res) => {
  try {
    const appointments = await prisma.appointment.findMany({
      where: {
        date: {
          lte: new Date(),
        },
        status: {
          in: ["PENDING", "CONFIRMED"],
        },
        sessionRecord: {
          is: null,
        },
      },
      select: {
        id: true,
        date: true,
        modality: true,
        status: true,
        patient: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        service: {
          select: {
            name: true,
            duration: true,
          },
        },
      },
      orderBy: {
        date: "desc",
      },
    });

    return res.json(appointments);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar sessoes pendentes",
    });
  }
});

/*
 * SESSOES JA REGISTRADAS
 *
 * GET /api/clinical/sessions
 *
 * Apenas metadados (sem o texto do registro).
 */
router.get("/sessions", async (_req: AuthRequest, res) => {
  try {
    const records = await prisma.sessionRecord.findMany({
      select: {
        id: true,
        appointmentId: true,
        createdAt: true,
        updatedAt: true,
        patient: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        appointment: {
          select: {
            date: true,
            modality: true,
            service: {
              select: {
                name: true,
                duration: true,
              },
            },
          },
        },
      },
      orderBy: {
        appointment: {
          date: "desc",
        },
      },
    });

    return res.json(records);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar sessoes registradas",
    });
  }
});

/*
 * REGISTRO DE UMA SESSAO
 *
 * GET /api/clinical/sessions/:appointmentId
 *
 * Retorna o texto clinico. 404 quando a sessao
 * ainda nao foi registrada.
 */
router.get(
  "/sessions/:appointmentId",
  async (req: AuthRequest, res) => {
    try {
      const appointmentId = req.params.appointmentId;

      if (typeof appointmentId !== "string") {
        return res.status(400).json({
          message: "ID da consulta invalido",
        });
      }

      const record = await prisma.sessionRecord.findUnique({
        where: {
          appointmentId,
        },
        select: {
          id: true,
          complaint: true,
          summary: true,
          evolution: true,
          plan: true,
          updatedAt: true,
        },
      });

      if (!record) {
        return res.status(404).json({
          message: "Sessao ainda nao registrada",
        });
      }

      return res.json(record);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar registro da sessao",
      });
    }
  },
);

/*
 * CRIAR OU ATUALIZAR O REGISTRO DE UMA SESSAO
 *
 * PUT /api/clinical/sessions/:appointmentId
 *
 * Ao salvar, a consulta passa para COMPLETED na mesma
 * transacao.
 */
router.put(
  "/sessions/:appointmentId",
  async (req: AuthRequest, res) => {
    try {
      const appointmentId = req.params.appointmentId;

      if (typeof appointmentId !== "string") {
        return res.status(400).json({
          message: "ID da consulta invalido",
        });
      }

      const body = req.body ?? {};

      const complaint = readText(body.complaint);
      const summary = readText(body.summary);
      const evolution = readText(body.evolution);
      const plan = readText(body.plan);

      if (
        complaint === undefined ||
        summary === undefined ||
        evolution === undefined ||
        plan === undefined
      ) {
        return res.status(400).json({
          message: "Campos invalidos",
        });
      }

      if (!summary) {
        return res.status(400).json({
          message: "O registro da sessao e obrigatorio",
        });
      }

      const tooLong = [
        complaint,
        summary,
        evolution,
        plan,
      ].some(
        (value) =>
          value !== null &&
          value.length > MAX_TEXT_LENGTH,
      );

      if (tooLong) {
        return res.status(400).json({
          message: `Cada campo aceita no maximo ${MAX_TEXT_LENGTH} caracteres`,
        });
      }

      const appointment =
        await prisma.appointment.findUnique({
          where: {
            id: appointmentId,
          },
        });

      if (!appointment) {
        return res.status(404).json({
          message: "Consulta nao encontrada",
        });
      }

      if (appointment.status === "CANCELLED") {
        return res.status(400).json({
          message:
            "Nao e possivel registrar uma consulta cancelada",
        });
      }

      if (appointment.date > new Date()) {
        return res.status(400).json({
          message:
            "A sessao so pode ser registrada depois do horario de inicio",
        });
      }

      const record = await prisma.$transaction(
        async (tx) => {
          const saved = await tx.sessionRecord.upsert({
            where: {
              appointmentId: appointment.id,
            },
            create: {
              appointmentId: appointment.id,
              patientId: appointment.patientId,
              complaint,
              summary,
              evolution,
              plan,
            },
            update: {
              complaint,
              summary,
              evolution,
              plan,
            },
          });

          if (appointment.status !== "COMPLETED") {
            await tx.appointment.update({
              where: {
                id: appointment.id,
              },
              data: {
                status: "COMPLETED",
              },
            });
          }

          return saved;
        },
      );

      return res.json({
        message: "Registro salvo com sucesso",
        record,
      });
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao salvar registro da sessao",
      });
    }
  },
);

/*
 * LISTA DE PRONTUARIOS
 *
 * GET /api/clinical/patients
 *
 * Um item por paciente, com o total de sessoes registradas
 * e a data da ultima. Nao traz texto clinico.
 */
router.get("/patients", async (_req: AuthRequest, res) => {
  try {
    const patients = await prisma.user.findMany({
      where: {
        OR: [
          { role: "PATIENT" },
          { sessionRecords: { some: {} } },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        sessionRecords: {
          select: {
            appointment: {
              select: {
                date: true,
              },
            },
          },
        },
      },
      orderBy: {
        name: "asc",
      },
    });

    const result = patients.map((patient) => {
      const times = patient.sessionRecords.map((record) =>
        record.appointment.date.getTime(),
      );

      return {
        id: patient.id,
        name: patient.name,
        email: patient.email,
        phone: patient.phone,
        totalSessions: times.length,
        lastSession:
          times.length > 0
            ? new Date(Math.max(...times))
            : null,
      };
    });

    return res.json(result);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar prontuarios",
    });
  }
});

/*
 * PRONTUARIO INDIVIDUAL
 *
 * GET /api/clinical/patients/:patientId
 *
 * Dados do paciente e todos os registros de sessao,
 * da mais recente para a mais antiga.
 */
router.get(
  "/patients/:patientId",
  async (req: AuthRequest, res) => {
    try {
      const patientId = req.params.patientId;

      if (typeof patientId !== "string") {
        return res.status(400).json({
          message: "ID do paciente invalido",
        });
      }

      const patient = await prisma.user.findFirst({
        where: {
          id: patientId,
          OR: [
            { role: "PATIENT" },
            { sessionRecords: { some: {} } },
          ],
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          birthDate: true,
          sessionRecords: {
            select: {
              id: true,
              complaint: true,
              summary: true,
              evolution: true,
              plan: true,
              createdAt: true,
              updatedAt: true,
              appointment: {
                select: {
                  id: true,
                  date: true,
                  modality: true,
                  service: {
                    select: {
                      name: true,
                      duration: true,
                    },
                  },
                },
              },
            },
            orderBy: {
              appointment: {
                date: "desc",
              },
            },
          },
        },
      });

      if (!patient) {
        return res.status(404).json({
          message: "Paciente nao encontrado",
        });
      }

      const { sessionRecords, ...data } = patient;

      return res.json({
        ...data,
        records: sessionRecords,
      });
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar prontuario",
      });
    }
  },
);

export default router;