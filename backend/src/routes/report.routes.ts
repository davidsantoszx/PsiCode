import { Router, type NextFunction, type Response } from "express";
import { prisma } from "../config/prisma.js";
import { expireUnpaidAppointments } from "../config/booking.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * Maior periodo aceito em uma consulta (em dias).
 */
const MAX_RANGE_DAYS = 400;

/*
 * CONTROLE DE ACESSO
 *
 * Relatorios resumem dados de todos os pacientes. O guard
 * vale para o arquivo inteiro.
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
 * DADOS DO RELATORIO
 *
 * GET /api/reports?from=2026-11-01T03:00:00.000Z&to=2026-12-01T03:00:00.000Z
 *
 * - from: inicio do periodo (inclusivo)
 * - to: fim do periodo (exclusivo)
 *
 * Os dois sao instantes ISO montados pelo navegador no fuso
 * local da psicologa. Assim o servidor nao precisa adivinhar
 * o fuso horario.
 *
 * Retorna uma linha enxuta por consulta, sem nome, e-mail ou
 * qualquer texto clinico. As somas sao feitas no frontend.
 */
router.get("/", async (req: AuthRequest, res) => {
  try {
    const { from, to } = req.query;

    if (typeof from !== "string" || typeof to !== "string") {
      return res.status(400).json({
        message: "Informe o inicio e o fim do periodo",
      });
    }

    const start = new Date(from);
    const end = new Date(to);

    if (
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime())
    ) {
      return res.status(400).json({
        message: "Periodo invalido",
      });
    }

    if (start >= end) {
      return res.status(400).json({
        message: "A data final deve ser depois da inicial",
      });
    }

    const rangeDays =
      (end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000);

    if (rangeDays > MAX_RANGE_DAYS) {
      return res.status(400).json({
        message: `O periodo maximo e de ${MAX_RANGE_DAYS} dias`,
      });
    }

    /*
     * Cancela reservas vencidas antes de contar, para elas nao
     * aparecerem como consultas ativas.
     */
    await expireUnpaidAppointments();

    const [appointments, newPatients] = await Promise.all([
      prisma.appointment.findMany({
        where: {
          date: {
            gte: start,
            lt: end,
          },
        },
        select: {
          date: true,
          status: true,
          cancelReason: true,
          modality: true,
          patientId: true,
          service: {
            select: {
              name: true,
            },
          },
          payment: {
            select: {
              status: true,
              amount: true,
            },
          },
        },
        orderBy: {
          date: "asc",
        },
      }),
      prisma.user.count({
        where: {
          role: "PATIENT",
          createdAt: {
            gte: start,
            lt: end,
          },
        },
      }),
    ]);

    return res.json({
      from: start,
      to: end,
      newPatients,
      appointments,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao gerar relatorio",
    });
  }
});

export default router;