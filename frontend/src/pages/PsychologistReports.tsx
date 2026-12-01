import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import PsychologistSidebar from "../components/PsychologistSidebar";
import "../styles/psychologist.css";
import "../styles/psychologist-reports.css";

const API_URL = "http://localhost:5000/api";

const MAX_RANGE_DAYS = 400;

type AppointmentStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

type PaymentStatus = "PENDING" | "PAID" | "CANCELLED";

type CancelReason = "UNPAID_EXPIRED" | "BY_PSYCHOLOGIST";

type Row = {
  date: string;
  status: AppointmentStatus;
  cancelReason: CancelReason | null;
  modality: "ONLINE" | "IN_PERSON";
  patientId: string;
  service: {
    name: string;
  };
  payment: {
    status: PaymentStatus;
    amount: string;
  } | null;
};

type ReportData = {
  newPatients: number;
  appointments: Row[];
};

type Preset =
  | "THIS_MONTH"
  | "LAST_MONTH"
  | "LAST_3"
  | "LAST_6"
  | "THIS_YEAR"
  | "CUSTOM";

type Range = {
  from: Date;
  to: Date;
};

type Bucket = {
  key: number;
  start: Date;
  label: string;
  title: string;
  completed: number;
  open: number;
  cancelled: number;
  byPsychologist: number;
  expired: number;
  revenue: number;
};

type BarItem = {
  key: string;
  label: string;
  value: number;
  note?: string;
};

const PRESET_LABELS: Record<Preset, string> = {
  THIS_MONTH: "Este mês",
  LAST_MONTH: "Mês anterior",
  LAST_3: "Últimos 3 meses",
  LAST_6: "Últimos 6 meses",
  THIS_YEAR: "Este ano",
  CUSTOM: "Personalizado",
};

const WEEKDAY_LABELS = [
  "Domingo",
  "Segunda-feira",
  "Terça-feira",
  "Quarta-feira",
  "Quinta-feira",
  "Sexta-feira",
  "Sábado",
];

/* ------------------------------------------------------------------ */
/* Datas (sempre no fuso local do navegador)                           */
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

