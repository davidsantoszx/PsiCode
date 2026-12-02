/*
 * LIMITE DE TENTATIVAS (em memoria)
 *
 * Cada chave (por exemplo "login:IP:email") conta tentativas
 * dentro de uma janela de tempo que comeca na primeira.
 *
 * Limites:
 * - Reiniciar o servidor zera os contadores.
 * - Nao e compartilhado entre varias instancias do servidor.
 *   Para varias instancias, o contador precisa ir para um
 *   armazenamento comum (por exemplo, Redis).
 */

type Entry = {
  count: number;
  resetAt: number;
};

const entries = new Map<string, Entry>();

export const MINUTE = 60 * 1000;

function current(key: string) {
  const entry = entries.get(key);

  if (!entry) {
    return null;
  }

  if (entry.resetAt <= Date.now()) {
    entries.delete(key);
    return null;
  }

  return entry;
}

/*
 * Segundos que faltam para a chave ser liberada, ou 0 se ela
 * ainda nao atingiu o limite.
 */
export function secondsUntilUnblocked(
  key: string,
  limit: number,
) {
  const entry = current(key);

  if (!entry || entry.count < limit) {
    return 0;
  }

  return Math.max(
    1,
    Math.ceil((entry.resetAt - Date.now()) / 1000),
  );
}

/*
 * Registra uma tentativa. A janela comeca na primeira.
 */
export function recordHit(key: string, windowMs: number) {
  const entry = current(key);

  if (entry) {
    entry.count += 1;
    return;
  }

  entries.set(key, {
    count: 1,
    resetAt: Date.now() + windowMs,
  });
}

export function clearHits(key: string) {
  entries.delete(key);
}

export function blockedMessage(seconds: number) {
  const minutes = Math.ceil(seconds / 60);

  return `Muitas tentativas. Tente novamente em ${minutes} minuto(s).`;
}

/*
 * Limpeza periodica das chaves vencidas. O unref() evita que
 * este temporizador impeca o servidor de encerrar.
 */
setInterval(() => {
  const now = Date.now();

  for (const [key, entry] of entries) {
    if (entry.resetAt <= now) {
      entries.delete(key);
    }
  }
}, 5 * MINUTE).unref();