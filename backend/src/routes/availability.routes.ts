import { Router } from "express";
import { prisma } from "../config/prisma.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * GRADE SEMANAL DE ATENDIMENTO (PSICOLOGA)
 *
 * GET /api/availability/schedule
 *
 * Retorna as disponibilidades ativas (dia da semana,
 * horario inicial e final) para a agenda da psicologa
 * mostrar o que e horario de atendimento.
 */
router.get(
  "/schedule",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      if (req.user!.role !== "PSYCHOLOGIST") {
        return res.status(403).json({
          message:
            "Acesso permitido apenas para psicologa",
        });
      }

      const availability =
        await prisma.availability.findMany({
          where: {
            active: true,
          },
          orderBy: [
            { dayOfWeek: "asc" },
            { startTime: "asc" },
          ],
        });

      return res.json(availability);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar disponibilidade",
      });
    }
  },
);

/*
 * HORARIOS DISPONIVEIS PARA UMA DATA
 *
 * GET /api/availability?date=2026-11-17&serviceId=ID
 */
router.get("/", async (req, res) => {
  try {
    const { date, serviceId } = req.query;

    if (!date || !serviceId) {
      return res.status(400).json({
        message: "Data e servico sao obrigatorios",
      });
    }

    const selectedDate = new Date(`${date}T00:00:00`);

    if (Number.isNaN(selectedDate.getTime())) {
      return res.status(400).json({
        message: "Data invalida",
      });
    }

    const dayOfWeek = selectedDate.getDay();

    const availability = await prisma.availability.findMany({
      where: {
        dayOfWeek,
        active: true,
      },
      orderBy: {
        startTime: "asc",
      },
    });

    const service = await prisma.service.findFirst({
      where: {
        id: String(serviceId),
        active: true,
      },
    });

    if (!service) {
      return res.status(404).json({
        message: "Servico nao encontrado",
      });
    }

    const appointments = await prisma.appointment.findMany({
      where: {
        date: {
          gte: new Date(`${date}T00:00:00`),
          lt: new Date(`${date}T23:59:59`),
        },
        status: {
          not: "CANCELLED",
        },
      },
      include: {
        service: true,
      },
    });

    const slots: string[] = [];

    for (const period of availability) {
      let [hour, minute] = period.startTime
        .split(":")
        .map(Number);

      const [endHour, endMinute] = period.endTime
        .split(":")
        .map(Number);

      const startMinutes = hour * 60 + minute;
      const endMinutes = endHour * 60 + endMinute;

      let currentMinutes = startMinutes;

      while (
        currentMinutes + service.duration <= endMinutes
      ) {
        const slotHour = Math.floor(currentMinutes / 60);
        const slotMinute = currentMinutes % 60;

        const time = `${String(slotHour).padStart(2, "0")}:${String(
          slotMinute,
        ).padStart(2, "0")}`;

        const slotStart = new Date(
          `${date}T${time}:00`,
        );

        const slotEnd = new Date(
          slotStart.getTime() +
            service.duration * 60 * 1000,
        );

        const occupied = appointments.some(
          (appointment) => {
            const appointmentStart = new Date(
              appointment.date,
            );

            const appointmentEnd = new Date(
              appointmentStart.getTime() +
                appointment.service.duration *
                  60 *
                  1000,
            );

            return (
              slotStart < appointmentEnd &&
              slotEnd > appointmentStart
            );
          },
        );

        if (!occupied) {
          slots.push(time);
        }

        currentMinutes += service.duration;
      }
    }

    return res.json({
      date,
      serviceId,
      slots,
    });
  } catch (error) {
    console.error(error);

    return res.status(500).json({
      message: "Erro ao buscar horarios disponiveis",
    });
  }
});

export default router;