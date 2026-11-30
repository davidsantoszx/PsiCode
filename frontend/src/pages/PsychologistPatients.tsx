import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-patients.css";

const API_URL = "http://localhost:5000/api";

type PatientSummary = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  birthDate: string | null;
  createdAt: string;
  totalAppointments: number;
  nextAppointment: string | null;
  lastAppointment: string | null;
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

function formatTime(date: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

/*
 * O birthDate e salvo como meia-noite UTC, entao a idade
 * e calculada com os componentes UTC da data.
 */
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

function PsychologistPatients() {
  const navigate = useNavigate();

  const [patients, setPatients] = useState<
    PatientSummary[]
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

      const response = await fetch(`${API_URL}/patients`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      if (response.status === 401) {
        localStorage.removeItem("psicode_token");
        localStorage.removeItem("psicode_user");
        navigate("/login");
        return;
      }

      if (!response.ok) {
        throw new Error("Erro ao buscar pacientes");
      }

      setPatients(await response.json());
    } catch (error) {
      console.error(error);

      setMessage(
        "Não foi possível carregar os pacientes. Verifique se o backend foi atualizado e reiniciado.",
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
            <span>Cadastro</span>

            <h1>Pacientes</h1>

            <p>
              Consulte os dados e o histórico de cada
              paciente.
            </p>
          </div>
        </header>

        {message && (
          <div className="psychologist-message">
            {message}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="patients-search">
            <input
              type="search"
              placeholder="Pesquisar por nome ou e-mail"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
              aria-label="Pesquisar pacientes"
            />

            <span className="patients-count">
              {filteredPatients.length === 1
                ? "1 paciente"
                : `${filteredPatients.length} pacientes`}
            </span>
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Carregando pacientes...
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
                  ? "Os pacientes aparecem aqui assim que criarem uma conta."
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
                    <th>Idade</th>
                    <th>Consultas</th>
                    <th>Última consulta</th>
                    <th>Próxima consulta</th>
                    <th>Ações</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredPatients.map((patient) => (
                    <tr
                      key={patient.id}
                      className="patients-row"
                      onClick={() =>
                        navigate(
                          `/psicologa/pacientes/${patient.id}`,
                        )
                      }
                    >
                      <td>
                        <strong>{patient.name}</strong>
                        <span>{patient.email}</span>
                      </td>

                      <td>{patient.phone || "—"}</td>

                      <td>
                        {patient.birthDate
                          ? `${calculateAge(patient.birthDate)} anos`
                          : "—"}
                      </td>

                      <td>{patient.totalAppointments}</td>

                      <td>
                        {patient.lastAppointment
                          ? formatDate(
                              patient.lastAppointment,
                            )
                          : "—"}
                      </td>

                      <td>
                        {patient.nextAppointment
                          ? `${formatDate(
                              patient.nextAppointment,
                            )} às ${formatTime(
                              patient.nextAppointment,
                            )}`
                          : "—"}
                      </td>

                      <td>
                        <button
                          className="patients-link-button"
                          onClick={(event) => {
                            event.stopPropagation();

                            navigate(
                              `/psicologa/pacientes/${patient.id}`,
                            );
                          }}
                        >
                          Ver perfil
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

export default PsychologistPatients;