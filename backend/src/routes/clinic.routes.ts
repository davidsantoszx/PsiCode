import { Router, type NextFunction, type Response } from "express";
import { prisma } from "../config/prisma.js";
import {
  CLINIC_ID,
  DEFAULT_CLINIC_NAME,
  getClinicSettings,
} from "../config/clinic.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * Regra de negocio: atendimento de terca (2) a sexta (5).
 * Para abrir outros dias no futuro, altere aqui e a
 * verificacao de dias no BookAppointment.tsx.
 */
const OPEN_DAYS = [2, 3, 4, 5];

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

const MIN_DURATION = 10;
const MAX_DURATION = 240;
const MAX_PRICE = 99999.99;
const MAX_PERIODS = 24;

/*
 * DADOS PUBLICOS DO CONSULTORIO
 *
 * GET /api/clinic/public
 *
 * Unica rota aberta deste arquivo: o paciente precisa saber
 * quais modalidades existem e o endereco do atendimento
 * presencial. Esta rota vem ANTES do guard abaixo.
 */
router.get("/public", async (_req, res) => {
  try {
    const clinic = await getClinicSettings();

    return res.json({
      name: clinic.name,
      address: clinic.address,
      city: clinic.city,
      onlineEnabled: clinic.onlineEnabled,
      inPersonEnabled: clinic.inPersonEnabled,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar dados do consultorio",
    });
  }
});

/*
 * CONTROLE DE ACESSO
 *
 * Tudo abaixo desta linha exige a psicologa autenticada.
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
 * Le um texto opcional.
 *
 * - nulo, vazio ou so espacos: retorna null
 * - texto valido: retorna o texto sem espacos nas pontas
 * - tipo invalido ou maior que o limite: retorna undefined
 */
function readOptional(
  value: unknown,
  maxLength: number,
): string | null | undefined {
  if (value === null) {
    return null;
  }

  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();

  if (trimmed === "") {
    return null;
  }

  return trimmed.length > maxLength ? undefined : trimmed;
}

function toMinutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);

  return hour * 60 + minute;
}

/* ------------------------------------------------------------------ */
/* Dados do consultorio                                                */
/* ------------------------------------------------------------------ */

/*
 * GET /api/clinic/settings
 */
router.get("/settings", async (_req: AuthRequest, res) => {
  try {
    return res.json(await getClinicSettings());
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar dados do consultorio",
    });
  }
});

type ClinicData = {
  name?: string;
  crp?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  description?: string | null;
  onlineEnabled?: boolean;
  inPersonEnabled?: boolean;
};

const OPTIONAL_FIELDS: {
  key:
    | "crp"
    | "email"
    | "phone"
    | "address"
    | "city"
    | "description";
  max: number;
}[] = [
  { key: "crp", max: 40 },
  { key: "email", max: 120 },
  { key: "phone", max: 30 },
  { key: "address", max: 200 },
  { key: "city", max: 80 },
  { key: "description", max: 1000 },
];

/*
 * PATCH /api/clinic/settings
 *
 * Atualiza so os campos enviados. Assim a aba "Dados" e a
 * aba "Atendimento" salvam de forma independente, sem uma
 * sobrescrever a outra.
 */
