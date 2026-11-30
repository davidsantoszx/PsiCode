import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-patients.css";

const API_URL = "http://localhost:5000/api";

type AppointmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

type PaymentStatus = "PENDING" | "PAID" | "CANCELLED";

type PatientAppointment = {
  id: string;
  date: string;
  modality: "ONLINE" | "IN_PERSON";
  status: AppointmentStatus;
  service: {
    name: string;
    price: string;
    duration: number;
  };
  payment: {
    status: PaymentStatus;
    amount: string;
  } | null;
};

type PatientProfile = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  birthDate: string | null;
  createdAt: string;
  appointments: PatientAppointment[];
};

const STATUS_LABELS: Record<AppointmentStatus, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmada",
  COMPLETED: "Concluída",
  CANCELLED: "Cancelada",
};

const PAYMENT_LABELS: Record<PaymentStatus, string> = {
  PENDING: "Pendente",
  PAID: "Pago",
  CANCELLED: "Cancelado",
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}

function formatDayMonth(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(date));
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

/*
 * O birthDate e salvo como meia-noite UTC. Formatar no fuso
 * local mostraria o dia anterior no Brasil (UTC-3).
 */
function formatBirthDate(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(date));
}

function calculateAge(birthDate: string) {
  const birth = new Date(birthDate);
  const now = new Date();

  let age = now.getFullYear() - birth.getUTCFullYear();

  const monthDifference =
    now.getMonth() - birth.getUTCMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 &&
      now.getDate() < birth.getUTCDate())
  ) {
    age -= 1;
  }

  return age;
}

