import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-agenda.css";

const API_URL = "http://localhost:5000/api";

/*
 * Altura de uma hora na grade (px).
 * O valor e repassado ao CSS pela variavel --hour-height,
 * entao mudar aqui ja ajusta o visual inteiro.
 */
const HOUR_HEIGHT = 64;

const DEFAULT_START_MINUTES = 8 * 60;
const DEFAULT_END_MINUTES = 18 * 60;

const WEEKDAYS_SHORT = [
  "Dom",
  "Seg",
  "Ter",
  "Qua",
  "Qui",
  "Sex",
  "Sáb",
];

type AppointmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

type PaymentStatus = "PENDING" | "PAID" | "CANCELLED";

type Appointment = {
  id: string;
  date: string;
  modality: "ONLINE" | "IN_PERSON";
  status: AppointmentStatus;
  notes?: string | null;
  service: {
    name: string;
    price: string;
    duration: number;
  };
  patient: {
    id?: string;
    name: string;
    email?: string;
    phone?: string | null;
  };
  payment?: {
    status: PaymentStatus;
    amount: string;
  } | null;
};

type Availability = {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  active: boolean;
};

type View = "DAY" | "WEEK" | "MONTH";

/* ------------------------------------------------------------------ */
/* Funcoes de data (usam sempre o fuso horario local do navegador)    */
/* ------------------------------------------------------------------ */

function startOfDay(date: Date) {
  const result = new Date(date);
  result.setHours(0, 0, 0, 0);
  return result;
}

function addDays(date: Date, amount: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}

function startOfWeek(date: Date) {
  return addDays(startOfDay(date), -date.getDay());
}

function startOfMonth(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function isSameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function minutesOfDay(date: Date) {
  return date.getHours() * 60 + date.getMinutes();
}

function timeToMinutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + (minute || 0);
}

function capitalize(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ------------------------------------------------------------------ */
/* Formatacao                                                          */
/* ------------------------------------------------------------------ */

function formatTime(date: Date | string) {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(date));
}

