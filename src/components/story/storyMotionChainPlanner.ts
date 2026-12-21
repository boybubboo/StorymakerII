import {
  CORE_MOTION_BY_ID,
  CORE_MOTION_MANIFEST,
  resolveCoreMotionSlot,
} from '../../data/coreMotionManifest';
import type {
  CoreMotionManifestEntry,
  CoreMotionSlotBinding,
  CoreMotionSourceKind,
  CoreMotionStance,
  CustomMotionPreset,
} from '../../types/motion';
import type { StoryMotionChainStep } from '../../types/story';
import { uid } from '../../utils/terrain';
import { STORY_MOTION_PRESETS } from './storyHelpers';

export type CoreMotionLayerKind = 'base' | 'upper' | 'additive';

export interface ScriptMotionBeat {
  /** Exact Core Motion slot ID OR natural-language action phrase (e.g. "walk_casual" or "walk to") */
  action: string;
  /** Optional emotional adverb or mood hint (e.g. "urgent", "tired", "happy") */
  emotion?: string;
  /** Optional target prop or character name */
  target?: string;
  /** Optional explicit duration in seconds */
  durationSec?: number;
  /** Optional energy target 0..1 used to adjust playbackRate slightly */
  energy?: number;
  /** Optional turn angle in degrees when entering this beat */
  turnDeg?: number;
  /** Optional live look-at target (e.g. 'camera' or character/prop id) */
  lookAtTarget?: string | null;
}

export interface CoreMotionChainClip {
  slotId: string;
  label: string;
  presetId: string;
  sourceKind: CoreMotionSourceKind;
  startTimeSec: number;
  durationSec: number;
  blendInSec: number;
  blendOutSec: number;
  layer: CoreMotionLayerKind;
  playbackRate: number;
  isLoop: boolean;
  stanceIn: CoreMotionStance;
  stanceOut: CoreMotionStance;
  isTransitionBridge: boolean;
  lookAtTarget?: string | null;
  target?: string;
}

export interface CoreMotionChainPlanOptions {
  bindings?: Record<string, CoreMotionSlotBinding>;
  customLibrary?: CustomMotionPreset[];
  /** Starting character stance (defaults to 'stand_square') */
  initialStance?: CoreMotionStance;
  /** Optional base motion slot to keep playing underneath upper-only first beats */
  defaultBaseSlotId?: string;
}

const EMOTION_ENERGY_MAP: Record<string, number> = {
  drained: 0.15,
  sleepy: 0.15,
  tired: 0.22,
  sad: 0.25,
  calm: 0.3,
  relaxed: 0.32,
  shy: 0.32,
  curious: 0.48,
  confident: 0.58,
  happy: 0.65,
  nervous: 0.68,
  urgent: 0.85,
  angry: 0.85,
  excited: 0.92,
  panicked: 0.95,
};

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

/**
 * Matches an exact slot ID or natural-language beat phrase against CORE_MOTION_MANIFEST.
 */
export function matchCoreMotionSlot(
  action: string,
  emotion?: string,
  bindings?: Record<string, CoreMotionSlotBinding>,
  customLibrary?: CustomMotionPreset[]
): CoreMotionManifestEntry {
  const direct = CORE_MOTION_BY_ID[action.trim()];
  if (direct) return direct;

  const query = `${action} ${emotion ?? ''}`.toLowerCase();
  const targetEnergy =
    emotion && EMOTION_ENERGY_MAP[emotion.toLowerCase()] !== undefined
      ? EMOTION_ENERGY_MAP[emotion.toLowerCase()]
      : undefined;

  let best: CoreMotionManifestEntry = CORE_MOTION_BY_ID.idle_neutral_breathing;
  let bestScore = -1;

  for (const entry of CORE_MOTION_MANIFEST) {
    let score = 0;
    const labelLower = entry.label.toLowerCase();
    if (query.includes(entry.id.replace(/_/g, ' '))) score += 12;
    if (query.includes(labelLower)) score += 10;

    for (const tag of entry.scriptTags) {
      const tLower = tag.toLowerCase();
      if (tLower.includes(' ') ? query.includes(tLower) : new RegExp(`\\b${tLower}\\b`).test(query)) {
        score += tLower.includes(' ') ? 7 : 5;
      }
    }

    if (score > 0) {
      // Gently prefer clips already bound to Mixamo / ActorCore / Custom over unfilled optional bridges
      const resolved = resolveCoreMotionSlot(entry.id, bindings, customLibrary);
      if (resolved?.sourceKind && resolved.sourceKind !== 'empty' && resolved.sourceKind !== 'native') {
        score += 1.5;
      } else if (resolved?.sourceKind === 'empty') {
        score -= 2;
      }

      if (targetEnergy !== undefined) {
        score += Math.max(0, 1.5 - Math.abs(entry.energyBand - targetEnergy) * 2.5);
      }

      if (score > bestScore) {
        bestScore = score;
        best = entry;
      }
    }
  }

  return best;
}

