import { Router, type NextFunction, type Response } from "express";
import { prisma } from "../config/prisma.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

const MAX_TEXT_LENGTH = 10000;

const AUDIT_PAGE_SIZE = 50;

type AuditActionName =
  | "SESSION_RECORD_VIEW"
  | "SESSION_RECORD_CREATE"
  | "SESSION_RECORD_UPDATE"
  | "SESSION_RECORD_HISTORY_VIEW"
  | "PATIENT_RECORD_VIEW"
  | "ACCESS_DENIED";

/*
 * Monta uma linha do log de auditoria. O log guarda QUEM fez
 * O QUE e QUANDO, nunca o texto clinico.
 */
function auditData(
  req: AuthRequest,
  action: AuditActionName,
  extra: { patientId?: string; appointmentId?: string } = {},
) {
  return {
    action,
    userId: req.user!.userId,
    patientId: extra.patientId ?? null,
    appointmentId: extra.appointmentId ?? null,
  };
}

/*
 * CONTROLE DE ACESSO
 *
 * Todas as rotas deste arquivo manipulam dado clinico.
 * O guard abaixo vale para o arquivo inteiro: qualquer
 * rota adicionada aqui no futuro ja nasce protegida.
 *
 * A tentativa de acesso por quem nao e psicologa fica
 * registrada (melhor esforco: nenhum dado sai nesse caso).
 */
async function requirePsychologist(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
) {
  if (req.user?.role !== "PSYCHOLOGIST") {
    try {
      await prisma.auditLog.create({
        data: auditData(req, "ACCESS_DENIED"),
      });
    } catch (error) {
      console.error("Erro ao registrar acesso negado:", error);
    }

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
 * HISTORICO DE VERSOES DE UM REGISTRO
 *
 * GET /api/clinical/sessions/:appointmentId/history
 *
 * Todas as versoes, da mais recente para a mais antiga.
 * O acesso e registrado ANTES de a resposta sair: se o log
 * falhar, nada e entregue.
 */
router.get(
  "/sessions/:appointmentId/history",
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
          patientId: true,
        },
      });

      if (!record) {
        return res.status(404).json({
          message: "Sessao ainda nao registrada",
        });
      }

      const versions =
        await prisma.sessionRecordVersion.findMany({
          where: {
            sessionRecordId: record.id,
          },
          select: {
            version: true,
            complaint: true,
            summary: true,
            evolution: true,
            plan: true,
            createdAt: true,
            author: {
              select: {
                name: true,
              },
            },
          },
          orderBy: {
            version: "desc",
          },
        });

      await prisma.auditLog.create({
        data: auditData(req, "SESSION_RECORD_HISTORY_VIEW", {
          patientId: record.patientId,
          appointmentId,
        }),
      });

      return res.json(versions);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar historico do registro",
      });
    }
  },
);