function PsychologistPatientProfile() {
  const navigate = useNavigate();
  const { id } = useParams();

  const [patient, setPatient] =
    useState<PatientProfile | null>(null);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [actionLoading, setActionLoading] = useState<
    string | null
  >(null);

  const [message, setMessage] = useState("");

  useEffect(() => {
    loadPatient();
  }, [id]);

  function clearSessionAndGoToLogin() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");
    navigate("/login");
  }

  async function loadPatient() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoading(true);
      setNotFound(false);
      setMessage("");

      const response = await fetch(
        `${API_URL}/patients/${id}`,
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

      if (response.status === 404) {
        setNotFound(true);
        return;
      }

      if (!response.ok) {
        throw new Error("Erro ao buscar paciente");
      }

      setPatient(await response.json());
    } catch (error) {
      console.error(error);

      setMessage(
        "Não foi possível carregar o paciente. Verifique se o backend foi atualizado e reiniciado.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function cancelAppointment(appointmentId: string) {
    const confirmed = window.confirm(
      "Tem certeza que deseja cancelar este atendimento?",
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
        `${API_URL}/appointments/${appointmentId}/cancel`,
        {
          method: "PATCH",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "Erro ao cancelar atendimento",
        );
      }

      setPatient((current) =>
        current
          ? {
              ...current,
              appointments: current.appointments.map(
                (appointment) =>
                  appointment.id === appointmentId
                    ? {
                        ...appointment,
                        status: "CANCELLED",
                      }
                    : appointment,
              ),
            }
          : current,
      );

      setMessage("Atendimento cancelado com sucesso.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Erro ao cancelar atendimento",
      );
    } finally {
      setActionLoading(null);
    }
  }

  const summary = useMemo(() => {
    const appointments = patient?.appointments ?? [];
    const now = new Date();

    const active = appointments.filter(
      (appointment) => appointment.status !== "CANCELLED",
    );

    const next = active
      .filter(
        (appointment) => new Date(appointment.date) > now,
      )
      .sort(
        (a, b) =>
          new Date(a.date).getTime() -
          new Date(b.date).getTime(),
      )[0];

    return {
      total: active.length,
      completed: appointments.filter(
        (appointment) =>
          appointment.status === "COMPLETED",
      ).length,
      cancelled: appointments.filter(
        (appointment) =>
          appointment.status === "CANCELLED",
      ).length,
      next: next ?? null,
    };
  }, [patient]);

  function renderContent() {
    if (loading) {
      return (
        <section className="psychologist-panel">
          <div className="psychologist-empty">
            Carregando paciente...
          </div>
        </section>
      );
    }

    if (notFound) {
      return (
        <section className="psychologist-panel">
          <div className="psychologist-empty">
            <strong>Paciente não encontrado</strong>

            <p>
              Este cadastro não existe ou foi removido.
            </p>
          </div>
        </section>
      );
    }

    if (!patient) {
      return null;
    }

    return (
      <>
        <section className="psychologist-stats">
          <article>
            <span>Consultas</span>

            <strong>{summary.total}</strong>

            <small>Sem contar canceladas</small>
          </article>

          <article>
            <span>Concluídas</span>

            <strong>{summary.completed}</strong>

            <small>Sessões finalizadas</small>
          </article>

          <article>
            <span>Canceladas</span>

            <strong>{summary.cancelled}</strong>

            <small>No histórico</small>
          </article>

          <article>
            <span>Próxima consulta</span>

            <strong>
              {summary.next
                ? formatDayMonth(summary.next.date)
                : "—"}
            </strong>

            <small>
              {summary.next
                ? `às ${formatTime(summary.next.date)}`
                : "Nenhuma agendada"}
            </small>
          </article>
        </section>

        {message && (
          <div className="psychologist-message">
            {message}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Cadastro</span>

              <h2>Dados do paciente</h2>
            </div>
          </div>

          <div className="patient-info">
            <div className="patient-field">
              <span>E-mail</span>
              <strong>{patient.email}</strong>
            </div>

            <div className="patient-field">
              <span>Telefone</span>
              <strong>{patient.phone || "—"}</strong>
            </div>

            <div className="patient-field">
              <span>Nascimento</span>

              <strong>
                {patient.birthDate
                  ? `${formatBirthDate(patient.birthDate)} (${calculateAge(
                      patient.birthDate,
                    )} anos)`
                  : "—"}
              </strong>
            </div>

            <div className="patient-field">
              <span>Cadastrado em</span>

              <strong>{formatDate(patient.createdAt)}</strong>
            </div>
          </div>
        </section>

        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Histórico</span>

              <h2>Consultas</h2>
            </div>
          </div>

          {patient.appointments.length === 0 ? (
            <div className="psychologist-empty">
              <strong>Nenhuma consulta</strong>

              <p>
                Este paciente ainda não agendou
                atendimentos.
              </p>
            </div>
          ) : (
            <div className="psychologist-table-wrapper">
              <table className="psychologist-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Serviço</th>
                    <th>Tipo</th>
                    <th>Status</th>
                    <th>Pagamento</th>
                    <th>Ações</th>
                  </tr>
                </thead>

                <tbody>
                  {patient.appointments.map(
                    (appointment) => {
                      const canCancel =
                        appointment.status !==
                          "CANCELLED" &&
                        appointment.status !== "COMPLETED";

                      return (
                        <tr key={appointment.id}>
                          <td>
                            <strong>
                              {formatDate(
                                appointment.date,
                              )}
                            </strong>

                            <span>
                              {formatTime(
                                appointment.date,
                              )}
                            </span>
                          </td>

                          <td>
                            {appointment.service.name}
                          </td>

                          <td>
                            <span className="psychologist-badge">
                              {appointment.modality ===
                              "ONLINE"
                                ? "Online"
                                : "Presencial"}
                            </span>
                          </td>

                          <td>
                            <span
                              className={`psychologist-status ${appointment.status.toLowerCase()}`}
                            >
                              {
                                STATUS_LABELS[
                                  appointment.status
                                ]
                              }
                            </span>
                          </td>

                          <td>
                            {appointment.payment ? (
                              <>
                                <span
                                  className={`psychologist-status ${appointment.payment.status.toLowerCase()}`}
                                >
                                  {
                                    PAYMENT_LABELS[
                                      appointment.payment
                                        .status
                                    ]
                                  }
                                </span>{" "}
                                <span className="patients-muted">
                                  {formatCurrency(
                                    appointment.payment
                                      .amount,
                                  )}
                                </span>
                              </>
                            ) : (
                              "—"
                            )}
                          </td>

                          <td>
                            {canCancel && (
                              <button
                                className="psychologist-cancel-button"
                                disabled={
                                  actionLoading ===
                                  appointment.id
                                }
                                onClick={() =>
                                  cancelAppointment(
                                    appointment.id,
                                  )
                                }
                              >
                                {actionLoading ===
                                appointment.id
                                  ? "Cancelando..."
                                  : "Cancelar"}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </>
    );
  }

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Paciente</span>

            <h1>{patient?.name ?? "Perfil"}</h1>

            <p>
              Dados cadastrais e histórico de consultas.
            </p>
          </div>

          <button
            className="patients-link-button"
            onClick={() => navigate("/psicologa/pacientes")}
          >
            ‹ Voltar para pacientes
          </button>
        </header>

        {renderContent()}
      </section>
    </main>
  );
}

export default PsychologistPatientProfile;