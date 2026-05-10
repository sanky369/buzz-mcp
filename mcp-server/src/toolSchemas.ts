import { z } from "zod";

const TimeRange = z.object({
  startSeconds: z.number().nonnegative(),
  endSeconds: z.number().positive(),
  reason: z.string().optional(),
  confidence: z.number().min(0).max(1).optional()
}).refine((value) => value.endSeconds > value.startSeconds, {
  message: "endSeconds must be greater than startSeconds"
});

const ClipRef = z.object({
  trackType: z.enum(["video", "audio"]),
  trackIndex: z.number().int().nonnegative(),
  clipIndex: z.number().int().nonnegative(),
  projectItemName: z.string().optional(),
  startSeconds: z.number().nonnegative().optional(),
  endSeconds: z.number().nonnegative().optional()
});

const SequenceTarget = z.object({
  sequenceId: z.string().optional(),
  sequenceName: z.string().optional(),
  duplicateBeforeEdit: z.boolean().default(true).optional(),
  outputSequenceName: z.string().optional()
});

const ReviewPolicy = z.object({
  addMarkers: z.boolean().default(true).optional(),
  markerColor: z.number().int().min(0).max(7).optional(),
  requireHumanApproval: z.boolean().default(false).optional(),
  nonDestructiveMode: z.boolean().default(true).optional()
}).optional();

const EffectSpec = z.object({
  effectName: z.string(),
  target: ClipRef.optional(),
  transition: z.object({
    kind: z.enum(["cross_dissolve", "dip_to_black", "constant_power"]),
    durationSeconds: z.number().positive()
  }).optional(),
  keyframes: z.array(z.object({
    timeSeconds: z.number().nonnegative(),
    properties: z.record(z.union([z.number(), z.string(), z.boolean()]))
  })).optional()
});

export const toolSchemas = {
  transcribe_media: z.object({
    mediaPath: z.string(),
    model: z.string().default("whisper-1").optional(),
    language: z.string().optional(),
    prompt: z.string().optional(),
    outputTranscriptPath: z.string().optional()
  }),
  analyze_transcript: z.object({
    transcript: z.array(z.object({
      startSeconds: z.number().nonnegative(),
      endSeconds: z.number().nonnegative(),
      speaker: z.string().optional(),
      text: z.string()
    })),
    sequence: SequenceTarget.optional(),
    silenceThresholdSeconds: z.number().nonnegative().default(0.75).optional(),
    fillerPolicy: z.enum(["conservative", "normal", "aggressive"]).default("normal").optional(),
    outputSequenceName: z.string().optional(),
    goals: z.array(z.string()).optional()
  }),
  assemble_a_roll: z.object({
    sequence: SequenceTarget,
    keptRanges: z.array(TimeRange),
    rejectedRanges: z.array(TimeRange).optional(),
    reviewPolicy: ReviewPolicy
  }),
  remove_silence: z.object({
    sequence: SequenceTarget,
    silenceRanges: z.array(TimeRange),
    minSilenceSeconds: z.number().nonnegative().optional(),
    paddingSeconds: z.number().nonnegative().optional(),
    rippleDelete: z.boolean().default(true).optional(),
    reviewPolicy: ReviewPolicy
  }),
  reorder_clips: z.object({
    sequence: SequenceTarget,
    orderedClips: z.array(z.object({
      clip: ClipRef,
      newStartSeconds: z.number().nonnegative(),
      rationale: z.string().optional()
    })),
    allowApproximateMatch: z.boolean().default(false).optional(),
    reviewPolicy: ReviewPolicy
  }),
  cleanup_artifacts: z.object({
    sequence: SequenceTarget,
    maxMicroClipSeconds: z.number().positive().optional(),
    removeOrphanAudio: z.boolean().default(true).optional(),
    removeFlashFrames: z.boolean().default(true).optional(),
    reviewPolicy: ReviewPolicy
  }),
  generate_graphic_asset: z.object({
    description: z.string(),
    style: z.string().optional(),
    durationSeconds: z.number().positive(),
    timelinePlacement: TimeRange,
    compositionRules: z.object({
      width: z.number().int().positive().optional(),
      height: z.number().int().positive().optional(),
      dropShadow: z.boolean().optional(),
      safeMargins: z.boolean().optional()
    }).optional()
  }),
  search_stock_footage: z.object({
    query: z.string(),
    durationSeconds: z.number().positive().optional(),
    provider: z.enum(["pexels", "storyblocks", "shutterstock", "local"]).optional(),
    licenseRequired: z.boolean().default(true).optional(),
    maxResults: z.number().int().min(1).max(50).optional()
  }),
  download_stock_footage: z.object({
    provider: z.enum(["pexels", "storyblocks", "shutterstock", "local"]),
    assetId: z.string(),
    downloadUrl: z.string(),
    outputDir: z.string().optional(),
    fileName: z.string().optional(),
    licenseMetadata: z.record(z.union([z.string(), z.number(), z.boolean()])).optional()
  }),
  insert_b_roll: z.object({
    sequence: SequenceTarget,
    assetPath: z.string(),
    placement: TimeRange,
    targetVideoTrackIndex: z.number().int().nonnegative().default(1).optional(),
    targetAudioTrackIndex: z.number().int().nonnegative().optional(),
    scaleToFrame: z.boolean().default(true).optional(),
    reviewPolicy: ReviewPolicy
  }),
  apply_effects: z.object({
    sequence: SequenceTarget,
    effects: z.array(EffectSpec),
    reviewPolicy: ReviewPolicy
  }),
  create_review_marker: z.object({
    sequence: SequenceTarget,
    timeSeconds: z.number().nonnegative(),
    message: z.string(),
    durationSeconds: z.number().nonnegative().optional(),
    color: z.number().int().min(0).max(7).optional()
  }),
  get_timeline_snapshot: z.object({
    sequence: SequenceTarget.optional(),
    includeAudio: z.boolean().default(true).optional(),
    includeVideo: z.boolean().default(true).optional()
  })
} as const;

export type ToolName = keyof typeof toolSchemas;

export function validateToolCall(name: ToolName, input: unknown) {
  return toolSchemas[name].parse(input);
}

export function mutationTool(name: ToolName): boolean {
  return !["transcribe_media", "analyze_transcript", "generate_graphic_asset", "search_stock_footage", "download_stock_footage"].includes(name);
}
