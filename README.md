# Premiere MCP Automation Bridge

Premiere-runnable MCP bridge for driving Adobe Premiere Pro timeline edits from Claude Code through structured tool calls.

The system is deliberately non-destructive:

- MCP tools create structured edit intents.
- A Node.js bridge validates and queues jobs.
- A CEP panel running inside Premiere polls the bridge and executes ExtendScript.
- ExtendScript writes edits into duplicated sequences, labeled tracks, and project bins so a human editor can take over safely.

## Layout

- `docs/architecture.md` - system design, concurrency model, handoff strategy, and operational flow.
- `docs/runbook.md` - install, run, Claude MCP configuration, and end-to-end checks.
- `docs/install-on-another-machine.md` - step-by-step install instructions for another Premiere machine.
- `docs/edit-with-claude-code.md` - how to connect Claude Code to the Premiere MCP server and issue edit prompts.
- `docs/editing-detection-pipeline.md` - how transcription, silence detection, duplicate speech, retake detection, and edit ranges work.
- `docs/product-readiness.md` - demo readiness, commercial gaps, and sellable positioning.
- `docs/tool-verification.md` - current tool coverage, live-tested surfaces, and known limits.
- `schemas/premiere-tools.schema.json` - JSON Schema definitions for the editorial tools.
- `mcp-server/src/server.ts` - MCP server exposing the tools to Claude Code.
- `mcp-server/src/jobBroker.ts` - localhost job queue used by the CEP panel.
- `mcp-server/src/toolSchemas.ts` - TypeScript schemas and validation.
- `cep-panel/js/main.js` - CEP-side polling bridge that calls `evalScript`.
- `cep-panel/jsx/premiereAutomation.jsx` - primary ExtendScript functions for timeline modification.
- `scripts/install-cep-extension.mjs` - copies the CEP extension into the user-level Adobe CEP folder.
- `scripts/package-release.mjs` - creates a release folder and zip.
- `examples/tool-calls.jsonl` - sample tool calls for smoke testing.

## Execution Model

1. Claude Code calls a named MCP tool with JSON arguments.
2. The MCP server validates arguments and creates an idempotent job.
3. The CEP panel polls `http://127.0.0.1:48731/jobs/next`.
4. The panel passes the job to `PremiereAutomation.dispatch(...)` through `CSInterface.evalScript`.
5. ExtendScript duplicates or snapshots the sequence when needed, applies the timeline operation, and returns a structured result.
6. The CEP panel posts the result back to the bridge.

Premiere's DOM has uneven support across versions, especially for effect parameters, audio analysis, and ripple behavior. The provided ExtendScript favors conservative primitives and emits `needsReview` when a step should be checked by a human editor.

## Quick Start

```bash
cd mcp-server
npm install
npm run build
npm run smoke
npm run coverage:tools
```

Install the Premiere panel:

```bash
node scripts/install-cep-extension.mjs
```

Then follow [docs/runbook.md](./docs/runbook.md) to start the MCP bridge, open the panel in Premiere, and create a test marker on the active sequence.

To install the package on another machine with Premiere, follow [docs/install-on-another-machine.md](./docs/install-on-another-machine.md).

To drive edits from Claude Code, follow [docs/edit-with-claude-code.md](./docs/edit-with-claude-code.md).

On this machine, Claude Code has the global MCP server installed as:

```text
premiere-pro
```

It points to:

```text
/Users/sanketdongre/Documents/Research/buzz/mcp-server/dist/server.js
```
