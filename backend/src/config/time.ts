/*
 * FUSO HORARIO DO CONSULTORIO
 *
 * Todos os horarios de atendimento (08:00, 14:00...) sao
 * horarios de Brasilia, independente do fuso do servidor.
 *
 * O Brasil nao tem horario de verao desde 2019, entao o
 * deslocamento fixo de -03:00 e seguro. Se o horario de verao
 * voltar, e so este arquivo que precisa mudar.
 */
export const CLINIC_UTC_OFFSET = "-03:00";

const OFFSET_MS = -3 * 60 * 60 * 1000;

const LOCAL_DATE_TIME =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/*
 * Confere se a data existe no calendario (rejeita 2026-02-31).
 */
export function isRealDate(value: string) {
  if (!DATE_ONLY.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
}

/*
 * Converte o texto enviado pelo frontend em um instante.
 *
 * - "2026-12-01T09:00:00" (sem fuso): horario de Brasilia.
 * - Com "Z" ou deslocamento (+/-hh:mm): respeitado como veio.
 * - Qualquer outra coisa: retorna null.
 */
export function parseClinicDateTime(value: unknown): Date | null {
  if (typeof value !== "string") {
    return null;
  }

  const text = value.trim();

  const local = LOCAL_DATE_TIME.exec(text);

  if (local) {
    const [, date, hour, minute, second = "00"] = local;

    if (
      !isRealDate(date) ||
      Number(hour) > 23 ||
      Number(minute) > 59 ||
      Number(second) > 59
    ) {
      return null;
    }

    return new Date(
      `${date}T${hour}:${minute}:${second}${CLINIC_UTC_OFFSET}`,
    );
  }

  if (HAS_ZONE.test(text)) {
    const parsed = new Date(text);

    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  return null;
}

/*
 * Instante de um horario ("YYYY-MM-DD" + "HH:mm") em Brasilia.
 */
export function clinicInstant(date: string, time: string) {
  return new Date(`${date}T${time}:00${CLINIC_UTC_OFFSET}`);
}

/*
 * Inicio e fim (exclusivo) de um dia em Brasilia.
 */
export function clinicDayRange(date: string) {
  const start = new Date(`${date}T00:00:00${CLINIC_UTC_OFFSET}`);

  return {
    start,
    end: new Date(start.getTime() + 24 * 60 * 60 * 1000),
  };
}

/*
 * Dia da semana (0 = domingo) de uma data de calendario.
 * Nao depende de fuso: o dia da semana de "2026-12-01" e o
 * mesmo em qualquer lugar.
 */
export function clinicDayOfWeek(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/*
 * Dia da semana e minutos desde a meia-noite de um instante,
 * vistos em Brasilia.
 */
export function clinicParts(instant: Date) {
  const shifted = new Date(instant.getTime() + OFFSET_MS);

  return {
    dayOfWeek: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

export function timeToMinutes(time: string) {
  const [hour, minute] = time.split(":").map(Number);

  return hour * 60 + (minute || 0);
}