function toInputValue(date: Date) {
  return `${date.getFullYear()}-${String(
    date.getMonth() + 1,
  ).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseInputDate(value: string) {
  return new Date(`${value}T00:00:00`);
}

function diffDays(from: Date, to: Date) {
  return Math.round(
    (to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000),
  );
}

/*
 * Calcula o periodo. O fim e sempre EXCLUSIVO (primeiro
 * instante depois do ultimo dia incluido).
 */
function resolveRange(
  preset: Preset,
  customFrom: string,
  customTo: string,
): { range: Range | null; error: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();

  if (preset === "THIS_MONTH") {
    return {
      range: {
        from: new Date(year, month, 1),
        to: new Date(year, month + 1, 1),
      },
      error: "",
    };
  }

  if (preset === "LAST_MONTH") {
    return {
      range: {
        from: new Date(year, month - 1, 1),
        to: new Date(year, month, 1),
      },
      error: "",
    };
  }

  if (preset === "LAST_3") {
    return {
      range: {
        from: new Date(year, month - 2, 1),
        to: new Date(year, month + 1, 1),
      },
      error: "",
    };
  }

  if (preset === "LAST_6") {
    return {
      range: {
        from: new Date(year, month - 5, 1),
        to: new Date(year, month + 1, 1),
      },
      error: "",
    };
  }

  if (preset === "THIS_YEAR") {
    return {
      range: {
        from: new Date(year, 0, 1),
        to: new Date(year + 1, 0, 1),
      },
      error: "",
    };
  }

  if (!customFrom || !customTo) {
    return {
      range: null,
      error: "Informe a data inicial e a data final.",
    };
  }

  const from = parseInputDate(customFrom);
  const to = addDays(parseInputDate(customTo), 1);

  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime())
  ) {
    return { range: null, error: "Datas inválidas." };
  }

  if (from >= to) {
    return {
      range: null,
      error: "A data final deve ser igual ou depois da inicial.",
    };
  }

  if (diffDays(from, to) > MAX_RANGE_DAYS) {
    return {
      range: null,
      error: `O período máximo é de ${MAX_RANGE_DAYS} dias.`,
    };
  }

  return { range: { from, to }, error: "" };
}

/* ------------------------------------------------------------------ */
/* Formatacao                                                          */
/* ------------------------------------------------------------------ */

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function formatPercent(value: number) {
  return `${value.toFixed(1).replace(".", ",")}%`;
}

function formatMonthLabel(date: Date) {
  const month = new Intl.DateTimeFormat("pt-BR", {
    month: "short",
  })
    .format(date)
    .replace(".", "");

  return `${month}/${String(date.getFullYear()).slice(2)}`;
}

function formatDayMonth(date: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
  }).format(date);
}

/* ------------------------------------------------------------------ */
/* Agrupamento por semana ou mes                                       */
/* ------------------------------------------------------------------ */

function bucketStart(date: Date, monthly: boolean) {
  if (monthly) {
    return new Date(date.getFullYear(), date.getMonth(), 1);
  }

  return addDays(startOfDay(date), -date.getDay());
}

function buildBuckets(range: Range, rows: Row[]) {
  const monthly = diffDays(range.from, range.to) > 62;

  const buckets = new Map<number, Bucket>();

  let cursor = bucketStart(range.from, monthly);

  while (cursor < range.to) {
    const start = new Date(cursor);

    const next = monthly
      ? new Date(start.getFullYear(), start.getMonth() + 1, 1)
      : addDays(start, 7);

    buckets.set(start.getTime(), {
      key: start.getTime(),
      start,
      label: monthly
        ? formatMonthLabel(start)
        : formatDayMonth(start),
      title: monthly
        ? formatMonthLabel(start)
        : `Semana de ${formatDayMonth(start)} a ${formatDayMonth(
            addDays(start, 6),
          )}`,
      completed: 0,
      open: 0,
      cancelled: 0,
      byPsychologist: 0,
      expired: 0,
      revenue: 0,
    });

    cursor = next;
  }

  for (const row of rows) {
    const key = bucketStart(new Date(row.date), monthly).getTime();
    const bucket = buckets.get(key);

    if (!bucket) {
      continue;
    }

    if (row.status === "CANCELLED") {
      bucket.cancelled += 1;

      if (row.cancelReason === "BY_PSYCHOLOGIST") {
        bucket.byPsychologist += 1;
      }

      if (row.cancelReason === "UNPAID_EXPIRED") {
        bucket.expired += 1;
      }
    } else if (row.status === "COMPLETED") {
      bucket.completed += 1;
    } else {
      bucket.open += 1;
    }

    if (row.payment?.status === "PAID") {
      bucket.revenue += Number(row.payment.amount);
    }
  }

  return {
    monthly,
    items: [...buckets.values()].sort((a, b) => a.key - b.key),
  };
}

/* ------------------------------------------------------------------ */
/* Lista de barras (distribuicoes)                                     */
/* ------------------------------------------------------------------ */

function BarList({
  items,
  total,
}: {
  items: BarItem[];
  total: number;
}) {
  if (items.length === 0 || total === 0) {
    return (
      <div className="reports-empty">Sem dados no período.</div>
    );
  }

  return (
    <ul className="reports-bars">
      {items.map((item) => {
        const percent = (item.value / total) * 100;

        return (
          <li key={item.key}>
            <div className="reports-bars-head">
              <span>{item.label}</span>

              <strong>
                {item.value}{" "}
                <small>({percent.toFixed(0)}%)</small>
              </strong>
            </div>

            <div className="reports-bars-track">
              <div
                className="reports-bars-fill"
                style={{ width: `${percent}%` }}
              />
            </div>

            {item.note && (
              <small className="reports-bars-note">
                {item.note}
              </small>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PsychologistReports() {
  const navigate = useNavigate();

  const now = new Date();

  const [preset, setPreset] = useState<Preset>("THIS_MONTH");

  const [customFrom, setCustomFrom] = useState(() =>
    toInputValue(new Date(now.getFullYear(), now.getMonth(), 1)),
  );

  const [customTo, setCustomTo] = useState(() =>
    toInputValue(startOfDay(now)),
  );

  const [data, setData] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const resolved = useMemo(
    () => resolveRange(preset, customFrom, customTo),
    [preset, customFrom, customTo],
  );

  const fromMs = resolved.range?.from.getTime() ?? null;
  const toMs = resolved.range?.to.getTime() ?? null;

  useEffect(() => {
    if (fromMs === null || toMs === null) {
      setData(null);
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function loadReport(from: number, to: number) {
      const token = localStorage.getItem("psicode_token");

      if (!token) {
        navigate("/login");
        return;
      }

      try {
        setLoading(true);
        setMessage("");

        const query = new URLSearchParams({
          from: new Date(from).toISOString(),
          to: new Date(to).toISOString(),
        });

        const response = await fetch(
          `${API_URL}/reports?${query.toString()}`,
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

        const body = await response.json().catch(() => null);

        if (!response.ok) {
          throw new Error(
            body?.message || "Erro ao gerar relatório",
          );
        }

        if (!cancelled) {
          setData(body);
        }
      } catch (error) {
        console.error(error);

        if (!cancelled) {
          setMessage(
            error instanceof Error
              ? error.message
              : "Não foi possível gerar o relatório.",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadReport(fromMs, toMs);

    /*
     * Evita que uma resposta antiga sobrescreva a de um
     * periodo escolhido depois.
     */
    return () => {
      cancelled = true;
    };
  }, [fromMs, toMs, navigate]);

  /* ---------------------------------------------------------------- */
  /* Indicadores                                                       */
  /* ---------------------------------------------------------------- */

  const metrics = useMemo(() => {
    const rows = data?.appointments ?? [];

    const total = rows.length;

    const cancelledRows = rows.filter(
      (row) => row.status === "CANCELLED",
    );

    const cancelled = cancelledRows.length;

    const byPsychologist = cancelledRows.filter(
      (row) => row.cancelReason === "BY_PSYCHOLOGIST",
    ).length;

    const expired = cancelledRows.filter(
      (row) => row.cancelReason === "UNPAID_EXPIRED",
    ).length;

    /*
     * Cancelamentos anteriores ao registro de motivo.
     */
    const unknown = cancelled - byPsychologist - expired;

    /*
     * Taxa de cancelamento: canceladas pela psicologa sobre as
     * consultas com desfecho conhecido. Reservas vencidas ficam
     * de fora (nunca chegaram a ser consultas) e as sem motivo
     * tambem (nao da para classificar).
     */
    const rateBase = total - expired - unknown;

    const completedRows = rows.filter(
      (row) => row.status === "COMPLETED",
    );

    let received = 0;
    let toReceive = 0;
    let paidCount = 0;
    let refundCount = 0;

    for (const row of rows) {
      if (!row.payment) {
        continue;
      }

      const amount = Number(row.payment.amount);

      if (row.payment.status === "PAID") {
        received += amount;
        paidCount += 1;

        if (row.status === "CANCELLED") {
          refundCount += 1;
        }
      }

      if (
        row.payment.status === "PENDING" &&
        row.status !== "CANCELLED"
      ) {
        toReceive += amount;
      }
    }

    return {
      total,
      cancelled,
      byPsychologist,
      expired,
      unknown,
      completed: completedRows.length,
      cancelRate:
        rateBase > 0 ? (byPsychologist / rateBase) * 100 : 0,
      patientsServed: new Set(
        completedRows.map((row) => row.patientId),
      ).size,
      received,
      toReceive,
      paidCount,
      refundCount,
      ticket: paidCount > 0 ? received / paidCount : 0,
    };
  }, [data]);

  /* ---------------------------------------------------------------- */
  /* Grafico e tabela por periodo                                      */
  /* ---------------------------------------------------------------- */

  const series = useMemo(() => {
    if (!resolved.range) {
      return { monthly: false, items: [] as Bucket[], max: 0 };
    }

    const built = buildBuckets(
      resolved.range,
      data?.appointments ?? [],
    );

    const max = Math.max(
      ...built.items.map(
        (item) => item.completed + item.open + item.cancelled,
      ),
      0,
    );

    return { ...built, max };
  }, [resolved.range, data]);

  /* ---------------------------------------------------------------- */
  /* Distribuicoes (consultas ativas = nao canceladas)                 */
  /* ---------------------------------------------------------------- */

  const distributions = useMemo(() => {
    const rows = data?.appointments ?? [];

    const active = rows.filter(
      (row) => row.status !== "CANCELLED",
    );

    const online = active.filter(
      (row) => row.modality === "ONLINE",
    ).length;

    const modality: BarItem[] = [
      { key: "ONLINE", label: "Online", value: online },
      {
        key: "IN_PERSON",
        label: "Presencial",
        value: active.length - online,
      },
    ];

    const serviceMap = new Map<
      string,
      { count: number; revenue: number }
    >();

    for (const row of active) {
      const entry = serviceMap.get(row.service.name) ?? {
        count: 0,
        revenue: 0,
      };

      entry.count += 1;

      if (row.payment?.status === "PAID") {
        entry.revenue += Number(row.payment.amount);
      }

      serviceMap.set(row.service.name, entry);
    }

    const services: BarItem[] = [...serviceMap.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .map(([name, entry]) => ({
        key: name,
        label: name,
        value: entry.count,
        note: `Recebido: ${formatCurrency(entry.revenue)}`,
      }));

    const weekdayCounts = new Array(7).fill(0) as number[];

    for (const row of active) {
      weekdayCounts[new Date(row.date).getDay()] += 1;
    }

    /*
     * Terca a sexta sempre aparecem; os outros dias so quando
     * existir consulta (por exemplo, uma consulta antiga).
     */
    const weekdays: BarItem[] = weekdayCounts
      .map((value, day) => ({
        key: String(day),
        label: WEEKDAY_LABELS[day],
        value,
        day,
      }))
      .filter((item) => (item.day >= 2 && item.day <= 5) || item.value > 0)
      .map(({ key, label, value }) => ({ key, label, value }));

    const countStatus = (status: AppointmentStatus) =>
      rows.filter((row) => row.status === status).length;

    /*
     * O cancelamento aparece dividido por motivo. A linha
     * "sem motivo registrado" so existe quando ha cancelamentos
     * antigos no periodo.
     */
    const statuses: BarItem[] = [
      {
        key: "PENDING",
        label: "Aguardando pagamento",
        value: countStatus("PENDING"),
      },
      {
        key: "CONFIRMED",
        label: "Confirmada",
        value: countStatus("CONFIRMED"),
      },
      {
        key: "COMPLETED",
        label: "Concluída",
        value: countStatus("COMPLETED"),
      },
      {
        key: "BY_PSYCHOLOGIST",
        label: "Cancelada pela psicóloga",
        value: metrics.byPsychologist,
      },
      {
        key: "UNPAID_EXPIRED",
        label: "Reserva vencida (sem pagamento)",
        value: metrics.expired,
      },
    ];

    if (metrics.unknown > 0) {
      statuses.push({
        key: "UNKNOWN",
        label: "Cancelada (sem motivo registrado)",
        value: metrics.unknown,
      });
    }

    return {
      activeTotal: active.length,
      modality,
      services,
      weekdays,
      statuses,
    };
  }, [data, metrics]);

  /* ---------------------------------------------------------------- */
  /* Exportar CSV                                                      */
  /* ---------------------------------------------------------------- */

  function exportCsv() {
    if (!resolved.range) {
      return;
    }

    const header = [
      series.monthly ? "Mês" : "Semana (início)",
      "Total de consultas",
      "Realizadas",
      "Em aberto",
      "Canceladas",
      "Canceladas pela psicóloga",
      "Reservas vencidas",
      "Receita (R$)",
    ];

    const lines = series.items.map((item) => [
      item.title,
      String(item.completed + item.open + item.cancelled),
      String(item.completed),
      String(item.open),
      String(item.cancelled),
      String(item.byPsychologist),
      String(item.expired),
      item.revenue.toFixed(2).replace(".", ","),
    ]);

    /*
     * Separador ";" e BOM UTF-8: o Excel brasileiro abre
     * direto, com acentos e colunas corretos.
     */
    const csv =
      "\uFEFF" +
      [header, ...lines]
        .map((line) =>
          line
            .map((cell) => `"${cell.replace(/"/g, '""')}"`)
            .join(";"),
        )
        .join("\r\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    const lastDay = addDays(resolved.range.to, -1);

    link.href = url;

    link.download = `relatorio-psicode-${toInputValue(
      resolved.range.from,
    )}_a_${toInputValue(lastDay)}.csv`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(url);
  }

  const periodTitle = resolved.range
    ? `${formatDate(resolved.range.from)} a ${formatDate(
        addDays(resolved.range.to, -1),
      )}`
    : "";

  const hasData = metrics.total > 0;

  return (
    <main className="psychologist-page">
      <PsychologistSidebar />

      <section className="psychologist-content">
        <header className="psychologist-topbar">
          <div>
            <span>Análise</span>

            <h1>Relatórios</h1>

            <p>
              {periodTitle
                ? `Período: ${periodTitle}`
                : "Escolha um período para ver os indicadores."}
            </p>
          </div>

          <button
            className="psychologist-primary-button"
            onClick={exportCsv}
            disabled={!hasData}
          >
            Exportar CSV
          </button>
        </header>

        <section className="psychologist-panel reports-period">
          <div className="psychologist-filters">
            {(Object.keys(PRESET_LABELS) as Preset[]).map(
              (option) => (
                <button
                  key={option}
                  className={preset === option ? "active" : ""}
                  onClick={() => setPreset(option)}
                >
                  {PRESET_LABELS[option]}
                </button>
              ),
            )}
          </div>

          {preset === "CUSTOM" && (
            <div className="reports-custom">
              <label>
                <span>De</span>

                <input
                  type="date"
                  value={customFrom}
                  onChange={(event) =>
                    setCustomFrom(event.target.value)
                  }
                />
              </label>

              <label>
                <span>Até</span>

                <input
                  type="date"
                  value={customTo}
                  onChange={(event) =>
                    setCustomTo(event.target.value)
                  }
                />
              </label>
            </div>
          )}
        </section>

        {resolved.error && (
          <div className="psychologist-message reports-error">
            {resolved.error}
          </div>
        )}

        {message && (
          <div className="psychologist-message reports-error">
            {message}
          </div>
        )}

        <section className="psychologist-stats reports-stats">
          <article>
            <span>Total de consultas</span>

            <strong>{metrics.total}</strong>

            <small>Todas, inclusive canceladas</small>
          </article>

          <article>
            <span>Realizadas</span>

            <strong>{metrics.completed}</strong>

            <small>Sessões concluídas</small>
          </article>

          <article>
            <span>Canceladas</span>

            <strong>{metrics.cancelled}</strong>

            <small>
              Taxa de cancelamento{" "}
              {formatPercent(metrics.cancelRate)}
            </small>

            <small>
              Pela psicóloga: {metrics.byPsychologist} · Vencidas:{" "}
              {metrics.expired}
              {metrics.unknown > 0
                ? ` · Sem motivo: ${metrics.unknown}`
                : ""}
            </small>
          </article>

          <article>
            <span>Pacientes atendidos</span>

            <strong>{metrics.patientsServed}</strong>

            <small>Com sessão concluída</small>
          </article>
        </section>

        <section className="psychologist-stats reports-stats">
          <article>
            <span>Receita recebida</span>

            <strong>{formatCurrency(metrics.received)}</strong>

            <small>
              {metrics.paidCount === 1
                ? "1 pagamento confirmado"
                : `${metrics.paidCount} pagamentos confirmados`}
            </small>
          </article>

          <article>
            <span>A receber</span>

            <strong>{formatCurrency(metrics.toReceive)}</strong>

            <small>Consultas ativas sem pagamento</small>
          </article>

          <article>
            <span>Ticket médio</span>

            <strong>{formatCurrency(metrics.ticket)}</strong>

            <small>Por pagamento confirmado</small>
          </article>

          <article>
            <span>Novos pacientes</span>

            <strong>{data?.newPatients ?? 0}</strong>

            <small>Cadastros no período</small>
          </article>
        </section>

        {metrics.refundCount > 0 && (
          <div className="reports-alert">
            {metrics.refundCount === 1
              ? "1 consulta cancelada já havia sido paga e entra na receita recebida. O valor precisa ser devolvido ou tratado com o paciente."
              : `${metrics.refundCount} consultas canceladas já haviam sido pagas e entram na receita recebida. Os valores precisam ser devolvidos ou tratados com os pacientes.`}
          </div>
        )}

        <section className="psychologist-panel">
          <div className="psychologist-panel-header">
            <div>
              <span>Evolução</span>

              <h2>
                Consultas por{" "}
                {series.monthly ? "mês" : "semana"}
              </h2>
            </div>
          </div>

          {loading ? (
            <div className="psychologist-empty">
              Gerando relatório...
            </div>
          ) : !resolved.range ? (
            <div className="psychologist-empty">
              <strong>Período inválido</strong>

              <p>Ajuste as datas para ver o relatório.</p>
            </div>
          ) : !hasData ? (
            <div className="psychologist-empty">
              <strong>Nenhuma consulta no período</strong>

              <p>
                Escolha outro período para ver os indicadores.
              </p>
            </div>
          ) : (
            <>
              <div className="reports-chart">
                <div className="reports-chart-inner">
                  {series.items.map((item) => {
                    const total =
                      item.completed + item.open + item.cancelled;

                    const height = (value: number) =>
                      series.max > 0
                        ? (value / series.max) * 100
                        : 0;

                    return (
                      <div
                        key={item.key}
                        className="reports-col"
                        title={`${item.title}: ${total} consulta(s)`}
                      >
                        <span className="reports-col-value">
                          {total}
                        </span>

                        <div className="reports-col-track">
                          <div
                            className="reports-seg completed"
                            style={{
                              height: `${height(item.completed)}%`,
                            }}
                          />

                          <div
                            className="reports-seg open"
                            style={{
                              height: `${height(item.open)}%`,
                            }}
                          />

                          <div
                            className="reports-seg cancelled"
                            style={{
                              height: `${height(item.cancelled)}%`,
                            }}
                          />
                        </div>

                        <span className="reports-col-label">
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="reports-legend">
                <span>
                  <i className="reports-dot completed" />
                  Realizadas
                </span>

                <span>
                  <i className="reports-dot open" />
                  Em aberto
                </span>

                <span>
                  <i className="reports-dot cancelled" />
                  Canceladas
                </span>
              </div>

              <div className="psychologist-table-wrapper">
                <table className="psychologist-table reports-table">
                  <thead>
                    <tr>
                      <th>
                        {series.monthly ? "Mês" : "Semana"}
                      </th>
                      <th>Total</th>
                      <th>Realizadas</th>
                      <th>Em aberto</th>
                      <th>Canceladas</th>
                      <th>Pela psicóloga</th>
                      <th>Reserva vencida</th>
                      <th>Receita</th>
                    </tr>
                  </thead>

                  <tbody>
                    {series.items.map((item) => (
                      <tr key={item.key}>
                        <td>{item.title}</td>

                        <td>
                          {item.completed +
                            item.open +
                            item.cancelled}
                        </td>

                        <td>{item.completed}</td>
                        <td>{item.open}</td>
                        <td>{item.cancelled}</td>
                        <td>{item.byPsychologist}</td>
                        <td>{item.expired}</td>

                        <td>{formatCurrency(item.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>

        <div className="reports-grid">
          <section className="psychologist-panel">
            <div className="psychologist-panel-header">
              <div>
                <span>Atendimentos</span>

                <h2>Por modalidade</h2>
              </div>
            </div>

            <BarList
              items={distributions.modality}
              total={distributions.activeTotal}
            />
          </section>

          <section className="psychologist-panel">
            <div className="psychologist-panel-header">
              <div>
                <span>Atendimentos</span>

                <h2>Por dia da semana</h2>
              </div>
            </div>

            <BarList
              items={distributions.weekdays}
              total={distributions.activeTotal}
            />
          </section>

          <section className="psychologist-panel">
            <div className="psychologist-panel-header">
              <div>
                <span>Atendimentos</span>

                <h2>Por serviço</h2>
              </div>
            </div>

            <BarList
              items={distributions.services}
              total={distributions.activeTotal}
            />
          </section>

          <section className="psychologist-panel">
            <div className="psychologist-panel-header">
              <div>
                <span>Consultas</span>

                <h2>Por situação</h2>
              </div>
            </div>

            <BarList
              items={distributions.statuses}
              total={metrics.total}
            />
          </section>
        </div>

        <p className="reports-note">
          Atendimentos por modalidade, dia e serviço consideram só
          consultas não canceladas. A taxa de cancelamento é o
          número de consultas canceladas pela psicóloga dividido
          pelas consultas com desfecho conhecido: reservas vencidas
          sem pagamento e cancelamentos anteriores ao registro de
          motivo ficam fora do cálculo. A receita segue a data da
          consulta, como na tela Financeiro.
        </p>
      </section>
    </main>
  );
}

export default PsychologistReports;