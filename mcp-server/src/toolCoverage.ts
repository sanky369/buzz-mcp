import { toolSchemas, ToolName, validateToolCall } from "./toolSchemas.js";
import { handlePlanningTool } from "./planningHandlers.js";

const samples: Record<ToolName, unknown> = {
  transcribe_media: {
    mediaPath: "/tmp/example.mp4"
  },
  analyze_transcript: {
    transcript: [
      { startSeconds: 0, endSeconds: 1, text: "Today we launch the product." },
      { startSeconds: 2, endSeconds: 2.5, text: "um" },
      { startSeconds: 3, endSeconds: 4, text: "sorry start again" },
      { startSeconds: 4.5, endSeconds: 6, text: "Today we launch the product." }
    ],
    silenceThresholdSeconds: 0.75
  },
  assemble_a_roll: {
    sequence: { duplicateBeforeEdit: true, outputSequenceName: "AI A-Roll Test" },
    keptRanges: [{ startSeconds: 0, endSeconds: 1 }],
    rejectedRanges: [{ startSeconds: 2, endSeconds: 3, reason: "retake" }]
  },
  remove_silence: {
    sequence: { duplicateBeforeEdit: true, outputSequenceName: "AI Silence Test" },
    silenceRanges: [{ startSeconds: 2, endSeconds: 4, reason: "gap" }],
    rippleDelete: true
  },
  reorder_clips: {
    sequence: { duplicateBeforeEdit: true },
    orderedClips: [
      { clip: { trackType: "video", trackIndex: 0, clipIndex: 0 }, newStartSeconds: 0 }
    ]
  },
  cleanup_artifacts: {
    sequence: { duplicateBeforeEdit: true },
    maxMicroClipSeconds: 0.12
  },
  generate_graphic_asset: {
    description: "Launch roadmap",
    durationSeconds: 4,
    timelinePlacement: { startSeconds: 5, endSeconds: 9 },
    compositionRules: { width: 1280, height: 720, dropShadow: true }
  },
  search_stock_footage: {
    query: "busy city street",
    provider: "local",
    maxResults: 5
  },
  download_stock_footage: {
    provider: "local",
    assetId: "local-file",
    downloadUrl: "/tmp/local-broll.mp4"
  },
  insert_b_roll: {
    sequence: { duplicateBeforeEdit: true },
    assetPath: "/tmp/local-broll.mp4",
    placement: { startSeconds: 10, endSeconds: 15 },
    targetVideoTrackIndex: 1
  },
  apply_effects: {
    sequence: { duplicateBeforeEdit: false },
    effects: [
      {
        effectName: "Motion",
        target: { trackType: "video", trackIndex: 0, clipIndex: 0 },
        keyframes: [
          { timeSeconds: 0, properties: { Scale: 100 } },
          { timeSeconds: 1, properties: { Scale: 108 } }
        ]
      }
    ]
  },
  create_review_marker: {
    sequence: { duplicateBeforeEdit: false },
    timeSeconds: 0,
    message: "Coverage marker"
  },
  get_timeline_snapshot: {
    includeAudio: true,
    includeVideo: true
  }
};

const planningTools = new Set<ToolName>([
  "transcribe_media",
  "analyze_transcript",
  "generate_graphic_asset",
  "search_stock_footage",
  "download_stock_footage"
]);

async function main() {
  const report = [];
  for (const name of Object.keys(toolSchemas) as ToolName[]) {
    const args = samples[name];
    validateToolCall(name, args);
    const entry: Record<string, unknown> = {
      tool: name,
      schema: "ok"
    };
    if (planningTools.has(name)) {
      if (name === "transcribe_media") {
        const result = await handlePlanningTool(name, args);
        entry.planningHandler = result.handled ? "ok" : "missing";
        entry.note = "No real transcription attempted during coverage unless OPENAI_API_KEY and mediaPath are configured.";
      } else {
        const result = await handlePlanningTool(name, args);
        entry.planningHandler = result.handled ? "ok" : "missing";
      }
    } else {
      entry.premiereRuntime = "requires CEP/Premiere live test";
    }
    report.push(entry);
  }
  console.log(JSON.stringify({ ok: true, report }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

