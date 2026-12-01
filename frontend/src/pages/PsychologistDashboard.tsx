import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";

const API_URL = "http://localhost:5000/api";

type AppointmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

type Appointment = {
  id: string;
  date: string;
  modality: "ONLINE" | "IN_PERSON";
  status: AppointmentStatus;
  service: {
    name: string;
    price: string;
  };
  patient: {
    id?: string;
    name: string;
    email?: string;
    phone?: string;
  };
};

type Filter =
  | "ALL"
  | "TODAY"
  | "UPCOMING"
  | "COMPLETED"
  | "CANCELLED";

function PsychologistDashboard() {
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<
    Appointment[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] =
    useState<string | null>(null);

  const [filter, setFilter] =
    useState<Filter>("ALL");

  const [message, setMessage] = useState("");

  useEffect(() => {
    loadAppointments();
  }, []);

  async function loadAppointments() {
    const token =
      localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoading(true);

      const response = await fetch(
        `${API_URL}/appointments/psychologist`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (response.status === 401) {
        localStorage.removeItem("psicode_token");
        localStorage.removeItem("psicode_user");
        navigate("/login");
        return;
      }

      if (!response.ok) {
        throw new Error(
          "Erro ao buscar atendimentos",
        );
      }

      const data = await response.json();

      setAppointments(data);
    } catch (error) {
      console.error(error);

      setMessage(
        "Não foi possível carregar os atendimentos.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function cancelAppointment(
    appointmentId: string,
  ) {
    const confirmed = window.confirm(
      "Tem certeza que deseja cancelar este atendimento?",
    );

    if (!confirmed) {
      return;
    }

    const token =
      localStorage.getItem("psicode_token");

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
          data.message ||
            "Erro ao cancelar atendimento",
        );
      }

      setAppointments((current) =>
        current.map((appointment) =>
          appointment.id === appointmentId
            ? {
                ...appointment,
                status: "CANCELLED",
              }
            : appointment,
        ),
      );

      setMessage(
        "Atendimento cancelado com sucesso.",
      );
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

  function isSameDay(date: string) {
    const appointmentDate = new Date(date);
    const currentDate = new Date();

    return (
      appointmentDate.toDateString() ===
      currentDate.toDateString()
    );
  }

  function isUpcoming(appointment: Appointment) {
    return (
      new Date(appointment.date) >
        new Date() &&
      appointment.status !== "CANCELLED"
    );
  }

  function formatTime(date: string) {
    return new Intl.DateTimeFormat("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(date));
  }

  function formatDate(date: string) {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
    }).format(new Date(date));
  }

  function formatStatus(
    status: AppointmentStatus,
  ) {
    const labels: Record<
      AppointmentStatus,
      string
    > = {
      PENDING: "Aguardando pagamento",
      CONFIRMED: "Confirmada",
      COMPLETED: "Concluída",
      CANCELLED: "Cancelada",
    };

    return labels[status];
  }

  function getStatusClass(
    status: AppointmentStatus,
  ) {
    return `psychologist-status ${status.toLowerCase()}`;
  }

  const today = appointments.filter(
    (appointment) =>
      isSameDay(appointment.date) &&
      appointment.status !== "CANCELLED",
  );

  const confirmed = appointments.filter(
    (appointment) =>
      appointment.status === "CONFIRMED",
  );

  const pending = appointments.filter(
    (appointment) =>
      appointment.status === "PENDING",
  );

  const patients = new Set(
    appointments.map(
      (appointment) => appointment.patient.id,
    ),
  );

  const filteredAppointments = useMemo(() => {
    let result = [...appointments];

    if (filter === "TODAY") {
      result = result.filter((appointment) =>
        isSameDay(appointment.date),
      );
    }

    if (filter === "UPCOMING") {
      result = result.filter(isUpcoming);
    }

    if (filter === "COMPLETED") {
      result = result.filter(
        (appointment) =>
          appointment.status === "COMPLETED",
      );
    }

    if (filter === "CANCELLED") {
      result = result.filter(
        (appointment) =>
          appointment.status === "CANCELLED",
      );
    }

    return result.sort(
      (a, b) =>
        new Date(a.date).getTime() -
        new Date(b.date).getTime(),
    );
  }, [appointments, filter]);

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Visão geral</span>

            <h1>Dashboard</h1>

            <p>
              Acompanhe os principais dados do
              seu consultório.
            </p>
          </div>

          <button
            className="psychologist-primary-button"
            onClick={() =>
              setFilter("UPCOMING")
            }
          >
            Ver próximos atendimentos
          </button>
        </header>

        <section className="psychologist-stats">
          <article>
            <span>Atendimentos hoje</span>

            <strong>{today.length}</strong>

            <small>
              {today.length === 1
                ? "1 sessão agendada"
                : `${today.length} sessões agendadas`}
            </small>
          </article>

          <article>
            <span>Consultas confirmadas</span>

            <strong>{confirmed.length}</strong>

            <small>
              Agendamentos confirmados
            </small>
          </article>

          <article>
            <span>Aguardando pagamento</span>

            <strong>{pending.length}</strong>

            <small>
              Reservas sem pagamento
            </small>
          </article>

          <article>
            <span>Pacientes</span>

            <strong>
              {patients.size}
            </strong>

            <small>
              Pacientes cadastrados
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
              <span>Agenda</span>

              <h2>
                Atendimentos
              </h2>
            </div>
          </div>

          <div className="psychologist-filters">
            <button
              className={
                filter === "ALL"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setFilter("ALL")
              }
            >
              Todos
            </button>

            <button
              className={
                filter === "TODAY"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setFilter("TODAY")
              }
            >
              Hoje
            </button>

            <button
              className={
                filter === "UPCOMING"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setFilter("UPCOMING")
              }
            >
              Próximos
            </button>

            <button
              className={
                filter === "COMPLETED"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setFilter("COMPLETED")
              }
            >
              Concluídos
            </button>

            <button
              className={
                filter === "CANCELLED"
                  ? "active"
                  : ""
              }
              onClick={() =>
                setFilter("CANCELLED")
              }
            >
              Cancelados
            </button>
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Carregando atendimentos...
            </div>
          ) : filteredAppointments.length ===
            0 ? (
            <div className="psychologist-empty">
              <strong>
                Nenhum atendimento encontrado
              </strong>

              <p>
                Não existem consultas para
                este filtro.
              </p>
            </div>
          ) : (
            <div className="psychologist-table-wrapper">
              <table className="psychologist-table">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Paciente</th>
                    <th>Tipo</th>
                    <th>Serviço</th>
                    <th>Status</th>
                    <th>Ações</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredAppointments.map(
                    (appointment) => (
                      <tr
                        key={appointment.id}
                      >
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
                          <div className="psychologist-patient">
                            <strong>
                              {
                                appointment
                                  .patient
                                  .name
                              }
                            </strong>

                            {appointment
                              .patient
                              .email && (
                              <span>
                                {
                                  appointment
                                    .patient
                                    .email
                                }
                              </span>
                            )}
                          </div>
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
                          {
                            appointment
                              .service.name
                          }
                        </td>

                        <td>
                          <span
                            className={getStatusClass(
                              appointment.status,
                            )}
                          >
                            {formatStatus(
                              appointment.status,
                            )}
                          </span>
                        </td>

                        <td>
                          {appointment.status !==
                            "CANCELLED" &&
                            appointment.status !==
                              "COMPLETED" && (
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
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

export default PsychologistDashboard;