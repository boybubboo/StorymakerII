import { loadAiPreferences } from '../../ai/aiPreferences';
import {
  CORE_MOTION_BY_ID,
  buildCoreMotionPromptCatalog,
} from '../../data/coreMotionManifest';
import type { StorySceneState, StoryStoryboardShot } from '../../types/maker';
import type {
  CoreMotionSlotBinding,
  CustomMotionPreset,
} from '../../types/motion';
import { uid } from '../../utils/terrain';
import {
  clampNum,
  STORY_EXPRESSION_PRESETS,
  STORY_MOTION_PRESETS,
} from './storyHelpers';
import {
  classifyMotionPresetDeterministically,
  scoreExtraPresetForBeat,
} from '../project/motionAiClassifier';
import { matchCoreMotionSlot } from './storyMotionChainPlanner';
import {
  compileStoryboardStateMachine,
  type StoryboardCompileOptions,
} from './storyStoryboardCompiler';

const VALID_FRAMINGS = new Set([
  'establishing',
  'wide',
  'medium',
  'mcu',
  'closeup',
  'extremeCloseup',
  'lowAngle',
]);
const VALID_SIDES = new Set(['front', 'threeQuarter', 'side', 'behind']);
const VALID_MOVES = new Set(['static', 'follow', 'pushIn', 'pullOut']);
const VALID_TRAVEL_MODES = new Set(['none', 'towardCamera', 'awayFromCamera', 'forward']);

const SITTABLE_NAME_RE = /log|bench|chair|seat|stump|crate|sofa|couch|stool|rock/i;

function round1(n: number): number {
  return Number(n.toFixed(1));
}