router.patch("/settings", async (req: AuthRequest, res) => {
  try {
    const body = req.body ?? {};
    const data: ClinicData = {};

    if (body.name !== undefined) {
      const name = readOptional(body.name, 120);

      if (!name) {
        return res.status(400).json({
          message: "Informe o nome do consultorio",
        });
      }

      data.name = name;
    }

    for (const { key, max } of OPTIONAL_FIELDS) {
      if (body[key] === undefined) {
        continue;
      }

      const value = readOptional(body[key], max);

      if (value === undefined) {
        return res.status(400).json({
          message: `Campo invalido: ${key}`,
        });
      }

      data[key] = value;
    }

    for (const key of [
      "onlineEnabled",
      "inPersonEnabled",
    ] as const) {
      if (body[key] === undefined) {
        continue;
      }

      if (typeof body[key] !== "boolean") {
        return res.status(400).json({
          message: `Campo invalido: ${key}`,
        });
      }

      data[key] = body[key];
    }

    /*
     * Pelo menos uma modalidade precisa continuar ativa,
     * senao ninguem conseguiria agendar.
     */
    const current = await getClinicSettings();

    const online = data.onlineEnabled ?? current.onlineEnabled;

    const inPerson =
      data.inPersonEnabled ?? current.inPersonEnabled;

    if (!online && !inPerson) {
      return res.status(400).json({
        message:
          "Mantenha pelo menos uma modalidade de atendimento ativa",
      });
    }

    await prisma.clinic.upsert({
      where: {
        id: CLINIC_ID,
      },
      create: {
        id: CLINIC_ID,
        ...data,
        name: data.name ?? DEFAULT_CLINIC_NAME,
      },
      update: data,
    });

    return res.json(await getClinicSettings());
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao salvar dados do consultorio",
    });
  }
});

/* ------------------------------------------------------------------ */
/* Servicos                                                            */
/* ------------------------------------------------------------------ */

type ServiceData = {
  name: string;
  description: string | null;
  price: number;
  duration: number;
};

function parsePrice(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") {
    return null;
  }

  const parsed =
    typeof value === "number"
      ? value
      : Number(value.replace(",", "."));

  if (
    !Number.isFinite(parsed) ||
    parsed <= 0 ||
    parsed > MAX_PRICE
  ) {
    return null;
  }

  return Math.round(parsed * 100) / 100;
}

/*
 * Valida os campos de um servico. Retorna os dados prontos
 * ou, em caso de erro, a mensagem para o usuario.
 */
function parseService(
  body: Record<string, unknown>,
): ServiceData | string {
  const name = readOptional(body.name, 120);

  if (!name) {
    return "Informe o nome do servico";
  }

  const description = readOptional(body.description, 500);

  if (description === undefined) {
    return "Descricao invalida (maximo de 500 caracteres)";
  }

  const price = parsePrice(body.price);

  if (price === null) {
    return "Informe um valor valido";
  }

  const duration = Number(body.duration);

  if (
    !Number.isInteger(duration) ||
    duration < MIN_DURATION ||
    duration > MAX_DURATION
  ) {
    return `A duracao deve ficar entre ${MIN_DURATION} e ${MAX_DURATION} minutos`;
  }

  return { name, description, price, duration };
}

/*
 * GET /api/clinic/services
 *
 * Todos os servicos, inclusive os desativados.
 */
router.get("/services", async (_req: AuthRequest, res) => {
  try {
    const services = await prisma.service.findMany({
      orderBy: [{ active: "desc" }, { name: "asc" }],
    });

    return res.json(services);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar servicos",
    });
  }
});

/*
 * POST /api/clinic/services
 */
router.post("/services", async (req: AuthRequest, res) => {
  try {
    const parsed = parseService(req.body ?? {});

    if (typeof parsed === "string") {
      return res.status(400).json({
        message: parsed,
      });
    }

    const service = await prisma.service.create({
      data: parsed,
    });

    return res.status(201).json(service);
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao criar servico",
    });
  }
});

/*
 * PUT /api/clinic/services/:id
 *
 * Servicos nao sao excluidos (consultas antigas dependem
 * deles). Para tirar do ar, desative com active: false.
 */
