# Tool Verification

This file captures what is currently verified versus what still needs Premiere-version QA.

## Global Claude MCP Entry

On this machine, Claude Code has the server installed globally as:

```text
premiere-pro
```

It points to:

```text
/Users/sanketdongre/Documents/Research/buzz/mcp-server/dist/server.js
```

Do not also install a duplicate `premiere-mcp` entry unless you change the bridge port. Two entries pointing to the same server will fight for `127.0.0.1:48731`.

## Verification Commands

From `mcp-server`:

```bash
npm run build
npm run smoke
npm run coverage:tools
```

From the repo root:

```bash
node scripts/install-cep-extension.mjs
node scripts/package-release.mjs
```

## Planning Tools

These do not require Premiere and are covered by `npm run coverage:tools`.

| Tool | Status | Notes |
| --- | --- | --- |
| `transcribe_media` | Schema + handler verified | Requires `OPENAI_API_KEY` and real media path for actual transcription. |
| `analyze_transcript` | Schema + handler verified | Emits `rejectedRanges`, `silenceRanges`, `keptRanges`, and `suggestedToolCalls`. |
| `generate_graphic_asset` | Schema + handler verified | Writes SVG assets under `generated-assets/graphics`. |
| `search_stock_footage` | Schema + handler verified | Pexels live search requires `PEXELS_API_KEY`; local/no-key path returns guidance. |
| `download_stock_footage` | Schema + handler verified | Local path is immediate; remote downloads require reachable URL. |

## Premiere Runtime Tools

These require the CEP panel open in Premiere.

| Tool | Status | Notes |
| --- | --- | --- |
| `create_review_marker` | Live-tested | Confirmed marker job completed in Premiere. |
| `get_timeline_snapshot` | Live-tested | Confirmed track/clip ranges returned from active sequence. |
| `remove_silence` | Live-tested for contained range | Confirmed V1/A1 middle segment removal and ripple via before/after snapshots. |
| `assemble_a_roll` | Partially covered | Uses the same range-removal engine as `remove_silence`; needs transcript-driven live QA. |
| `reorder_clips` | Needs live QA | Direct clip start reassignment is version-sensitive. |
| `cleanup_artifacts` | Needs live QA | Duration-based cleanup uses the same safe remove helper; orphan detection is conservative. |
| `insert_b_roll` | Needs live QA | Import/insert path is implemented but should be tested with actual media in target Premiere version. |
| `apply_effects` | Needs live QA | Motion keyframes are implemented; transitions remain best-effort and need version-specific hardening. |

## Latest Live Edit Evidence

A contained-range removal was verified against an active Premiere sequence:

- Before: V1/A1 had clips at `0 -> 2.002`, `2.002 -> 4.004`, and `4.004 -> 210.21`.
- Edit: removed `2.002 -> 4.004`.
- After: V1/A1 had clips at `0 -> 2.002` and `2.002 -> 208.208`.

This confirms ripple removal for a contained range after the clip has been cut into exact segments.

