import { Router } from "express";
import { prisma } from "../config/prisma.js";
import {
  authenticateToken,
  AuthRequest,
} from "../middleware/auth.middleware.js";

const router = Router();

/*
 * LISTA DE PACIENTES (PSICOLOGA)
 *
 * GET /api/patients
 *
 * Retorna cada paciente com um resumo das consultas.
 * Consultas canceladas nao entram na contagem nem na
 * definicao de "ultima" e "proxima" consulta.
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

      const patients = await prisma.user.findMany({
        where: {
          role: "PATIENT",
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          birthDate: true,
          createdAt: true,
          appointments: {
            select: {
              date: true,
              status: true,
            },
          },
        },
        orderBy: {
          name: "asc",
        },
      });

      const now = new Date();

      const result = patients.map((patient) => {
        const active = patient.appointments.filter(
          (appointment) =>
            appointment.status !== "CANCELLED",
        );

        const next = active
          .filter((appointment) => appointment.date > now)
          .sort(
            (a, b) =>
              a.date.getTime() - b.date.getTime(),
          )[0];

        const last = active
          .filter(
            (appointment) => appointment.date <= now,
          )
          .sort(
            (a, b) =>
              b.date.getTime() - a.date.getTime(),
          )[0];

        return {
          id: patient.id,
          name: patient.name,
          email: patient.email,
          phone: patient.phone,
          birthDate: patient.birthDate,
          createdAt: patient.createdAt,
          totalAppointments: active.length,
          nextAppointment: next ? next.date : null,
          lastAppointment: last ? last.date : null,
        };
      });

      return res.json(result);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar pacientes",
      });
    }
  },
);

/*
 * PERFIL DO PACIENTE (PSICOLOGA)
 *
 * GET /api/patients/:id
 *
 * Retorna os dados cadastrais e todo o historico de
 * consultas do paciente (mais recentes primeiro).
 */
router.get(
  "/:id",
  authenticateToken,
  async (req: AuthRequest, res) => {
    try {
      if (req.user!.role !== "PSYCHOLOGIST") {
        return res.status(403).json({
          message:
            "Acesso permitido apenas para psicologa",
        });
      }

      const patientId = req.params.id;

      if (typeof patientId !== "string") {
        return res.status(400).json({
          message: "ID do paciente invalido",
        });
      }

      const patient = await prisma.user.findFirst({
        where: {
          id: patientId,
          role: "PATIENT",
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          birthDate: true,
          createdAt: true,
          appointments: {
            include: {
              service: true,
              payment: true,
            },
            orderBy: {
              date: "desc",
            },
          },
        },
      });

      if (!patient) {
        return res.status(404).json({
          message: "Paciente nao encontrado",
        });
      }

      return res.json(patient);
    } catch (error) {
      console.error(error);

      return res.status(500).json({
        message: "Erro ao buscar paciente",
      });
    }
  },
);

export default router;