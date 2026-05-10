# Product Readiness

## Ready to Demo

- MCP tool schemas and validation.
- Local MCP server and job broker.
- CEP extension manifest and panel UI.
- Premiere probe path through `evalScript`.
- Test marker job from panel UI.
- Timeline handlers for A-roll cleanup, silence removal, clip reorder, artifact cleanup, B-roll insertion, motion keyframes, and review markers.
- Transcript analysis that returns rejected ranges, silence ranges, kept ranges, and suggested follow-up edit tool calls.
- Optional media transcription through `transcribe_media` when `OPENAI_API_KEY` is configured.
- SVG graphic generation with composition rules.
- Pexels stock search adapter when `PEXELS_API_KEY` is configured.
- Stock download with adjacent license metadata.
- Build, schema, and broker smoke checks.
- Live Premiere test for marker creation, timeline snapshot, and contained-range ripple removal.

## Not Yet Enterprise-Hardened

- CEP extension is unsigned by default. Signed ZXP packaging is needed for broad commercial installs.
- Cross-dissolve automation is flagged for production hardening because Adobe's public ExtendScript surface is limited for transitions.
- Silence detection expects upstream transcript/audio ranges. A waveform analysis service can be added as a parallel planning worker.
- Default silence detection is transcript-gap based, not waveform-level VAD.
- Stock providers beyond Pexels need provider adapters and commercial API credentials.
- Premiere live behavior must be regression-tested across the Premiere versions you plan to support.
- `reorder_clips`, `cleanup_artifacts`, `insert_b_roll`, and `apply_effects` have schema and handler coverage, but still need live Premiere QA in the target project/version before selling them as guaranteed.

## Sellable Positioning

Sell this as a human-reviewed assistant for first-pass editing:

- Removes dead air and rejected takes.
- Creates rough narrative assemblies.
- Adds B-roll and generated graphics.
- Leaves clear markers and duplicate sequences for editor control.

Do not position it as a no-review autonomous editor. Premiere automation APIs are too version-sensitive for that promise.
