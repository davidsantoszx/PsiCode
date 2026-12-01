import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-clinical.css";

const API_URL = "http://localhost:5000/api";

type AuditAction =
  | "SESSION_RECORD_VIEW"
  | "SESSION_RECORD_CREATE"
  | "SESSION_RECORD_UPDATE"
  | "SESSION_RECORD_HISTORY_VIEW"
  | "PATIENT_RECORD_VIEW"
  | "ACCESS_DENIED";

type AuditItem = {
  id: string;
  action: AuditAction;
  createdAt: string;
  userName: string;
  patientId: string | null;
  patientName: string | null;
};

type AuditPage = {
  items: AuditItem[];
  total: number;
  page: number;
  pageSize: number;
};

const ACTION_LABELS: Record<AuditAction, string> = {
  SESSION_RECORD_VIEW: "Abriu o registro de uma sessão",
  SESSION_RECORD_CREATE: "Criou o registro de uma sessão",
  SESSION_RECORD_UPDATE: "Editou o registro de uma sessão",
  SESSION_RECORD_HISTORY_VIEW:
    "Consultou o histórico de versões",
  PATIENT_RECORD_VIEW: "Abriu o prontuário do paciente",
  ACCESS_DENIED: "Tentativa de acesso negada",
};

function formatDateTime(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(date));
}

function PsychologistAudit() {
  const navigate = useNavigate();

  const [page, setPage] = useState(1);
  const [data, setData] = useState<AuditPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadPage() {
      const token = localStorage.getItem("psicode_token");

      if (!token) {
        navigate("/login");
        return;
      }

      try {
        setLoading(true);
        setMessage("");

        const response = await fetch(
          `${API_URL}/clinical/audit?page=${page}`,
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
          throw new Error("Erro ao buscar registro de acessos");
        }

        const body: AuditPage = await response.json();

        if (!cancelled) {
          setData(body);
        }
      } catch (error) {
        console.error(error);

        if (!cancelled) {
          setMessage(
            "Não foi possível carregar o registro de acessos. Verifique se o backend foi atualizado e reiniciado.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadPage();

    return () => {
      cancelled = true;
    };
  }, [page, navigate]);

  const totalPages = data
    ? Math.max(1, Math.ceil(data.total / data.pageSize))
    : 1;

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Clínico</span>

            <h1>Registro de acessos</h1>

            <p>
              Quem abriu ou alterou conteúdo clínico, e quando.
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

        <div className="clinical-notice">
          Este registro não guarda o texto dos prontuários, só
          a ação, a pessoa e o horário. Ele não pode ser
          alterado pelo sistema.
        </div>

        {message && (
          <div className="psychologist-message">
            {message}
          </div>
        )}

        <section className="psychologist-panel">
          {loading ? (
            <div className="psychologist-empty">
              Carregando registro de acessos...
            </div>
          ) : !data || data.items.length === 0 ? (
            <div className="psychologist-empty">
              <strong>Nenhum acesso registrado</strong>

              <p>
                Os acessos aos prontuários passam a aparecer
                aqui.
              </p>
            </div>
          ) : (
            <>
              <div className="psychologist-table-wrapper">
                <table className="psychologist-table">
                  <thead>
                    <tr>
                      <th>Data e hora</th>
                      <th>Ação</th>
                      <th>Usuário</th>
                      <th>Paciente</th>
                    </tr>
                  </thead>

                  <tbody>
                    {data.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          {formatDateTime(item.createdAt)}
                        </td>

                        <td>
                          <span
                            className={`audit-action ${
                              item.action === "ACCESS_DENIED"
                                ? "denied"
                                : ""
                            }`}
                          >
                            {ACTION_LABELS[item.action]}
                          </span>
                        </td>

                        <td>{item.userName}</td>

                        <td>
                          {item.patientId ? (
                            <button
                              className="audit-patient-link"
                              onClick={() =>
                                navigate(
                                  `/psicologa/prontuarios/${item.patientId}`,
                                )
                              }
                            >
                              {item.patientName ??
                                "Paciente removido"}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="audit-pager">
                <button
                  className="clinical-action-button"
                  disabled={page <= 1}
                  onClick={() => setPage(page - 1)}
                >
                  ‹ Anteriores
                </button>

                <span>
                  Página {page} de {totalPages} · {data.total}{" "}
                  {data.total === 1 ? "registro" : "registros"}
                </span>

                <button
                  className="clinical-action-button"
                  disabled={page >= totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Próximos ›
                </button>
              </div>
            </>
          )}
        </section>
      </section>
    </main>
  );
}

export default PsychologistAudit;