# Edit with Claude Code

Use this guide after the Premiere panel is installed and working.

## 1. Stop the Manual Bridge

If you already started the bridge manually with:

```bash
npm start
```

stop it with `Ctrl+C`.

Claude Code will start the MCP server itself.

## 2. Add the MCP Server to Claude Code

On this machine, this is already installed globally as `premiere-pro`.

To check it:

```bash
claude mcp get premiere-pro
```

To add it on another machine, run:

```bash
claude mcp add -s user premiere-pro -- node /Users/sanketdongre/Documents/Research/buzz/mcp-server/dist/server.js
```

Check that Claude Code sees it:

```bash
claude mcp list
```

Inside Claude Code, you can also run:

```text
/mcp
```

## 3. Open Claude Code in This Repo

```bash
cd /Users/sanketdongre/Documents/Research/buzz
claude
```

## 4. Keep Premiere Ready

In Adobe Premiere Pro:

1. Open your project.
2. Open the sequence you want to edit.
3. Make sure that sequence is active.
4. Open:

```text
Window > Extensions > Premiere MCP Automation
```

The panel should show `Online` after Claude Code starts the MCP server.

## 5. Ask Claude Code to Edit

Use direct prompts that tell Claude to call the `premiere-pro` MCP tools.

Example test prompt:

```text
Use the premiere-pro tools to edit my active Premiere timeline.
First create a review marker at 0 seconds to confirm control.
Then remove the section from 2s to 4s as a test cut, duplicate the sequence first, and call the output sequence "AI Edited Pass".
```

Example transcript-based edit prompt:

```text
Use premiere-pro to analyze this transcript and edit the active Premiere timeline.
Create a duplicated sequence called "AI Transcript Edit".
Remove filler-only lines, obvious retake/mistake lines, and transcript gaps longer than 0.75 seconds.
Add review markers for every automated removal.

Transcript:
[
  {"startSeconds":0,"endSeconds":2.1,"text":"Today we are launching the product."},
  {"startSeconds":3.4,"endSeconds":3.9,"text":"um"},
  {"startSeconds":4.2,"endSeconds":6.1,"text":"sorry start again"},
  {"startSeconds":6.5,"endSeconds":9.2,"text":"Today we are launching the product for small teams."}
]
```

Claude should first call `analyze_transcript`, inspect the returned `rejectedRanges`, `silenceRanges`, and `suggestedToolCalls`, then call `assemble_a_roll` and `remove_silence` against the active sequence.

Example transcription-based edit prompt:

```text
Use premiere-pro to transcribe this local media file:
/absolute/path/to/video.mp4

Then analyze the transcript for filler, retakes, repeated speech, and gaps longer than 0.75 seconds.
Apply the suggested A-roll and silence-removal edits to a duplicated sequence called "AI Transcript Edit".
Add review markers for every automated removal.
```

This requires `OPENAI_API_KEY` in the MCP server environment. If no key is configured, provide timestamped transcript segments directly to `analyze_transcript`.

Example graphic prompt:

```text
Use premiere-pro to add a generated roadmap graphic from 5s to 9s on the active Premiere sequence.
Make it say "Launch roadmap", use a drop shadow, then insert it as B-roll.
```

Example B-roll prompt:

```text
Use premiere-pro to search for stock footage matching "busy city street", download the best licensed clip, and insert it from 10s to 16s on video track 2.
```

## Important

Claude Code should use structured MCP tools such as:

- `create_review_marker`
- `transcribe_media`
- `remove_silence`
- `assemble_a_roll`
- `reorder_clips`
- `cleanup_artifacts`
- `generate_graphic_asset`
- `search_stock_footage`
- `download_stock_footage`
- `insert_b_roll`
- `apply_effects`
- `get_timeline_snapshot`

Do not ask Claude Code to click around Premiere. The system is designed for explicit tool calls, not UI automation.

For the full detection logic, see [editing-detection-pipeline.md](./editing-detection-pipeline.md).

## After Updating the Bridge Code

If files in this repo change while Premiere or Claude Code is already running:

1. Stop Claude Code or disconnect the MCP server.
2. Rebuild:

```bash
cd /Users/sanketdongre/Documents/Research/buzz/mcp-server
npm run build
```

3. Reinstall the panel:

```bash
cd /Users/sanketdongre/Documents/Research/buzz
node scripts/install-cep-extension.mjs
```

4. Close and reopen the Premiere panel:

```text
Window > Extensions > Premiere MCP Automation
```

5. Start Claude Code again.