/**
 * Selects an optional bridging clip (turn, walk_start, walk_stop, stand_to_sit, etc.) ONLY
 * when that bridge slot is actually available/filled; otherwise returns null so the caller
 * falls back cleanly to a smooth crossfade (never inserting empty/missing clips).
 */
function pickAvailableBridgeSlot(
  prevStance: CoreMotionStance,
  nextStance: CoreMotionStance,
  turnDeg: number | undefined,
  bindings?: Record<string, CoreMotionSlotBinding>,
  customLibrary?: CustomMotionPreset[]
): string[] {
  const candidates: string[] = [];

  if (typeof turnDeg === 'number' && Math.abs(turnDeg) >= 55 && prevStance === 'stand_square') {
    if (Math.abs(turnDeg) >= 135) candidates.push('turn_180');
    else candidates.push(turnDeg < 0 ? 'turn_90_left' : 'turn_90_right');
  }

  if (prevStance !== nextStance) {
    if (prevStance === 'sit_chair' && nextStance !== 'sit_chair') {
      candidates.push('sit_to_stand');
    } else if (prevStance === 'lie_back' && nextStance === 'stand_square') {
      candidates.push('wake_up_stretch');
    } else if (prevStance === 'floor_supine' && nextStance === 'stand_square') {
      candidates.push('get_up_from_supine');
    } else if (prevStance === 'floor_prone' && nextStance === 'stand_square') {
      candidates.push('get_up_from_prone');
    } else if (prevStance === 'crouch' && nextStance === 'stand_square') {
      candidates.push('crouch_exit');
    } else if (prevStance === 'moving_fwd' && nextStance === 'stand_square') {
      candidates.push('walk_stop_r_lead', 'walk_stop_l_lead');
    } else if (prevStance === 'moving_fwd' && nextStance === 'sit_chair') {
      candidates.push('walk_stop_r_lead', 'stand_to_sit');
    } else if (prevStance === 'stand_square' && nextStance === 'sit_chair') {
      candidates.push('stand_to_sit');
    } else if (prevStance === 'stand_square' && nextStance === 'lie_back') {
      candidates.push('lie_down_to_back');
    } else if (prevStance === 'stand_square' && nextStance === 'crouch') {
      candidates.push('crouch_enter');
    } else if (prevStance === 'stand_square' && nextStance === 'moving_fwd') {
      candidates.push('walk_start_fwd');
    } else if (prevStance === 'stand_square' && nextStance === 'moving_back') {
      candidates.push('walk_back_start');
    }
  }

  const out: string[] = [];
  for (const id of candidates) {
    const resolved = resolveCoreMotionSlot(id, bindings, customLibrary);
    if (resolved && resolved.sourceKind !== 'empty') {
      out.push(id);
    }
  }
  return out;
}

/**
 * Deterministic Motion Chain Resolver.
 * - Automatically inserts filled bridging clips whenever stance changes.
 * - Layers `upper_only` and `additive_head_arms` dialogue/beats cleanly over the active base
 *   idle/sit/walk clip instead of overwriting the full body!
 */
