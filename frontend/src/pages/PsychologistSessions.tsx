import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import SessionRecordEditor, {
  type EditorTarget,
} from "../components/SessionRecordEditor";
import "../styles/psychologist.css";
import "../styles/psychologist-clinical.css";

const API_URL = "http://localhost:5000/api";

type Modality = "ONLINE" | "IN_PERSON";

type PendingAppointment = {
  id: string;
  date: string;
  modality: Modality;
  status: string;
  patient: {
    id: string;
    name: string;
    email: string;
  };
  service: {
    name: string;
    duration: number;
  };
};

type RegisteredSession = {
  id: string;
  appointmentId: string;
  createdAt: string;
  updatedAt: string;
  patient: {
    id: string;
    name: string;
    email: string;
  };
  appointment: {
    date: string;
    modality: Modality;
    service: {
      name: string;
      duration: number;
    };
  };
};

type Tab = "PENDING" | "REGISTERED";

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

function PsychologistSessions() {
  const navigate = useNavigate();

  const [pending, setPending] = useState<
    PendingAppointment[]
  >([]);

  const [sessions, setSessions] = useState<
    RegisteredSession[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("PENDING");
  const [message, setMessage] = useState("");

  const [editor, setEditor] =
    useState<EditorTarget | null>(null);

  useEffect(() => {
    loadSessions();
  }, []);

  async function loadSessions() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoading(true);

      const headers = {
        Authorization: `Bearer ${token}`,
      };

      const [pendingResponse, sessionsResponse] =
        await Promise.all([
          fetch(`${API_URL}/clinical/pending`, {
            headers,
          }),
          fetch(`${API_URL}/clinical/sessions`, {
            headers,
          }),
        ]);

      if (
        pendingResponse.status === 401 ||
        sessionsResponse.status === 401
      ) {
        localStorage.removeItem("psicode_token");
        localStorage.removeItem("psicode_user");
        navigate("/login");
        return;
      }

      if (!pendingResponse.ok || !sessionsResponse.ok) {
        throw new Error("Erro ao buscar sessões");
      }

      setPending(await pendingResponse.json());
      setSessions(await sessionsResponse.json());
    } catch (error) {
      console.error(error);

      setMessage(
        "Não foi possível carregar as sessões. Verifique se o backend foi atualizado e reiniciado.",
      );
    } finally {
      setLoading(false);
    }
  }

  function openPending(appointment: PendingAppointment) {
    setEditor({
      appointmentId: appointment.id,
      patientName: appointment.patient.name,
      date: appointment.date,
      serviceName: appointment.service.name,
      duration: appointment.service.duration,
      modality: appointment.modality,
    });
  }

  function openRegistered(session: RegisteredSession) {
    setEditor({
      appointmentId: session.appointmentId,
      patientName: session.patient.name,
      date: session.appointment.date,
      serviceName: session.appointment.service.name,
      duration: session.appointment.service.duration,
      modality: session.appointment.modality,
    });
  }

  function handleSaved() {
    setEditor(null);
    setMessage("Registro salvo com sucesso.");
    loadSessions();
  }

  const stats = useMemo(() => {
    const now = new Date();

    const thisMonth = sessions.filter((session) => {
      const date = new Date(session.appointment.date);

      return (
        date.getMonth() === now.getMonth() &&
        date.getFullYear() === now.getFullYear()
      );
    }).length;

    const patients = new Set(
      sessions.map((session) => session.patient.id),
    );

    return {
      thisMonth,
      patients: patients.size,
    };
  }, [sessions]);

  function renderPending() {
    if (pending.length === 0) {
      return (
        <div className="psychologist-empty">
          <strong>Nenhuma sessão aguardando registro</strong>

          <p>
            As consultas aparecem aqui assim que o horário
            de início passa.
          </p>
        </div>
      );
    }

    return (
      <div className="psychologist-table-wrapper">
        <table className="psychologist-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Paciente</th>
              <th>Tipo</th>
              <th>Serviço</th>
              <th>Ações</th>
            </tr>
          </thead>

          <tbody>
            {pending.map((appointment) => (
              <tr key={appointment.id}>
                <td>
                  <strong>
                    {formatDate(appointment.date)}
                  </strong>

                  <span>{formatTime(appointment.date)}</span>
                </td>

                <td>
                  <div className="psychologist-patient">
                    <strong>
                      {appointment.patient.name}
                    </strong>

                    <span>{appointment.patient.email}</span>
                  </div>
                </td>

                <td>
                  <span className="psychologist-badge">
                    {appointment.modality === "ONLINE"
                      ? "Online"
                      : "Presencial"}
                  </span>
                </td>

                <td>{appointment.service.name}</td>

                <td>
                  <button
                    className="clinical-action-button"
                    onClick={() => openPending(appointment)}
                  >
                    Registrar sessão
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  function renderRegistered() {
    if (sessions.length === 0) {
      return (
        <div className="psychologist-empty">
          <strong>Nenhuma sessão registrada</strong>

          <p>
            Registre uma sessão na aba "Aguardando registro".
          </p>
        </div>
      );
    }

    return (
      <div className="psychologist-table-wrapper">
        <table className="psychologist-table">
          <thead>
            <tr>
              <th>Data</th>
              <th>Paciente</th>
              <th>Tipo</th>
              <th>Serviço</th>
              <th>Última edição</th>
              <th>Ações</th>
            </tr>
          </thead>

          <tbody>
            {sessions.map((session) => (
              <tr key={session.id}>
                <td>
                  <strong>
                    {formatDate(session.appointment.date)}
                  </strong>

                  <span>
                    {formatTime(session.appointment.date)}
                  </span>
                </td>

                <td>
                  <div className="psychologist-patient">
                    <strong>{session.patient.name}</strong>

                    <span>{session.patient.email}</span>
                  </div>
                </td>

                <td>
                  <span className="psychologist-badge">
                    {session.appointment.modality ===
                    "ONLINE"
                      ? "Online"
                      : "Presencial"}
                  </span>
                </td>

                <td>{session.appointment.service.name}</td>

                <td>{formatDate(session.updatedAt)}</td>

                <td>
                  <button
                    className="clinical-action-button"
                    onClick={() => openRegistered(session)}
                  >
                    Abrir registro
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Clínico</span>

            <h1>Sessões</h1>

            <p>
              Registre o que aconteceu em cada atendimento.
            </p>
          </div>
        </header>

        <section className="psychologist-stats">
          <article>
            <span>Aguardando registro</span>

            <strong>{pending.length}</strong>

            <small>Sessões já realizadas</small>
          </article>

          <article>
            <span>Sessões registradas</span>

            <strong>{sessions.length}</strong>

            <small>No total</small>
          </article>

          <article>
            <span>Registradas no mês</span>

            <strong>{stats.thisMonth}</strong>

            <small>Atendimentos do mês atual</small>
          </article>

          <article>
            <span>Pacientes atendidos</span>

            <strong>{stats.patients}</strong>

            <small>Com ao menos uma sessão</small>
          </article>
        </section>

        {message && (
          <div className="psychologist-message">
            {message}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="psychologist-filters">
            <button
              className={tab === "PENDING" ? "active" : ""}
              onClick={() => setTab("PENDING")}
            >
              Aguardando registro ({pending.length})
            </button>

            <button
              className={tab === "REGISTERED" ? "active" : ""}
              onClick={() => setTab("REGISTERED")}
            >
              Registradas ({sessions.length})
            </button>
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Carregando sessões...
            </div>
          ) : tab === "PENDING" ? (
            renderPending()
          ) : (
            renderRegistered()
          )}
        </section>
      </section>

      {editor && (
        <SessionRecordEditor
          target={editor}
          onClose={() => setEditor(null)}
          onSaved={handleSaved}
        />
      )}
    </main>
  );
}

export default PsychologistSessions;