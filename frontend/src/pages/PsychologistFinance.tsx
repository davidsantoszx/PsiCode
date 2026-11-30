import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-finance.css";

const API_URL = "http://localhost:5000/api";

type PaymentStatus = "PENDING" | "PAID" | "CANCELLED";

type AppointmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

type PaymentRow = {
  id: string;
  amount: string;
  status: PaymentStatus;
  paidAt: string | null;
  appointment: {
    id: string;
    date: string;
    status: AppointmentStatus;
    modality: "ONLINE" | "IN_PERSON";
    service: {
      name: string;
      duration: number;
    };
    patient: {
      id: string;
      name: string;
      email: string;
    };
  };
};

type Filter = "ALL" | PaymentStatus;

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Pendente",
  PAID: "Pago",
  CANCELLED: "Cancelado",
};

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmada",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

const FILTER_LABELS: Record<Filter, string> = {
  ALL: "Todos",
  PENDING: "Pendentes",
  PAID: "Pagos",
  CANCELLED: "Cancelados",
};

function monthStart(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date: Date, amount: number) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

function isInMonth(date: string, reference: Date) {
  const value = new Date(date);

  return (
    value.getFullYear() === reference.getFullYear() &&
    value.getMonth() === reference.getMonth()
  );
}

function formatCurrency(value: string | number) {
  return Number(value).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatCurrencyShort(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  });
}

