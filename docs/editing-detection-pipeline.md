# Editing Detection Pipeline

This document explains how the automation detects silences, duplicate speech, retakes, filler, and transcript-based edit decisions.

## Summary

The system edits from timestamped transcript segments.

It can now get those segments in two ways:

1. Claude calls `transcribe_media` with a local audio/video path.
2. The user provides transcript segments directly to `analyze_transcript`.

`transcribe_media` requires `OPENAI_API_KEY` in the MCP server environment. Without that key, the system does not transcribe media by itself and expects an existing timestamped transcript.

## Tool Flow

```text
transcribe_media
  -> timestamped transcript segments
  -> analyze_transcript
  -> rejectedRanges + silenceRanges + keptRanges + suggestedToolCalls
  -> assemble_a_roll / remove_silence
  -> Premiere CEP panel
  -> ExtendScript timeline edits
```

## Transcription

Tool: `transcribe_media`

Input:

- `mediaPath`: local audio or video file.
- `model`: defaults to `whisper-1`.
- `language`: optional language hint.
- `prompt`: optional transcription prompt.
- `outputTranscriptPath`: optional JSON output path.

Output:

- `text`: full transcript.
- `transcript`: timestamped segments with `startSeconds`, `endSeconds`, and `text`.
- `nextToolCall`: an `analyze_transcript` call ready for Claude to inspect or execute.

Environment:

```bash
OPENAI_API_KEY=...
```

If no key is present, the tool returns `status: "needs_api_key"` and does not attempt transcription.

## Silence Detection

Silence detection is transcript-gap based by default.

`analyze_transcript` sorts transcript segments by `startSeconds`, then checks the gap between:

```text
previous.endSeconds -> next.startSeconds
```

If the gap is greater than or equal to `silenceThresholdSeconds`, it emits a `silenceRanges` entry.

Default:

```text
silenceThresholdSeconds = 0.75
```

Example:

```json
[
  {"startSeconds": 0, "endSeconds": 1.2, "text": "First line"},
  {"startSeconds": 2.4, "endSeconds": 3.1, "text": "Second line"}
]
```

This creates:

```json
{"startSeconds": 1.2, "endSeconds": 2.4, "reason": "Transcript gap of 1.20s"}
```

This is not waveform-level silence detection yet. It is reliable when the transcript source has good timestamps. A future waveform/VAD worker can be added for audio-level silence detection.

## Filler Detection

`analyze_transcript` identifies filler-only segments using `fillerPolicy`.

Policies:

- `conservative`: only pure `um`, `uh`, `er`, `ah`.
- `normal`: includes repeated filler such as `you know`.
- `aggressive`: also includes `like`, `i mean`, and `so`.

Filler-only segments are emitted as `rejectedRanges`.

## Mistake and Retake Detection

Mistake detection is phrase-based.

Current cues include:

- `sorry`
- `start again`
- `cut that`
- `mistake`
- `redo`
- `again from the top`
- `scratch that`
- `let me rephrase`

Segments containing these phrases are emitted as `rejectedRanges`.

## Duplicate Speech Detection

Duplicate speech detection compares adjacent transcript segments after normalization:

- Lowercase.
- Remove punctuation.
- Collapse whitespace.
- Split into words.
- Compute word-set overlap.

If adjacent segments have similarity greater than `0.88`, the later segment is treated as a repeated take and emitted as a `rejectedRanges` entry.

This is intentionally conservative. Claude should still review the returned ranges before applying timeline edits.

## Timeline Editing

The timeline mutation happens in Premiere through ExtendScript:

- `assemble_a_roll` removes rejected transcript ranges.
- `remove_silence` removes transcript-gap ranges.
- `get_timeline_snapshot` reads active tracks and clip indexes before/after edits.
- `create_review_marker` marks edits for human review.

The system duplicates sequences when requested and leaves markers so an editor can inspect all automated decisions.

## Verified Locally

- Tool schemas validate.
- Planning handlers execute for transcript analysis, graphics, stock search/download, and transcription setup.
- `create_review_marker`, `get_timeline_snapshot`, and exact contained `remove_silence` were live-tested against Premiere.
- Ripple removal was confirmed by before/after timeline snapshots.