function formatVec3(v: [number, number, number]): string {
  return `[${round1(v[0])}, ${round1(v[1])}, ${round1(v[2])}]`;
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function buildSceneManifestForAi(
  sceneState: StorySceneState,
  coreMotionBindings?: Record<string, CoreMotionSlotBinding>,
  customMotionLibrary?: CustomMotionPreset[]
): string {
  const chars = sceneState.items.filter((i) => i.kind === 'character');
  const props = sceneState.items.filter((i) => i.kind === 'object' && i.visible);
  const cameras = sceneState.cameras;

  const charLines =
    chars.length > 0
      ? chars.map(
          (c) =>
            `- "${c.name}" (id: ${c.id}) at ${formatVec3(c.position)}, yaw=${round1(
              c.rotationDeg[1] ?? 0
            )}°, expr=${c.expressionId ?? 'neutral'}`
        )
      : ['- (no characters placed yet; default name: "Character")'];

  const propLines =
    props.length > 0
      ? props.map((p) => {
          const tags: string[] = [];
          if (SITTABLE_NAME_RE.test(p.name)) tags.push('sittable');
          return `- "${p.name}" (id: ${p.id}) at ${formatVec3(p.position)}${
            tags.length ? ` [${tags.join(', ')}]` : ''
          }`;
        })
      : ['- None'];

  const camLines =
    cameras.length > 0
      ? cameras.map(
          (cam) =>
            `- "${cam.name}" (id: ${cam.id}) at ${formatVec3(cam.position)} -> target ${formatVec3(
              cam.target
            )}, fov=${cam.fov}°${sceneState.activeCameraId === cam.id ? ' [ACTIVE]' : ''}`
        )
      : ['- None (auto-generate stage cameras)'];

  const customClipNames = new Set<string>();
  for (const c of chars) {
    for (const step of c.motionChain ?? []) {
      if (step.label && !STORY_MOTION_PRESETS.some((p) => p.id === step.presetId)) {
        customClipNames.add(`${step.label} (${step.presetId})`);
      }
    }
  }

  return [
    'SCENE CAST (exact world positions):',
    ...charLines,
    '',
    'SCENE PROPS (exact world positions):',
    ...propLines,
    '',
    'EXISTING SCENE CAMERAS (optional: reuse cameraId when one matches the shot):',
    ...camLines,
    '',
    `VALID MOTION PRESETS: ${STORY_MOTION_PRESETS.map((m) => m.id).join(', ')}`,
    ...(customClipNames.size > 0
      ? [`CUSTOM CLIPS IN SCENE: ${Array.from(customClipNames).join(', ')}`]
      : []),
    'CORE MOTION LIBRARY (use coreMotionSlotId for base action; optional overlayMotionSlotId for upper/add gestures layered over idles, sits, or walks):',
    buildCoreMotionPromptCatalog(coreMotionBindings, customMotionLibrary),
    `VALID EXPRESSIONS: ${STORY_EXPRESSION_PRESETS.map((e) => e.id).join(', ')}`,
  ].join('\n');
}

function parseExplicitDurationSec(lower: string): number | undefined {
  const secMatch = lower.match(/\b(\d+(?:\.\d+)?)\s*(?:s|sec|secs|second|seconds)\b/);
  if (secMatch) {
    const val = Number(secMatch[1]);
    if (Number.isFinite(val) && val > 0) {
      return clampNum(Number(val.toFixed(1)), 1.0, 15);
    }
  }
  if (/\b(a few seconds|few seconds|couple(?: of)? seconds|briefly|for a moment)\b/.test(lower)) {
    return 3.0;
  }
  return undefined;
}

function parseDistanceSteps(lower: string): number | undefined {
  const numMatch = lower.match(/\b(\d+)\s*(?:steps?|paces?)\b/);
  if (numMatch) {
    const val = Number(numMatch[1]);
    if (Number.isFinite(val) && val > 0) return clampNum(Math.round(val), 1, 40);
  }
  if (/\b(several steps|several paces)\b/.test(lower)) return 8;
  if (/\b(a few steps|few steps|few paces)\b/.test(lower)) return 4;
  if (/\b(couple(?: of)? steps|two steps)\b/.test(lower)) return 2;
  return undefined;
}

function inferMotionAndEmotionFromBeat(beat: string): {
  motionPresetId: string;
  walkStyle?: string;
  expressionId: string;
  propSide: StoryStoryboardShot['propSide'];
  cameraFraming: StoryStoryboardShot['cameraFraming'];
  cameraSide: StoryStoryboardShot['cameraSide'];
  cameraMove: NonNullable<StoryStoryboardShot['cameraMove']>;
  cameraFollow: boolean;
  explicitCameraCut: boolean;
  travelMode: NonNullable<StoryStoryboardShot['travelMode']>;
  distanceSteps?: number;
  startInDistance: boolean;
  turnToLook: boolean;
  lookAtCamera: boolean;
  explicitDurationSec?: number;
  headTiltLRDeg: number;
  headTurnLRDeg: number;
} {
  const lower = beat.toLowerCase();
  let motionPresetId = 'mot_idle';
  let walkStyle: string | undefined;

  const hasSitVerb = /\b(sit|sits|sitting|sat|seat|seats|seated)\b/.test(lower);
  const hasStandUpVerb = /\b(gets? up|got up|stands? up|standing up|stood up|rises?|rising|steps? off)\b/.test(lower);
  const hasWalkVerb =
    /\b(walk|walks|walking|walked|stroll|strolls|strolling|step|steps|stepping|enter|enters|approach|approaches|wander|wanders|march|marches|creep|creeps|sneak|sneaks|sneaking|pace|paces|pacing|comes? back|comes? over)\b/.test(
      lower
    );
  const hasWaveVerb = /\b(wave|waves|waving|greet|greets|hello|hey)\b/.test(lower);
  const hasStopAndWave =
    /\b(stops?|halts?|pauses?)\b/.test(lower) && hasWaveVerb;

  if (/\b(run|runs|running|ran|sprint|sprints|dash|dashes|chase|chases)\b/.test(lower)) {
    motionPresetId = 'mot_run';
  } else if (hasSitVerb && !hasStandUpVerb) {
    motionPresetId = 'mot_sit';
  } else if (hasStopAndWave) {
    motionPresetId = 'mot_wave';
  } else if (hasWalkVerb) {
    motionPresetId = 'mot_walk';
    if (/\b(happy|joy|skip|bounce)\b/.test(lower)) walkStyle = 'happy';
    else if (/\b(sad|slump|tired|slow)\b/.test(lower)) walkStyle = 'sad';
    else if (/\b(sneak|tiptoe|creep)\b/.test(lower)) walkStyle = 'sneaky';
    else if (/\b(strut|proud|bold)\b/.test(lower)) walkStyle = 'strut';
  } else if (hasWaveVerb) {
    motionPresetId = 'mot_wave';
  } else if (/\b(dance|dances|dancing|celebrate|groove)\b/.test(lower)) {
    motionPresetId = 'mot_dance';
  } else if (/\b(jump|jumps|jumping|leap|leaps|hop|hops)\b/.test(lower)) {
    motionPresetId = 'mot_jump';
  } else if (/\b(talk|talks|talking|say|says|ask|asks|whisper|whispers|shout|shouts|explain|explains|speak|speaks)\b|"/.test(lower)) {
    motionPresetId = 'mot_talk';
  }

  let propSide: StoryStoryboardShot['propSide'] | undefined = undefined;
  if (motionPresetId === 'mot_sit') propSide = 'onTop';
  else if (/\b(in front of|front of)\b/.test(lower)) propSide = 'front';
  else if (/\b(behind|back of|rear of|around the back)\b/.test(lower)) propSide = 'behind';
  else if (/\b(left of|to the left)\b/.test(lower)) propSide = 'left';
  else if (/\b(right of|to the right)\b/.test(lower)) propSide = 'right';

  let expressionId = 'neutral';
  let headTiltLRDeg = 0;
  let headTurnLRDeg = 0;
  if (/\b(laugh|laughs|smile|smiles|smiling|happy|grin|grins|joy|delight|cheer)\b/.test(lower)) {
    expressionId = 'happy';
    headTiltLRDeg = 6;
  } else if (/\b(surpris|gasp|gasps|shock|whoa|wait|what\?!)\b/.test(lower)) {
    expressionId = 'surprised';
    headTiltLRDeg = -5;
  } else if (/\b(angr|mad|furious|glare|glares|yell|yells|annoy)\b/.test(lower)) {
    expressionId = 'angry';
  } else if (/\b(sad|sigh|sighs|cry|cries|upset|lonely|sorrow)\b/.test(lower)) {
    expressionId = 'sad';
  } else if (/\b(confus|wonder|wonders|huh|think|thinks|puzzl|scratch)\b/.test(lower)) {
    expressionId = 'confused';
    headTiltLRDeg = 12;
    headTurnLRDeg = -14;
  } else if (/\b(smirk|smirks|sly|mischief|wink|winks)\b/.test(lower)) {
    expressionId = 'smirk';
    headTurnLRDeg = 10;
  } else if (/\b(excit|thrill|amazing|wow)\b/.test(lower)) {
    expressionId = 'excited';
  }

  // Explicit camera framing & cut detection
  let cameraFraming: StoryStoryboardShot['cameraFraming'] = 'medium';
  let explicitCameraCut = false;
  if (/\b(establishing|very wide|extreme wide|long shot)\b/.test(lower)) {
    cameraFraming = 'establishing';
    explicitCameraCut = true;
  } else if (/\b(extreme close[- ]?up|tight close[- ]?up|\becu\b)\b/.test(lower)) {
    cameraFraming = 'extremeCloseup';
    explicitCameraCut = true;
  } else if (/\b(head and shoulders|head & shoulders|bust shot|chest up|medium close[- ]?up|\bmcu\b)\b/.test(lower)) {
    cameraFraming = 'mcu';
    explicitCameraCut = true;
  } else if (/\b(close[- ]?up|closeup|tight shot)\b/.test(lower)) {
    cameraFraming = 'closeup';
    explicitCameraCut = true;
  } else if (/\b(low angle|from below|worm'?s eye)\b/.test(lower)) {
    cameraFraming = 'lowAngle';
    explicitCameraCut = true;
  } else if (/\b(medium shot|mid shot|waist up|medium)\b/.test(lower)) {
    cameraFraming = 'medium';
    explicitCameraCut = true;
  } else if (/\b(wide shot|stay on him wide|stay on her wide|wide|full body|full shot)\b/.test(lower)) {
    cameraFraming = 'wide';
    explicitCameraCut = true;
  } else if (motionPresetId === 'mot_walk' || motionPresetId === 'mot_run') {
    cameraFraming = 'wide';
  } else if (expressionId !== 'neutral' || /\b(face|eyes|whisper|react|stare)\b/.test(lower)) {
    cameraFraming = 'closeup';
  }

  // Camera side (angle)
  let cameraSide: StoryStoryboardShot['cameraSide'] = 'front';
  let explicitSide = false;
  if (/\b(from behind|over the shoulder|behind him|behind her|back view)\b/.test(lower)) {
    cameraSide = 'behind';
    explicitSide = true;
  } else if (/\b(side profile|profile|from the side|side view|side shot)\b/.test(lower)) {
    cameraSide = 'side';
    explicitSide = true;
  } else if (/\b(three[- ]quarter|3\/4)\b/.test(lower)) {
    cameraSide = 'threeQuarter';
    explicitSide = true;
  } else if (/\b(straight on|front view|head[- ]on|faces? the camera|to camera|to us)\b/.test(lower)) {
    cameraSide = 'front';
    explicitSide = true;
  } else if (motionPresetId === 'mot_walk' || motionPresetId === 'mot_run') {
    cameraSide = 'threeQuarter';
  }
  if (explicitSide) explicitCameraCut = true;

  // Camera move intent
  let cameraMove: NonNullable<StoryStoryboardShot['cameraMove']> = 'static';
  if (/\b(follow|follows|following|track|tracks|tracking|stay with|move with|pan with|walk with)\b/.test(lower)) {
    cameraMove = 'follow';
  } else if (/\b(push[- ]?in|dolly in|zoom in|move closer|creep in)\b/.test(lower)) {
    cameraMove = 'pushIn';
  } else if (/\b(pull[- ]?out|dolly out|zoom out|pull back|reveal wide)\b/.test(lower)) {
    cameraMove = 'pullOut';
  }
  const cameraFollow = cameraMove === 'follow';

  // Spatial blocking & travel intent
  const startInDistance = /\b(in the distance|far away|far back|way back|distant)\b/.test(lower);
  const towardCamera = /\b(towards?|toward|to)\s+(?:the\s+)?(?:camera|us|lens|viewer)\b/.test(lower);
  const awayFromCamera = /\b(away from)\s+(?:the\s+)?(?:camera|us|lens|viewer)\b/.test(lower);
  const distanceSteps = parseDistanceSteps(lower);

  let travelMode: NonNullable<StoryStoryboardShot['travelMode']> = 'none';
  if (towardCamera && (motionPresetId === 'mot_walk' || motionPresetId === 'mot_run')) {
    travelMode = 'towardCamera';
    if (!explicitSide) cameraSide = 'front';
  } else if (awayFromCamera && (motionPresetId === 'mot_walk' || motionPresetId === 'mot_run')) {
    travelMode = 'awayFromCamera';
  } else if (motionPresetId === 'mot_walk' || motionPresetId === 'mot_run') {
    travelMode = 'forward';
  }

  // Per-shot gaze / turn to camera
  const lookAtCamera =
    /\b(to|toward|towards|at)\s+(?:the\s+)?(?:camera|us|lens|viewer)\b/.test(lower) ||
    hasWaveVerb;
  const turnToLook =
    /\b(turns?|looks?|glances?|faces?|waves?)\s+(?:back\s+)?(?:to|toward|towards|at)\s+(?:the\s+)?(?:camera|us|lens|viewer)\b/.test(
      lower
    );

  const explicitDurationSec = parseExplicitDurationSec(lower);

  return {
    motionPresetId,
    walkStyle,
    expressionId,
    propSide,
    cameraFraming,
    cameraSide,
    cameraMove,
    cameraFollow,
    explicitCameraCut,
    travelMode,
    distanceSteps,
    startInDistance,
    turnToLook,
    lookAtCamera,
    explicitDurationSec,
    headTiltLRDeg,
    headTurnLRDeg,
  };
}

function findMentionedProp(
  text: string,
  sceneState: StorySceneState
): { id: string; name: string } | null {
  const lower = text.toLowerCase();
  const props = sceneState.items.filter((i) => i.kind === 'object' && i.visible);
  for (const p of props) {
    const pLower = p.name.toLowerCase();
    if (lower.includes(pLower)) return { id: p.id, name: p.name };
    const tokens = pLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
    if (tokens.some((tok) => new RegExp(`\\b${tok}\\b`, 'i').test(lower))) {
      return { id: p.id, name: p.name };
    }
  }
  return null;
}

function applyStoryboardContinuity(
  shots: StoryStoryboardShot[],
  sceneState: StorySceneState
): StoryStoryboardShot[] {
  const defaultSitProp = sceneState.items.find(
    (p) =>
      p.kind === 'object' &&
      p.visible &&
      /log|bench|chair|seat|stump|crate|sofa|couch/i.test(p.name)
  );
  const charState = new Map<
    string,
    {
      seated: boolean;
      propId: string | null;
      propName: string | null;
      propSide: StoryStoryboardShot['propSide'];
      cameraFraming: StoryStoryboardShot['cameraFraming'];
      cameraSide: StoryStoryboardShot['cameraSide'];
    }
  >();

  return shots.map((shot, idx) => {
    const key = shot.characterId ?? shot.characterName ?? 'default';
    const prev = charState.get(key);
    const lowerBeat = shot.beatSummary.toLowerCase();
    const standsUp =
      /\b(gets? up|got up|stands? up|standing up|stood up|rises?|rising|steps? off)\b/.test(
        lowerBeat
      );
    const isLoco =
      shot.motionPresetId === 'mot_walk' ||
      shot.motionPresetId === 'mot_walk_brisk' ||
      shot.motionPresetId === 'mot_run' ||
      shot.motionPresetId === 'mot_sprint' ||
      shot.motionPresetId === 'mot_jump' ||
      shot.motionPresetId === 'mot_dance';

    let nextMotion = shot.motionPresetId;
    let nextTargetPropId = shot.targetPropId ?? prev?.propId ?? null;
    let nextTargetPropName = shot.targetPropName ?? prev?.propName ?? null;
    const explicitSide = shot.propSide;
    let nextPropSide = explicitSide ?? prev?.propSide ?? (nextMotion === 'mot_sit' ? 'onTop' : 'front');

    const explicitSideChanged = Boolean(
      prev && explicitSide && nextTargetPropId && explicitSide !== prev.propSide
    );

    // Stay seated if already seated unless explicitly standing up, locomoting, or changing side
    if (
      prev?.seated &&
      !standsUp &&
      !isLoco &&
      !explicitSideChanged &&
      (nextMotion === 'mot_idle' || nextMotion === 'mot_talk')
    ) {
      nextMotion = 'mot_sit';
      nextPropSide = 'onTop';
    }

    if (
      explicitSideChanged &&
      explicitSide !== 'onTop' &&
      nextMotion !== 'mot_sit' &&
      !isLoco &&
      nextTargetPropId
    ) {
      nextMotion = 'mot_walk';
    }

    let sitBlendStart = shot.sitBlendStart;
    let sitBlendEnd = shot.sitBlendEnd;
    if (prev?.seated && standsUp && nextMotion === 'mot_idle') {
      sitBlendStart = 1;
      sitBlendEnd = 0;
      nextPropSide = 'front';
    }

    if (nextMotion === 'mot_sit') {
      if (!nextTargetPropId && defaultSitProp) {
        nextTargetPropId = defaultSitProp.id;
        nextTargetPropName = defaultSitProp.name;
      }
      nextPropSide = 'onTop';
    } else if (nextPropSide === 'onTop') {
      nextPropSide = 'front';
    }

    // Preserve explicit camera cuts & follow/move directives!
    const sameSpotAsPrev =
      Boolean(prev) &&
      nextTargetPropId === prev?.propId &&
      nextPropSide === prev?.propSide &&
      !isLoco &&
      !explicitSideChanged;
    const hasStrongReaction =
      shot.expressionId !== 'neutral' || Boolean(shot.dialogueText) || Boolean(shot.turnToLook);

    const nextCameraSide =
      shot.explicitCameraCut || idx === 0 || !prev || explicitSideChanged
        ? shot.cameraSide
        : prev.cameraSide;

    const nextCameraFraming =
      !shot.explicitCameraCut && sameSpotAsPrev && prev && !hasStrongReaction
        ? prev.cameraFraming
        : shot.cameraFraming;

    const derivedCameraFollow = Boolean(
      shot.cameraFollow ||
        shot.cameraMode === 'autoFollow' ||
        shot.cameraMove === 'follow'
    );
    const derivedCameraMove: NonNullable<StoryStoryboardShot['cameraMove']> =
      shot.cameraMove ?? (derivedCameraFollow ? 'follow' : 'static');
    const derivedCameraMode =
      shot.cameraMode ?? (derivedCameraFollow ? 'autoFollow' : 'static');

    charState.set(key, {
      seated: nextMotion === 'mot_sit',
      propId: nextTargetPropId,
      propName: nextTargetPropName,
      propSide: nextPropSide,
      cameraFraming: nextCameraFraming,
      cameraSide: nextCameraSide,
    });

    const motionLabel =
      STORY_MOTION_PRESETS.find((m) => m.id === nextMotion)?.label ?? 'Beat';
    const syncedTitle = /^Shot \d+ · /.test(shot.title)
      ? `Shot ${idx + 1} · ${motionLabel}`
      : shot.title;

    return {
      ...shot,
      title: syncedTitle,
      motionPresetId: nextMotion,
      targetPropId: nextTargetPropId,
      targetPropName: nextTargetPropName,
      propSide: nextPropSide,
      sitBlendStart,
      sitBlendEnd,
      cameraFraming: nextCameraFraming,
      cameraSide: nextCameraSide,
      cameraMove: derivedCameraMove,
      cameraMode: derivedCameraMode,
      cameraFollow: derivedCameraFollow,
    };
  });
}

function inferOverlaySlotFromBeat(
  beat: string,
  baseMotionPresetId: string
): string | undefined {
  const lower = beat.toLowerCase();
  const isBaseTravelOrSit =
    baseMotionPresetId === 'mot_walk' ||
    baseMotionPresetId === 'mot_walk_brisk' ||
    baseMotionPresetId === 'mot_run' ||
    baseMotionPresetId === 'mot_sprint' ||
    baseMotionPresetId === 'mot_sit';
  if (!isBaseTravelOrSit && baseMotionPresetId !== 'mot_idle') return undefined;

  if (/\b(wave|waves|waving)\b/.test(lower)) return 'beat_wave';
  if (/\b(nod|nods|nodding)\b/.test(lower)) return 'beat_nod_agree';
  if (/\b(shakes? (?:his|her|their) head|head[- ]?shake)\b/.test(lower)) return 'beat_head_shake';
  if (/\b(shrug|shrugs|shrugging)\b/.test(lower)) return 'beat_shrug';
  if (/\b(point|points|pointing)\b/.test(lower)) return 'beat_point_near_far';
  if (/\b(beckon|beckons|come here)\b/.test(lower)) return 'beat_beckon';
  if (/\b(yawn|yawns|yawning)\b/.test(lower)) return 'idle_yawning';
  if (/\b(facepalm)\b/.test(lower)) return 'react_facepalm';
  if (/\b(sigh|sighs|slump)\b/.test(lower)) return 'react_sigh_slump';
  if (/\b(applaud|clap|claps|clapping)\b/.test(lower)) return 'react_applaud';
  if (/\b(laugh|laughs|chuckle|chuckles)\b/.test(lower)) return 'react_laugh_chuckle';
  if (/\b(double[- ]?take|flinch|startl)\b/.test(lower)) return 'react_double_take';
  if (/\b(whisper|hush|shh)\b/.test(lower)) return 'beat_hush_whisper';
  if (/\b(chin|ponder|thinks? hard)\b/.test(lower)) return 'beat_think_chin';
  if (/\b(carry|carries|holding|holds? (?:a|the))\b/.test(lower)) return 'carry_light';
  if (isBaseTravelOrSit && /\b(talk|talks|talking|explain|explains|speak|speaks|say|says)\b|"/.test(lower)) {
    return 'talk_open_palm';
  }
  return undefined;
}

function defaultCoreSlotForPreset(motionPresetId: string): string {
  switch (motionPresetId) {
    case 'mot_walk':
      return 'walk_casual';
    case 'mot_walk_brisk':
      return 'walk_brisk';
    case 'mot_run':
      return 'run_jog';
    case 'mot_sprint':
      return 'run_sprint';
    case 'mot_sit':
      return 'idle_seated_neutral';
    case 'mot_jump':
      return 'jump_in_place';
    case 'mot_wave':
      return 'beat_wave';
    case 'mot_talk':
      return 'talk_open_palm';
    case 'mot_dance':
      return 'react_celebrate';
    default:
      return 'idle_neutral_breathing';
  }
}

function defaultMotionPresetForCustomClip(preset: CustomMotionPreset): string {
  const role = preset.aiActionRole;
  if (role === 'run') return 'mot_run';
  if (role === 'walk') return 'mot_walk';
  if (role === 'sit') return 'mot_sit';
  if (role === 'jump') return 'mot_jump';
  if (role === 'dance') return 'mot_dance';
  if (role === 'gesture') return preset.slot === 'wave' ? 'mot_wave' : 'mot_talk';
  if (role === 'turn') return 'mot_idle';
  switch (preset.slot) {
    case 'walk':
      return 'mot_walk';
    case 'run':
      return 'mot_run';
    case 'sit':
      return 'mot_sit';
    case 'jump':
      return 'mot_jump';
    case 'dance':
      return 'mot_dance';
    case 'wave':
      return 'mot_wave';
    case 'talk':
      return 'mot_talk';
    default:
      return 'mot_idle';
  }
}

function findBestCustomPresetForBeat(
  beatText: string,
  emotion: string | undefined,
  motionPresetId: string,
  customMotionLibrary?: CustomMotionPreset[]
): { baseCustomId?: string; overlayCustomId?: string } {
  if (!customMotionLibrary || customMotionLibrary.length === 0) return {};
  const isBaseLoco =
    motionPresetId === 'mot_walk' ||
    motionPresetId === 'mot_walk_brisk' ||
    motionPresetId === 'mot_run' ||
    motionPresetId === 'mot_sprint';
  const isBaseSit = motionPresetId === 'mot_sit';

  let bestBase: { id: string; score: number } | null = null;
  let bestOverlay: { id: string; score: number } | null = null;

  for (const rawPreset of customMotionLibrary) {
    if (!rawPreset || rawPreset.isArchived || (rawPreset.keyframes?.length ?? 0) === 0) continue;
    const preset = rawPreset.aiActionRole
      ? rawPreset
      : classifyMotionPresetDeterministically(rawPreset);
    const sc =
      scoreExtraPresetForBeat(beatText, emotion, preset) + (preset.isFavorite ? 2 : 0);

    const role = preset.aiActionRole ?? 'other';
    const baseCompatible = isBaseLoco
      ? role === 'walk' || role === 'run' || preset.slot === 'walk' || preset.slot === 'run'
      : isBaseSit
      ? role === 'sit' || preset.slot === 'sit'
      : role !== 'walk' && role !== 'run';

    if (baseCompatible && sc >= 9 && (!bestBase || sc > bestBase.score)) {
      bestBase = { id: preset.id, score: sc };
    }

    if (
      (isBaseLoco || isBaseSit || motionPresetId === 'mot_idle') &&
      preset.upperBodyFriendly &&
      (role === 'gesture' || role === 'reaction') &&
      sc >= 10 &&
      (!bestOverlay || sc > bestOverlay.score)
    ) {
      bestOverlay = { id: preset.id, score: sc };
    }
  }

  return {
    baseCustomId: bestBase?.id,
    overlayCustomId:
      bestOverlay && bestOverlay.id !== bestBase?.id ? bestOverlay.id : undefined,
  };
}

export function buildHeuristicStoryboard(
  scriptText: string,
  sceneState: StorySceneState,
  coreMotionBindings?: Record<string, CoreMotionSlotBinding>,
  customMotionLibrary?: CustomMotionPreset[]
): StoryStoryboardShot[] {
  const chars = sceneState.items.filter((i) => i.kind === 'character');
  const defaultChar = chars[0] ?? null;
  const rawChunks = scriptText
    .split(/\n+|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
  const beats =
    rawChunks.length > 0 ? rawChunks.slice(0, 12) : ['Character stands ready and looks around'];

  let lastProp: { id: string; name: string } | null = null;
  const rawShots: StoryStoryboardShot[] = beats.map((beat, idx) => {
    const matchedChar =
      chars.find((c) => beat.toLowerCase().includes(c.name.toLowerCase())) ?? defaultChar;
    const mentionedProp = findMentionedProp(beat, sceneState);
    if (mentionedProp) lastProp = mentionedProp;
    const quotedMatch = beat.match(/["“]([^"”]+)["”]/);
    const colonMatch = beat.match(/^[A-Za-z0-9 _-]+:\s*(.+)$/);
    const dialogueText = quotedMatch?.[1] ?? colonMatch?.[1] ?? undefined;
    const inferred = inferMotionAndEmotionFromBeat(beat);
    const targetProp =
      mentionedProp ??
      (inferred.motionPresetId === 'mot_sit'
        ? lastProp ?? findMentionedProp('log bench chair seat', sceneState)
        : null);

    const dur = inferred.explicitDurationSec
      ? inferred.explicitDurationSec
      : dialogueText
      ? clampNum(Number((1.6 + dialogueText.split(/\s+/).length * 0.38).toFixed(1)), 2.2, 8)
      : inferred.distanceSteps &&
        (inferred.motionPresetId === 'mot_walk' || inferred.motionPresetId === 'mot_run')
      ? clampNum(Number((inferred.distanceSteps * 0.45).toFixed(1)), 2.5, 14)
      : inferred.motionPresetId === 'mot_walk'
      ? 3.8
      : inferred.motionPresetId === 'mot_sit'
      ? 4.0
      : 2.5;

    const matchedCore = matchCoreMotionSlot(
      beat,
      inferred.expressionId,
      coreMotionBindings,
      customMotionLibrary
    );
    const matchedIsOverlay =
      matchedCore.maskCompatibility === 'upper_only' ||
      matchedCore.maskCompatibility === 'additive_head_arms';
    const explicitOverlay = inferOverlaySlotFromBeat(beat, inferred.motionPresetId);
    const coreMotionSlotId =
      matchedIsOverlay && inferred.motionPresetId !== 'mot_wave' && inferred.motionPresetId !== 'mot_talk'
        ? defaultCoreSlotForPreset(inferred.motionPresetId)
        : matchedCore.id;
    const overlayMotionSlotId =
      explicitOverlay && explicitOverlay !== coreMotionSlotId
        ? explicitOverlay
        : matchedIsOverlay && coreMotionSlotId !== matchedCore.id
        ? matchedCore.id
        : undefined;

    const matchedCustom = findBestCustomPresetForBeat(
      beat,
      inferred.expressionId,
      inferred.motionPresetId,
      customMotionLibrary
    );

    return {
      id: `shot_${uid()}`,
      title: `Shot ${idx + 1} · ${
        STORY_MOTION_PRESETS.find((m) => m.id === inferred.motionPresetId)?.label ?? 'Beat'
      }`,
      beatSummary: beat,
      durationSec: dur,
      characterId: matchedChar?.id ?? null,
      characterName: matchedChar?.name ?? 'Character',
      targetPropId: targetProp?.id ?? null,
      targetPropName: targetProp?.name ?? null,
      propSide: inferred.propSide,
      propOffset: [0, 0, 0],
      motionPresetId: inferred.motionPresetId,
      customMotionPresetId: matchedCustom.baseCustomId,
      coreMotionSlotId,
      overlayMotionSlotId,
      overlayCustomPresetId: matchedCustom.overlayCustomId,
      walkStyle: inferred.walkStyle,
      motionSpeed: 1.0,
      expressionId: inferred.expressionId,
      headTiltLRDeg: inferred.headTiltLRDeg,
      headTiltFBDeg: 0,
      headTurnLRDeg: inferred.headTurnLRDeg,
      dialogueText,
      cameraFraming: inferred.cameraFraming,
      cameraSide: inferred.cameraSide,
      cameraMove: inferred.cameraMove,
      cameraMode: inferred.cameraFollow ? 'autoFollow' : 'static',
      cameraFollow: inferred.cameraFollow,
      explicitCameraCut: inferred.explicitCameraCut,
      travelMode: inferred.travelMode,
      distanceSteps: inferred.distanceSteps,
      startInDistance: inferred.startInDistance,
      turnToLook: inferred.turnToLook,
      lookAtTargetName: inferred.lookAtCamera
        ? 'camera'
        : chars.length > 1
        ? chars.find((c) => c.id !== matchedChar?.id)?.name ?? 'camera'
        : 'camera',
    };
  });
  return applyStoryboardContinuity(rawShots, sceneState);
}

function sanitizeShotFromAi(
  raw: Record<string, unknown>,
  idx: number,
  sceneState: StorySceneState,
  customMotionLibrary?: CustomMotionPreset[]
): StoryStoryboardShot {
  const chars = sceneState.items.filter((i) => i.kind === 'character');
  const charNameRaw = typeof raw.characterName === 'string' ? raw.characterName.trim() : '';
  const matchedChar =
    chars.find((c) => c.id === raw.characterId) ??
    chars.find((c) => c.name.toLowerCase() === charNameRaw.toLowerCase()) ??
    chars[0] ??
    null;

  const coreSlotRaw =
    typeof raw.coreMotionSlotId === 'string' ? raw.coreMotionSlotId.trim() : '';
  const coreEntry = coreSlotRaw ? CORE_MOTION_BY_ID[coreSlotRaw] : undefined;
  const coreMotionSlotId = coreEntry?.id;

  const overlaySlotRaw =
    typeof raw.overlayMotionSlotId === 'string' ? raw.overlayMotionSlotId.trim() : '';
  const overlayEntry = overlaySlotRaw ? CORE_MOTION_BY_ID[overlaySlotRaw] : undefined;
  const overlayMotionSlotId =
    overlayEntry &&
    (overlayEntry.maskCompatibility === 'upper_only' ||
      overlayEntry.maskCompatibility === 'additive_head_arms')
      ? overlayEntry.id
      : undefined;

  const rawCustomId =
    typeof raw.customMotionPresetId === 'string' ? raw.customMotionPresetId.trim() : '';
  const matchedCustomObj =
    rawCustomId && customMotionLibrary
      ? customMotionLibrary.find((p) => p.id === rawCustomId)
      : undefined;

  const rawOverlayCustomId =
    typeof raw.overlayCustomPresetId === 'string' ? raw.overlayCustomPresetId.trim() : '';
  const matchedOverlayCustomObj =
    rawOverlayCustomId && customMotionLibrary
      ? customMotionLibrary.find((p) => p.id === rawOverlayCustomId)
      : undefined;

  const motionIdRaw = typeof raw.motionPresetId === 'string' ? raw.motionPresetId : '';
  const fallbackFromCore =
    coreEntry?.nativeFallbackPresetId &&
    STORY_MOTION_PRESETS.some((m) => m.id === coreEntry.nativeFallbackPresetId)
      ? coreEntry.nativeFallbackPresetId
      : undefined;
  const fallbackFromCustom = matchedCustomObj
    ? defaultMotionPresetForCustomClip(matchedCustomObj)
    : undefined;
  const motionPresetId = STORY_MOTION_PRESETS.some((m) => m.id === motionIdRaw)
    ? motionIdRaw
    : fallbackFromCustom ?? fallbackFromCore ?? 'mot_idle';

  const expRaw = typeof raw.expressionId === 'string' ? raw.expressionId : 'neutral';
  const expressionId = STORY_EXPRESSION_PRESETS.some((e) => e.id === expRaw)
    ? expRaw
    : 'neutral';

  const framingRaw = typeof raw.cameraFraming === 'string' ? raw.cameraFraming : 'medium';
  const cameraFraming = VALID_FRAMINGS.has(framingRaw)
    ? (framingRaw as StoryStoryboardShot['cameraFraming'])
    : 'medium';

  const sideRaw = typeof raw.cameraSide === 'string' ? raw.cameraSide : 'front';
  const cameraSide = VALID_SIDES.has(sideRaw)
    ? (sideRaw as StoryStoryboardShot['cameraSide'])
    : 'front';

  const moveRaw = typeof raw.cameraMove === 'string' ? raw.cameraMove : undefined;
  const cameraFollow = Boolean(raw.cameraFollow) || moveRaw === 'follow';
  const cameraMove: NonNullable<StoryStoryboardShot['cameraMove']> =
    moveRaw && VALID_MOVES.has(moveRaw)
      ? (moveRaw as NonNullable<StoryStoryboardShot['cameraMove']>)
      : cameraFollow
      ? 'follow'
      : 'static';

  const travelRaw = typeof raw.travelMode === 'string' ? raw.travelMode : undefined;
  const travelMode: NonNullable<StoryStoryboardShot['travelMode']> | undefined =
    travelRaw && VALID_TRAVEL_MODES.has(travelRaw)
      ? (travelRaw as NonNullable<StoryStoryboardShot['travelMode']>)
      : undefined;

  const rawSteps = Number(raw.distanceSteps);
  const distanceSteps =
    Number.isFinite(rawSteps) && rawSteps > 0 ? clampNum(Math.round(rawSteps), 1, 40) : undefined;
  const rawMeters = Number(raw.distanceMeters);
  const distanceMeters =
    Number.isFinite(rawMeters) && rawMeters > 0 ? clampNum(rawMeters, 0.5, 25) : undefined;

  const propNameRaw = typeof raw.targetPropName === 'string' ? raw.targetPropName.trim() : '';
  const beatStr = typeof raw.beatSummary === 'string' ? raw.beatSummary : '';
  const matchedProp =
    (typeof raw.targetPropId === 'string'
      ? sceneState.items.find((i) => i.id === raw.targetPropId && i.kind === 'object')
      : undefined) ??
    (propNameRaw
      ? sceneState.items.find(
          (i) => i.kind === 'object' && i.name.toLowerCase() === propNameRaw.toLowerCase()
        )
      : undefined) ??
    findMentionedProp(beatStr, sceneState);

  const matchedCam =
    typeof raw.cameraId === 'string'
      ? sceneState.cameras.find((c) => c.id === raw.cameraId)
      : undefined;

  const beatFallbackCustom =
    !matchedCustomObj && customMotionLibrary
      ? findBestCustomPresetForBeat(beatStr, expressionId, motionPresetId, customMotionLibrary)
      : {};
  const customMotionPresetId =
    matchedCustomObj?.id ??
    (rawCustomId && !customMotionLibrary ? rawCustomId : beatFallbackCustom.baseCustomId);
  const overlayCustomPresetId =
    matchedOverlayCustomObj?.id ??
    (rawOverlayCustomId && !customMotionLibrary
      ? rawOverlayCustomId
      : beatFallbackCustom.overlayCustomId);

  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `shot_${uid()}`,
    title:
      typeof raw.title === 'string' && raw.title.trim()
        ? raw.title.trim()
        : `Shot ${idx + 1}`,
    beatSummary:
      typeof raw.beatSummary === 'string' && raw.beatSummary.trim()
        ? raw.beatSummary.trim()
        : `Beat ${idx + 1}`,
    durationSec: clampNum(Number(raw.durationSec) || 2.8, 1.0, 15),
    characterId: matchedChar?.id ?? null,
    characterName: matchedChar?.name ?? (charNameRaw || 'Character'),
    targetPropId: matchedProp?.id ?? null,
    targetPropName: matchedProp?.name ?? null,
    propSide: (['onTop', 'front', 'behind', 'left', 'right'].includes(String(raw.propSide))
      ? raw.propSide
      : motionPresetId === 'mot_sit'
      ? 'onTop'
      : undefined) as StoryStoryboardShot['propSide'],
    propOffset: [0, 0, 0],
    motionPresetId,
    customMotionPresetId,
    coreMotionSlotId,
    overlayMotionSlotId,
    overlayCustomPresetId,
    walkStyle: typeof raw.walkStyle === 'string' ? raw.walkStyle : undefined,
    motionSpeed: clampNum(Number(raw.motionSpeed) || 1.0, 0.5, 1.8),
    expressionId,
    headTiltLRDeg: clampNum(Number(raw.headTiltLRDeg) || 0, -45, 45),
    headTiltFBDeg: clampNum(Number(raw.headTiltFBDeg) || 0, -45, 45),
    headTurnLRDeg: clampNum(Number(raw.headTurnLRDeg) || 0, -75, 75),
    dialogueText:
      typeof raw.dialogueText === 'string' && raw.dialogueText.trim()
        ? raw.dialogueText.trim()
        : undefined,
    cameraId: matchedCam?.id ?? null,
    cameraMode: cameraFollow ? 'autoFollow' : 'static',
    cameraFraming,
    cameraSide,
    cameraMove,
    cameraFollow,
    explicitCameraCut: raw.explicitCameraCut === true || Boolean(VALID_FRAMINGS.has(framingRaw)),
    travelMode,
    distanceSteps,
    distanceMeters,
    startInDistance: Boolean(raw.startInDistance),
    turnToLook: Boolean(raw.turnToLook),
    lookAtTargetName:
      typeof raw.lookAtTargetName === 'string' && raw.lookAtTargetName.trim()
        ? raw.lookAtTargetName.trim()
        : null,
  };
}

export async function generateStoryboardFromScript(
  scriptText: string,
  sceneState: StorySceneState,
  options?: {
    coreMotionBindings?: Record<string, CoreMotionSlotBinding>;
    customMotionLibrary?: CustomMotionPreset[];
  }
): Promise<{ shots: StoryStoryboardShot[]; usedAi: boolean; note?: string }> {
  const prefs = loadAiPreferences();
  const coreMotionBindings = options?.coreMotionBindings;
  const customMotionLibrary = options?.customMotionLibrary;
  const manifest = buildSceneManifestForAi(
    sceneState,
    coreMotionBindings,
    customMotionLibrary
  );
  const systemPrompt = `You are a 3D Film Director & Storyboarder. Break the user's narrative/dialogue script into a clear, executable sequence of camera & acting shots grounded in the EXACT scene manifest.

Rules:
- Respect exact camera directions from the script:
  - "establishing" / "very wide" -> cameraFraming: "establishing"
  - "wide" / "full shot" -> cameraFraming: "wide"
  - "medium" / "waist up" -> cameraFraming: "medium"
  - "head and shoulders" / "chest up" / "mcu" -> cameraFraming: "mcu"
  - "close up" -> cameraFraming: "closeup"
  - "extreme close up" / "tight close up" -> cameraFraming: "extremeCloseup"
  - "low angle" -> cameraFraming: "lowAngle"
- Set explicitCameraCut: true whenever the script specifies a cut, framing, angle, or camera move.
- Set cameraMove: "follow" (and cameraFollow: true) when the script says follow, track, or stay with a moving character; "pushIn" / "pullOut" for dolly/zoom moves; else "static".
- If the script says "in the distance" on Shot 1, set startInDistance: true.
- For walks without a destination prop (e.g. "walks towards the camera about 20 steps"), set travelMode: "towardCamera" (or "awayFromCamera" / "forward") and distanceSteps (e.g. 20) with a realistic durationSec (~0.45s per step, clamped 2.5..14).
- When sitting on a prop (log, bench, chair), set motionPresetId: "mot_sit", targetPropName to the EXACT prop name from SCENE PROPS, and propSide: "onTop". Preserve seated continuity until the character explicitly stands up or walks away.
- When the character "turns to camera", "looks at us", or "waves to us", set turnToLook: true and lookAtTargetName: "camera".
- Pick the best matching coreMotionSlotId from CORE MOTION LIBRARY for the main action. When IMPORTED CUSTOM & EXTRA CLIPS contains an expressive variant that fits the beat/mood (e.g. a Happy Walk, Sad Walk, Turn Left, Swagger, Defeat, etc.), set customMotionPresetId to that exact clip id (while keeping motionPresetId accurate for locomotion/sitting continuity). When combining travel or sitting with an upper-body hand/head gesture, put the gesture ID in overlayMotionSlotId or overlayCustomPresetId.
- Only set cameraId to one of EXISTING SCENE CAMERAS if the user already staged a matching camera angle; otherwise omit cameraId so the compiler builds an auto stage camera.

Return ONLY valid JSON:
{
  "shots": [
    {
      "title": "Shot 1 · Short Label",
      "beatSummary": "One-sentence description of what happens",
      "durationSec": 3.5,
      "characterName": "exact name from SCENE CAST",
      "targetPropName"?: "exact prop name from SCENE PROPS or null",
      "propSide"?: "onTop" | "front" | "behind" | "left" | "right",
      "motionPresetId": "mot_idle" | "mot_sit" | "mot_walk" | "mot_walk_brisk" | "mot_run" | "mot_sprint" | "mot_jump" | "mot_action" | "mot_wave" | "mot_talk" | "mot_dance",
      "customMotionPresetId"?: "exact clip id from IMPORTED CUSTOM & EXTRA CLIPS when a specific imported motion fits",
      "coreMotionSlotId"?: "exact id from CORE MOTION LIBRARY",
      "overlayMotionSlotId"?: "optional upper/add id from CORE MOTION LIBRARY",
      "overlayCustomPresetId"?: "optional upper-body clip id from IMPORTED CUSTOM & EXTRA CLIPS",
      "walkStyle"?: "casual" | "optimistic" | "happy" | "sad" | "babySteps" | "slow" | "strut" | "sneaky",
      "motionSpeed": 1.0,
      "expressionId": "neutral" | "happy" | "surprised" | "angry" | "sad" | "confused" | "smirk" | "excited",
      "headTiltLRDeg"?: number (-30..30),
      "headTiltFBDeg"?: number (-25..25),
      "headTurnLRDeg"?: number (-50..50),
      "dialogueText"?: string,
      "cameraId"?: "existing camera id or omit",
      "cameraFraming": "establishing" | "wide" | "medium" | "mcu" | "closeup" | "extremeCloseup" | "lowAngle",
      "cameraSide": "front" | "threeQuarter" | "side" | "behind",
      "cameraMove": "static" | "follow" | "pushIn" | "pullOut",
      "cameraFollow": boolean,
      "explicitCameraCut": boolean,
      "travelMode"?: "none" | "towardCamera" | "awayFromCamera" | "forward",
      "distanceSteps"?: number,
      "startInDistance"?: boolean,
      "turnToLook"?: boolean,
      "lookAtTargetName"?: "camera" | string | null
    }
  ]
}`;

  const userPrompt = `${manifest}

SCRIPT:
${scriptText}`;

  try {
    const resp = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: prefs.provider,
        model: prefs.provider === 'gemini' ? prefs.geminiModel : prefs.openaiModel,
        apiKey: prefs.provider === 'gemini' ? prefs.geminiApiKey : prefs.openaiApiKey,
        systemPrompt,
        userPrompt,
        temperature: 0.35,
      }),
    });
    if (!resp.ok) {
      return {
        shots: buildHeuristicStoryboard(
          scriptText,
          sceneState,
          coreMotionBindings,
          customMotionLibrary
        ),
        usedAi: false,
        note: 'Local Draft: add a Gemini/OpenAI key in AI Preferences for full AI directing.',
      };
    }
    const data = (await resp.json()) as { text?: string };
    const parsed = data.text ? extractJsonObject(data.text) : null;
    const rawShots = parsed && Array.isArray(parsed.shots) ? parsed.shots : null;
    if (!rawShots || rawShots.length === 0) {
      return {
        shots: buildHeuristicStoryboard(
          scriptText,
          sceneState,
          coreMotionBindings,
          customMotionLibrary
        ),
        usedAi: false,
        note: 'Local Draft: AI response was unreadable, parsed locally from your script.',
      };
    }
    return {
      shots: applyStoryboardContinuity(
        rawShots
          .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
          .map((s, idx) => sanitizeShotFromAi(s, idx, sceneState, customMotionLibrary)),
        sceneState
      ),
      usedAi: true,
      note: 'AI Directed from your scene cast, props, and cameras.',
    };
  } catch {
    return {
      shots: buildHeuristicStoryboard(
        scriptText,
        sceneState,
        coreMotionBindings,
        customMotionLibrary
      ),
      usedAi: false,
      note: 'Local Draft: could not reach AI service, parsed locally from your script.',
    };
  }
}

