# Runbook

## 1. Install Dependencies

```bash
cd mcp-server
npm install
npm run build
```

## 2. Install the Premiere Panel

From the repository root:

```bash
node scripts/install-cep-extension.mjs
```

Restart Premiere Pro. Open the panel from:

`Window > Extensions > Premiere MCP Automation`

The panel should show `Online` after the MCP bridge is running.

For installing the release zip on another Premiere machine, see [install-on-another-machine.md](./install-on-another-machine.md).

## 3. Start the MCP Bridge

For local development:

```bash
cd mcp-server
npm run dev
```

For compiled use:

```bash
cd mcp-server
npm run build
npm start
```

The broker listens on `http://127.0.0.1:48731`.

## 4. Configure Claude Code

On this machine, the MCP server is already installed globally for Claude Code as:

```text
premiere-pro
```

It runs:

```bash
node /Users/sanketdongre/Documents/Research/buzz/mcp-server/dist/server.js
```

To add it on another machine:

```bash
claude mcp add -s user premiere-pro -- node /absolute/path/to/buzz/mcp-server/dist/server.js
```

The MCP server exposes structured tools for transcription, transcript analysis, A-roll assembly, silence removal, B-roll insertion, effects, timeline snapshots, and review markers.

If you want `transcribe_media` to transcribe local media, configure `OPENAI_API_KEY` in the Claude MCP server environment. Without it, provide timestamped transcript segments directly to `analyze_transcript`.

For exact Claude Code commands and example edit prompts, see [edit-with-claude-code.md](./edit-with-claude-code.md).

## 5. End-to-End Check

1. Open a Premiere project with an active sequence.
2. Start the MCP bridge.
3. Open the CEP panel.
4. Click `Probe Premiere`.
5. Click `Create Test Marker`.
6. Confirm a marker appears at the start of the active sequence.

This proves the path:

`Claude/MCP or REST job -> local broker -> CEP panel -> ExtendScript -> Premiere timeline`

For an edit-path check, call `get_timeline_snapshot`, then remove a contained clip range with `remove_silence`, then call `get_timeline_snapshot` again to verify clip counts and ripple timing.

## 6. Packaging

Create a distributable folder and zip:

```bash
node scripts/package-release.mjs
```

The zip is written to:

`release/premiere-mcp-automation.zip`

For commercial distribution, sign/package the extension as a ZXP or move to UXP when the Premiere APIs you need are fully available there.

## 7. Production Notes

- Use CEP for Premiere timeline automation where ExtendScript is still required.
- Keep project mutations serialized.
- Keep transcript, graphics, and stock retrieval work parallel.
- Do not market fully automatic final edits. Market this as an AI assistant that creates reviewable editorial passes.
- Keep generated sequences and markers visible so editors can inspect and revise.
- Use [tool-verification.md](./tool-verification.md) to decide which tools are demo-proven versus still needing Premiere-version QA.
