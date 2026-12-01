import { prisma } from "./prisma.js";

/*
 * Tempo (em minutos) que um horario fica reservado
 * esperando o pagamento. Passado esse prazo, a consulta
 * ainda PENDING e cancelada e o horario volta a ficar livre.
 */
export const HOLD_MINUTES = 30;

export function holdDeadline(createdAt: Date) {
  return new Date(
    createdAt.getTime() + HOLD_MINUTES * 60 * 1000,
  );
}

/*
 * Cancela as reservas vencidas e os pagamentos pendentes
 * delas. A ordem importa: o pagamento e filtrado pelo
 * status da consulta, entao ele vem primeiro.
 *
 * A consulta cancelada guarda o motivo (UNPAID_EXPIRED) e o
 * instante do cancelamento, para os relatorios separarem
 * reserva abandonada de cancelamento feito pela psicologa.
 *
 * Consultas CONFIRMED (inclusive as antigas, criadas antes
 * desta regra) nunca expiram.
 */
export async function expireUnpaidAppointments() {
  const now = new Date();

  const cutoff = new Date(
    now.getTime() - HOLD_MINUTES * 60 * 1000,
  );

  await prisma.$transaction([
    prisma.payment.updateMany({
      where: {
        status: "PENDING",
        appointment: {
          status: "PENDING",
          createdAt: { lt: cutoff },
        },
      },
      data: { status: "CANCELLED" },
    }),
    prisma.appointment.updateMany({
      where: {
        status: "PENDING",
        createdAt: { lt: cutoff },
      },
      data: {
        status: "CANCELLED",
        cancelReason: "UNPAID_EXPIRED",
        cancelledAt: now,
      },
    }),
  ]);
}