export function buildCoreMotionChain(
  beats: ScriptMotionBeat[],
  options: CoreMotionChainPlanOptions = {}
): {
  clips: CoreMotionChainClip[];
  totalDurationSec: number;
  finalStance: CoreMotionStance;
} {
  const { bindings, customLibrary } = options;
  const clips: CoreMotionChainClip[] = [];
  let cursorSec = 0;
  let currentStance: CoreMotionStance = options.initialStance ?? 'stand_square';
  let activeBaseClip: CoreMotionChainClip | null = null;

  const ensureBaseClip = (startSec: number, durSec: number) => {
    const baseSlotId =
      currentStance === 'sit_chair'
        ? 'idle_seated_neutral'
        : currentStance === 'lie_back'
        ? 'sleep_lying_back'
        : currentStance === 'sit_ground'
        ? 'sit_on_ground'
        : options.defaultBaseSlotId ?? 'idle_neutral_breathing';
    const resolved = resolveCoreMotionSlot(baseSlotId, bindings, customLibrary);
    const entry = CORE_MOTION_BY_ID[baseSlotId];
    if (!resolved || !entry) return null;
    const clip: CoreMotionChainClip = {
      slotId: entry.id,
      label: entry.label,
      presetId: resolved.presetId ?? entry.nativeFallbackPresetId ?? 'mot_idle',
      sourceKind: resolved.sourceKind,
      startTimeSec: round2(startSec),
      durationSec: round2(durSec),
      blendInSec: 0.24,
      blendOutSec: 0.24,
      layer: 'base',
      playbackRate: 1.0,
      isLoop: true,
      stanceIn: entry.stanceIn,
      stanceOut: entry.stanceOut,
      isTransitionBridge: false,
    };
    clips.push(clip);
    activeBaseClip = clip;
    return clip;
  };

  for (const beat of beats) {
    const entry = matchCoreMotionSlot(beat.action, beat.emotion, bindings, customLibrary);
    const resolved = resolveCoreMotionSlot(entry.id, bindings, customLibrary);
    const targetEnergy =
      beat.energy ??
      (beat.emotion ? EMOTION_ENERGY_MAP[beat.emotion.toLowerCase()] : undefined);
    const playbackRate =
      targetEnergy !== undefined
        ? round2(clamp(1.0 + (targetEnergy - entry.energyBand) * 0.35, 0.78, 1.32))
        : 1.0;
    const baseDur = beat.durationSec ?? (entry.isLoop ? Math.max(2.4, resolved?.durationSec ?? entry.durationSec) : (resolved?.durationSec ?? entry.durationSec) / playbackRate);
    const durSec = round2(Math.max(0.45, baseDur));

    const isOverlay =
      entry.maskCompatibility === 'upper_only' || entry.maskCompatibility === 'additive_head_arms';

    if (isOverlay) {
      // Layer upper-body / additive dialogue beat over the active base clip (no stance reset!)
      const layer: CoreMotionLayerKind =
        entry.maskCompatibility === 'additive_head_arms' ? 'additive' : 'upper';

      if (activeBaseClip && activeBaseClip.isLoop) {
        const baseEnd = activeBaseClip.startTimeSec + activeBaseClip.durationSec;
        const neededEnd = cursorSec + durSec;
        if (neededEnd > baseEnd) {
          activeBaseClip.durationSec = round2(neededEnd - activeBaseClip.startTimeSec);
        }
      } else {
        ensureBaseClip(cursorSec, durSec);
      }

      clips.push({
        slotId: entry.id,
        label: entry.label,
        presetId: resolved?.presetId ?? entry.nativeFallbackPresetId ?? 'mot_talk',
        sourceKind: resolved?.sourceKind ?? 'empty',
        startTimeSec: round2(cursorSec),
        durationSec: durSec,
        blendInSec: 0.2,
        blendOutSec: 0.24,
        layer,
        playbackRate,
        isLoop: entry.isLoop,
        stanceIn: currentStance,
        stanceOut: currentStance,
        isTransitionBridge: false,
        lookAtTarget: beat.lookAtTarget ?? null,
        target: beat.target,
      });

      cursorSec = round2(cursorSec + durSec);
      continue;
    }

    // Full-body beat: emit any available stance/turn bridging clips first
    const bridges = pickAvailableBridgeSlot(
      currentStance,
      entry.stanceIn,
      beat.turnDeg,
      bindings,
      customLibrary
    );

    for (const bridgeId of bridges) {
      // Don't emit the exact same clip right before itself (e.g. stand_to_sit -> stand_to_sit)
      if (bridgeId === entry.id) continue;
      const bEntry = CORE_MOTION_BY_ID[bridgeId];
      const bResolved = resolveCoreMotionSlot(bridgeId, bindings, customLibrary);
      if (!bEntry || !bResolved || bResolved.sourceKind === 'empty') continue;
      const bDur = round2(clamp(bResolved.durationSec, 0.45, 2.6));
      const bClip: CoreMotionChainClip = {
        slotId: bEntry.id,
        label: bEntry.label,
        presetId: bResolved.presetId ?? bEntry.nativeFallbackPresetId ?? 'mot_idle',
        sourceKind: bResolved.sourceKind,
        startTimeSec: round2(cursorSec),
        durationSec: bDur,
        blendInSec: 0.18,
        blendOutSec: 0.22,
        layer: 'base',
        playbackRate: 1.0,
        isLoop: false,
        stanceIn: currentStance,
        stanceOut: bEntry.stanceOut,
        isTransitionBridge: true,
        target: beat.target,
      };
      clips.push(bClip);
      activeBaseClip = bClip;
      currentStance = bEntry.stanceOut;
      cursorSec = round2(cursorSec + bDur);
    }

    const mainClip: CoreMotionChainClip = {
      slotId: entry.id,
      label: entry.label,
      presetId: resolved?.presetId ?? entry.nativeFallbackPresetId ?? 'mot_idle',
      sourceKind: resolved?.sourceKind ?? 'empty',
      startTimeSec: round2(cursorSec),
      durationSec: durSec,
      blendInSec: bridges.length > 0 ? 0.2 : 0.26,
      blendOutSec: 0.24,
      layer: 'base',
      playbackRate,
      isLoop: entry.isLoop,
      stanceIn: currentStance,
      stanceOut: entry.stanceOut,
      isTransitionBridge: false,
      lookAtTarget: beat.lookAtTarget ?? null,
      target: beat.target,
    };
    clips.push(mainClip);
    activeBaseClip = mainClip;
    currentStance = entry.stanceOut;
    cursorSec = round2(cursorSec + durSec);
  }

  return {
    clips,
    totalDurationSec: round2(cursorSec),
    finalStance: currentStance,
  };
}