function formatLongDate(date: Date) {
  return capitalize(
    new Intl.DateTimeFormat("pt-BR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date),
  );
}

function formatCurrency(value: string | number) {
  return Number(value).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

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

const VIEW_LABELS: Record<View, string> = {
  DAY: "Dia",
  WEEK: "Semana",
  MONTH: "Mês",
};

function PsychologistAgenda() {
  const navigate = useNavigate();

  const [appointments, setAppointments] = useState<
    Appointment[]
  >([]);

  const [availability, setAvailability] = useState<
    Availability[]
  >([]);

  const [loading, setLoading] = useState(true);

  const [actionLoading, setActionLoading] = useState<
    string | null
  >(null);

  const [message, setMessage] = useState("");

  const [view, setView] = useState<View>("WEEK");

  const [currentDate, setCurrentDate] = useState(() =>
    startOfDay(new Date()),
  );

  const [showCancelled, setShowCancelled] =
    useState(false);

  const [selectedId, setSelectedId] = useState<
    string | null
  >(null);

  useEffect(() => {
    loadAgenda();
  }, []);

  /*
   * ESC fecha o painel de detalhes.
   */
  useEffect(() => {
    if (!selectedId) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelectedId(null);
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener(
        "keydown",
        handleKeyDown,
      );
    };
  }, [selectedId]);

  function clearSessionAndGoToLogin() {
    localStorage.removeItem("psicode_token");
    localStorage.removeItem("psicode_user");
    navigate("/login");
  }

  async function loadAgenda() {
    const token = localStorage.getItem("psicode_token");

    if (!token) {
      navigate("/login");
      return;
    }

    try {
      setLoading(true);
      setMessage("");

      const headers = {
        Authorization: `Bearer ${token}`,
      };

      const [appointmentsResponse, availabilityResponse] =
        await Promise.all([
          fetch(`${API_URL}/appointments/psychologist`, {
            headers,
          }),
          fetch(`${API_URL}/availability/schedule`, {
            headers,
          }),
        ]);

      if (
        appointmentsResponse.status === 401 ||
        availabilityResponse.status === 401
      ) {
        clearSessionAndGoToLogin();
        return;
      }

      if (!appointmentsResponse.ok) {
        throw new Error("Erro ao buscar atendimentos");
      }

      setAppointments(await appointmentsResponse.json());

      if (availabilityResponse.ok) {
        setAvailability(await availabilityResponse.json());
      } else {
        setAvailability([]);

        setMessage(
          "Não foi possível carregar os horários de atendimento. Verifique se o backend foi atualizado e reiniciado.",
        );
      }
    } catch (error) {
      console.error(error);

      setMessage("Não foi possível carregar a agenda.");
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

      setAppointments((current) =>
        current.map((appointment) =>
          appointment.id === appointmentId
            ? { ...appointment, status: "CANCELLED" }
            : appointment,
        ),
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

  /* ---------------------------------------------------------------- */
  /* Navegacao do calendario                                           */
  /* ---------------------------------------------------------------- */

  function move(direction: 1 | -1) {
    setCurrentDate((current) => {
      if (view === "DAY") {
        return addDays(current, direction);
      }

      if (view === "WEEK") {
        return addDays(current, direction * 7);
      }

      return new Date(
        current.getFullYear(),
        current.getMonth() + direction,
        1,
      );
    });
  }

  function goToToday() {
    setCurrentDate(startOfDay(new Date()));
  }

  function showTodayAppointments() {
    setView("DAY");
    setCurrentDate(startOfDay(new Date()));
  }

  function openDay(day: Date) {
    setCurrentDate(startOfDay(day));
    setView("DAY");
  }

  /* ---------------------------------------------------------------- */
  /* Dados derivados                                                   */
  /* ---------------------------------------------------------------- */

  const appointmentsByDay = useMemo(() => {
    const map = new Map<string, Appointment[]>();

    const source = showCancelled
      ? appointments
      : appointments.filter(
          (appointment) =>
            appointment.status !== "CANCELLED",
        );

    const sorted = [...source].sort(
      (a, b) =>
        new Date(a.date).getTime() -
        new Date(b.date).getTime(),
    );

    for (const appointment of sorted) {
      const key = dayKey(new Date(appointment.date));
      const list = map.get(key);

      if (list) {
        list.push(appointment);
      } else {
        map.set(key, [appointment]);
      }
    }

    return map;
  }, [appointments, showCancelled]);

  /*
   * Faixa de horas exibida na grade: vem da disponibilidade
   * cadastrada e e ampliada se existir consulta fora dela.
   */
  const gridRange = useMemo(() => {
    let start = DEFAULT_START_MINUTES;
    let end = DEFAULT_END_MINUTES;

    const active = availability.filter(
      (item) => item.active,
    );

    if (active.length > 0) {
      start = Math.min(
        ...active.map((item) =>
          timeToMinutes(item.startTime),
        ),
      );

      end = Math.max(
        ...active.map((item) =>
          timeToMinutes(item.endTime),
        ),
      );
    }

    for (const appointment of appointments) {
      if (appointment.status === "CANCELLED") {
        continue;
      }

      const appointmentStart = minutesOfDay(
        new Date(appointment.date),
      );

      start = Math.min(start, appointmentStart);

      end = Math.max(
        end,
        appointmentStart + appointment.service.duration,
      );
    }

    const startHour = Math.floor(start / 60);
    const endHour = Math.min(24, Math.ceil(end / 60));

    return {
      startMinutes: startHour * 60,
      hours: Array.from(
        { length: Math.max(endHour - startHour, 1) },
        (_, index) => startHour + index,
      ),
    };
  }, [availability, appointments]);

  const totalHeight = gridRange.hours.length * HOUR_HEIGHT;

  const visibleDays = useMemo(() => {
    if (view === "DAY") {
      return [currentDate];
    }

    if (view === "WEEK") {
      const first = startOfWeek(currentDate);

      return Array.from({ length: 7 }, (_, index) =>
        addDays(first, index),
      );
    }

    const first = startOfWeek(startOfMonth(currentDate));

    return Array.from({ length: 42 }, (_, index) =>
      addDays(first, index),
    );
  }, [view, currentDate]);

  const periodTitle = useMemo(() => {
    if (view === "DAY") {
      return formatLongDate(currentDate);
    }

    if (view === "WEEK") {
      const first = visibleDays[0];
      const last = visibleDays[visibleDays.length - 1];

      const startLabel = new Intl.DateTimeFormat(
        "pt-BR",
        { day: "numeric", month: "short" },
      ).format(first);

      const endLabel = new Intl.DateTimeFormat("pt-BR", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(last);

      return `${startLabel} – ${endLabel}`;
    }

    return capitalize(
      new Intl.DateTimeFormat("pt-BR", {
        month: "long",
        year: "numeric",
      }).format(currentDate),
    );
  }, [view, currentDate, visibleDays]);

  const periodCount = useMemo(() => {
    let count = 0;

    for (const day of visibleDays) {
      if (
        view === "MONTH" &&
        day.getMonth() !== currentDate.getMonth()
      ) {
        continue;
      }

      count += (
        appointmentsByDay.get(dayKey(day)) ?? []
      ).filter(
        (appointment) =>
          appointment.status !== "CANCELLED",
      ).length;
    }

    return count;
  }, [visibleDays, view, currentDate, appointmentsByDay]);

  const selected =
    appointments.find(
      (appointment) => appointment.id === selectedId,
    ) ?? null;

  function availabilityFor(day: Date) {
    return availability.filter(
      (item) =>
        item.active && item.dayOfWeek === day.getDay(),
    );
  }

  function getEventClass(appointment: Appointment) {
    const modality =
      appointment.modality === "ONLINE"
        ? "online"
        : "in-person";

    return `${modality} ${appointment.status.toLowerCase()}`;
  }

  /* ---------------------------------------------------------------- */
  /* Renderizacao: grade de horas (dia e semana)                       */
  /* ---------------------------------------------------------------- */

  function renderTimeGrid() {
    const now = new Date();
    const nowMinutes = minutesOfDay(now);

    const gridEndMinutes =
      gridRange.startMinutes +
      gridRange.hours.length * 60;

    const gridStyle = {
      "--hour-height": `${HOUR_HEIGHT}px`,
      gridTemplateColumns: `56px repeat(${visibleDays.length}, minmax(${
        view === "WEEK" ? 120 : 0
      }px, 1fr))`,
    } as CSSProperties;

    return (
      <div className="agenda-grid-scroll">
        <div className="agenda-grid" style={gridStyle}>
          <div className="agenda-grid-corner" />

          {visibleDays.map((day) => (
            <button
              key={`head-${dayKey(day)}`}
              className={`agenda-day-head ${
                isSameDay(day, now) ? "today" : ""
              }`}
              onClick={() => openDay(day)}
            >
              <span>{WEEKDAYS_SHORT[day.getDay()]}</span>
              <strong>{day.getDate()}</strong>
            </button>
          ))}

          <div
            className="agenda-time-axis"
            style={{ height: totalHeight }}
          >
            {gridRange.hours.map((hour) => (
              <div
                key={hour}
                className="agenda-time-label"
              >
                {String(hour).padStart(2, "0")}:00
              </div>
            ))}
          </div>

          {visibleDays.map((day) => {
            const dayAppointments =
              appointmentsByDay.get(dayKey(day)) ?? [];

            const showNowLine =
              isSameDay(day, now) &&
              nowMinutes >= gridRange.startMinutes &&
              nowMinutes <= gridEndMinutes;

            return (
              <div
                key={`col-${dayKey(day)}`}
                className="agenda-day-column"
                style={{ height: totalHeight }}
              >
                {availabilityFor(day).map((slot) => {
                  const slotStart = timeToMinutes(
                    slot.startTime,
                  );

                  const slotEnd = timeToMinutes(
                    slot.endTime,
                  );

                  return (
                    <div
                      key={slot.id}
                      className="agenda-available"
                      style={{
                        top:
                          ((slotStart -
                            gridRange.startMinutes) /
                            60) *
                          HOUR_HEIGHT,
                        height:
                          ((slotEnd - slotStart) / 60) *
                          HOUR_HEIGHT,
                      }}
                    />
                  );
                })}

                {dayAppointments.map((appointment) => {
                  const start = new Date(appointment.date);

                  const top =
                    ((minutesOfDay(start) -
                      gridRange.startMinutes) /
                      60) *
                    HOUR_HEIGHT;

                  const height = Math.max(
                    (appointment.service.duration / 60) *
                      HOUR_HEIGHT -
                      2,
                    24,
                  );

                  return (
                    <button
                      key={appointment.id}
                      className={`agenda-event ${getEventClass(
                        appointment,
                      )}`}
                      style={{ top, height }}
                      onClick={() =>
                        setSelectedId(appointment.id)
                      }
                    >
                      <strong>
                        {appointment.patient.name}
                      </strong>

                      <span>
                        {formatTime(start)} ·{" "}
                        {appointment.modality === "ONLINE"
                          ? "Online"
                          : "Presencial"}
                      </span>

                      {view === "DAY" && (
                        <span>
                          {appointment.service.name}
                        </span>
                      )}
                    </button>
                  );
                })}

                {showNowLine && (
                  <div
                    className="agenda-now-line"
                    style={{
                      top:
                        ((nowMinutes -
                          gridRange.startMinutes) /
                          60) *
                        HOUR_HEIGHT,
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Renderizacao: visao mensal                                        */
  /* ---------------------------------------------------------------- */

  function renderMonth() {
    const now = new Date();

    return (
      <div className="agenda-month">
        <div className="agenda-month-weekdays">
          {WEEKDAYS_SHORT.map((weekday) => (
            <span key={weekday}>{weekday}</span>
          ))}
        </div>

        <div className="agenda-month-grid">
          {visibleDays.map((day) => {
            const dayAppointments =
              appointmentsByDay.get(dayKey(day)) ?? [];

            const outside =
              day.getMonth() !== currentDate.getMonth();

            const hasAvailability =
              availability.length === 0 ||
              availabilityFor(day).length > 0;

            const classes = [
              "agenda-month-cell",
              outside ? "outside" : "",
              isSameDay(day, now) ? "today" : "",
              hasAvailability ? "" : "unavailable",
            ]
              .filter(Boolean)
              .join(" ");

            return (
              <div
                key={dayKey(day)}
                className={classes}
                onClick={() => openDay(day)}
              >
                <span className="agenda-month-number">
                  {day.getDate()}
                </span>

                {dayAppointments
                  .slice(0, 3)
                  .map((appointment) => (
                    <button
                      key={appointment.id}
                      className={`agenda-chip ${getEventClass(
                        appointment,
                      )}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(appointment.id);
                      }}
                    >
                      {formatTime(appointment.date)}{" "}
                      {appointment.patient.name}
                    </button>
                  ))}

                {dayAppointments.length > 3 && (
                  <span className="agenda-month-more">
                    +{dayAppointments.length - 3} mais
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Renderizacao: painel de detalhes                                  */
  /* ---------------------------------------------------------------- */

  function renderDrawer() {
    if (!selected) {
      return null;
    }

    const start = new Date(selected.date);

    const end = new Date(
      start.getTime() +
        selected.service.duration * 60 * 1000,
    );

    const canCancel =
      selected.status !== "CANCELLED" &&
      selected.status !== "COMPLETED";

    return (
      <>
        <div
          className="agenda-backdrop"
          onClick={() => setSelectedId(null)}
        />

        <aside
          className="agenda-drawer"
          role="dialog"
          aria-label="Detalhes do atendimento"
        >
          <div className="agenda-drawer-header">
            <div>
              <span>Atendimento</span>
              <h2>{selected.patient.name}</h2>
            </div>

            <button
              className="agenda-drawer-close"
              onClick={() => setSelectedId(null)}
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>

          <div className="agenda-detail">
            <span>Data e horário</span>
            <strong>{formatLongDate(start)}</strong>
            <p>
              {formatTime(start)} às {formatTime(end)} (
              {selected.service.duration} min)
            </p>
          </div>

          <div className="agenda-detail">
            <span>Paciente</span>
            <strong>{selected.patient.name}</strong>

            {selected.patient.email && (
              <p>{selected.patient.email}</p>
            )}

            {selected.patient.phone && (
              <p>{selected.patient.phone}</p>
            )}
          </div>

          <div className="agenda-detail">
            <span>Serviço</span>
            <strong>{selected.service.name}</strong>
            <p>{formatCurrency(selected.service.price)}</p>
          </div>

          <div className="agenda-detail">
            <span>Modalidade</span>

            <p>
              <span className="psychologist-badge">
                {selected.modality === "ONLINE"
                  ? "Online"
                  : "Presencial"}
              </span>
            </p>
          </div>

          <div className="agenda-detail">
            <span>Status</span>

            <p>
              <span
                className={`psychologist-status ${selected.status.toLowerCase()}`}
              >
                {STATUS_LABELS[selected.status]}
              </span>
            </p>
          </div>

          <div className="agenda-detail">
            <span>Pagamento</span>

            <p>
              {selected.payment
                ? `${PAYMENT_LABELS[selected.payment.status]} · ${formatCurrency(
                    selected.payment.amount,
                  )}`
                : "Sem registro de pagamento"}
            </p>
          </div>

          {selected.notes && (
            <div className="agenda-detail">
              <span>Observações do paciente</span>
              <p>{selected.notes}</p>
            </div>
          )}

          {canCancel && (
            <button
              className="psychologist-cancel-button agenda-drawer-cancel"
              disabled={actionLoading === selected.id}
              onClick={() =>
                cancelAppointment(selected.id)
              }
            >
              {actionLoading === selected.id
                ? "Cancelando..."
                : "Cancelar atendimento"}
            </button>
          )}
        </aside>
      </>
    );
  }

  /* ---------------------------------------------------------------- */
  /* Pagina                                                            */
  /* ---------------------------------------------------------------- */

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Calendário</span>

            <h1>Agenda</h1>

            <p>
              Veja os horários ocupados e disponíveis do
              seu consultório.
            </p>
          </div>

          <button
            className="psychologist-primary-button"
            onClick={showTodayAppointments}
          >
            Atendimentos de hoje
          </button>
        </header>

        {message && (
          <div className="psychologist-message">
            {message}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="agenda-toolbar">
            <div className="agenda-nav">
              <button
                onClick={() => move(-1)}
                aria-label="Período anterior"
              >
                ‹
              </button>

              <button onClick={goToToday}>Hoje</button>

              <button
                onClick={() => move(1)}
                aria-label="Próximo período"
              >
                ›
              </button>

              <h2 className="agenda-title">
                {periodTitle}
              </h2>
            </div>

            <div className="agenda-controls">
              <label className="agenda-check">
                <input
                  type="checkbox"
                  checked={showCancelled}
                  onChange={(event) =>
                    setShowCancelled(event.target.checked)
                  }
                />
                Mostrar cancelados
              </label>

              <div className="agenda-views">
                {(
                  ["DAY", "WEEK", "MONTH"] as View[]
                ).map((option) => (
                  <button
                    key={option}
                    className={
                      view === option ? "active" : ""
                    }
                    onClick={() => setView(option)}
                  >
                    {VIEW_LABELS[option]}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Carregando agenda...
            </div>
          ) : view === "MONTH" ? (
            renderMonth()
          ) : (
            renderTimeGrid()
          )}

          <div className="agenda-legend">
            <span>
              <i className="agenda-legend-dot available" />
              Horário de atendimento
            </span>

            <span>
              <i className="agenda-legend-dot unavailable" />
              Fora do atendimento
            </span>

            <span>
              <i className="agenda-legend-dot online" />
              Online
            </span>

            <span>
              <i className="agenda-legend-dot in-person" />
              Presencial
            </span>

            <span className="agenda-legend-count">
              {periodCount === 1
                ? "1 atendimento no período"
                : `${periodCount} atendimentos no período`}
            </span>
          </div>
        </section>
      </section>

      {renderDrawer()}
    </main>
  );
}

export default PsychologistAgenda;