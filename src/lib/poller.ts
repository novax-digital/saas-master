import { syncAllDue } from "./sync";

declare global {
  // eslint-disable-next-line no-var
  var __smPoller: { started: boolean; running: boolean } | undefined;
}

const TICK_MS = 30_000;

/** Startet den Hintergrund-Sync. Idempotent (Dev-Hot-Reload-sicher). */
export function startPoller(): void {
  // Auf Vercel übernimmt der Cron-Endpunkt /api/cron/sync — kein Prozess-Timer in Lambdas
  if (process.env.VERCEL) return;
  if (globalThis.__smPoller?.started) return;
  globalThis.__smPoller = { started: true, running: false };

  const tick = async () => {
    const state = globalThis.__smPoller!;
    if (state.running) return; // Überlappende Läufe vermeiden
    state.running = true;
    try {
      const results = await syncAllDue();
      for (const r of results) {
        if (!r.ok) console.error(`[sync] ${r.name}: ${r.error}`);
        else if (r.newEvents > 0) console.log(`[sync] ${r.name}: ${r.newEvents} neue Ereignisse`);
      }
    } catch (e) {
      console.error("[poller]", e);
    } finally {
      state.running = false;
    }
  };

  setInterval(tick, TICK_MS);
  setTimeout(tick, 5_000);
  console.log("[poller] Hintergrund-Sync gestartet (Tick alle 30 s)");
}
