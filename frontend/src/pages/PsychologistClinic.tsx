import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-clinic.css";

const API_URL = "http://localhost:5000/api";

type Tab = "INFO" | "SERVICES" | "HOURS";

type ClinicSettings = {
  name: string;
  crp: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  description: string | null;
  onlineEnabled: boolean;
  inPersonEnabled: boolean;
};

type InfoForm = {
  name: string;
  crp: string;
  email: string;
  phone: string;
  city: string;
  address: string;
  description: string;
};

type Service = {
  id: string;
  name: string;
  description: string | null;
  price: string;
  duration: number;
  active: boolean;
};

type ServiceForm = {
  name: string;
  description: string;
  price: string;
  duration: string;
  active: boolean;
};

type ScheduleRow = {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
};

type Period = {
  key: string;
  startTime: string;
  endTime: string;
};

type Week = Record<number, Period[]>;

type Notice = {
  type: "ok" | "error";
  text: string;
};

/*
 * Regra de negocio: atendimento de terca a sexta.
 */
const OPEN_DAYS = [2, 3, 4, 5];

const DAY_LABELS: Record<number, string> = {
  2: "Terça-feira",
  3: "Quarta-feira",
  4: "Quinta-feira",
  5: "Sexta-feira",
};

const TAB_LABELS: Record<Tab, string> = {
  INFO: "Dados do consultório",
  SERVICES: "Serviços",
  HOURS: "Atendimento e horários",
};

const EMPTY_FORM: InfoForm = {
  name: "",
  crp: "",
  email: "",
  phone: "",
  city: "",
  address: "",
  description: "",
};

const EMPTY_SERVICE: ServiceForm = {
  name: "",
  description: "",
  price: "",
  duration: "50",
  active: true,
};

function newKey() {
  return Math.random().toString(36).slice(2);
}

function toMinutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);

  return hour * 60 + minute;
}

