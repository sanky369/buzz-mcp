import { startJobBroker } from "./jobBroker.js";

const port = Number(process.env.PREMIERE_BRIDGE_PORT ?? 48731);
startJobBroker(port);

async function main() {
  const base = `http://127.0.0.1:${port}`;
  await waitForHealth(base);

  const createResponse = await fetch(`${base}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool: "create_review_marker",
      args: {
        sequence: { duplicateBeforeEdit: false },
        timeSeconds: 0,
        message: "Smoke marker",
        durationSeconds: 0.25
      }
    })
  });
  if (!createResponse.ok) throw new Error(`Job creation failed: ${createResponse.status}`);
  const created: any = await createResponse.json();
  if (!created.id || created.status !== "queued") throw new Error("Created job did not enter queued state.");

  const leaseResponse = await fetch(`${base}/jobs/next`);
  if (!leaseResponse.ok) throw new Error(`Lease failed: ${leaseResponse.status}`);
  const leased: any = await leaseResponse.json();
  if (leased.id !== created.id || leased.status !== "leased") throw new Error("Leased job does not match created job.");

  const completeResponse = await fetch(`${base}/jobs/${created.id}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ok: true, smoke: true })
  });
  if (!completeResponse.ok) throw new Error(`Completion failed: ${completeResponse.status}`);
  const completed: any = await completeResponse.json();
  if (completed.status !== "completed") throw new Error("Job did not complete.");

  console.log(JSON.stringify({ ok: true, jobId: created.id }, null, 2));
  process.exit(0);
}

async function waitForHealth(base: string) {
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error("Broker did not become healthy.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

