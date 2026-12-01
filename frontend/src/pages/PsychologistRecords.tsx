import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-clinical.css";

const API_URL = "http://localhost:5000/api";

type PatientRecordSummary = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  totalSessions: number;
  lastSession: string | null;
};

/*
 * Remove acentos e ignora maiusculas para a pesquisa.
 */
function normalize(text: string) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
}

function PsychologistRecords() {
  const navigate = useNavigate();

  const [patients, setPatients] = useState<
    PatientRecordSummary[]
  >([]);

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    loadPatients();
  }, []);

  async function loadPatients() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      const response = await fetch(
        `${API_URL}/clinical/patients`,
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
        throw new Error("Erro ao buscar prontuários");
      }

      setPatients(await response.json());
    } catch (error) {
      console.error(error);

      setMessage(
        "Não foi possível carregar os prontuários. Verifique se o backend foi atualizado e reiniciado.",
      );
    } finally {
      setLoading(false);
    }
  }

  const filteredPatients = useMemo(() => {
    const term = normalize(search.trim());

    if (!term) {
      return patients;
    }

    return patients.filter((patient) =>
      normalize(`${patient.name} ${patient.email}`).includes(
        term,
      ),
    );
  }, [patients, search]);

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Clínico</span>

            <h1>Prontuários</h1>

            <p>
              Histórico clínico organizado por paciente.
            </p>
          </div>

          <button
            className="clinical-action-button"
            onClick={() =>
              navigate("/psicologa/prontuarios/acessos")
            }
          >
            Registro de acessos
          </button>
        </header>

        <div className="clinical-notice">
          Conteúdo confidencial. Estes dados são visíveis
          apenas para a psicóloga autenticada, e cada acesso
          fica registrado.
        </div>

        {message && (
          <div className="psychologist-message">
            {message}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="clinical-search">
            <input
              type="search"
              placeholder="Pesquisar por nome ou e-mail"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              aria-label="Pesquisar prontuários"
            />

            <span>
              {filteredPatients.length === 1
                ? "1 paciente"
                : `${filteredPatients.length} pacientes`}
            </span>
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Carregando prontuários...
            </div>
          ) : filteredPatients.length === 0 ? (
            <div className="psychologist-empty">
              <strong>
                {patients.length === 0
                  ? "Nenhum paciente cadastrado"
                  : "Nenhum paciente encontrado"}
              </strong>

              <p>
                {patients.length === 0
                  ? "Os prontuários aparecem aqui assim que houver pacientes."
                  : "Tente pesquisar por outro nome ou e-mail."}
              </p>
            </div>
          ) : (
            <div className="psychologist-table-wrapper">
              <table className="psychologist-table">
                <thead>
                  <tr>
                    <th>Paciente</th>
                    <th>Telefone</th>
                    <th>Sessões registradas</th>
                    <th>Última sessão</th>
                    <th>Ações</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredPatients.map((patient) => (
                    <tr
                      key={patient.id}
                      className="clinical-row"
                      onClick={() =>
                        navigate(
                          `/psicologa/prontuarios/${patient.id}`,
                        )
                      }
                    >
                      <td>
                        <div className="psychologist-patient">
                          <strong>{patient.name}</strong>

                          <span>{patient.email}</span>
                        </div>
                      </td>

                      <td>{patient.phone || "—"}</td>

                      <td>{patient.totalSessions}</td>

                      <td>
                        {patient.lastSession
                          ? formatDate(patient.lastSession)
                          : "—"}
                      </td>

                      <td>
                        <button
                          className="clinical-action-button"
                          onClick={(event) => {
                            event.stopPropagation();

                            navigate(
                              `/psicologa/prontuarios/${patient.id}`,
                            );
                          }}
                        >
                          Abrir prontuário
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </section>
    </main>
  );
}

export default PsychologistRecords;