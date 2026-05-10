import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { ToolName } from "./toolSchemas.js";

interface ToolResult {
  handled: boolean;
  payload?: unknown;
}

export async function handlePlanningTool(name: ToolName, args: any): Promise<ToolResult> {
  if (name === "transcribe_media") return { handled: true, payload: await transcribeMedia(args) };
  if (name === "analyze_transcript") return { handled: true, payload: analyzeTranscript(args) };
  if (name === "generate_graphic_asset") return { handled: true, payload: await generateGraphicAsset(args) };
  if (name === "search_stock_footage") return { handled: true, payload: await searchStockFootage(args) };
  if (name === "download_stock_footage") return { handled: true, payload: await downloadStockFootage(args) };
  return { handled: false };
}

async function transcribeMedia(args: any) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return {
      status: "needs_api_key",
      mediaPath: args.mediaPath,
      notes: [
        "Set OPENAI_API_KEY in the MCP server environment to enable local media transcription.",
        "Without transcription, provide timestamped transcript segments directly to analyze_transcript."
      ]
    };
  }

  const mediaPath = path.resolve(args.mediaPath);
  await fs.access(mediaPath);
  const bytes = await fs.readFile(mediaPath);
  const form = new FormData();
  form.append("model", args.model ?? "whisper-1");
  form.append("file", new Blob([bytes]), path.basename(mediaPath));
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "segment");
  if (args.language) form.append("language", args.language);
  if (args.prompt) form.append("prompt", args.prompt);

  const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Transcription failed: ${response.status} ${errorText}`);
  }

  const raw: any = await response.json();
  const transcript = Array.isArray(raw.segments)
    ? raw.segments.map((segment: any) => ({
      startSeconds: Number(segment.start),
      endSeconds: Number(segment.end),
      text: String(segment.text ?? "").trim()
    })).filter((segment: any) => segment.text)
    : [{ startSeconds: 0, endSeconds: 0, text: String(raw.text ?? "").trim() }].filter((segment) => segment.text);

  const payload = {
    status: "completed",
    mediaPath,
    text: raw.text ?? transcript.map((segment: any) => segment.text).join(" "),
    transcript,
    nextToolCall: {
      tool: "analyze_transcript",
      args: {
        transcript,
        silenceThresholdSeconds: 0.75,
        fillerPolicy: "normal"
      }
    }
  };

  const outputPath = args.outputTranscriptPath
    ? path.resolve(args.outputTranscriptPath)
    : path.resolve(process.cwd(), "generated-assets", "transcripts", `${path.basename(mediaPath)}.transcript.json`);
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, JSON.stringify(payload, null, 2), "utf8");

  return { ...payload, outputTranscriptPath: outputPath };
}

function analyzeTranscript(args: any) {
  const rejectedRanges: Array<Record<string, unknown>> = [];
  const silenceRanges: Array<Record<string, unknown>> = [];
  const keptRanges: Array<Record<string, unknown>> = [];
  const narrativeOrder = [];
  const mistakePattern = /\b(sorry|start again|cut that|mistake|redo|again from the top|scratch that|let me rephrase)\b/i;
  const fillerPattern = fillerPatternForPolicy(args.fillerPolicy ?? "normal");
  const sortedTranscript = args.transcript
    .slice()
    .sort((a: any, b: any) => a.startSeconds - b.startSeconds);

  for (let i = 0; i < sortedTranscript.length; i++) {
    const segment = sortedTranscript[i];
    const previous = sortedTranscript[i - 1];
    if (previous) {
      const gap = segment.startSeconds - previous.endSeconds;
      if (gap >= (args.silenceThresholdSeconds ?? 0.75)) {
        silenceRanges.push({
          startSeconds: previous.endSeconds,
          endSeconds: segment.startSeconds,
          reason: `Transcript gap of ${gap.toFixed(2)}s`,
          confidence: 0.9
        });
      }
    }

    narrativeOrder.push({
      startSeconds: segment.startSeconds,
      endSeconds: segment.endSeconds,
      text: segment.text,
      order: i
    });

    const text = normalizeText(segment.text);
    const previousText = previous ? normalizeText(previous.text) : "";
    const isRepeatedTake = Boolean(previousText && text && similarity(previousText, text) > 0.88);
    const isMistake = mistakePattern.test(segment.text);
    const isFillerOnly = fillerPattern.test(segment.text.trim());

    if (isMistake || isRepeatedTake || isFillerOnly) {
      rejectedRanges.push({
        startSeconds: segment.startSeconds,
        endSeconds: segment.endSeconds,
        reason: isRepeatedTake
          ? "Repeated take detected from adjacent transcript similarity."
          : isFillerOnly
            ? "Filler-only transcript segment."
            : "Transcript contains a retake or mistake cue.",
        confidence: isRepeatedTake ? 0.82 : 0.74
      });
    } else {
      keptRanges.push({
        startSeconds: segment.startSeconds,
        endSeconds: segment.endSeconds,
        reason: "Transcript segment retained."
      });
    }
  }

  const sequence = args.sequence ?? { duplicateBeforeEdit: true, outputSequenceName: args.outputSequenceName ?? "AI Transcript Edit" };
  return {
    rejectedRanges,
    silenceRanges,
    keptRanges,
    narrativeOrder,
    suggestedToolCalls: [
      {
        tool: "assemble_a_roll",
        args: {
          sequence,
          keptRanges,
          rejectedRanges,
          reviewPolicy: { addMarkers: true, nonDestructiveMode: true }
        }
      },
      {
        tool: "remove_silence",
        args: {
          sequence: { ...sequence, duplicateBeforeEdit: false },
          silenceRanges,
          paddingSeconds: 0.05,
          rippleDelete: true,
          reviewPolicy: { addMarkers: true, nonDestructiveMode: true }
        }
      }
    ],
    notes: [
      "Use rejectedRanges for A-roll cleanup and silenceRanges for gap removal.",
      "Claude should still verify narrative meaning before reordering clips."
    ]
  };
}

function fillerPatternForPolicy(policy: string) {
  if (policy === "conservative") return /^(um+|uh+|er+|ah+)$/i;
  if (policy === "aggressive") return /^((um+|uh+|er+|ah+|like|you know|i mean|so)[,.\s]*)+$/i;
  return /^((um+|uh+|er+|ah+|you know)[,.\s]*)+$/i;
}

function normalizeText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

function similarity(a: string, b: string) {
  if (!a || !b) return 0;
  const aWords = new Set(a.split(" "));
  const bWords = new Set(b.split(" "));
  let overlap = 0;
  for (const word of aWords) {
    if (bWords.has(word)) overlap++;
  }
  return overlap / Math.max(aWords.size, bWords.size);
}

async function generateGraphicAsset(args: any) {
  const outputDir = path.resolve(process.cwd(), "generated-assets", "graphics");
  await fs.mkdir(outputDir, { recursive: true });
  const width = args.compositionRules?.width ?? 1920;
  const height = args.compositionRules?.height ?? 1080;
  const id = crypto.randomUUID();
  const assetPath = path.join(outputDir, `${id}.svg`);
  const title = escapeXml(args.description).slice(0, 220);
  const shadow = args.compositionRules?.dropShadow
    ? "<filter id=\"shadow\"><feDropShadow dx=\"0\" dy=\"10\" stdDeviation=\"12\" flood-opacity=\"0.28\"/></filter>"
    : "";
  const filter = args.compositionRules?.dropShadow ? " filter=\"url(#shadow)\"" : "";
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>${shadow}</defs>
  <rect width="100%" height="100%" fill="#101820"/>
  <rect x="${width * 0.12}" y="${height * 0.24}" width="${width * 0.76}" height="${height * 0.52}" rx="18" fill="#f8fafc"${filter}/>
  <text x="50%" y="46%" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="58" fill="#111827" font-weight="700">${title}</text>
  <text x="50%" y="56%" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-size="28" fill="#475569">${escapeXml(args.style || "Generated editorial graphic")}</text>
</svg>
`;
  await fs.writeFile(assetPath, svg, "utf8");
  return {
    assetPath,
    placement: args.timelinePlacement,
    durationSeconds: args.durationSeconds,
    compositionRules: { width, height, dropShadow: Boolean(args.compositionRules?.dropShadow) }
  };
}

