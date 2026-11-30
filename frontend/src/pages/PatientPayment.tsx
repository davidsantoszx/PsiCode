import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import "../styles/payments.css";

const API_URL = "http://localhost:5000/api";

type PaymentStatus = "PENDING" | "PAID" | "CANCELLED";

type AppointmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

type PatientAppointment = {
  id: string;
  date: string;
  modality: "ONLINE" | "IN_PERSON";
  status: AppointmentStatus;
  paymentDeadline: string | null;
  service: {
    name: string;
    duration: number;
    price: string;
  };
  payment: {
    status: PaymentStatus;
    amount: string;
  } | null;
};

type Method = "PIX" | "CARD";

function formatDateLong(date: string) {
  const text = new Intl.DateTimeFormat("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(date));

  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatTime(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatCurrency(value: string | number) {
  return Number(value).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatCountdown(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    seconds,
  ).padStart(2, "0")}`;
}

function PatientPayment() {
  const navigate = useNavigate();
  const { id } = useParams();

  const [appointment, setAppointment] =
    useState<PatientAppointment | null>(null);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [paying, setPaying] = useState(false);
  const [message, setMessage] = useState("");
  const [method, setMethod] = useState<Method>("PIX");

  const [secondsLeft, setSecondsLeft] = useState<
    number | null
  >(null);

  const deadline = appointment?.paymentDeadline ?? null;

  useEffect(() => {
    loadAppointment();
  }, [id]);

  /*
   * Contagem regressiva do prazo da reserva. Ao zerar,
   * recarrega: o backend cancela a reserva vencida.
   */
  useEffect(() => {
    if (!deadline) {
      setSecondsLeft(null);
      return;
    }

    const deadlineTime = new Date(deadline).getTime();

    function tick() {
      const remaining = Math.max(
        0,
        Math.ceil((deadlineTime - Date.now()) / 1000),
      );

      setSecondsLeft(remaining);

      if (remaining === 0) {
        window.clearInterval(timer);
        loadAppointment();
      }
    }

    const timer = window.setInterval(tick, 1000);

    tick();

    return () => window.clearInterval(timer);
  }, [deadline]);

  function clearSessionAndGoToLogin() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");
    navigate("/login");
  }

  async function loadAppointment() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      const response = await fetch(
        `${API_URL}/appointments/me`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (response.status === 401) {
        clearSessionAndGoToLogin();
        return;
      }

      if (!response.ok) {
        throw new Error("Erro ao buscar consulta");
      }

      const data: PatientAppointment[] =
        await response.json();

      const found = data.find((item) => item.id === id);

      if (!found) {
        setNotFound(true);
        return;
      }

      setNotFound(false);
      setAppointment(found);
    } catch (error) {
      console.error(error);

      setMessage("Não foi possível carregar a consulta.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePay() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setPaying(true);
      setMessage("");

      const response = await fetch(
        `${API_URL}/payments/${id}/pay`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (response.status === 401) {
        clearSessionAndGoToLogin();
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Erro ao confirmar pagamento",
        );
      }

      await loadAppointment();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Erro ao confirmar pagamento",
      );

      /*
       * Se a reserva venceu, recarrega para mostrar o
       * estado correto.
       */
      loadAppointment();
    } finally {
      setPaying(false);
    }
  }

  function renderSummary(item: PatientAppointment) {
    return (
      <dl className="pay-summary">
        <div>
          <dt>Atendimento</dt>
          <dd>{item.service.name}</dd>
        </div>

        <div>
          <dt>Data</dt>
          <dd>{formatDateLong(item.date)}</dd>
        </div>

        <div>
          <dt>Horário</dt>

          <dd>
            {formatTime(item.date)} ·{" "}
            {item.service.duration} min
          </dd>
        </div>

        <div>
          <dt>Modalidade</dt>

          <dd>
            {item.modality === "ONLINE"
              ? "Online"
              : "Presencial"}
          </dd>
        </div>

        <div className="pay-summary-total">
          <dt>Valor</dt>

          <dd>
            {formatCurrency(
              item.payment?.amount ?? item.service.price,
            )}
          </dd>
        </div>
      </dl>
    );
  }

  function renderBody() {
    if (loading) {
      return (
        <div className="pay-state">
          Carregando consulta...
        </div>
      );
    }

    if (notFound || !appointment) {
      return (
        <div className="pay-state">
          <strong>Consulta não encontrada</strong>

          <p>
            Esta consulta não existe ou não pertence à sua
            conta.
          </p>

          <button
            className="pay-primary"
            onClick={() => navigate("/dashboard")}
          >
            Voltar ao painel
          </button>
        </div>
      );
    }

    if (appointment.payment?.status === "PAID") {
      return (
        <>
          <div className="pay-state pay-success">
            <div className="pay-check">✓</div>

            <strong>Pagamento confirmado</strong>

            <p>
              Sua consulta está confirmada. Enviaremos o
              acesso ao atendimento conforme a modalidade
              escolhida.
            </p>
          </div>

          {renderSummary(appointment)}

          <button
            className="pay-primary"
            onClick={() => navigate("/dashboard")}
          >
            Ir para minhas consultas
          </button>
        </>
      );
    }

    if (
      appointment.status === "CANCELLED" ||
      appointment.payment?.status === "CANCELLED"
    ) {
      return (
        <div className="pay-state">
          <strong>Reserva encerrada</strong>

          <p>
            O prazo para pagamento terminou ou a consulta
            foi cancelada, e o horário foi liberado. Você
            pode escolher um novo horário.
          </p>

          <button
            className="pay-primary"
            onClick={() =>
              navigate("/dashboard/agendar")
            }
          >
            Agendar novamente
          </button>
        </div>
      );
    }

    const expiredNow = secondsLeft === 0;

    return (
      <>
        {secondsLeft !== null && (
          <div
            className={`pay-timer ${
              secondsLeft <= 300 ? "urgent" : ""
            }`}
          >
            <span>Horário reservado por</span>

            <strong>{formatCountdown(secondsLeft)}</strong>
          </div>
        )}

        {renderSummary(appointment)}

        <section className="pay-methods">
          <h2>Forma de pagamento</h2>

          <div className="pay-method-list">
            <button
              type="button"
              className={method === "PIX" ? "selected" : ""}
              onClick={() => setMethod("PIX")}
            >
              <strong>PIX</strong>
              <small>Aprovação imediata</small>
            </button>

            <button
              type="button"
              className={method === "CARD" ? "selected" : ""}
              onClick={() => setMethod("CARD")}
            >
              <strong>Cartão de crédito</strong>
              <small>Em até 1x</small>
            </button>
          </div>
        </section>

        <p className="pay-note">
          Pagamento simulado: nenhuma cobrança real é feita
          nesta versão.
        </p>

        {message && (
          <div className="pay-message">{message}</div>
        )}

        <button
          className="pay-primary"
          onClick={handlePay}
          disabled={paying || expiredNow}
        >
          {paying
            ? "Confirmando..."
            : expiredNow
              ? "Reserva expirada"
              : `Pagar ${formatCurrency(
                  appointment.payment?.amount ??
                    appointment.service.price,
                )}`}
        </button>

        <button
          className="pay-secondary"
          onClick={() => navigate("/dashboard")}
        >
          Pagar depois
        </button>
      </>
    );
  }

  return (
    <main className="pay-page">
      <div className="pay-container">
        <header className="pay-header">
          <span>Pagamento</span>

          <h1>Confirme sua consulta</h1>
        </header>

        <section className="pay-card">{renderBody()}</section>
      </div>
    </main>
  );
}

export default PatientPayment;