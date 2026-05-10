# Architecture

## Success Criteria

This design supports:

- A-roll assembly from transcript decisions.
- Silence and gap processing.
- Narrative re-sequencing from transcript-derived clip order.
- Artifact cleanup for micro-clips, orphan audio, and flash frames.
- Generated graphics insertion.
- Stock footage search/download/insert handoff.
- Standard effects and transitions.
- Concurrent LLM planning against one Premiere project without concurrent unsafe writes.
- Explicit JSON tool calls only, with no UI automation.
- Non-destructive human handoff.

## Components

### Claude Code MCP Server

`mcp-server/src/server.ts` exposes Premiere operations as MCP tools. Each tool accepts strict JSON arguments, validates them, and enqueues a job for Premiere.

The LLM never clicks through Premiere UI. It can only call tools such as:

- `analyze_transcript`
- `assemble_a_roll`
- `remove_silence`
- `reorder_clips`
- `cleanup_artifacts`
- `generate_graphic_asset`
- `search_stock_footage`
- `download_stock_footage`
- `insert_b_roll`
- `apply_effects`
- `create_review_marker`

### Local Job Broker

`mcp-server/src/jobBroker.ts` hosts a localhost HTTP service. It separates Claude's tool-call lifecycle from Premiere's ExtendScript execution lifecycle.

The broker provides:

- FIFO write queue for timeline-changing jobs.
- Parallel planning jobs for transcript, graphic, and stock-search work.
- Idempotency keys per operation.
- Job status records for human review and retry.
- A single active Premiere mutation lock.

### CEP Panel

`cep-panel/js/main.js` runs inside Premiere Pro. It polls the job broker, executes jobs with `CSInterface.evalScript`, and posts structured results back.

CEP is used because ExtendScript cannot reliably run a modern HTTP listener itself. The panel is the transport adapter between the Node MCP world and the Premiere scripting world.

### ExtendScript Runtime

`cep-panel/jsx/premiereAutomation.jsx` contains timeline mutation functions. It reads active sequences, project items, tracks, clips, markers, and component/effect APIs where available.

All mutating functions:

- Prefer duplicated sequences or dedicated output tracks.
- Add markers describing automated operations.
- Return `needsReview` warnings when exact Premiere support varies.
- Avoid destructive project-wide media deletion.

## Concurrency Strategy

Premiere project mutation is serialized. The system can run multiple LLM operations concurrently, but only one job that changes the active sequence executes at a time.

Safe parallel jobs:

- Transcript segmentation.
- Narrative order proposal.
- Graphic generation.
- Stock search and download.
- Edit decision list generation.

Serialized jobs:

- Clip removal.
- Ripple deletion.
- Clip insertion.
- Effect application.
- Track edits.
- Sequence duplication.

The broker classifies each job as either `planning` or `mutation`. Planning jobs can complete outside Premiere. Mutation jobs enter the single Premiere execution queue.

## Human Handoff

The bridge uses a non-destructive editing policy:

- Duplicate the target sequence before A-roll, silence, reorder, and cleanup passes unless `nonDestructiveMode` is `false`.
- Create project bins such as `AI Generated Graphics`, `AI Stock Footage`, and `AI Review Exports`.
- Put generated graphics and B-roll on designated V tracks above the A-roll.
- Put markers on affected timeline spans with tool name, job id, rationale, and review status.
- Keep original source media untouched.
- Return warnings instead of forcing ambiguous edits.

Human editors can continue with audio mixing, color grading, and manual trim correction from the generated review sequence.

## Tool Lifecycle

1. Claude calls `remove_silence` with transcript/audio-derived silence ranges.
2. MCP validates the JSON.
3. Broker creates a mutation job with an idempotency key.
4. CEP panel picks the job.
5. ExtendScript duplicates the sequence and removes matching ranges.
6. ExtendScript adds timeline markers for review.
7. CEP posts completion and warnings.
8. MCP returns the job result or a status handle.

Asset-producing tools complete in Node before Premiere mutation. For example, `generate_graphic_asset` writes an SVG into `mcp-server/generated-assets/graphics`, while `download_stock_footage` writes media plus adjacent license metadata into `mcp-server/generated-assets/stock`. Claude then passes the returned `assetPath` into `insert_b_roll`.

## Failure Modes

- Premiere not open: broker returns `PREMIERE_OFFLINE`.
- CEP panel not connected: job remains queued with `waiting_for_host`.
- Sequence missing: ExtendScript returns `SEQUENCE_NOT_FOUND`.
- Unsupported effect parameter: operation completes with `needsReview`.
- Conflicting clip identity: operation aborts unless `allowApproximateMatch` is true.