export async function refineStoryboardShot(
  shot: StoryStoryboardShot,
  instruction: string,
  sceneState: StorySceneState,
  allShots?: StoryStoryboardShot[],
  options?: {
    coreMotionBindings?: Record<string, CoreMotionSlotBinding>;
    customMotionLibrary?: CustomMotionPreset[];
  }
): Promise<StoryStoryboardShot> {
  const prefs = loadAiPreferences();
  const manifest = buildSceneManifestForAi(
    sceneState,
    options?.coreMotionBindings,
    options?.customMotionLibrary
  );

  let contextSnippet = '';
  if (allShots && allShots.length > 1) {
    const idx = allShots.findIndex((s) => s.id === shot.id);
    if (idx >= 0) {
      const prev = idx > 0 ? allShots[idx - 1] : null;
      const next = idx < allShots.length - 1 ? allShots[idx + 1] : null;
      contextSnippet = [
        prev
          ? `PREVIOUS SHOT: "${prev.title}" (${prev.motionPresetId}, ${prev.cameraFraming}/${prev.cameraSide}, prop=${prev.targetPropName ?? 'none'})`
          : 'PREVIOUS SHOT: none',
        next
          ? `NEXT SHOT: "${next.title}" (${next.motionPresetId}, ${next.cameraFraming}/${next.cameraSide}, prop=${next.targetPropName ?? 'none'})`
          : 'NEXT SHOT: none',
      ].join('\n');
    }
  }

  const systemPrompt = `You refine a single 3D Storyboard Shot JSON based on the director's note and scene context. Keep continuity with neighboring shots. Return ONLY valid JSON for the updated shot object using valid motionPresetId, optional customMotionPresetId/overlayCustomPresetId from IMPORTED CUSTOM & EXTRA CLIPS, optional coreMotionSlotId/overlayMotionSlotId from CORE MOTION LIBRARY, expressionId, cameraFraming ("establishing"|"wide"|"medium"|"mcu"|"closeup"|"extremeCloseup"|"lowAngle"), cameraSide ("front"|"threeQuarter"|"side"|"behind"), and cameraMove ("static"|"follow"|"pushIn"|"pullOut").`;
  const userPrompt = `${manifest}
${contextSnippet ? `\n${contextSnippet}` : ''}

CURRENT SHOT:
${JSON.stringify(shot, null, 2)}

DIRECTOR NOTE:
${instruction}`;

  try {
    const resp = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: prefs.provider,
        model: prefs.provider === 'gemini' ? prefs.geminiModel : prefs.openaiModel,
        apiKey: prefs.provider === 'gemini' ? prefs.geminiApiKey : prefs.openaiApiKey,
        systemPrompt,
        userPrompt,
        temperature: 0.3,
      }),
    });
    if (resp.ok) {
      const data = (await resp.json()) as { text?: string };
      const parsed = data.text ? extractJsonObject(data.text) : null;
      if (parsed) {
        return {
          ...sanitizeShotFromAi(parsed, 0, sceneState, options?.customMotionLibrary),
          id: shot.id,
          thumbnailUrl: shot.thumbnailUrl,
          actions: shot.actions,
          shotKeys: shot.shotKeys,
        };
      }
    }
  } catch {
    // fall through to local refinement
  }

  const inferred = inferMotionAndEmotionFromBeat(`${shot.beatSummary} ${instruction}`);
  const nextMotionPresetId =
    inferred.motionPresetId !== 'mot_idle' ? inferred.motionPresetId : shot.motionPresetId;
  const nextOverlay =
    inferOverlaySlotFromBeat(instruction, nextMotionPresetId) ?? shot.overlayMotionSlotId;
  const nextCore = matchCoreMotionSlot(
    instruction,
    inferred.expressionId,
    options?.coreMotionBindings,
    options?.customMotionLibrary
  );
  const nextCustom = findBestCustomPresetForBeat(
    `${shot.beatSummary} ${instruction}`,
    inferred.expressionId,
    nextMotionPresetId,
    options?.customMotionLibrary
  );
  return {
    ...shot,
    motionPresetId: nextMotionPresetId,
    customMotionPresetId: nextCustom.baseCustomId ?? shot.customMotionPresetId,
    coreMotionSlotId:
      nextCore.id !== 'idle_neutral_breathing' && nextCore.maskCompatibility === 'full_body'
        ? nextCore.id
        : shot.coreMotionSlotId,
    overlayMotionSlotId: nextOverlay,
    overlayCustomPresetId: nextCustom.overlayCustomId ?? shot.overlayCustomPresetId,
    expressionId:
      inferred.expressionId !== 'neutral' ? inferred.expressionId : shot.expressionId,
    cameraFraming: inferred.explicitCameraCut ? inferred.cameraFraming : shot.cameraFraming,
    cameraSide: inferred.explicitCameraCut ? inferred.cameraSide : shot.cameraSide,
    cameraMove:
      inferred.cameraMove !== 'static' ? inferred.cameraMove : shot.cameraMove ?? 'static',
    cameraFollow: inferred.cameraFollow ? true : shot.cameraFollow,
    cameraMode: inferred.cameraFollow ? 'autoFollow' : shot.cameraMode,
    explicitCameraCut: inferred.explicitCameraCut || shot.explicitCameraCut,
    turnToLook: inferred.turnToLook || shot.turnToLook,
    distanceSteps: inferred.distanceSteps ?? shot.distanceSteps,
  };
}

export function compileStoryboardToScene(
  shots: StoryStoryboardShot[],
  sceneState: StorySceneState,
  options?: StoryboardCompileOptions
): { nextScene: StorySceneState; summary: string } {
  return compileStoryboardStateMachine(shots, sceneState, options);
}