async function searchStockFootage(args: any) {
  if (args.provider === "pexels" && process.env.PEXELS_API_KEY) {
    const url = new URL("https://api.pexels.com/videos/search");
    url.searchParams.set("query", args.query);
    url.searchParams.set("per_page", String(args.maxResults ?? 10));
    const response = await fetch(url, { headers: { Authorization: process.env.PEXELS_API_KEY } });
    if (!response.ok) throw new Error(`Pexels search failed: ${response.status}`);
    const data: any = await response.json();
    return {
      provider: "pexels",
      results: (data.videos ?? []).map((video: any) => ({
        assetId: String(video.id),
        url: video.url,
        durationSeconds: video.duration,
        width: video.width,
        height: video.height,
        downloadUrl: bestVideoFile(video.video_files)?.link,
        licenseRequired: args.licenseRequired ?? true
      }))
    };
  }

  return {
    provider: args.provider ?? "local",
    results: [],
    notes: [
      "No provider credentials were configured. Set PEXELS_API_KEY or connect a provider adapter for live stock results."
    ]
  };
}

async function downloadStockFootage(args: any) {
  if (args.provider === "local") {
    return { assetPath: args.downloadUrl, licenseMetadata: args.licenseMetadata ?? {} };
  }

  const outputDir = path.resolve(process.cwd(), args.outputDir ?? "generated-assets/stock");
  await fs.mkdir(outputDir, { recursive: true });
  const fileName = sanitizeFileName(args.fileName ?? `${args.provider}-${args.assetId}.mp4`);
  const assetPath = path.join(outputDir, fileName);
  const response = await fetch(args.downloadUrl);
  if (!response.ok) throw new Error(`Download failed: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  await fs.writeFile(assetPath, bytes);
  await fs.writeFile(`${assetPath}.license.json`, JSON.stringify(args.licenseMetadata ?? {}, null, 2), "utf8");
  return { assetPath, licensePath: `${assetPath}.license.json` };
}

function bestVideoFile(files: any[]) {
  if (!files || !files.length) return null;
  return files.slice().sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0];
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => {
    switch (char) {
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "&": return "&amp;";
      case "'": return "&apos;";
      case "\"": return "&quot;";
      default: return char;
    }
  });
}

function sanitizeFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, "_");
}
