import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import "../styles/dashboard.css";
import "../styles/payments.css";

const API_URL = "http://localhost:5000/api";

type PaymentStatus = "PENDING" | "PAID" | "CANCELLED";

type Appointment = {
  id: string;
  date: string;
  modality: "ONLINE" | "IN_PERSON";
  status: "PENDING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  paymentDeadline: string | null;
  service: {
    name: string;
    duration: number;
    price: string;
  };
  payment: {
    status: PaymentStatus;
  } | null;
};

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Aguardando pagamento",
  PAID: "Pago",
  CANCELLED: "Pagamento cancelado",
};

function Dashboard() {
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);

  const user = JSON.parse(localStorage.getItem("psicode_user") || "{}");

  useEffect(() => {
    async function loadAppointments() {
      const token = localStorage.getItem("psicode_token");

      if (!token) {
        navigate("/login");
        return;
      }

      try {
        const response = await fetch(`${API_URL}/appointments/me`, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          if (response.status === 401) {
            localStorage.removeItem("psicode_token");
            localStorage.removeItem("psicode_user");
            navigate("/login");
            return;
          }

          throw new Error("Erro ao buscar consultas");
        }

        const data = await response.json();

        setAppointments(data);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    }

    loadAppointments();
  }, [navigate]);

  function handleLogout() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");

    navigate("/login");
  }

  /*
   * Consulta que ainda precisa ser paga (e nao foi cancelada).
   */
  function needsPayment(appointment: Appointment) {
    return (
      appointment.status !== "CANCELLED" &&
      appointment.payment?.status === "PENDING"
    );
  }

  /*
   * Proximo atendimento: a primeira consulta ativa que ainda
   * vai acontecer (a lista chega em ordem crescente de data).
   */
  const nextAppointment = useMemo(() => {
    const now = new Date();

    return appointments.find(
      (appointment) =>
        (appointment.status === "PENDING" ||
          appointment.status === "CONFIRMED") &&
        new Date(appointment.date) > now,
    );
  }, [appointments]);

  const awaitingPayment = appointments.filter(needsPayment);

  const history = useMemo(
    () =>
      [...appointments].sort(
        (a, b) =>
          new Date(b.date).getTime() - new Date(a.date).getTime(),
      ),
    [appointments],
  );

  function formatDate(date: string) {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }).format(new Date(date));
  }

  function formatShortDate(date: string) {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(new Date(date));
  }

  function formatTime(date: string) {
    return new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(date));
  }

  function formatModality(modality: Appointment["modality"]) {
    return modality === "ONLINE"
      ? "Atendimento online"
      : "Atendimento presencial";
  }

  function formatStatus(status: Appointment["status"]) {
    const labels = {
      PENDING: "Aguardando pagamento",
      CONFIRMED: "Confirmada",
      COMPLETED: "Concluída",
      CANCELLED: "Cancelada",
    };

    return labels[status];
  }

  function goToPayment(appointmentId: string) {
    navigate(`/dashboard/pagamento/${appointmentId}`);
  }

  const firstPending = awaitingPayment[0];

  return (
    <main className="dashboard-page">
      <header className="dashboard-header">
        <div className="dashboard-brand">
          <div className="dashboard-logo">✦</div>

          <div>
            <span>PSICODE</span>
            <small>Cuidado & acolhimento</small>
          </div>
        </div>

        <button
          type="button"
          className="dashboard-logout"
          onClick={handleLogout}
        >
          Sair
        </button>
      </header>

      <section className="dashboard-main">
        <div className="dashboard-intro">
          <span className="dashboard-eyebrow">Seu espaço</span>

          <h1>Olá, {user.name || "Paciente"}.</h1>

          <p>
            Acompanhe seus atendimentos e cuide do seu bem-estar com
            tranquilidade.
          </p>
        </div>

        {firstPending && (
          <div className="pay-banner">
            <div>
              <strong>
                {awaitingPayment.length === 1
                  ? "Você tem 1 consulta aguardando pagamento."
                  : `Você tem ${awaitingPayment.length} consultas aguardando pagamento.`}
              </strong>

              {firstPending.paymentDeadline && (
                <span>
                  Conclua até{" "}
                  {formatTime(firstPending.paymentDeadline)} para
                  manter o horário reservado.
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => goToPayment(firstPending.id)}
            >
              Pagar agora
            </button>
          </div>
        )}

        <section className="dashboard-next">
          <div className="dashboard-section-title">
            <div>
              <span>Próximo atendimento</span>
              <h2>Minha consulta</h2>
            </div>

            <button
              type="button"
              onClick={() => navigate("/dashboard/agendar")}
            >
              Agendar consulta
            </button>
          </div>

          {loading ? (
            <div className="dashboard-empty">Carregando suas consultas...</div>
          ) : nextAppointment ? (
            <>
              <div className="dashboard-appointment">
                <div className="appointment-date">
                  <span>{formatDate(nextAppointment.date)}</span>

                  <strong>{formatTime(nextAppointment.date)}</strong>
                </div>

                <div className="appointment-info">
                  <strong>{nextAppointment.service.name}</strong>

                  <span>{formatModality(nextAppointment.modality)}</span>

                  <small>{formatStatus(nextAppointment.status)}</small>

                  {nextAppointment.payment && (
                    <span
                      className={`pay-badge ${nextAppointment.payment.status.toLowerCase()}`}
                    >
                      {PAYMENT_LABELS[nextAppointment.payment.status]}
                    </span>
                  )}
                </div>
              </div>

              {needsPayment(nextAppointment) && (
                <button
                  type="button"
                  className="pay-inline-button"
                  onClick={() => goToPayment(nextAppointment.id)}
                >
                  Pagar agora
                </button>
              )}
            </>
          ) : (
            <div className="dashboard-empty">
              <strong>Nenhuma consulta agendada</strong>

              <p>
                Quando você tiver um atendimento agendado, ele aparecerá aqui.
              </p>

              <button
                type="button"
                onClick={() => navigate("/dashboard/agendar")}
              >
                Agendar minha primeira consulta
              </button>
            </div>
          )}
        </section>

        <section className="dashboard-cards">
          <article className="dashboard-card">
            <span>Consultas</span>

            <strong>{appointments.length}</strong>

            <p>
              {appointments.length === 1
                ? "atendimento registrado"
                : "atendimentos registrados"}
            </p>
          </article>

          <article className="dashboard-card">
            <span>Histórico</span>

            <strong>
              {
                appointments.filter(
                  (appointment) => appointment.status === "COMPLETED",
                ).length
              }
            </strong>

            <p>atendimentos concluídos</p>
          </article>

          <article className="dashboard-card">
            <span>Perfil</span>

            <strong>Dados</strong>

            <p>Seus dados pessoais</p>

            <button
              type="button"
              onClick={() => navigate("/dashboard/perfil")}
            >
              Ver meu perfil
            </button>
          </article>
        </section>

        {!loading && history.length > 0 && (
          <section className="pay-history">
            <div className="pay-history-title">
              <span>Histórico</span>
              <h2>Minhas consultas</h2>
            </div>

            <ul>
              {history.map((appointment) => (
                <li key={appointment.id}>
                  <div className="pay-history-main">
                    <strong>
                      {formatShortDate(appointment.date)} às{" "}
                      {formatTime(appointment.date)}
                    </strong>

                    <span>
                      {appointment.service.name} ·{" "}
                      {appointment.modality === "ONLINE"
                        ? "Online"
                        : "Presencial"}
                    </span>
                  </div>

                  <div className="pay-history-status">
                    <span
                      className={`pay-badge consult-${appointment.status.toLowerCase()}`}
                    >
                      {formatStatus(appointment.status)}
                    </span>

                    {appointment.payment && (
                      <span
                        className={`pay-badge ${appointment.payment.status.toLowerCase()}`}
                      >
                        {PAYMENT_LABELS[appointment.payment.status]}
                      </span>
                    )}

                    {needsPayment(appointment) && (
                      <button
                        type="button"
                        className="pay-link-button"
                        onClick={() => goToPayment(appointment.id)}
                      >
                        Pagar
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </section>
    </main>
  );
}

export default Dashboard;