router.put(
  "/services/:id",
  async (req: AuthRequest, res) => {
    try {
      const serviceId = req.params.id;

      if (typeof serviceId !== "string") {
        return res.status(400).json({
          message: "ID do servico invalido",
        });
      }

      const body = req.body ?? {};

      const parsed = parseService(body);

      if (typeof parsed === "string") {
        return res.status(400).json({
          message: parsed,
        });
      }

      if (
        body.active !== undefined &&
        typeof body.active !== "boolean"
      ) {
        return res.status(400).json({
          message: "Campo invalido: active",
        });
      }

      const existing = await prisma.service.findUnique({
        where: {
          id: serviceId,
        },
      });

      if (!existing) {
        return res.status(404).json({
          message: "Servico nao encontrado",
        });
      }

      const active: boolean = body.active ?? existing.active;

      /*
       * Nao deixa desativar o ultimo servico ativo.
       */
      if (!active && existing.active) {
        const otherActive = await prisma.service.count({
          where: {
            active: true,
            id: {
              not: serviceId,
            },
          },
        });

        if (otherActive === 0) {
          return res.status(400).json({
            message:
              "Mantenha pelo menos um servico ativo para os pacientes agendarem",
          });
        }
      }

      const service = await prisma.service.update({
        where: {
          id: serviceId,
        },
        data: {
          ...parsed,
          active,
        },
      });

      return res.json(service);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao atualizar servico",
      });
    }
  },
);

/* ------------------------------------------------------------------ */
/* Horarios de atendimento                                             */
/* ------------------------------------------------------------------ */

/*
 * PUT /api/clinic/availability
 *
 * Corpo: { periods: [{ dayOfWeek, startTime, endTime }] }
 *
 * Substitui a grade semanal inteira. Consultas ja marcadas
 * nao sao alteradas. Para ler a grade atual use
 * GET /api/availability/schedule.
 */
router.put(
  "/availability",
  async (req: AuthRequest, res) => {
    try {
      const periods = req.body?.periods;

      if (
        !Array.isArray(periods) ||
        periods.length === 0 ||
        periods.length > MAX_PERIODS
      ) {
        return res.status(400).json({
          message:
            "Informe ao menos um periodo de atendimento",
        });
      }

      const byDay = new Map<
        number,
        { startTime: string; endTime: string }[]
      >();

      for (const item of periods) {
        const dayOfWeek = item?.dayOfWeek;
        const startTime = item?.startTime;
        const endTime = item?.endTime;

        if (
          !Number.isInteger(dayOfWeek) ||
          !OPEN_DAYS.includes(dayOfWeek)
        ) {
          return res.status(400).json({
            message:
              "Dia invalido: o atendimento acontece de terca a sexta",
          });
        }

        if (
          typeof startTime !== "string" ||
          typeof endTime !== "string" ||
          !TIME_PATTERN.test(startTime) ||
          !TIME_PATTERN.test(endTime)
        ) {
          return res.status(400).json({
            message: "Horario invalido",
          });
        }

        if (toMinutes(startTime) >= toMinutes(endTime)) {
          return res.status(400).json({
            message:
              "O horario final deve ser depois do inicial",
          });
        }

        const list = byDay.get(dayOfWeek) ?? [];

        list.push({ startTime, endTime });

        byDay.set(dayOfWeek, list);
      }

      /*
       * Periodos do mesmo dia nao podem se sobrepor.
       */
      for (const list of byDay.values()) {
        list.sort(
          (a, b) =>
            toMinutes(a.startTime) - toMinutes(b.startTime),
        );

        for (let index = 1; index < list.length; index += 1) {
          if (
            toMinutes(list[index].startTime) <
            toMinutes(list[index - 1].endTime)
          ) {
            return res.status(400).json({
              message:
                "Existem periodos sobrepostos no mesmo dia",
            });
          }
        }
      }

      const data = [...byDay.entries()].flatMap(
        ([dayOfWeek, list]) =>
          list.map((period) => ({
            dayOfWeek,
            startTime: period.startTime,
            endTime: period.endTime,
            active: true,
          })),
      );

      await prisma.$transaction([
        prisma.availability.deleteMany(),
        prisma.availability.createMany({ data }),
      ]);

      const schedule = await prisma.availability.findMany({
        orderBy: [
          { dayOfWeek: "asc" },
          { startTime: "asc" },
        ],
      });

      return res.json(schedule);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao salvar horarios de atendimento",
      });
    }
  },
);

export default router;