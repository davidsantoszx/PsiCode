import { Router } from "express";
import { prisma } from "../config/prisma.js";
import {
  expireUnpaidAppointments,
  holdDeadline,
} from "../config/booking.js";
import { getClinicSettings } from "../config/clinic.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * CONSULTAS DO PACIENTE
 *
 * Cada consulta aguardando pagamento traz o prazo
 * (paymentDeadline) para a tela mostrar a contagem.
 */
router.get(
  "/me",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      await expireUnpaidAppointments();

      const appointments =
        await prisma.appointment.findMany({
          where: {
            patientId: req.user!.userId,
          },
          include: {
            service: true,
            payment: true,
          },
          orderBy: {
            date: "asc",
          },
        });

      const result = appointments.map((appointment) => ({
        ...appointment,
        paymentDeadline:
          appointment.status === "PENDING" &&
          appointment.payment?.status === "PENDING"
            ? holdDeadline(appointment.createdAt)
            : null,
      }));

      return res.json(result);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar consultas",
      });
    }
  },
);

/*
 * CONSULTAS DA PSICÓLOGA
 */
router.get(
  "/psychologist",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      if (req.user!.role !== "PSYCHOLOGIST") {
        return res.status(403).json({
          message: "Acesso permitido apenas para psicologa",
        });
      }

      await expireUnpaidAppointments();

      const appointments =
        await prisma.appointment.findMany({
          include: {
            patient: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
              },
            },
            service: true,
            payment: true,
          },
          orderBy: {
            date: "asc",
          },
        });

      return res.json(appointments);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar consultas",
      });
    }
  },
);

/*
 * CRIAR CONSULTA
 *
 * A consulta nasce PENDING (horario reservado) e so vira
 * CONFIRMED depois do pagamento.
 */
router.post(
  "/",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      const {
        serviceId,
        date,
        modality,
        notes,
      } = req.body;

      if (!serviceId || !date || !modality) {
        return res.status(400).json({
          message:
            "Servico, data e modalidade sao obrigatorios",
        });
      }

      if (
        modality !== "ONLINE" &&
        modality !== "IN_PERSON"
      ) {
        return res.status(400).json({
          message: "Modalidade invalida",
        });
      }

      /*
       * A psicologa pode desativar uma modalidade na tela
       * Consultorio. Nesse caso ela nao aceita novos
       * agendamentos.
       */
      const clinic = await getClinicSettings();

      if (
        (modality === "ONLINE" && !clinic.onlineEnabled) ||
        (modality === "IN_PERSON" && !clinic.inPersonEnabled)
      ) {
        return res.status(400).json({
          message:
            "Esta modalidade de atendimento nao esta disponivel no momento",
        });
      }

      const appointmentDate = new Date(date);

      if (Number.isNaN(appointmentDate.getTime())) {
        return res.status(400).json({
          message: "Data invalida",
        });
      }

      if (appointmentDate <= new Date()) {
        return res.status(400).json({
          message:
            "Nao e possivel agendar uma consulta no passado",
        });
      }

      const service = await prisma.service.findFirst({
        where: {
          id: serviceId,
          active: true,
        },
      });

      if (!service) {
        return res.status(404).json({
          message: "Servico nao encontrado",
        });
      }

      /*
       * Libera horarios de reservas vencidas antes de
       * verificar conflito.
       */
      await expireUnpaidAppointments();

      /*
       * Evita dois atendimentos no mesmo horario.
       */
      const appointmentEnd = new Date(
        appointmentDate.getTime() +
          service.duration * 60 * 1000,
      );

      const existingAppointments =
        await prisma.appointment.findMany({
          where: {
            status: {
              not: "CANCELLED",
            },
            date: {
              lt: appointmentEnd,
            },
          },
          include: {
            service: true,
          },
        });

      const hasConflict = existingAppointments.some(
        (existingAppointment) => {
          const existingStart = new Date(
            existingAppointment.date,
          );

          const existingEnd = new Date(
            existingStart.getTime() +
              existingAppointment.service.duration *
                60 *
                1000,
          );

          return (
            appointmentDate < existingEnd &&
            appointmentEnd > existingStart
          );
        },
      );

      if (hasConflict) {
        return res.status(409).json({
          message:
            "Este horario ja esta reservado",
        });
      }

      const appointment =
        await prisma.appointment.create({
          data: {
            date: appointmentDate,
            modality,
            status: "PENDING",
            notes,
            patientId: req.user!.userId,
            serviceId,
            payment: {
              create: {
                amount: service.price,
                status: "PENDING",
              },
            },
          },
          include: {
            service: true,
            payment: true,
          },
        });

      return res.status(201).json({
        message:
          "Horario reservado. Conclua o pagamento para confirmar.",
        appointment: {
          ...appointment,
          paymentDeadline: holdDeadline(
            appointment.createdAt,
          ),
        },
      });
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao criar consulta",
      });
    }
  },
);

/*
 * CANCELAR CONSULTA (PSICOLOGA)
 *
 * Consulta concluida tem registro clinico e nao pode
 * mais ser cancelada. Pagamento pendente e cancelado
 * junto; pagamento ja pago permanece PAID (reembolso e
 * tratado a parte, na tela Financeiro).
 */
router.patch(
  "/:id/cancel",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      if (req.user!.role !== "PSYCHOLOGIST") {
        return res.status(403).json({
          message:
            "Acesso permitido apenas para psicologa",
        });
      }

      const appointmentId = req.params.id;

      if (typeof appointmentId !== "string") {
        return res.status(400).json({
          message: "ID da consulta invalido",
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
          message: "Consulta ja cancelada",
        });
      }

      if (appointment.status === "COMPLETED") {
        return res.status(400).json({
          message:
            "Consulta ja concluida nao pode ser cancelada",
        });
      }

      const updatedAppointment =
        await prisma.$transaction(async (tx) => {
          await tx.payment.updateMany({
            where: {
              appointmentId: appointment.id,
              status: "PENDING",
            },
            data: {
              status: "CANCELLED",
            },
          });

          return tx.appointment.update({
            where: {
              id: appointment.id,
            },
            data: {
              status: "CANCELLED",
            },
          });
        });

      return res.json({
        message: "Consulta cancelada com sucesso",
        appointment: updatedAppointment,
      });
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao cancelar consulta",
      });
    }
  },
);

export default router;