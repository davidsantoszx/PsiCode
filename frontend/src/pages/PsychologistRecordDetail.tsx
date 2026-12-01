import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import SessionRecordEditor, {
  type EditorTarget,
} from "../components/SessionRecordEditor";
import "../styles/psychologist.css";
import "../styles/psychologist-clinical.css";

const API_URL = "http://localhost:5000/api";

type SessionEntry = {
  id: string;
  complaint: string | null;
  summary: string;
  evolution: string | null;
  plan: string | null;
  createdAt: string;
  updatedAt: string;
  _count: {
    versions: number;
  };
  appointment: {
    id: string;
    date: string;
    modality: "ONLINE" | "IN_PERSON";
    service: {
      name: string;
      duration: number;
    };
  };
};

type PatientRecord = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  birthDate: string | null;
  records: SessionEntry[];
};

type RecordVersion = {
  version: number;
  complaint: string | null;
  summary: string;
  evolution: string | null;
  plan: string | null;
  createdAt: string;
  author: {
    name: string;
  } | null;
};

function formatDate(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}

function formatDateTime(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatLongDate(date: string) {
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

function PsychologistRecordDetail() {
  const navigate = useNavigate();
  const { id } = useParams();

  const [patient, setPatient] =
    useState<PatientRecord | null>(null);

  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [message, setMessage] = useState("");

  const [editor, setEditor] =
    useState<EditorTarget | null>(null);

  /*
   * Historico de versoes: um registro aberto por vez.
   */
  const [historyFor, setHistoryFor] = useState<string | null>(
    null,
  );

  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState("");

  const [historyData, setHistoryData] = useState<
    RecordVersion[]
  >([]);

  useEffect(() => {
    loadRecord();
  }, [id]);

  function clearSessionAndGoToLogin() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");
    navigate("/login");
  }

  async function loadRecord() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoading(true);
      setNotFound(false);

      const response = await fetch(
        `${API_URL}/clinical/patients/${id}`,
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
        throw new Error("Erro ao buscar prontuário");
      }

      setPatient(await response.json());
    } catch (error) {
      console.error(error);

      setMessage(
        "Não foi possível carregar o prontuário. Verifique se o backend foi atualizado e reiniciado.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function toggleHistory(appointmentId: string) {
    if (historyFor === appointmentId) {
      setHistoryFor(null);
      return;
    }

    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setHistoryFor(appointmentId);
      setHistoryLoading(true);
      setHistoryError("");
      setHistoryData([]);

      const response = await fetch(
        `${API_URL}/clinical/sessions/${appointmentId}/history`,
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
        throw new Error("Erro ao buscar histórico");
      }

      setHistoryData(await response.json());
    } catch (error) {
      console.error(error);

      setHistoryError(
        "Não foi possível carregar o histórico de versões.",
      );
    } finally {
      setHistoryLoading(false);
    }
  }

  function openEditor(entry: SessionEntry) {
    if (!patient) {
      return;
    }

    setEditor({
      appointmentId: entry.appointment.id,
      patientName: patient.name,
      date: entry.appointment.date,
      serviceName: entry.appointment.service.name,
      duration: entry.appointment.service.duration,
      modality: entry.appointment.modality,
    });
  }

  function handleSaved() {
    setEditor(null);
    setHistoryFor(null);
    setMessage("Registro salvo com sucesso.");
    loadRecord();
  }

  const summary = useMemo(() => {
    const records = patient?.records ?? [];

    if (records.length === 0) {
      return {
        total: 0,
        first: null as string | null,
        last: null as string | null,
      };
    }

    /*
     * A API devolve da mais recente para a mais antiga.
     */
    return {
      total: records.length,
      first: records[records.length - 1].appointment.date,
      last: records[0].appointment.date,
    };
  }, [patient]);

  function renderHistory(entry: SessionEntry) {
    if (entry._count.versions <= 1) {
      return null;
    }

    const open = historyFor === entry.appointment.id;

    return (
      <div className="clinical-history">
        <button
          className="clinical-action-button"
          onClick={() => toggleHistory(entry.appointment.id)}
        >
          {open
            ? "Ocultar histórico"
            : `Histórico de versões (${entry._count.versions})`}
        </button>

        {open &&
          (historyLoading ? (
            <p className="clinical-history-note">
              Carregando histórico...
            </p>
          ) : historyError ? (
            <p className="clinical-history-note error">
              {historyError}
            </p>
          ) : (
            <ul className="clinical-versions">
              {historyData.map((version, index) => (
                <li
                  key={version.version}
                  className="clinical-version"
                >
                  <div className="clinical-version-head">
                    <strong>
                      Versão {version.version}
                      {index === 0 && (
                        <span className="clinical-version-current">
                          atual
                        </span>
                      )}
                    </strong>

                    <span>
                      {formatDateTime(version.createdAt)}
                      {version.author
                        ? ` · ${version.author.name}`
                        : " · autoria não registrada"}
                    </span>
                  </div>

                  {version.complaint && (
                    <div className="clinical-record-section">
                      <span>Queixa / demanda principal</span>

                      <p>{version.complaint}</p>
                    </div>
                  )}

                  <div className="clinical-record-section">
                    <span>Registro da sessão</span>

                    <p>{version.summary}</p>
                  </div>

                  {version.evolution && (
                    <div className="clinical-record-section">
                      <span>Evolução</span>

                      <p>{version.evolution}</p>
                    </div>
                  )}

                  {version.plan && (
                    <div className="clinical-record-section">
                      <span>Plano e próximos passos</span>

                      <p>{version.plan}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </div>
    );
  }

  function renderContent() {
    if (loading) {
      return (
        <section className="psychologist-panel">
          <div className="psychologist-empty">
            Carregando prontuário...
          </div>
        </section>
      );
    }

    if (notFound) {
      return (
        <section className="psychologist-panel">
          <div className="psychologist-empty">
            <strong>Prontuário não encontrado</strong>

            <p>Este paciente não existe ou foi removido.</p>
          </div>
        </section>
      );
    }

    if (!patient) {
      return null;
    }

    return (
      <>
        <div className="clinical-notice">
          Conteúdo confidencial. Estes dados são visíveis
          apenas para a psicóloga autenticada, e cada acesso
          fica registrado.
        </div>

        <section className="psychologist-stats clinical-stats-3">
          <article>
            <span>Sessões registradas</span>

            <strong>{summary.total}</strong>

            <small>No prontuário</small>
          </article>

          <article>
            <span>Primeira sessão</span>

            <strong>
              {summary.first ? formatDate(summary.first) : "—"}
            </strong>

            <small>Início do acompanhamento</small>
          </article>

          <article>
            <span>Última sessão</span>

            <strong>
              {summary.last ? formatDate(summary.last) : "—"}
            </strong>

            <small>Registro mais recente</small>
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
              <span>Histórico de evolução</span>

              <h2>Sessões</h2>
            </div>
          </div>

          {patient.records.length === 0 ? (
            <div className="psychologist-empty">
              <strong>Nenhuma sessão registrada</strong>

              <p>
                Depois de um atendimento, registre a sessão
                em Sessões para ela aparecer aqui.
              </p>

              <button
                className="clinical-action-button"
                onClick={() =>
                  navigate("/psicologa/sessoes")
                }
              >
                Ir para Sessões
              </button>
            </div>
          ) : (
            <div className="clinical-timeline">
              {patient.records.map((entry) => (
                <article
                  key={entry.id}
                  className="clinical-record"
                >
                  <header className="clinical-record-header">
                    <div>
                      <strong>
                        {formatLongDate(
                          entry.appointment.date,
                        )}
                      </strong>

                      <span>
                        {formatTime(entry.appointment.date)}{" "}
                        · {entry.appointment.service.name} ·{" "}
                        {entry.appointment.modality ===
                        "ONLINE"
                          ? "Online"
                          : "Presencial"}
                      </span>
                    </div>

                    <button
                      className="clinical-action-button"
                      onClick={() => openEditor(entry)}
                    >
                      Editar
                    </button>
                  </header>

                  {entry.complaint && (
                    <div className="clinical-record-section">
                      <span>Queixa / demanda principal</span>

                      <p>{entry.complaint}</p>
                    </div>
                  )}

                  <div className="clinical-record-section">
                    <span>Registro da sessão</span>

                    <p>{entry.summary}</p>
                  </div>

                  {entry.evolution && (
                    <div className="clinical-record-section">
                      <span>Evolução</span>

                      <p>{entry.evolution}</p>
                    </div>
                  )}

                  {entry.plan && (
                    <div className="clinical-record-section">
                      <span>Plano e próximos passos</span>

                      <p>{entry.plan}</p>
                    </div>
                  )}

                  {entry.updatedAt !== entry.createdAt && (
                    <small className="clinical-record-edited">
                      Editado em {formatDate(entry.updatedAt)}{" "}
                      às {formatTime(entry.updatedAt)}
                    </small>
                  )}

                  {renderHistory(entry)}
                </article>
              ))}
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
            <span>Prontuário</span>

            <h1>{patient?.name ?? "Prontuário"}</h1>

            <p>
              {patient
                ? [patient.email, patient.phone]
                    .filter(Boolean)
                    .join(" · ")
                : "Histórico clínico do paciente."}
            </p>
          </div>

          <button
            className="clinical-action-button"
            onClick={() =>
              navigate("/psicologa/prontuarios")
            }
          >
            ‹ Voltar para prontuários
          </button>
        </header>

        {renderContent()}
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

export default PsychologistRecordDetail;