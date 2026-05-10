/* global app, Time */
var PremiereAutomation = (function () {
  var TICKS_PER_SECOND = 254016000000;

  function ok(job, payload, warnings) {
    return JSON.stringify({
      ok: true,
      jobId: job.id,
      tool: job.tool,
      payload: payload || {},
      warnings: warnings || []
    });
  }

  function fail(job, code, message, warnings) {
    return JSON.stringify({
      ok: false,
      jobId: job && job.id,
      code: code,
      error: message,
      warnings: warnings || []
    });
  }

  function secondsToTime(seconds) {
    var time = new Time();
    time.ticks = String(Math.round(seconds * TICKS_PER_SECOND));
    return time;
  }

  function sequenceFps(sequence) {
    try {
      if (sequence && sequence.timebase) {
        return Math.round(TICKS_PER_SECOND / Number(sequence.timebase));
      }
    } catch (error) {}
    return 30;
  }

  function secondsToTimecode(seconds, sequence) {
    var fps = sequenceFps(sequence);
    var totalFrames = Math.max(0, Math.round(Number(seconds) * fps));
    var frames = totalFrames % fps;
    var totalSeconds = Math.floor(totalFrames / fps);
    var s = totalSeconds % 60;
    var totalMinutes = Math.floor(totalSeconds / 60);
    var m = totalMinutes % 60;
    var h = Math.floor(totalMinutes / 60);
    return pad2(h) + ":" + pad2(m) + ":" + pad2(s) + ":" + pad2(frames);
  }

  function pad2(value) {
    value = String(value);
    return value.length < 2 ? "0" + value : value;
  }

  function activeOrNamedSequence(sequenceTarget) {
    if (!app.project) return null;
    if (sequenceTarget && sequenceTarget.sequenceName) {
      for (var i = 0; i < app.project.sequences.numSequences; i++) {
        var seq = app.project.sequences[i];
        if (seq.name === sequenceTarget.sequenceName) return seq;
      }
    }
    return app.project.activeSequence;
  }

  function duplicateSequenceIfNeeded(sequence, sequenceTarget) {
    if (!sequence) return null;
    var duplicate = sequenceTarget && sequenceTarget.duplicateBeforeEdit !== false;
    if (!duplicate || typeof sequence.clone !== "function") return sequence;
    var name = sequenceTarget.outputSequenceName || (sequence.name + " - AI Pass");
    var beforeCount = app.project.sequences.numSequences;
    var cloneResult = sequence.clone();
    if (cloneResult) {
      var clonedSequence = findNewestSequence(beforeCount, sequence.name);
      if (clonedSequence) {
        try {
          clonedSequence.name = name;
        } catch (renameError) {}
        try {
          if (clonedSequence.openInTimeline) clonedSequence.openInTimeline();
        } catch (openError) {}
        return clonedSequence;
      }
    }
    return sequence;
  }

  function findNewestSequence(beforeCount, originalName) {
    var sequenceCount = app.project.sequences.numSequences;
    if (sequenceCount > beforeCount) {
      return app.project.sequences[sequenceCount - 1];
    }
    for (var i = sequenceCount - 1; i >= 0; i--) {
      var seq = app.project.sequences[i];
      if (seq && seq.name && seq.name !== originalName && seq.name.indexOf(originalName) === 0) {
        return seq;
      }
    }
    return app.project.activeSequence;
  }

  function addMarker(sequence, timeSeconds, message, durationSeconds, color) {
    if (!sequence || !sequence.markers) return { ok: false, warning: "Sequence markers are unavailable." };
    try {
      var marker = sequence.markers.createMarker(Number(timeSeconds));
      marker.name = "AI Review";
      marker.comments = message;
      if (durationSeconds) {
        try {
          marker.end = Number(timeSeconds + durationSeconds);
        } catch (endError) {
          if (marker.end) marker.end.seconds = Number(timeSeconds + durationSeconds);
        }
      }
      if (typeof color === "number" && marker.setColorByIndex) {
        try {
          marker.setColorByIndex(color, 0);
        } catch (colorError) {
          marker.setColorByIndex(color);
        }
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, warning: "Could not create marker: " + error };
    }
  }

  function razorRange(sequence, startSeconds, endSeconds, warnings) {
    try {
      if (!app.enableQE) {
        warnings.push("QE DOM was unavailable; partial-overlap clips will be left for review.");
        return false;
      }
      app.enableQE();
      var qeSeq = qe.project.getActiveSequence();
      if (!qeSeq || !qeSeq.razor) {
        warnings.push("QE active sequence was unavailable; partial-overlap clips will be left for review.");
        return false;
      }
      qeSeq.razor(secondsToTimecode(endSeconds, sequence));
      qeSeq.razor(secondsToTimecode(startSeconds, sequence));
      return true;
    } catch (error) {
      warnings.push("QE razor failed for " + startSeconds + "-" + endSeconds + "s: " + error);
      return false;
    }
  }

  function collectContainedTrackItems(trackItems, startSeconds, endSeconds, trackType, trackIndex) {
    var targets = [];
    for (var i = trackItems.numItems - 1; i >= 0; i--) {
      var item = trackItems[i];
      if (!item || !item.start || !item.end) continue;
      var itemStart = Number(item.start.seconds);
      var itemEnd = Number(item.end.seconds);
      var contained = itemStart >= startSeconds - 0.02 && itemEnd <= endSeconds + 0.02;
      if (contained) {
        targets.push({
          item: item,
          trackType: trackType,
          trackIndex: trackIndex,
          startSeconds: itemStart,
          endSeconds: itemEnd
        });
      }
    }
    return targets;
  }

  function removeTargets(targets, ripple, warnings) {
    if (!targets.length) return 0;
    var removed = 0;
    var primaryIndex = -1;
    for (var i = 0; i < targets.length; i++) {
      if (targets[i].trackType === "video") {
        primaryIndex = i;
        break;
      }
    }
    if (primaryIndex < 0) primaryIndex = 0;

    for (var j = 0; j < targets.length; j++) {
      if (j === primaryIndex) continue;
      removed += safeRemoveTrackItem(targets[j].item, false, warnings);
    }
    removed += safeRemoveTrackItem(targets[primaryIndex].item, Boolean(ripple), warnings);
    return removed;
  }

  function safeRemoveTrackItem(item, ripple, warnings) {
    try {
      var result = item.remove(Boolean(ripple), true);
      return result === 0 || result === true || result === undefined ? 1 : 0;
    } catch (error) {
      try {
        var fallback = item.remove(ripple ? 1 : 0, 1);
        return fallback === 0 || fallback === true || fallback === undefined ? 1 : 0;
      } catch (fallbackError) {
        warnings.push("Could not remove track item: " + fallbackError);
        return 0;
      }
    }
  }

  function removeRanges(sequence, ranges, ripple, reviewPolicy, label) {
    var warnings = [];
    var removed = 0;
    ranges.sort(function (a, b) { return b.startSeconds - a.startSeconds; });
    for (var r = 0; r < ranges.length; r++) {
      var range = ranges[r];
      if (range.endSeconds <= range.startSeconds) {
        warnings.push("Skipped invalid range " + range.startSeconds + "-" + range.endSeconds + "s.");
        continue;
      }
      razorRange(sequence, range.startSeconds, range.endSeconds, warnings);
      var targets = [];
      for (var vt = 0; vt < sequence.videoTracks.numTracks; vt++) {
        targets = targets.concat(collectContainedTrackItems(sequence.videoTracks[vt].clips, range.startSeconds, range.endSeconds, "video", vt));
      }
      for (var at = 0; at < sequence.audioTracks.numTracks; at++) {
        targets = targets.concat(collectContainedTrackItems(sequence.audioTracks[at].clips, range.startSeconds, range.endSeconds, "audio", at));
      }
      removed += removeTargets(targets, ripple, warnings);
      if (!reviewPolicy || reviewPolicy.addMarkers !== false) {
        var markerResult = addMarker(
          sequence,
          range.startSeconds,
          label + ": " + (range.reason || "automated range removal"),
          Math.max(0.01, range.endSeconds - range.startSeconds),
          reviewPolicy && reviewPolicy.markerColor
        );
        if (!markerResult.ok) warnings.push(markerResult.warning);
      }
    }
    warnings.push("Review the duplicated sequence before delivery; Premiere ripple behavior varies with locked tracks and linked media.");
    return { removed: removed, warnings: warnings };
  }

  function assembleARoll(job) {
    var args = job.args;
    var sequence = duplicateSequenceIfNeeded(activeOrNamedSequence(args.sequence), args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var ranges = args.rejectedRanges || invertKeptRanges(args.keptRanges, sequence.end ? Number(sequence.end.seconds) : 0);
    var result = removeRanges(sequence, ranges, true, args.reviewPolicy, "A-roll cleanup");
    return ok(job, { sequenceName: sequence.name, removedItems: result.removed }, result.warnings);
  }

  function invertKeptRanges(keptRanges, sequenceEndSeconds) {
    var ranges = [];
    var cursor = 0;
    keptRanges.sort(function (a, b) { return a.startSeconds - b.startSeconds; });
    for (var i = 0; i < keptRanges.length; i++) {
      if (keptRanges[i].startSeconds > cursor) {
        ranges.push({ startSeconds: cursor, endSeconds: keptRanges[i].startSeconds, reason: "outside kept A-roll" });
      }
      cursor = Math.max(cursor, keptRanges[i].endSeconds);
    }
    if (sequenceEndSeconds > cursor) ranges.push({ startSeconds: cursor, endSeconds: sequenceEndSeconds, reason: "outside kept A-roll" });
    return ranges;
  }

  function removeSilence(job) {
    var args = job.args;
    var sequence = duplicateSequenceIfNeeded(activeOrNamedSequence(args.sequence), args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var padding = args.paddingSeconds || 0;
    var ranges = [];
    for (var i = 0; i < args.silenceRanges.length; i++) {
      var range = args.silenceRanges[i];
      ranges.push({
        startSeconds: Math.max(0, range.startSeconds + padding),
        endSeconds: Math.max(range.startSeconds, range.endSeconds - padding),
        reason: range.reason || "silence"
      });
    }
    var result = removeRanges(sequence, ranges, args.rippleDelete !== false, args.reviewPolicy, "Silence removal");
    return ok(job, { sequenceName: sequence.name, removedItems: result.removed }, result.warnings);
  }

  function clipFromRef(sequence, clipRef) {
    var tracks = clipRef.trackType === "audio" ? sequence.audioTracks : sequence.videoTracks;
    if (!tracks || clipRef.trackIndex >= tracks.numTracks) return null;
    var track = tracks[clipRef.trackIndex];
    if (!track || clipRef.clipIndex >= track.clips.numItems) return null;
    return track.clips[clipRef.clipIndex];
  }

  function reorderClips(job) {
    var args = job.args;
    var sequence = duplicateSequenceIfNeeded(activeOrNamedSequence(args.sequence), args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var moved = 0;
    var warnings = ["Premiere scripting has limited direct move support; clip start times are reassigned where supported."];
    for (var i = 0; i < args.orderedClips.length; i++) {
      var entry = args.orderedClips[i];
      var clip = clipFromRef(sequence, entry.clip);
      if (!clip) {
        warnings.push("Clip ref not found at orderedClips[" + i + "].");
        continue;
      }
      try {
        clip.start.seconds = Number(entry.newStartSeconds);
        moved++;
        if (!args.reviewPolicy || args.reviewPolicy.addMarkers !== false) {
          addMarker(sequence, entry.newStartSeconds, "Narrative reorder: " + (entry.rationale || "transcript-derived order"), 0.1, args.reviewPolicy && args.reviewPolicy.markerColor);
        }
      } catch (error) {
        warnings.push("Could not move clip at orderedClips[" + i + "]: " + error);
      }
    }
    return ok(job, { sequenceName: sequence.name, movedClips: moved }, warnings);
  }

  function cleanupArtifacts(job) {
    var args = job.args;
    var sequence = duplicateSequenceIfNeeded(activeOrNamedSequence(args.sequence), args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var maxSeconds = args.maxMicroClipSeconds || 0.12;
    var removed = 0;
    var warnings = [];

    for (var vt = 0; vt < sequence.videoTracks.numTracks; vt++) {
      removed += removeShortClips(sequence.videoTracks[vt].clips, maxSeconds);
    }
    if (args.removeOrphanAudio !== false) {
      for (var at = 0; at < sequence.audioTracks.numTracks; at++) {
        removed += removeShortClips(sequence.audioTracks[at].clips, maxSeconds);
      }
    }
    warnings.push("Orphan detection is duration-based in this skeleton; production builds should compare linked clip node ids.");
    return ok(job, { sequenceName: sequence.name, removedItems: removed }, warnings);
  }

  function removeShortClips(clips, maxSeconds) {
    var removed = 0;
    for (var i = clips.numItems - 1; i >= 0; i--) {
      var clip = clips[i];
      var duration = Number(clip.end.seconds) - Number(clip.start.seconds);
      if (duration > 0 && duration <= maxSeconds) {
        removed += safeRemoveTrackItem(clip, false, []);
      }
    }
    return removed;
  }

  function insertBRoll(job) {
    var args = job.args;
    var sequence = duplicateSequenceIfNeeded(activeOrNamedSequence(args.sequence), args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var importOk = app.project.importFiles([args.assetPath], 1, app.project.rootItem, 0);
    if (!importOk) return fail(job, "IMPORT_FAILED", "Premiere could not import assetPath: " + args.assetPath);
    var item = findProjectItemByPath(app.project.rootItem, args.assetPath);
    if (!item) return fail(job, "PROJECT_ITEM_NOT_FOUND", "Imported item was not found in the project tree.");

    var trackIndex = args.targetVideoTrackIndex || 1;
    if (trackIndex >= sequence.videoTracks.numTracks) {
      return fail(job, "TRACK_NOT_FOUND", "Target video track does not exist: " + trackIndex);
    }
    var inserted = safeInsertClip(sequence.videoTracks[trackIndex], item, args.placement.startSeconds);
    if (!inserted) return fail(job, "INSERT_FAILED", "Premiere could not insert asset at " + args.placement.startSeconds + "s.");
    if (!args.reviewPolicy || args.reviewPolicy.addMarkers !== false) {
      addMarker(sequence, args.placement.startSeconds, "Inserted B-roll: " + args.assetPath, args.placement.endSeconds - args.placement.startSeconds, args.reviewPolicy && args.reviewPolicy.markerColor);
    }
    return ok(job, { sequenceName: sequence.name, assetPath: args.assetPath, trackIndex: trackIndex }, []);
  }

  function safeInsertClip(track, projectItem, startSeconds) {
    try {
      track.insertClip(projectItem, secondsToTime(startSeconds));
      return true;
    } catch (timeError) {
      try {
        track.insertClip(projectItem, String(Math.round(Number(startSeconds) * TICKS_PER_SECOND)));
        return true;
      } catch (ticksError) {
        try {
          track.insertClip(projectItem, Number(startSeconds));
          return true;
        } catch (secondsError) {
          return false;
        }
      }
    }
  }

  function findProjectItemByPath(root, path) {
    if (!root) return null;
    for (var i = 0; i < root.children.numItems; i++) {
      var child = root.children[i];
      if (child && child.getMediaPath && child.getMediaPath() === path) return child;
      var nested = findProjectItemByPath(child, path);
      if (nested) return nested;
    }
    return null;
  }

  function applyEffects(job) {
    var args = job.args;
    var sequence = activeOrNamedSequence(args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var warnings = [];
    var applied = 0;
    for (var i = 0; i < args.effects.length; i++) {
      var effect = args.effects[i];
      var clip = effect.target ? clipFromRef(sequence, effect.target) : null;
      if (!clip) {
        warnings.push("Effect target missing for effects[" + i + "].");
        continue;
      }
      if (effect.keyframes) {
        applied += applyMotionKeyframes(clip, effect.keyframes, warnings);
      }
      if (effect.transition) {
        warnings.push("Transition '" + effect.transition.kind + "' should be applied with QE DOM or preset import in production.");
      }
    }
    return ok(job, { sequenceName: sequence.name, appliedEffects: applied }, warnings);
  }

  function applyMotionKeyframes(clip, keyframes, warnings) {
    if (!clip.components) return 0;
    var applied = 0;
    for (var c = 0; c < clip.components.numItems; c++) {
      var component = clip.components[c];
      if (component.displayName !== "Motion") continue;
      for (var p = 0; p < component.properties.numItems; p++) {
        var property = component.properties[p];
        for (var k = 0; k < keyframes.length; k++) {
          var value = keyframes[k].properties[property.displayName];
          if (value === undefined) continue;
          try {
            property.setTimeVarying(true);
            property.addKey(secondsToTime(keyframes[k].timeSeconds));
            property.setValueAtKey(secondsToTime(keyframes[k].timeSeconds), value, true);
            applied++;
          } catch (error) {
            warnings.push("Could not set keyframe for " + property.displayName + ": " + error);
          }
        }
      }
    }
    return applied;
  }

  function createReviewMarker(job) {
    var args = job.args;
    var sequence = activeOrNamedSequence(args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var markerResult = addMarker(sequence, args.timeSeconds, args.message, args.durationSeconds || 0, args.color);
    if (!markerResult.ok) return fail(job, "MARKER_CREATE_FAILED", markerResult.warning);
    return ok(job, { sequenceName: sequence.name, timeSeconds: args.timeSeconds }, []);
  }

  function getTimelineSnapshot(job) {
    var args = job.args || {};
    var sequence = activeOrNamedSequence(args.sequence);
    if (!sequence) return fail(job, "SEQUENCE_NOT_FOUND", "Target sequence was not found.");
    var tracks = { video: [], audio: [] };
    if (args.includeVideo !== false) {
      for (var vt = 0; vt < sequence.videoTracks.numTracks; vt++) {
        tracks.video.push(snapshotTrack(sequence.videoTracks[vt], "video", vt));
      }
    }
    if (args.includeAudio !== false) {
      for (var at = 0; at < sequence.audioTracks.numTracks; at++) {
        tracks.audio.push(snapshotTrack(sequence.audioTracks[at], "audio", at));
      }
    }
    return ok(job, {
      sequenceName: sequence.name,
      sequenceEndSeconds: sequence.end ? Number(sequence.end.seconds) : null,
      tracks: tracks
    }, []);
  }

  function snapshotTrack(track, trackType, trackIndex) {
    var clips = [];
    for (var i = 0; i < track.clips.numItems; i++) {
      var clip = track.clips[i];
      clips.push({
        trackType: trackType,
        trackIndex: trackIndex,
        clipIndex: i,
        name: clip.name,
        startSeconds: clip.start ? Number(clip.start.seconds) : null,
        endSeconds: clip.end ? Number(clip.end.seconds) : null,
        durationSeconds: clip.duration ? Number(clip.duration.seconds) : null,
        projectItemName: clip.projectItem ? clip.projectItem.name : null
      });
    }
    return {
      trackType: trackType,
      trackIndex: trackIndex,
      clipCount: track.clips.numItems,
      clips: clips
    };
  }

  function unsupportedPlanningJob(job) {
    return ok(job, {}, ["This tool is a planning/support operation and should be completed by the Node or external asset worker, not ExtendScript."]);
  }

  function dispatch(rawJob) {
    var job;
    try {
      job = JSON.parse(rawJob);
      if (job.tool === "probe") {
        return ok(job, {
          appName: app.name,
          projectName: app.project ? app.project.name : null,
          activeSequenceName: app.project && app.project.activeSequence ? app.project.activeSequence.name : null
        }, []);
      }
      if (job.tool === "assemble_a_roll") return assembleARoll(job);
      if (job.tool === "remove_silence") return removeSilence(job);
      if (job.tool === "reorder_clips") return reorderClips(job);
      if (job.tool === "cleanup_artifacts") return cleanupArtifacts(job);
      if (job.tool === "insert_b_roll") return insertBRoll(job);
      if (job.tool === "apply_effects") return applyEffects(job);
      if (job.tool === "create_review_marker") return createReviewMarker(job);
      if (job.tool === "get_timeline_snapshot") return getTimelineSnapshot(job);
      if (job.tool === "transcribe_media" || job.tool === "analyze_transcript" || job.tool === "generate_graphic_asset" || job.tool === "search_stock_footage" || job.tool === "download_stock_footage") {
        return unsupportedPlanningJob(job);
      }
      return fail(job, "UNKNOWN_TOOL", "No PremiereAutomation handler exists for tool: " + job.tool);
    } catch (error) {
      return fail(job || {}, "DISPATCH_ERROR", String(error));
    }
  }

  return {
    dispatch: dispatch
  };
})();