function formatDate(date: string) {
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

function PsychologistFinance() {
  const navigate = useNavigate();

  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const [actionLoading, setActionLoading] = useState<
    string | null
  >(null);

  const [month, setMonth] = useState(() =>
    monthStart(new Date()),
  );

  const [filter, setFilter] = useState<Filter>("ALL");

  useEffect(() => {
    loadPayments();
  }, []);

  function clearSessionAndGoToLogin() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");
    navigate("/login");
  }

  async function loadPayments() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      const response = await fetch(`${API_URL}/payments`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        clearSessionAndGoToLogin();
        return;
      }

      if (!response.ok) {
        throw new Error("Erro ao buscar pagamentos");
      }

      setPayments(await response.json());
    } catch (error) {
      console.error(error);

      setMessage(
        "Não foi possível carregar o financeiro. Verifique se o backend foi atualizado e reiniciado.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function confirmPayment(appointmentId: string) {
    const confirmed = window.confirm(
      "Confirmar o recebimento deste pagamento?",
    );

    if (!confirmed) {
      return;
    }

    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setActionLoading(appointmentId);
      setMessage("");

      const response = await fetch(
        `${API_URL}/payments/${appointmentId}/pay`,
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

      setPayments((current) =>
        current.map((payment) =>
          payment.appointment.id === appointmentId
            ? {
                ...payment,
                status: "PAID",
                paidAt: new Date().toISOString(),
                appointment: {
                  ...payment.appointment,
                  status:
                    payment.appointment.status === "PENDING"
                      ? "CONFIRMED"
                      : payment.appointment.status,
                },
              }
            : payment,
        ),
      );

      setMessage("Pagamento confirmado com sucesso.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Erro ao confirmar pagamento",
      );
    } finally {
      setActionLoading(null);
    }
  }

  /*
   * Pagamentos das consultas do mes selecionado.
   */
  const monthPayments = useMemo(
    () =>
      payments.filter((payment) =>
        isInMonth(payment.appointment.date, month),
      ),
    [payments, month],
  );

  const stats = useMemo(() => {
    let received = 0;
    let toReceive = 0;
    let paidCount = 0;
    let pendingCount = 0;

    for (const payment of monthPayments) {
      const amount = Number(payment.amount);

      if (payment.status === "PAID") {
        received += amount;
        paidCount += 1;
      }

      if (
        payment.status === "PENDING" &&
        payment.appointment.status !== "CANCELLED"
      ) {
        toReceive += amount;
        pendingCount += 1;
      }
    }

    return { received, toReceive, paidCount, pendingCount };
  }, [monthPayments]);

  /*
   * Consultas canceladas que ja tinham sido pagas: o valor
   * precisa ser devolvido ou tratado manualmente.
   */
  const refundCount = useMemo(
    () =>
      payments.filter(
        (payment) =>
          payment.status === "PAID" &&
          payment.appointment.status === "CANCELLED",
      ).length,
    [payments],
  );

  /*
   * Receita dos 6 meses que terminam no mes selecionado.
   */
  const series = useMemo(() => {
    const items = Array.from({ length: 6 }, (_, index) => {
      const reference = addMonths(month, index - 5);

      const total = payments
        .filter(
          (payment) =>
            payment.status === "PAID" &&
            isInMonth(payment.appointment.date, reference),
        )
        .reduce(
          (sum, payment) => sum + Number(payment.amount),
          0,
        );

      return {
        key: `${reference.getFullYear()}-${reference.getMonth()}`,
        label: new Intl.DateTimeFormat("pt-BR", {
          month: "short",
        })
          .format(reference)
          .replace(".", ""),
        total,
        current: index === 5,
      };
    });

    const max = Math.max(...items.map((item) => item.total), 0);

    return { items, max };
  }, [payments, month]);

  const visiblePayments = useMemo(
    () =>
      monthPayments
        .filter(
          (payment) =>
            filter === "ALL" || payment.status === filter,
        )
        .sort(
          (a, b) =>
            new Date(b.appointment.date).getTime() -
            new Date(a.appointment.date).getTime(),
        ),
    [monthPayments, filter],
  );

  const monthTitle = useMemo(() => {
    const text = new Intl.DateTimeFormat("pt-BR", {
      month: "long",
      year: "numeric",
    }).format(month);

    return text.charAt(0).toUpperCase() + text.slice(1);
  }, [month]);

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Financeiro</span>

            <h1>Financeiro</h1>

            <p>
              Acompanhe recebimentos e pagamentos pendentes.
            </p>
          </div>
        </header>

        <div className="finance-month-nav">
          <button
            onClick={() => setMonth(addMonths(month, -1))}
            aria-label="Mês anterior"
          >
            ‹
          </button>

          <strong>{monthTitle}</strong>

          <button
            onClick={() => setMonth(addMonths(month, 1))}
            aria-label="Próximo mês"
          >
            ›
          </button>

          <button
            className="finance-month-today"
            onClick={() => setMonth(monthStart(new Date()))}
          >
            Mês atual
          </button>
        </div>

        <section className="psychologist-stats">
          <article>
            <span>Recebido no mês</span>

            <strong>{formatCurrency(stats.received)}</strong>

            <small>
              {stats.paidCount === 1
                ? "1 pagamento confirmado"
                : `${stats.paidCount} pagamentos confirmados`}
            </small>
          </article>

          <article>
            <span>A receber</span>

            <strong>{formatCurrency(stats.toReceive)}</strong>

            <small>Consultas ativas sem pagamento</small>
          </article>

          <article>
            <span>Pagamentos pendentes</span>

            <strong>{stats.pendingCount}</strong>

            <small>No mês selecionado</small>
          </article>

          <article>
            <span>Consultas no mês</span>

            <strong>{monthPayments.length}</strong>

            <small>Com registro de pagamento</small>
          </article>
        </section>

        {refundCount > 0 && (
          <div className="finance-alert">
            {refundCount === 1
              ? "1 consulta cancelada já havia sido paga e o valor precisa ser devolvido ou tratado com o paciente."
              : `${refundCount} consultas canceladas já haviam sido pagas e os valores precisam ser devolvidos ou tratados com os pacientes.`}{" "}
            Elas aparecem marcadas como "Reembolso a tratar".
          </div>
        )}

        {message && (
          <div className="psychologist-message">
            {message}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Receita</span>

              <h2>Últimos 6 meses</h2>
            </div>
          </div>

          <div className="finance-bars">
            {series.items.map((item) => (
              <div
                key={item.key}
                className={`finance-bar ${
                  item.current ? "current" : ""
                }`}
              >
                <span className="finance-bar-value">
                  {formatCurrencyShort(item.total)}
                </span>

                <div className="finance-bar-track">
                  <div
                    className="finance-bar-fill"
                    style={{
                      height: `${
                        series.max > 0
                          ? (item.total / series.max) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>

                <span className="finance-bar-label">
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Movimentação</span>

              <h2>Pagamentos</h2>
            </div>
          </div>

          <div className="psychologist-filters">
            {(
              ["ALL", "PENDING", "PAID", "CANCELLED"] as Filter[]
            ).map((option) => (
              <button
                key={option}
                className={filter === option ? "active" : ""}
                onClick={() => setFilter(option)}
              >
                {FILTER_LABELS[option]}
              </button>
            ))}
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Carregando pagamentos...
            </div>
          ) : visiblePayments.length === 0 ? (
            <div className="psychologist-empty">
              <strong>Nenhum pagamento encontrado</strong>

              <p>
                Não há pagamentos para este mês e filtro.
              </p>
            </div>
          ) : (
            <div className="psychologist-table-wrapper">
              <table className="psychologist-table">
                <thead>
                  <tr>
                    <th>Consulta</th>
                    <th>Paciente</th>
                    <th>Serviço</th>
                    <th>Valor</th>
                    <th>Pagamento</th>
                    <th>Status da consulta</th>
                    <th>Ações</th>
                  </tr>
                </thead>

                <tbody>
                  {visiblePayments.map((payment) => {
                    const refund =
                      payment.status === "PAID" &&
                      payment.appointment.status ===
                        "CANCELLED";

                    const canConfirm =
                      payment.status === "PENDING" &&
                      payment.appointment.status !==
                        "CANCELLED";

                    return (
                      <tr key={payment.id}>
                        <td>
                          <strong>
                            {formatDate(
                              payment.appointment.date,
                            )}
                          </strong>

                          <span>
                            {formatTime(
                              payment.appointment.date,
                            )}
                          </span>
                        </td>

                        <td>
                          <div className="psychologist-patient">
                            <strong>
                              {payment.appointment.patient.name}
                            </strong>

                            <span>
                              {payment.appointment.patient.email}
                            </span>
                          </div>
                        </td>

                        <td>
                          {payment.appointment.service.name}
                        </td>

                        <td>{formatCurrency(payment.amount)}</td>

                        <td>
                          <span
                            className={`psychologist-status ${payment.status.toLowerCase()}`}
                          >
                            {PAYMENT_LABELS[payment.status]}
                          </span>

                          {payment.paidAt && (
                            <small className="finance-muted">
                              em {formatDate(payment.paidAt)}
                            </small>
                          )}

                          {refund && (
                            <small className="finance-refund">
                              Reembolso a tratar
                            </small>
                          )}
                        </td>

                        <td>
                          <span
                            className={`psychologist-status ${payment.appointment.status.toLowerCase()}`}
                          >
                            {
                              STATUS_LABELS[
                                payment.appointment.status
                              ]
                            }
                          </span>
                        </td>

                        <td>
                          {canConfirm && (
                            <button
                              className="finance-confirm-button"
                              disabled={
                                actionLoading ===
                                payment.appointment.id
                              }
                              onClick={() =>
                                confirmPayment(
                                  payment.appointment.id,
                                )
                              }
                            >
                              {actionLoading ===
                              payment.appointment.id
                                ? "Confirmando..."
                                : "Confirmar pagamento"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

export default PsychologistFinance;