function formatCurrency(value: string | number) {
  return Number(value).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatPriceInput(value: string) {
  return Number(value).toFixed(2).replace(".", ",");
}

function toInfoForm(settings: ClinicSettings): InfoForm {
  return {
    name: settings.name ?? "",
    crp: settings.crp ?? "",
    email: settings.email ?? "",
    phone: settings.phone ?? "",
    city: settings.city ?? "",
    address: settings.address ?? "",
    description: settings.description ?? "",
  };
}

function toWeek(rows: ScheduleRow[]): Week {
  const week: Week = {};

  for (const day of OPEN_DAYS) {
    week[day] = rows
      .filter((row) => row.dayOfWeek === day)
      .sort(
        (a, b) =>
          toMinutes(a.startTime) - toMinutes(b.startTime),
      )
      .map((row) => ({
        key: row.id,
        startTime: row.startTime,
        endTime: row.endTime,
      }));
  }

  return week;
}

/*
 * Retorna a mensagem de erro da grade de horarios, ou
 * null quando esta tudo certo.
 */
function validateWeek(week: Week): string | null {
  let total = 0;

  for (const day of OPEN_DAYS) {
    const periods = [...(week[day] ?? [])];

    total += periods.length;

    for (const period of periods) {
      if (!period.startTime || !period.endTime) {
        return `${DAY_LABELS[day]}: preencha o início e o fim de cada período.`;
      }

      if (toMinutes(period.startTime) >= toMinutes(period.endTime)) {
        return `${DAY_LABELS[day]}: o horário final deve ser depois do inicial.`;
      }
    }

    periods.sort(
      (a, b) =>
        toMinutes(a.startTime) - toMinutes(b.startTime),
    );

    for (let index = 1; index < periods.length; index += 1) {
      if (
        toMinutes(periods[index].startTime) <
        toMinutes(periods[index - 1].endTime)
      ) {
        return `${DAY_LABELS[day]}: existem períodos sobrepostos.`;
      }
    }
  }

  if (total === 0) {
    return "Mantenha pelo menos um dia com horário de atendimento.";
  }

  return null;
}

function PsychologistClinic() {
  const navigate = useNavigate();

  const [tab, setTab] = useState<Tab>("INFO");
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [saving, setSaving] = useState<
    "INFO" | "MODALITIES" | "HOURS" | "SERVICE" | null
  >(null);

  const [form, setForm] = useState<InfoForm>(EMPTY_FORM);

  const [modalities, setModalities] = useState({
    onlineEnabled: true,
    inPersonEnabled: true,
  });

  const [services, setServices] = useState<Service[]>([]);

  const [week, setWeek] = useState<Week>({});

  /*
   * Formulario de servico: null = fechado.
   * editingId null = novo servico.
   */
  const [serviceForm, setServiceForm] =
    useState<ServiceForm | null>(null);

  const [editingId, setEditingId] = useState<string | null>(
    null,
  );

  const [serviceError, setServiceError] = useState("");

  useEffect(() => {
    loadAll();
  }, []);

  /*
   * ESC fecha o formulario de servico.
   */
  useEffect(() => {
    if (!serviceForm) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeServiceForm();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [serviceForm]);

  /*
   * Chamada autenticada. Em sessao expirada, volta ao login.
   */
  async function request(
    path: string,
    method: "GET" | "POST" | "PUT" | "PATCH" = "GET",
    body?: unknown,
  ) {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      throw new Error("Sessão expirada");
    }

    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    if (response.status === 401) {
      localStorage.removeItem("psicode_token");
      localStorage.removeItem("psicode_user");
      navigate("/login");
      throw new Error("Sessão expirada");
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.message || "Erro na requisição");
    }

    return data;
  }

  async function loadAll() {
    try {
      setLoading(true);

      const [settings, serviceList, schedule] =
        await Promise.all([
          request("/clinic/settings"),
          request("/clinic/services"),
          request("/availability/schedule"),
        ]);

      setForm(toInfoForm(settings));

      setModalities({
        onlineEnabled: settings.onlineEnabled,
        inPersonEnabled: settings.inPersonEnabled,
      });

      setServices(serviceList);
      setWeek(toWeek(schedule));
    } catch (error) {
      console.error(error);

      setNotice({
        type: "error",
        text: "Não foi possível carregar o consultório. Verifique se o backend foi atualizado e reiniciado.",
      });
    } finally {
      setLoading(false);
    }
  }

  function changeTab(next: Tab) {
    setTab(next);
    setNotice(null);
  }

  /* ---------------------------------------------------------------- */
  /* Dados do consultorio                                              */
  /* ---------------------------------------------------------------- */

  async function saveInfo(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!form.name.trim()) {
      setNotice({
        type: "error",
        text: "Informe o nome do consultório.",
      });

      return;
    }

    try {
      setSaving("INFO");
      setNotice(null);

      const settings = await request(
        "/clinic/settings",
        "PATCH",
        form,
      );

      setForm(toInfoForm(settings));

      setNotice({
        type: "ok",
        text: "Dados do consultório salvos.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Erro ao salvar os dados.",
      });
    } finally {
      setSaving(null);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Modalidades                                                       */
  /* ---------------------------------------------------------------- */

  async function saveModalities() {
    if (
      !modalities.onlineEnabled &&
      !modalities.inPersonEnabled
    ) {
      setNotice({
        type: "error",
        text: "Mantenha pelo menos uma modalidade ativa.",
      });

      return;
    }

    try {
      setSaving("MODALITIES");
      setNotice(null);

      await request("/clinic/settings", "PATCH", modalities);

      setNotice({
        type: "ok",
        text: "Modalidades salvas.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Erro ao salvar as modalidades.",
      });
    } finally {
      setSaving(null);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Servicos                                                          */
  /* ---------------------------------------------------------------- */

  function openNewService() {
    setEditingId(null);
    setServiceForm(EMPTY_SERVICE);
    setServiceError("");
  }

  function openEditService(service: Service) {
    setEditingId(service.id);

    setServiceForm({
      name: service.name,
      description: service.description ?? "",
      price: formatPriceInput(service.price),
      duration: String(service.duration),
      active: service.active,
    });

    setServiceError("");
  }

  function closeServiceForm() {
    if (saving === "SERVICE") {
      return;
    }

    setServiceForm(null);
    setEditingId(null);
    setServiceError("");
  }

  async function saveService(
    event: React.FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    if (!serviceForm) {
      return;
    }

    if (!serviceForm.name.trim()) {
      setServiceError("Informe o nome do serviço.");
      return;
    }

    if (!serviceForm.price.trim()) {
      setServiceError("Informe o valor do serviço.");
      return;
    }

    try {
      setSaving("SERVICE");
      setServiceError("");

      const payload = {
        name: serviceForm.name,
        description: serviceForm.description,
        price: serviceForm.price,
        duration: Number(serviceForm.duration),
        active: serviceForm.active,
      };

      if (editingId) {
        await request(
          `/clinic/services/${editingId}`,
          "PUT",
          payload,
        );
      } else {
        await request("/clinic/services", "POST", payload);
      }

      setServices(await request("/clinic/services"));

      setServiceForm(null);
      setEditingId(null);

      setNotice({
        type: "ok",
        text: editingId
          ? "Serviço atualizado."
          : "Serviço criado.",
      });
    } catch (error) {
      setServiceError(
        error instanceof Error
          ? error.message
          : "Erro ao salvar o serviço.",
      );
    } finally {
      setSaving(null);
    }
  }

  async function toggleService(service: Service) {
    try {
      setNotice(null);

      await request(
        `/clinic/services/${service.id}`,
        "PUT",
        {
          name: service.name,
          description: service.description,
          price: service.price,
          duration: service.duration,
          active: !service.active,
        },
      );

      setServices(await request("/clinic/services"));

      setNotice({
        type: "ok",
        text: service.active
          ? "Serviço desativado. Ele não aparece mais para novos agendamentos."
          : "Serviço ativado.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Erro ao atualizar o serviço.",
      });
    }
  }

  /* ---------------------------------------------------------------- */
  /* Horarios                                                          */
  /* ---------------------------------------------------------------- */

  function toggleDay(day: number, open: boolean) {
    setWeek((current) => ({
      ...current,
      [day]: open
        ? [
            {
              key: newKey(),
              startTime: "08:00",
              endTime: "18:00",
            },
          ]
        : [],
    }));
  }

  function addPeriod(day: number) {
    setWeek((current) => ({
      ...current,
      [day]: [
        ...(current[day] ?? []),
        {
          key: newKey(),
          startTime: "08:00",
          endTime: "12:00",
        },
      ],
    }));
  }

  function updatePeriod(
    day: number,
    key: string,
    field: "startTime" | "endTime",
    value: string,
  ) {
    setWeek((current) => ({
      ...current,
      [day]: (current[day] ?? []).map((period) =>
        period.key === key
          ? { ...period, [field]: value }
          : period,
      ),
    }));
  }

  function removePeriod(day: number, key: string) {
    setWeek((current) => ({
      ...current,
      [day]: (current[day] ?? []).filter(
        (period) => period.key !== key,
      ),
    }));
  }

  async function saveHours() {
    const problem = validateWeek(week);

    if (problem) {
      setNotice({ type: "error", text: problem });
      return;
    }

    try {
      setSaving("HOURS");
      setNotice(null);

      const periods = OPEN_DAYS.flatMap((day) =>
        (week[day] ?? []).map((period) => ({
          dayOfWeek: day,
          startTime: period.startTime,
          endTime: period.endTime,
        })),
      );

      const schedule = await request(
        "/clinic/availability",
        "PUT",
        { periods },
      );

      setWeek(toWeek(schedule));

      setNotice({
        type: "ok",
        text: "Horários de atendimento salvos.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Erro ao salvar os horários.",
      });
    } finally {
      setSaving(null);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Renderizacao das abas                                             */
  /* ---------------------------------------------------------------- */

  function renderInfo() {
    return (
      <form className="clinic-form" onSubmit={saveInfo}>
        <label className="clinic-field wide">
          <span>Nome do consultório *</span>

          <input
            type="text"
            maxLength={120}
            value={form.name}
            onChange={(event) =>
              setForm({ ...form, name: event.target.value })
            }
          />
        </label>

        <label className="clinic-field">
          <span>CRP</span>

          <input
            type="text"
            maxLength={40}
            placeholder="Ex.: 01/12345"
            value={form.crp}
            onChange={(event) =>
              setForm({ ...form, crp: event.target.value })
            }
          />
        </label>

        <label className="clinic-field">
          <span>Telefone</span>

          <input
            type="tel"
            maxLength={30}
            value={form.phone}
            onChange={(event) =>
              setForm({ ...form, phone: event.target.value })
            }
          />
        </label>

        <label className="clinic-field wide">
          <span>E-mail de contato</span>

          <input
            type="email"
            maxLength={120}
            value={form.email}
            onChange={(event) =>
              setForm({ ...form, email: event.target.value })
            }
          />
        </label>

        <label className="clinic-field wide">
          <span>Endereço do atendimento presencial</span>

          <input
            type="text"
            maxLength={200}
            placeholder="Rua, número, bairro"
            value={form.address}
            onChange={(event) =>
              setForm({ ...form, address: event.target.value })
            }
          />
        </label>

        <label className="clinic-field">
          <span>Cidade</span>

          <input
            type="text"
            maxLength={80}
            value={form.city}
            onChange={(event) =>
              setForm({ ...form, city: event.target.value })
            }
          />
        </label>

        <label className="clinic-field wide">
          <span>Apresentação</span>

          <small>
            Texto curto sobre o consultório e a forma de
            trabalho.
          </small>

          <textarea
            rows={4}
            maxLength={1000}
            value={form.description}
            onChange={(event) =>
              setForm({
                ...form,
                description: event.target.value,
              })
            }
          />
        </label>

        <div className="clinic-actions wide">
          <button
            type="submit"
            className="psychologist-primary-button"
            disabled={saving === "INFO"}
          >
            {saving === "INFO" ? "Salvando..." : "Salvar dados"}
          </button>
        </div>
      </form>
    );
  }

  function renderServices() {
    return (
      <div className="clinic-section">
        <div className="clinic-section-head">
          <p>
            Serviços inativos não aparecem para novos
            agendamentos, mas as consultas já feitas continuam
            no histórico.
          </p>

          <button
            type="button"
            className="psychologist-primary-button"
            onClick={openNewService}
          >
            Novo serviço
          </button>
        </div>

        <div className="clinic-warning">
          Alterar a <strong>duração</strong> de um serviço
          também afeta as consultas já marcadas nele (agenda e
          conflitos de horário). Alterar o{" "}
          <strong>valor</strong> vale só para novos
          agendamentos.
        </div>

        {services.length === 0 ? (
          <div className="psychologist-empty">
            <strong>Nenhum serviço cadastrado</strong>

            <p>Crie o primeiro serviço para liberar agendamentos.</p>
          </div>
        ) : (
          <ul className="clinic-service-list">
            {services.map((service) => (
              <li
                key={service.id}
                className={service.active ? "" : "inactive"}
              >
                <div className="clinic-service-main">
                  <strong>{service.name}</strong>

                  <span>
                    {service.duration} min ·{" "}
                    {formatCurrency(service.price)}
                  </span>

                  {service.description && (
                    <small>{service.description}</small>
                  )}
                </div>

                <div className="clinic-service-actions">
                  <span
                    className={`psychologist-status ${
                      service.active ? "confirmed" : "cancelled"
                    }`}
                  >
                    {service.active ? "Ativo" : "Inativo"}
                  </span>

                  <button
                    type="button"
                    className="clinic-link-button"
                    onClick={() => openEditService(service)}
                  >
                    Editar
                  </button>

                  <button
                    type="button"
                    className="clinic-link-button"
                    onClick={() => toggleService(service)}
                  >
                    {service.active ? "Desativar" : "Ativar"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  function renderHours() {
    return (
      <div className="clinic-section">
        <h3 className="clinic-subtitle">Modalidades</h3>

        <p className="clinic-hint">
          Escolha como você atende. Uma modalidade desativada
          deixa de aparecer no agendamento.
        </p>

        <div className="clinic-modalities">
          <label
            className={
              modalities.onlineEnabled ? "selected" : ""
            }
          >
            <input
              type="checkbox"
              checked={modalities.onlineEnabled}
              onChange={(event) =>
                setModalities({
                  ...modalities,
                  onlineEnabled: event.target.checked,
                })
              }
            />

            <div>
              <strong>Online</strong>

              <small>Atendimento por videochamada</small>
            </div>
          </label>

          <label
            className={
              modalities.inPersonEnabled ? "selected" : ""
            }
          >
            <input
              type="checkbox"
              checked={modalities.inPersonEnabled}
              onChange={(event) =>
                setModalities({
                  ...modalities,
                  inPersonEnabled: event.target.checked,
                })
              }
            />

            <div>
              <strong>Presencial</strong>

              <small>Atendimento no consultório</small>
            </div>
          </label>
        </div>

        <div className="clinic-actions">
          <button
            type="button"
            className="psychologist-primary-button"
            disabled={saving === "MODALITIES"}
            onClick={saveModalities}
          >
            {saving === "MODALITIES"
              ? "Salvando..."
              : "Salvar modalidades"}
          </button>
        </div>

        <hr className="clinic-divider" />

        <h3 className="clinic-subtitle">Horários de atendimento</h3>

        <p className="clinic-hint">
          O atendimento acontece de terça a sexta. Salvar
          substitui a grade inteira e não altera consultas já
          marcadas.
        </p>

        <div className="clinic-days">
          {OPEN_DAYS.map((day) => {
            const periods = week[day] ?? [];
            const open = periods.length > 0;

            return (
              <div key={day} className="clinic-day">
                <label className="clinic-day-toggle">
                  <input
                    type="checkbox"
                    checked={open}
                    onChange={(event) =>
                      toggleDay(day, event.target.checked)
                    }
                  />

                  <span>{DAY_LABELS[day]}</span>
                </label>

                <div className="clinic-day-periods">
                  {open ? (
                    periods.map((period) => (
                      <div
                        key={period.key}
                        className="clinic-period"
                      >
                        <input
                          type="time"
                          value={period.startTime}
                          aria-label="Início"
                          onChange={(event) =>
                            updatePeriod(
                              day,
                              period.key,
                              "startTime",
                              event.target.value,
                            )
                          }
                        />

                        <span>às</span>

                        <input
                          type="time"
                          value={period.endTime}
                          aria-label="Fim"
                          onChange={(event) =>
                            updatePeriod(
                              day,
                              period.key,
                              "endTime",
                              event.target.value,
                            )
                          }
                        />

                        <button
                          type="button"
                          className="clinic-icon-button"
                          aria-label="Remover período"
                          onClick={() =>
                            removePeriod(day, period.key)
                          }
                        >
                          ✕
                        </button>
                      </div>
                    ))
                  ) : (
                    <em className="clinic-closed">
                      Sem atendimento
                    </em>
                  )}

                  {open && periods.length < 6 && (
                    <button
                      type="button"
                      className="clinic-link-button"
                      onClick={() => addPeriod(day)}
                    >
                      + Adicionar período
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="clinic-actions">
          <button
            type="button"
            className="psychologist-primary-button"
            disabled={saving === "HOURS"}
            onClick={saveHours}
          >
            {saving === "HOURS" ? "Salvando..." : "Salvar horários"}
          </button>
        </div>
      </div>
    );
  }

  function renderServiceModal() {
    if (!serviceForm) {
      return null;
    }

    return (
      <div
        className="clinic-backdrop"
        onClick={closeServiceForm}
      >
        <form
          className="clinic-modal"
          role="dialog"
          aria-modal="true"
          aria-label={
            editingId ? "Editar serviço" : "Novo serviço"
          }
          onClick={(event) => event.stopPropagation()}
          onSubmit={saveService}
        >
          <header className="clinic-modal-header">
            <h2>{editingId ? "Editar serviço" : "Novo serviço"}</h2>

            <button
              type="button"
              className="clinic-icon-button"
              aria-label="Fechar"
              onClick={closeServiceForm}
            >
              ✕
            </button>
          </header>

          <div className="clinic-modal-body">
            <label className="clinic-field">
              <span>Nome *</span>

              <input
                type="text"
                maxLength={120}
                value={serviceForm.name}
                onChange={(event) =>
                  setServiceForm({
                    ...serviceForm,
                    name: event.target.value,
                  })
                }
              />
            </label>

            <label className="clinic-field">
              <span>Descrição</span>

              <textarea
                rows={3}
                maxLength={500}
                value={serviceForm.description}
                onChange={(event) =>
                  setServiceForm({
                    ...serviceForm,
                    description: event.target.value,
                  })
                }
              />
            </label>

            <div className="clinic-row">
              <label className="clinic-field">
                <span>Valor (R$) *</span>

                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="280,00"
                  value={serviceForm.price}
                  onChange={(event) =>
                    setServiceForm({
                      ...serviceForm,
                      price: event.target.value,
                    })
                  }
                />
              </label>

              <label className="clinic-field">
                <span>Duração (min) *</span>

                <input
                  type="number"
                  min={10}
                  max={240}
                  step={5}
                  value={serviceForm.duration}
                  onChange={(event) =>
                    setServiceForm({
                      ...serviceForm,
                      duration: event.target.value,
                    })
                  }
                />
              </label>
            </div>

            {editingId && (
              <label className="clinic-check">
                <input
                  type="checkbox"
                  checked={serviceForm.active}
                  onChange={(event) =>
                    setServiceForm({
                      ...serviceForm,
                      active: event.target.checked,
                    })
                  }
                />

                Serviço ativo para novos agendamentos
              </label>
            )}
          </div>

          <footer className="clinic-modal-footer">
            <p className="clinic-form-error">{serviceError}</p>

            <button
              type="button"
              className="clinic-secondary-button"
              onClick={closeServiceForm}
            >
              Cancelar
            </button>

            <button
              type="submit"
              className="psychologist-primary-button"
              disabled={saving === "SERVICE"}
            >
              {saving === "SERVICE" ? "Salvando..." : "Salvar"}
            </button>
          </footer>
        </form>
      </div>
    );
  }

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Configuração</span>

            <h1>Consultório</h1>

            <p>
              Dados, serviços, modalidades e horários de
              atendimento.
            </p>
          </div>
        </header>

        {notice && (
          <div
            className={`psychologist-message ${
              notice.type === "error" ? "clinic-error" : ""
            }`}
          >
            {notice.text}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="psychologist-filters">
            {(["INFO", "SERVICES", "HOURS"] as Tab[]).map(
              (option) => (
                <button
                  key={option}
                  className={tab === option ? "active" : ""}
                  onClick={() => changeTab(option)}
                >
                  {TAB_LABELS[option]}
                </button>
              ),
            )}
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Carregando consultório...
            </div>
          ) : tab === "INFO" ? (
            renderInfo()
          ) : tab === "SERVICES" ? (
            renderServices()
          ) : (
            renderHours()
          )}
        </section>
      </section>

      {renderServiceModal()}
    </main>
  );
}

export default PsychologistClinic;