import { Router } from "express";
import { prisma } from "../config/prisma.js";
import { expireUnpaidAppointments } from "../config/booking.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * LISTA DE PAGAMENTOS (PSICOLOGA)
 *
 * GET /api/payments
 */
router.get(
  "/",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      if (req.user!.role !== "PSYCHOLOGIST") {
        return res.status(403).json({
          message:
            "Acesso permitido apenas para psicologa",
        });
      }

      await expireUnpaidAppointments();

      const payments = await prisma.payment.findMany({
        select: {
          id: true,
          amount: true,
          status: true,
          paidAt: true,
          appointment: {
            select: {
              id: true,
              date: true,
              status: true,
              modality: true,
              service: {
                select: {
                  name: true,
                  duration: true,
                },
              },
              patient: {
                select: {
                  id: true,
                  name: true,
                  email: true,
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

      return res.json(payments);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar pagamentos",
      });
    }
  },
);

/*
 * CONFIRMAR PAGAMENTO (SIMULADO)
 *
 * POST /api/payments/:appointmentId/pay
 *
 * - Paciente: so a propria consulta.
 * - Psicologa: qualquer consulta (confirma um recebimento).
 *
 * Marca o pagamento como PAID e, se a consulta ainda estava
 * PENDING, passa para CONFIRMED na mesma transacao.
 */
router.post(
  "/:appointmentId/pay",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      const appointmentId = req.params.appointmentId;

      if (typeof appointmentId !== "string") {
        return res.status(400).json({
          message: "ID da consulta invalido",
        });
      }

      /*
       * Garante que uma reserva vencida nao seja paga.
       */
      await expireUnpaidAppointments();

      const appointment =
        await prisma.appointment.findUnique({
          where: {
            id: appointmentId,
          },
          include: {
            payment: true,
          },
        });

      /*
       * Para o paciente, consulta de outra pessoa responde
       * 404 (e nao 403) para nao revelar que ela existe.
       */
      if (
        !appointment ||
        (req.user!.role === "PATIENT" &&
          appointment.patientId !== req.user!.userId)
      ) {
        return res.status(404).json({
          message: "Consulta nao encontrada",
        });
      }

      if (!appointment.payment) {
        return res.status(404).json({
          message: "Pagamento nao encontrado",
        });
      }

      if (appointment.payment.status === "PAID") {
        return res.status(400).json({
          message: "Pagamento ja confirmado",
        });
      }

      if (
        appointment.status === "CANCELLED" ||
        appointment.payment.status === "CANCELLED"
      ) {
        return res.status(409).json({
          message:
            "A reserva expirou ou foi cancelada. Faca um novo agendamento.",
        });
      }

      const payment = await prisma.$transaction(
        async (tx) => {
          const paid = await tx.payment.update({
            where: {
              id: appointment.payment!.id,
            },
            data: {
              status: "PAID",
              paidAt: new Date(),
            },
          });

          if (appointment.status === "PENDING") {
            await tx.appointment.update({
              where: {
                id: appointment.id,
              },
              data: {
                status: "CONFIRMED",
              },
            });
          }

          return paid;
        },
      );

      return res.json({
        message: "Pagamento confirmado com sucesso",
        payment,
      });
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao confirmar pagamento",
      });
    }
  },
);

export default router;