/*
 * REGISTRO DE UMA SESSAO
 *
 * GET /api/clinical/sessions/:appointmentId
 *
 * Retorna o texto clinico. 404 quando a sessao
 * ainda nao foi registrada (nesse caso nao ha acesso a
 * registrar).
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
          patientId: true,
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

      await prisma.auditLog.create({
        data: auditData(req, "SESSION_RECORD_VIEW", {
          patientId: record.patientId,
          appointmentId,
        }),
      });

      const { patientId: _patientId, ...data } = record;

      return res.json(data);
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
 * Tudo roda em uma transacao:
 * - o registro e salvo e a consulta passa para COMPLETED;
 * - uma copia completa vira a proxima versao do historico;
 * - o acesso e gravado no log de auditoria.
 *
 * Salvar sem alterar nada nao cria versao nem log de edicao.
 * Um bloqueio por registro garante que dois salvamentos
 * simultaneos nao colidam na numeracao das versoes.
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

      const authorId = req.user!.userId;

      const record = await prisma.$transaction(
        async (tx) => {
          const lockKey = `psicode:record:${appointment.id}`;

          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}::text))`;

          const existing = await tx.sessionRecord.findUnique({
            where: {
              appointmentId: appointment.id,
            },
            include: {
              _count: {
                select: {
                  versions: true,
                },
              },
            },
          });

          const unchanged =
            existing !== null &&
            existing.complaint === complaint &&
            existing.summary === summary &&
            existing.evolution === evolution &&
            existing.plan === plan;

          if (existing && unchanged) {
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

            return existing;
          }

          /*
           * Registro criado antes do historico existir: guarda o
           * texto anterior como versao 1 antes de sobrescrever.
           */
          if (existing && existing._count.versions === 0) {
            await tx.sessionRecordVersion.create({
              data: {
                sessionRecordId: existing.id,
                version: 1,
                complaint: existing.complaint,
                summary: existing.summary,
                evolution: existing.evolution,
                plan: existing.plan,
                createdAt: existing.updatedAt,
                authorId: null,
              },
            });
          }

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

          const last = await tx.sessionRecordVersion.aggregate({
            where: {
              sessionRecordId: saved.id,
            },
            _max: {
              version: true,
            },
          });

          await tx.sessionRecordVersion.create({
            data: {
              sessionRecordId: saved.id,
              version: (last._max.version ?? 0) + 1,
              complaint,
              summary,
              evolution,
              plan,
              authorId,
            },
          });

          await tx.auditLog.create({
            data: auditData(
              req,
              existing
                ? "SESSION_RECORD_UPDATE"
                : "SESSION_RECORD_CREATE",
              {
                patientId: appointment.patientId,
                appointmentId: appointment.id,
              },
            ),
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
 * da mais recente para a mais antiga. Cada registro traz
 * a quantidade de versoes (_count.versions).
 *
 * O acesso e registrado ANTES de a resposta sair.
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
              _count: {
                select: {
                  versions: true,
                },
              },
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

      await prisma.auditLog.create({
        data: auditData(req, "PATIENT_RECORD_VIEW", {
          patientId: patient.id,
        }),
      });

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

/*
 * REGISTRO DE ACESSOS (AUDITORIA)
 *
 * GET /api/clinical/audit?page=1
 *
 * Do mais recente para o mais antigo, 50 por pagina.
 * Nao traz texto clinico, so quem, o que e quando.
 */
router.get("/audit", async (req: AuthRequest, res) => {
  try {
    const parsedPage = Number(req.query.page);

    const page =
      Number.isInteger(parsedPage) && parsedPage >= 1
        ? parsedPage
        : 1;

    const [total, rows] = await Promise.all([
      prisma.auditLog.count(),
      prisma.auditLog.findMany({
        select: {
          id: true,
          action: true,
          patientId: true,
          appointmentId: true,
          createdAt: true,
          user: {
            select: {
              name: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        skip: (page - 1) * AUDIT_PAGE_SIZE,
        take: AUDIT_PAGE_SIZE,
      }),
    ]);

    const patientIds = [
      ...new Set(
        rows
          .map((row) => row.patientId)
          .filter((id): id is string => id !== null),
      ),
    ];

    const patients =
      patientIds.length > 0
        ? await prisma.user.findMany({
            where: {
              id: {
                in: patientIds,
              },
            },
            select: {
              id: true,
              name: true,
            },
          })
        : [];

    const patientNames = new Map(
      patients.map((patient) => [patient.id, patient.name]),
    );

    const items = rows.map((row) => ({
      id: row.id,
      action: row.action,
      createdAt: row.createdAt,
      userName: row.user.name,
      patientId: row.patientId,
      patientName: row.patientId
        ? (patientNames.get(row.patientId) ?? null)
        : null,
    }));

    return res.json({
      items,
      total,
      page,
      pageSize: AUDIT_PAGE_SIZE,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar registro de acessos",
    });
  }
});

export default router;