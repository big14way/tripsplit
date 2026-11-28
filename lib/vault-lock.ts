// The Agent Vault plan allows one browser session at a time, so search and booking share one lock.
const g = globalThis as { __vaultBusy?: boolean };
export const vaultLock = {
  take() { if (g.__vaultBusy) return false; g.__vaultBusy = true; return true; },
  release() { g.__vaultBusy = false; },
};
export const ndjson = { "content-type": "application/x-ndjson", "cache-control": "no-store" };
const enc = new TextEncoder();
export const line = (o: unknown) => enc.encode(JSON.stringify(o) + "\n");

/** Turns an async generator of events into a streamed response, releasing the lock when it ends or the visitor leaves. */
export function streamEvents<T>(gen: AsyncGenerator<T, void, void>, onEvent?: (ev: T) => void) {
  const it = gen[Symbol.asyncIterator]();
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await it.next();
        if (done) { vaultLock.release(); controller.close(); return; }
        onEvent?.(value as T);
        controller.enqueue(line(value));
      } catch { vaultLock.release(); controller.enqueue(line({ error: "The agent stopped unexpectedly." })); controller.close(); }
    },
    async cancel() { try { await it.return?.(undefined); } finally { vaultLock.release(); } },
  }), { headers: ndjson });
}
