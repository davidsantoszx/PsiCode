import express from "express";
import cors from "cors";
import { prisma } from "./config/prisma.js";
import { expireUnpaidAppointments } from "./config/booking.js";
import authRoutes from "./routes/auth.routes.js";
import appointmentRoutes from "./routes/appointment.routes.js";
import serviceRoutes from "./routes/service.routes.js";
import availabilityRoutes from "./routes/availability.routes.js";
import patientRoutes from "./routes/patient.routes.js";
import clinicalRoutes from "./routes/clinical.routes.js";
import paymentRoutes from "./routes/payment.routes.js";
import clinicRoutes from "./routes/clinic.routes.js";
import reportRoutes from "./routes/report.routes.js";
import accountRoutes from "./routes/account.routes.js";

const app = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);
app.use("/api/appointments", appointmentRoutes);
app.use("/api/services", serviceRoutes);
app.use("/api/availability", availabilityRoutes);
app.use("/api/patients", patientRoutes);
app.use("/api/clinical", clinicalRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/clinic", clinicRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/account", accountRoutes);

app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    res.json({
      status: "ok",
      message: "PsiCode API funcionando",
      database: "connected",
    });
  } catch (error) {
    console.error(error);

    res.status(500).json({
      status: "error",
      message: "API funcionando, mas banco de dados indisponivel",
    });
  }
});

/*
 * Cancela reservas sem pagamento vencidas: ao iniciar e
 * depois a cada 1 minuto. Assim o horario volta a aparecer
 * livre para outros pacientes.
 */
function sweepExpiredAppointments() {
  expireUnpaidAppointments().catch((error) => {
    console.error("Erro ao expirar reservas:", error);
  });
}

app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);

  sweepExpiredAppointments();
  setInterval(sweepExpiredAppointments, 60 * 1000);
});