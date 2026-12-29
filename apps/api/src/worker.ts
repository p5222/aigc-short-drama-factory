import "./config/env.js";
import { createServer } from "node:http";
import { prisma } from "./db/client.js";
import { ensureStorageBuckets } from "./storage/objectStorage.js";
import { recoverCreationDispatches } from "./queue/creationDispatch.js";
import { closeGenerationWorker, generationQueue, generationQueueEvents, getGenerationWorkerReady, startGenerationWorker } from "./queue/generationQueue.js";
import { generationRuntimePolicy, integerSetting } from "./queue/runtimePolicy.js";
import { startWorkerPresence } from "./queue/workerPresence.js";
import { closeMediaWorker, getMediaWorkerReady, mediaQueue, recoverMediaDispatches, startMediaWorker } from "./queue/mediaQueue.js";

// Same processor, DB leases and billing code as embedded mode. This entry point
// moves generation away from HTTP request handling without a second task store.
generationRuntimePolicy();
const port = integerSetting(process.env, "GENERATION_WORKER_HEALTH_PORT", 4001, 65_535);
let stopping = false;
let stopPresence: (() => Promise<void>) | undefined;
let recovery: Promise<void> | undefined;
let recoveryTimer: ReturnType<typeof setInterval> | undefined;
const server = createServer((req, res) => {
  if (req.url !== "/ready") { res.writeHead(404).end(); return; }
  const ok = !stopping && getGenerationWorkerReady() && getMediaWorkerReady();
  res.writeHead(ok ? 200 : 503, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify({ ok, revision: process.env.APP_REVISION || "development" }));
});
const recover = () => {
  if (stopping || recovery) return;
  recovery = Promise.all([recoverCreationDispatches(), recoverMediaDispatches()]).then(() => undefined)
    .catch(() => console.warn("[generation worker] dispatch recovery will retry"))
    .finally(() => { recovery = undefined; });
};

async function shutdown(exitCode: number) {
  if (stopping) return;
  stopping = true;
  if (recoveryTimer) clearInterval(recoveryTimer);
  // Long/unknown provider calls remain protected by the persistent submission
  // marker on forced shutdown; a new process must never blindly submit again.
  const deadline = setTimeout(() => process.exit(1), 50_000);
  deadline.unref();
  let failed = false;
  await startup.catch(() => undefined);
  if (server.listening) server.close();
  try { await stopPresence?.(); } catch { failed = true; }
  await recovery;
  try { await closeGenerationWorker(); } catch { failed = true; }
  try { await closeMediaWorker(); } catch { failed = true; }
  const results = await Promise.allSettled([
    generationQueue.close(), generationQueueEvents.close(), mediaQueue.close(), prisma.$disconnect()
  ]);
  clearTimeout(deadline);
  if (failed || results.some(result => result.status === "rejected")) process.exit(1);
  process.exitCode = exitCode;
}

const startup = (async () => {
  await ensureStorageBuckets();
  if (stopping) return;
  await prisma.$queryRaw`SELECT 1`;
  if (stopping) return;
  await startGenerationWorker();
  await startMediaWorker();
  if (!stopping) {
    stopPresence = await startWorkerPresence(await generationQueue.backend.client, () => !stopping && getGenerationWorkerReady() && getMediaWorkerReady());
    if (stopping) return;
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "0.0.0.0", resolve);
    });
    if (stopping) return;
    recover();
    recoveryTimer = setInterval(recover, 15_000);
    recoveryTimer.unref();
    console.log("[generation worker] ready");
  }
})();

process.once("SIGTERM", () => { void shutdown(0); });
process.once("SIGINT", () => { void shutdown(0); });

try { await startup; } catch {
  console.error("[generation worker] startup failed");
  await shutdown(1);
}