/**
 * Real Story Mode integration adapter: converts resolved CoreMotionChainClip[] directly into
 * StoryTimeline `StoryMotionChainStep[]` using real body masks (`fullBody` vs `upperBody`).
 */
export function convertCoreChainToStorySteps(
  clips: CoreMotionChainClip[],
  totalDurationSec: number
): StoryMotionChainStep[] {
  const safeTotal = Math.max(1, totalDurationSec);
  return clips.map((clip) => {
    const presetMeta = STORY_MOTION_PRESETS.find((p) => p.id === clip.presetId);
    const slot = presetMeta?.slot ?? 'idle';
    const isLoco = slot === 'walk' || slot === 'run';
    return {
      id: `mstep_${uid()}`,
      presetId: clip.presetId,
      label: clip.label,
      slot,
      bodyMask: clip.layer === 'base' ? 'fullBody' : 'upperBody',
      speed: clamp(clip.playbackRate, 0.4, 2.0),
      blendIn: clip.blendInSec,
      blendOut: clip.blendOutSec,
      holdPose: false,
      mirror: false,
      loop: clip.isLoop,
      startTime: clamp(Number((clip.startTimeSec / safeTotal).toFixed(4)), 0, 1),
      durationNorm: clamp(Number((clip.durationSec / safeTotal).toFixed(4)), 0.01, 1),
      autoTravel: isLoco ? false : undefined,
    };
  });
}
