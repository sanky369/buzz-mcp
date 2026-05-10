import express from "express";
import cors from "cors";
import crypto from "node:crypto";
import { mutationTool, ToolName, toolSchemas, validateToolCall } from "./toolSchemas.js";
import { handlePlanningTool } from "./planningHandlers.js";

export type JobStatus = "queued" | "leased" | "completed" | "failed";

export interface PremiereJob {
  id: string;
  tool: ToolName;
  args: unknown;
  status: JobStatus;
  createdAt: string;
  leasedAt?: string;
  completedAt?: string;
  result?: unknown;
  error?: string;
  mutation: boolean;
  idempotencyKey: string;
}

export class JobBroker {
  private jobs = new Map<string, PremiereJob>();
  private queue: string[] = [];
  private activeMutationJobId: string | null = null;

  enqueue(tool: ToolName, args: unknown, idempotencyKey?: string): PremiereJob {
    const key = idempotencyKey ?? this.defaultIdempotencyKey(tool, args);
    const existing = Array.from(this.jobs.values()).find((job) => job.idempotencyKey === key);
    if (existing) return existing;

    const job: PremiereJob = {
      id: crypto.randomUUID(),
      tool,
      args,
      status: "queued",
      createdAt: new Date().toISOString(),
      mutation: mutationTool(tool),
      idempotencyKey: key
    };
    this.jobs.set(job.id, job);
    this.queue.push(job.id);
    return job;
  }

  leaseNext(): PremiereJob | null {
    for (const jobId of this.queue) {
      const job = this.jobs.get(jobId);
      if (!job || job.status !== "queued") continue;
      if (job.mutation && this.activeMutationJobId) continue;
      job.status = "leased";
      job.leasedAt = new Date().toISOString();
      if (job.mutation) this.activeMutationJobId = job.id;
      return job;
    }
    return null;
  }

  complete(id: string, result: unknown): PremiereJob | null {
    const job = this.jobs.get(id);
    if (!job) return null;
    job.status = "completed";
    job.completedAt = new Date().toISOString();
    job.result = result;
    if (this.activeMutationJobId === id) this.activeMutationJobId = null;
    return job;
  }

  fail(id: string, error: string): PremiereJob | null {
    const job = this.jobs.get(id);
    if (!job) return null;
    job.status = "failed";
    job.completedAt = new Date().toISOString();
    job.error = error;
    if (this.activeMutationJobId === id) this.activeMutationJobId = null;
    return job;
  }

  get(id: string): PremiereJob | null {
    return this.jobs.get(id) ?? null;
  }

  all(): PremiereJob[] {
    return Array.from(this.jobs.values());
  }

  private defaultIdempotencyKey(tool: ToolName, args: unknown): string {
    return crypto.createHash("sha256").update(`${tool}:${JSON.stringify(args)}`).digest("hex");
  }
}

export function startJobBroker(port = 48731): JobBroker {
  const broker = new JobBroker();
  const app = express();
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: "25mb" }));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, queued: broker.all().filter((job) => job.status === "queued").length });
  });

  app.get("/jobs/next", (_req, res) => {
    const job = broker.leaseNext();
    if (!job) {
      res.status(204).end();
      return;
    }
    res.json(job);
  });

  app.get("/jobs", (_req, res) => {
    res.json(broker.all().slice(-50));
  });

  app.post("/jobs", async (req, res) => {
    const tool = req.body?.tool as ToolName;
    if (!tool || !(tool in toolSchemas)) {
      res.status(400).json({ error: "INVALID_TOOL" });
      return;
    }
    try {
      const args = validateToolCall(tool, req.body?.args ?? {});
      if (!mutationTool(tool)) {
        const result = await handlePlanningTool(tool, args);
        res.json({
          id: crypto.randomUUID(),
          tool,
          args,
          status: "completed",
          createdAt: new Date().toISOString(),
          mutation: false,
          result: result.payload
        });
        return;
      }
      const job = broker.enqueue(tool, args, req.body?.idempotencyKey);
      res.json(job);
    } catch (error) {
      res.status(400).json({ error: "INVALID_ARGUMENTS", detail: String(error) });
    }
  });

  app.get("/jobs/:id", (req, res) => {
    const job = broker.get(req.params.id);
    if (!job) {
      res.status(404).json({ error: "JOB_NOT_FOUND" });
      return;
    }
    res.json(job);
  });

  app.post("/jobs/:id/complete", (req, res) => {
    const job = broker.complete(req.params.id, req.body);
    if (!job) {
      res.status(404).json({ error: "JOB_NOT_FOUND" });
      return;
    }
    res.json(job);
  });

  app.post("/jobs/:id/fail", (req, res) => {
    const job = broker.fail(req.params.id, String(req.body?.error ?? "Unknown Premiere execution error"));
    if (!job) {
      res.status(404).json({ error: "JOB_NOT_FOUND" });
      return;
    }
    res.json(job);
  });

  app.listen(port, "127.0.0.1", () => {
    console.error(`Premiere job broker listening on http://127.0.0.1:${port}`);
  });

  return broker;
}
