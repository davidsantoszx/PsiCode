import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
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

const isProduction = process.env.NODE_ENV === "production";

const PORT = Number(process.env.PORT) || 5000;

/*
 * CORS
 *
 * CORS_ORIGIN aceita um ou mais enderecos do site separados
 * por virgula (ex.: https://psicode.com.br,https://www.psicode.com.br).
 * Em desenvolvimento, sem a variavel, vale localhost.
 * Em producao ela e obrigatoria.
 */
const DEV_ORIGINS = [
  "http://localhost:3030",
  "http://localhost:5173",
];

const configuredOrigins = (process.env.CORS_ORIGIN ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);

if (isProduction && configuredOrigins.length === 0) {
  throw new Error("CORS_ORIGIN nao configurado no .env");
}

const allowedOrigins =
  configuredOrigins.length > 0 ? configuredOrigins : DEV_ORIGINS;

const app = express();

app.disable("x-powered-by");

/*
 * TRUST_PROXY: quantidade de proxies entre o usuario e este
 * servidor (normalmente 1 em Render, Railway ou nginx). Sem
 * proxy, deixe em branco: ativar sem proxy permite falsificar
 * o IP e burlar o limite de tentativas.
 */
const proxyHops = Number(process.env.TRUST_PROXY);

if (Number.isInteger(proxyHops) && proxyHops > 0) {
  app.set("trust proxy", proxyHops);
}

app.use(
  cors({
    origin: allowedOrigins,
  }),
);

/*
 * Cabecalhos de seguranca basicos. Esta API so devolve JSON,
 * entao nada precisa ser embutido em iframe ou interpretado
 * como outro tipo de conteudo.
 */
app.use((_req: Request, res: Response, next: NextFunction) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");

  if (isProduction) {
    res.setHeader(
      "Strict-Transport-Security",
      "max-age=15552000; includeSubDomains",
    );
  }

  next();
});

app.use(express.json({ limit: "200kb" }));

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
 * Rotas /api que nao existem.
 */
app.use("/api", (_req: Request, res: Response) => {
  res.status(404).json({
    message: "Rota nao encontrada",
  });
});

/*
 * Erros fora das rotas (JSON malformado, corpo grande demais).
 * Sempre responde JSON, nunca uma pagina HTML.
 */
app.use(
  (
    error: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction,
  ) => {
    const status = (error as { status?: number }).status;

    if (status === 413) {
      return res.status(413).json({
        message: "Requisicao grande demais",
      });
    }

    if (status === 400) {
      return res.status(400).json({
        message: "Requisicao invalida",
      });
    }

    console.error(error);

    return res.status(500).json({
      message: "Erro interno do servidor",
    });
  },
);

/*
 * Cancela reservas sem pagamento vencidas: ao iniciar e
 * depois a cada 1 minuto. Assim o horario volta a aparecer
 * livre para outros pacientes.
 */
function sweepExpiredAppointments() {
  expireUnpaidAppointments().catch((sweepError) => {
    console.error("Erro ao expirar reservas:", sweepError);
  });
}

let sweepTimer: NodeJS.Timeout | undefined;

const server = app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
  console.log(`Origens permitidas: ${allowedOrigins.join(", ")}`);

  sweepExpiredAppointments();
  sweepTimer = setInterval(sweepExpiredAppointments, 60 * 1000);
});

/*
 * Encerramento limpo (Ctrl+C ou parada pela hospedagem).
 */
async function shutdown() {
  if (sweepTimer) {
    clearInterval(sweepTimer);
  }

  server.close();

  try {
    await prisma.$disconnect();
  } finally {
    process.exit(0);
  }
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);