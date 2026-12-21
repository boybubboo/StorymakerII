import {
  CORE_MOTION_BY_ID,
  resolveCoreMotionSlot,
} from '../../data/coreMotionManifest';
import type {
  StoryCameraItem,
  StoryCameraLookCue,
  StoryMotionChainStep,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
  StorySceneKeyframe,
  StorySceneState,
  StoryStoryboardShot,
  StoryWalkGaitSettings,
} from '../../types/maker';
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
  getWalkGaitPresetById,
  normalizeWalkGait,
} from './storyWalkGait';
import {
  DEFAULT_CHARACTER_PIN_METRICS,
  rotateLocalOffsetByYaw,
  sampleCatmullRomXZ,
  suggestObstacleDetourWaypoint,
  unwrapAngleDeg,
  type TargetPropBounds,
} from './storyPinPathPlanner';

export interface StoryboardCompileOptions {
  measureItemBounds?: (itemId: string) => TargetPropBounds | null;
  sampleGroundY?: (x: number, z: number, excludePropId?: string) => number;
  coreMotionBindings?: Record<string, CoreMotionSlotBinding>;
  customMotionLibrary?: CustomMotionPreset[];
}

type CharPosture = 'standing' | 'seated' | 'crouching';

interface CharMachineState {
  item: StorySceneItem;
  pos: [number, number, number];
  yawDeg: number; // continuously unwrapped yaw
  posture: CharPosture;
  propId: string | null;
  propSide: StoryStoryboardShot['propSide'] | null;
  standOffPos: [number, number, number] | null;
  keyframes: StorySceneKeyframe[];
  headKeyframes: StorySceneKeyframe[];
  motionChain: StoryMotionChainStep[];
  dialogueLines: string[];
  dialogueStartSec?: number;
  expressionId: string;
  lookAtTargetId: string | null;
}

const CROUCH_BEAT_RE =
  /\b(crouch|crouches|crouching|crouched|kneel|kneels|kneeling|squat|squats|squatting|bend down|bends down|stoop|stoops|duck|ducks)\b/i;

const CROUCH_PUPPET_POSE: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> = {
  hips: { rxDeg: 14, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: -0.26, offsetZ: 0 },
  torso: { rxDeg: 22, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  head: { rxDeg: -18, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  leftLeg: { rxDeg: -58, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  rightLeg: { rxDeg: -58, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  leftLowerLeg: { rxDeg: 78, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  rightLowerLeg: { rxDeg: 78, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
};

const STANDING_PUPPET_POSE: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> = {
  hips: { rxDeg: 0, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  torso: { rxDeg: 0, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  head: { rxDeg: 0, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  leftLeg: { rxDeg: 0, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  rightLeg: { rxDeg: 0, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  leftLowerLeg: { rxDeg: 0, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
  rightLowerLeg: { rxDeg: 0, ryDeg: 0, rzDeg: 0, offsetX: 0, offsetY: 0, offsetZ: 0 },
};

/**
 * Smooth procedural Stand (0) <-> Sit (1) pose blend.
 * Keeps feet planted while lowering hips and bending knees/torso naturally.
 */
export function buildSitBlendPuppetPose(
  sitBlend: number,
  stepOverLeft = 0,
  stepOverRight = 0
): Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>> {
  const b = clampNum(sitBlend, 0, 1);
  const sL = clampNum(stepOverLeft, 0, 1);
  const sR = clampNum(stepOverRight, 0, 1);
  return {
    hips: {
      rxDeg: Number((8 * b).toFixed(1)),
      ryDeg: 0,
      rzDeg: 0,
      offsetX: 0,
      offsetY: Number((-0.32 * b).toFixed(3)),
      offsetZ: Number((-0.08 * b).toFixed(3)),
    },
    torso: {
      rxDeg: Number((16 * Math.sin(b * Math.PI) + 4 * b).toFixed(1)),
      ryDeg: 0,
      rzDeg: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    },
    head: {
      rxDeg: Number((-10 * Math.sin(b * Math.PI)).toFixed(1)),
      ryDeg: 0,
      rzDeg: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    },
    leftLeg: {
      rxDeg: Number((-78 * b - 42 * sL).toFixed(1)),
      ryDeg: 0,
      rzDeg: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    },
    rightLeg: {
      rxDeg: Number((-78 * b - 42 * sR).toFixed(1)),
      ryDeg: 0,
      rzDeg: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    },
    leftLowerLeg: {
      rxDeg: Number((82 * b + 46 * sL).toFixed(1)),
      ryDeg: 0,
      rzDeg: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    },
    rightLowerLeg: {
      rxDeg: Number((82 * b + 46 * sR).toFixed(1)),
      ryDeg: 0,
      rzDeg: 0,
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
    },
  };
}

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function round1(n: number): number {
  return Number(n.toFixed(1));
}

function isLocomotionPreset(presetId: string): boolean {
  return (
    presetId === 'mot_walk' ||
    presetId === 'mot_walk_brisk' ||
    presetId === 'mot_run' ||
    presetId === 'mot_sprint'
  );
}

function resolveMotionPreset(presetId: string) {
  return STORY_MOTION_PRESETS.find((m) => m.id === presetId) ?? STORY_MOTION_PRESETS[0];
}

function resolvePropAnchor(
  propItem: StorySceneItem,
  bounds: TargetPropBounds | null,
  side: NonNullable<StoryStoryboardShot['propSide']>,
  propOffset: [number, number, number],
  sampleGroundY: (x: number, z: number, excludePropId?: string) => number
): {
  targetPos: [number, number, number];
  facingYawDeg: number;
  standOffPos: [number, number, number];
  propCenterXZ: [number, number];
} {
  const cx = bounds ? bounds.center[0] : propItem.position[0];
  const cz = bounds ? bounds.center[2] : propItem.position[2];
  const topY = bounds ? bounds.max[1] : propItem.position[1] + 0.42;
  const halfX = bounds ? Math.max(0.45, bounds.size[0] * 0.5 + 0.48) : 0.78;
  const halfZ = bounds ? Math.max(0.45, bounds.size[2] * 0.5 + 0.48) : 0.78;
  const propYawDeg = propItem.rotationDeg[1] ?? 0;

  // Front of the prop along its local +Z axis
  const frontDir = rotateLocalOffsetByYaw([0, 0, 1], propYawDeg);
  const rightDir = rotateLocalOffsetByYaw([1, 0, 0], propYawDeg);

  const frontStandX = cx + frontDir[0] * halfZ;
  const frontStandZ = cz + frontDir[2] * halfZ;
  const frontGroundY = Math.max(0, sampleGroundY(frontStandX, frontStandZ, propItem.id));
  const standOffPos: [number, number, number] = [
    round3(frontStandX),
    round3(frontGroundY),
    round3(frontStandZ),
  ];

  if (side === 'onTop') {
    // Exact butt-to-top contact math matching storyPinPathPlanner.ts
    const seatYawDeg = propYawDeg;
    const buttWorldOff = rotateLocalOffsetByYaw(
      DEFAULT_CHARACTER_PIN_METRICS.sittingButtLocal,
      seatYawDeg
    );
    const sx = cx - buttWorldOff[0] + propOffset[0];
    const sy = Math.max(0, topY - buttWorldOff[1] + propOffset[1]);
    const sz = cz - buttWorldOff[2] + propOffset[2];
    return {
      targetPos: [round3(sx), round3(sy), round3(sz)],
      facingYawDeg: seatYawDeg,
      standOffPos,
      propCenterXZ: [cx, cz],
    };
  }

  let tx = cx;
  let tz = cz;
  if (side === 'behind') {
    tx = cx - frontDir[0] * halfZ;
    tz = cz - frontDir[2] * halfZ;
  } else if (side === 'left') {
    tx = cx - rightDir[0] * halfX;
    tz = cz - rightDir[2] * halfX;
  } else if (side === 'right') {
    tx = cx + rightDir[0] * halfX;
    tz = cz + rightDir[2] * halfX;
  } else {
    tx = frontStandX;
    tz = frontStandZ;
  }
  tx += propOffset[0];
  tz += propOffset[2];
  const gy = Math.max(0, sampleGroundY(tx, tz, propItem.id) + propOffset[1]);
  const facingYawDeg = (Math.atan2(cx - tx, cz - tz) * 180) / Math.PI;
  return {
    targetPos: [round3(tx), round3(gy), round3(tz)],
    facingYawDeg,
    standOffPos: [round3(tx), round3(gy), round3(tz)],
    propCenterXZ: [cx, cz],
  };
}

/**
 * Deterministic State-Machine Storyboard Compiler.
 * Compiles StoryStoryboardShot[] directly into StorySceneState without passing through
 * the loose prompt-oriented storyDirector post-processor.
 *
 * Guarantees:
 * 1. Continuous physical state per character (position, unwrapped yaw, posture: standing/seated/crouching).
 * 2. Automatic physical transitions:
 *    - seated -> moving: step off to ground level in front of prop before walking
 *    - standing(A) -> standing(B): obstacle-aware Catmull-Rom spline + tangent yaw + mot_walk (autoTravel: false)
 *    - standing(A) -> seated(Prop): obstacle-aware walk to front approach -> pivot 180° -> settle onto exact prop contact
 *    - seated -> seated / standing -> standing in place: exact locked transform (zero sliding)
 * 3. Stable stage-space cameras following the 180° rule (no body-yaw spinning or random camera jumps).
 */
export function compileStoryboardStateMachine(
  shots: StoryStoryboardShot[],
  sceneState: StorySceneState,
  options?: StoryboardCompileOptions
): { nextScene: StorySceneState; summary: string } {
  const safeShots = shots.filter(Boolean);
  if (safeShots.length === 0) {
    return { nextScene: sceneState, summary: 'No storyboard shots to compile.' };
  }

  const totalDuration = Math.max(
    4,
    Math.min(
      90,
      Number(safeShots.reduce((acc, s) => acc + Math.max(1.0, s.durationSec), 0).toFixed(2))
    )
  );
  const toNorm = (sec: number) => clampNum(Number((sec / totalDuration).toFixed(4)), 0, 1);

  const sampleGroundY = (x: number, z: number, excludePropId?: string) => {
    const raw = options?.sampleGroundY ? options.sampleGroundY(x, z, excludePropId) : 0;
    return Number.isFinite(raw) ? raw : 0;
  };

  // Pre-measure all visible props for obstacle avoidance and contact math
  const propBoundsMap = new Map<string, TargetPropBounds | null>();
  for (const it of sceneState.items) {
    if (it.kind === 'object' && it.visible) {
      propBoundsMap.set(it.id, options?.measureItemBounds?.(it.id) ?? null);
    }
  }

  const chars = sceneState.items.filter((i) => i.kind === 'character');
  const charMachines = new Map<string, CharMachineState>();

  const getOrInitMachine = (charItem: StorySceneItem, firstShot: StoryStoryboardShot): CharMachineState => {
    let m = charMachines.get(charItem.id);
    if (m) return m;

    let lookAtTargetId: string | null = charItem.livingLife?.lookAtTargetId ?? null;
    if (firstShot.lookAtTargetName === 'camera') {
      lookAtTargetId = 'camera';
    } else if (firstShot.lookAtTargetName) {
      const tgt = sceneState.items.find(
        (it) => it.name.toLowerCase() === firstShot.lookAtTargetName!.toLowerCase()
      );
      if (tgt) lookAtTargetId = tgt.id;
    }

    const startPos: [number, number, number] = [
      round3(charItem.position[0]),
      round3(charItem.position[1]),
      round3(charItem.position[2]),
    ];
    const startYaw = round1(charItem.rotationDeg[1] ?? 0);

    m = {
      item: charItem,
      pos: startPos,
      yawDeg: startYaw,
      posture: 'standing',
      propId: null,
      propSide: null,
      standOffPos: null,
      keyframes: [
        {
          id: `kf_${uid()}`,
          time: 0,
          kind: 'transform',
          curvePreset: 'smooth',
          position: [...startPos],
          rotationDeg: [0, startYaw, 0],
          scale: [...charItem.scale] as [number, number, number],
        },
      ],
      headKeyframes: [],
      motionChain: [],
      dialogueLines: [],
      expressionId: STORY_EXPRESSION_PRESETS.some((e) => e.id === firstShot.expressionId)
        ? firstShot.expressionId
        : 'neutral',
      lookAtTargetId,
    };
    charMachines.set(charItem.id, m);
    return m;
  };

  const pushTransformKf = (
    m: CharMachineState,
    sec: number,
    pos: [number, number, number],
    yawDeg: number,
    extra?: Partial<StorySceneKeyframe>
  ) => {
    const t = toNorm(sec);
    const roundedPos: [number, number, number] = [round3(pos[0]), round3(pos[1]), round3(pos[2])];
    const roundedYaw = round1(yawDeg);
    // Replace existing transform keyframe at virtually identical time so we never have duplicate timestamps
    const existingIdx = m.keyframes.findIndex(
      (k) => k.kind === 'transform' && Math.abs(k.time - t) < 0.0005
    );
    const kf: StorySceneKeyframe = {
      id: existingIdx >= 0 ? m.keyframes[existingIdx].id : `kf_${uid()}`,
      time: t,
      kind: 'transform',
      curvePreset: 'smooth',
      position: roundedPos,
      rotationDeg: [0, roundedYaw, 0],
      scale: [...m.item.scale] as [number, number, number],
      ...extra,
    };
    if (existingIdx >= 0) {
      m.keyframes[existingIdx] = kf;
    } else {
      m.keyframes.push(kf);
    }
    m.pos = roundedPos;
    m.yawDeg = roundedYaw;
  };

  const customLibMap = new Map<string, CustomMotionPreset>(
    (options?.customMotionLibrary ?? []).map((p) => [p.id, p])
  );

  const pushMotionStep = (
    m: CharMachineState,
    presetId: string,
    startSec: number,
    durSec: number,
    opts?: {
      customPresetId?: string;
      coreMotionSlotId?: string;
      speed?: number;
      walkStyle?: string;
      walkGait?: Partial<StoryWalkGaitSettings>;
      stepOverBoost?: number;
      blendIn?: number;
      blendOut?: number;
    }
  ) => {
    const safeDur = Math.max(0.25, durSec);
    const preset = resolveMotionPreset(presetId);
    const explicitCustom =
      (opts?.customPresetId ? customLibMap.get(opts.customPresetId) : undefined) ??
      customLibMap.get(presetId);

    const coreResolved =
      !explicitCustom && opts?.coreMotionSlotId
        ? resolveCoreMotionSlot(
            opts.coreMotionSlotId,
            options?.coreMotionBindings,
            options?.customMotionLibrary
          )
        : undefined;
    const coreCustomPreset =
      coreResolved?.presetId && customLibMap.has(coreResolved.presetId)
        ? customLibMap.get(coreResolved.presetId)
        : undefined;

    const chosenCustom = explicitCustom ?? coreCustomPreset;
    const effectiveSlot = chosenCustom?.slot ?? preset.slot;
    const isLoco =
      isLocomotionPreset(preset.id) ||
      effectiveSlot === 'walk' ||
      effectiveSlot === 'run';
    const gaitPreset = opts?.walkStyle ? getWalkGaitPresetById(opts.walkStyle) : undefined;
    const mergedGaitRaw =
      isLoco && (gaitPreset || opts?.walkGait || (opts?.stepOverBoost ?? 0) > 0.01)
        ? {
            ...(gaitPreset?.gait ?? {}),
            ...(opts?.walkGait ?? {}),
            ...(opts?.stepOverBoost && opts.stepOverBoost > 0.01
              ? {
                  kneeLift: Math.min(
                    2.2,
                    ((opts?.walkGait?.kneeLift ?? gaitPreset?.gait.kneeLift ?? 1.0) +
                      opts.stepOverBoost * 0.9)
                  ),
                }
              : {}),
          }
        : undefined;
    const walkGait = mergedGaitRaw ? normalizeWalkGait(mergedGaitRaw) : undefined;
    const startTime = toNorm(startSec);
    const endTime = toNorm(startSec + safeDur);
    const durationNorm = Math.max(0.01, Number((endTime - startTime).toFixed(4)));

    m.motionChain.push({
      id: `mstep_${uid()}`,
      presetId: chosenCustom?.id ?? preset.id,
      label: chosenCustom?.name ?? preset.label,
      slot: effectiveSlot,
      bodyMask: 'fullBody',
      speed: clampNum(opts?.speed ?? gaitPreset?.recommendedSpeed ?? preset.defaultSpeed, 0.4, 2.0),
      blendIn: opts?.blendIn ?? chosenCustom?.blendInSec ?? 0.24,
      blendOut: opts?.blendOut ?? chosenCustom?.blendOutSec ?? 0.24,
      holdPose: false,
      mirror: false,
      loop: chosenCustom ? Boolean(chosenCustom.loop) : true,
      sourceDurationSec: chosenCustom ? chosenCustom.duration : undefined,
      startTime,
      durationNorm,
      autoTravel: isLoco ? false : undefined,
      walkGait,
    });
  };

  /**
   * Layers an `upper_only` / `additive_head_arms` Core Motion clip or an explicit upper-body
   * CustomMotionPreset cleanly over the shot window without replacing the full-body base cycle.
   */
  const pushOverlayMotionStep = (
    m: CharMachineState,
    overlaySlotId: string | undefined,
    startSec: number,
    durSec: number,
    speed?: number,
    overlayCustomPresetId?: string
  ) => {
    const startTime = toNorm(startSec);
    const endTime = toNorm(startSec + Math.max(0.25, durSec));
    const durationNorm = Math.max(0.01, Number((endTime - startTime).toFixed(4)));

    const explicitCustom = overlayCustomPresetId
      ? customLibMap.get(overlayCustomPresetId)
      : undefined;
    if (explicitCustom) {
      m.motionChain.push({
        id: `mstep_${uid()}`,
        presetId: explicitCustom.id,
        label: explicitCustom.name,
        slot: explicitCustom.slot,
        bodyMask:
          explicitCustom.defaultBodyMask && explicitCustom.defaultBodyMask !== 'fullBody'
            ? explicitCustom.defaultBodyMask
            : 'upperBody',
        speed: clampNum(speed ?? 1.0, 0.4, 2.0),
        blendIn: explicitCustom.blendInSec ?? 0.2,
        blendOut: explicitCustom.blendOutSec ?? 0.24,
        holdPose: false,
        mirror: false,
        loop: Boolean(explicitCustom.loop),
        sourceDurationSec: explicitCustom.duration,
        startTime,
        durationNorm,
      });
      return;
    }

    if (!overlaySlotId) return;
    const entry = CORE_MOTION_BY_ID[overlaySlotId];
    if (
      !entry ||
      (entry.maskCompatibility !== 'upper_only' &&
        entry.maskCompatibility !== 'additive_head_arms')
    ) {
      return;
    }
    const resolved = resolveCoreMotionSlot(
      overlaySlotId,
      options?.coreMotionBindings,
      options?.customMotionLibrary
    );
    if (!resolved || resolved.sourceKind === 'empty') return;
    const presetMeta = STORY_MOTION_PRESETS.find(
      (p) => p.id === (resolved.presetId ?? entry.nativeFallbackPresetId)
    );
    m.motionChain.push({
      id: `mstep_${uid()}`,
      presetId: resolved.presetId ?? entry.nativeFallbackPresetId ?? 'mot_talk',
      label: resolved.sourceKind !== 'native' ? resolved.sourceLabel : entry.label,
      slot: entry.nativeFallbackSlot ?? presetMeta?.slot ?? 'talk',
      bodyMask: 'upperBody',
      speed: clampNum(speed ?? 1.0, 0.4, 2.0),
      blendIn: 0.2,
      blendOut: 0.24,
      holdPose: false,
      mirror: false,
      loop: resolved.isLoop,
      sourceDurationSec: resolved.durationSec,
      startTime,
      durationNorm,
    });
  };

  /**
   * Emits a smooth, obstacle-detouring walk segment from m.pos to destPos over [tStart, tEnd].
   */
  const emitWalkSegment = (
    m: CharMachineState,
    destPos: [number, number, number],
    tStart: number,
    tEnd: number,
    opts: {
      presetId: string;
      customPresetId?: string;
      coreMotionSlotId?: string;
      walkStyle?: string;
      walkDirection?: 'forward' | 'backward';
      walkGait?: Partial<StoryWalkGaitSettings>;
      stepOverBoost?: number;
      autoSyncPace?: boolean;
      speed?: number;
      obstaclePropId?: string | null;
      obstacleCenterXZ?: [number, number] | null;
    }
  ) => {
    const spanSec = Math.max(0.3, tEnd - tStart);
    const startXZ: [number, number] = [m.pos[0], m.pos[2]];
    const endXZ: [number, number] = [destPos[0], destPos[2]];

    // Check obstacle detour around target prop (or any visible prop intersecting the segment)
    const waypointsXZ: [number, number][] = [startXZ];
    const checkPropIds: string[] = [];
    if (opts.obstaclePropId) checkPropIds.push(opts.obstaclePropId);
    for (const [pid] of propBoundsMap) {
      if (pid !== opts.obstaclePropId) checkPropIds.push(pid);
    }

    for (const pid of checkPropIds) {
      const pBounds = propBoundsMap.get(pid) ?? null;
      const pItem = sceneState.items.find((it) => it.id === pid);
      const redXZ: [number, number] = pBounds
        ? [pBounds.center[0], pBounds.center[2]]
        : pItem
        ? [pItem.position[0], pItem.position[2]]
        : opts.obstacleCenterXZ ?? endXZ;
      const detour = suggestObstacleDetourWaypoint({
        startXZ,
        approachXZ: endXZ,
        redXZ,
        targetBounds: pBounds,
      });
      if (detour) {
        waypointsXZ.push(detour);
        break;
      }
    }
    waypointsXZ.push(endXZ);

    const splineXZ = sampleCatmullRomXZ(waypointsXZ, 10);
    const cumDist: number[] = [0];
    for (let k = 1; k < splineXZ.length; k++) {
      cumDist.push(
        cumDist[k - 1] + Math.hypot(splineXZ[k][0] - splineXZ[k - 1][0], splineXZ[k][1] - splineXZ[k - 1][1])
      );
    }
    const totalLen = Math.max(0.001, cumDist[cumDist.length - 1]);
    const sampleCount = clampNum(Math.ceil(totalLen / 0.45), 4, 16);

    // Foot-sync walk pace so stride cadence matches real ground speed (no ice-skating or zooming)
    const stepLenScale = opts.walkGait?.stepLength ?? 1.0;
    const syncedSpeed =
      opts.autoSyncPace !== false
        ? clampNum(totalLen / (spanSec * Math.max(0.65, 1.15 * stepLenScale)), 0.48, 1.65)
        : opts.speed ?? 1.0;

    pushMotionStep(m, isLocomotionPreset(opts.presetId) ? opts.presetId : 'mot_walk', tStart, spanSec, {
      customPresetId: opts.customPresetId,
      coreMotionSlotId: opts.coreMotionSlotId,
      speed: syncedSpeed,
      walkStyle: opts.walkStyle ?? 'casual',
      walkGait: opts.walkGait,
      stepOverBoost: opts.stepOverBoost,
      blendIn: 0.22,
      blendOut: 0.22,
    });

    let runningYaw = m.yawDeg;
    const isBackward = opts.walkDirection === 'backward';
    for (let s = 0; s <= sampleCount; s++) {
      const u = s / sampleCount;
      const targetD = u * totalLen;
      let idx = 1;
      while (idx < cumDist.length - 1 && cumDist[idx] < targetD) idx++;
      const d0 = cumDist[idx - 1];
      const d1 = cumDist[idx];
      const alpha = d1 > d0 + 1e-5 ? (targetD - d0) / (d1 - d0) : 1;
      const px = splineXZ[idx - 1][0] + (splineXZ[idx][0] - splineXZ[idx - 1][0]) * alpha;
      const pz = splineXZ[idx - 1][1] + (splineXZ[idx][1] - splineXZ[idx - 1][1]) * alpha;
      const py =
        s === 0
          ? m.pos[1]
          : s === sampleCount
          ? destPos[1]
          : Math.max(0, sampleGroundY(px, pz, opts.obstaclePropId ?? undefined));

      const aheadIdx = Math.min(splineXZ.length - 1, idx + 1);
      const backIdx = Math.max(0, idx - 2);
      const tdx = splineXZ[aheadIdx][0] - splineXZ[backIdx][0];
      const tdz = splineXZ[aheadIdx][1] - splineXZ[backIdx][1];
      if (Math.hypot(tdx, tdz) > 0.02) {
        const rawYaw = (Math.atan2(tdx, tdz) * 180) / Math.PI + (isBackward ? 180 : 0);
        runningYaw = unwrapAngleDeg(runningYaw, rawYaw);
      }
      pushTransformKf(m, tStart + spanSec * u, [px, py, pz], runningYaw);
    }
  };

  const computeFramingSpec = (
    framing: StoryStoryboardShot['cameraFraming'],
    side: StoryStoryboardShot['cameraSide']
  ): {
    dist: number;
    camY: number;
    lookY: number;
    fov: number;
    azRad: number;
    lookAtBone: 'head' | 'chest' | 'body';
  } => {
    let dist = 3.6;
    let camY = 1.65;
    let lookY = 1.05;
    let fov = 44;
    let lookAtBone: 'head' | 'chest' | 'body' = 'chest';
    if (framing === 'establishing') {
      dist = 9.2;
      camY = 3.6;
      lookY = 1.0;
      fov = 52;
      lookAtBone = 'body';
    } else if (framing === 'wide') {
      dist = 6.0;
      camY = 2.35;
      lookY = 0.9;
      fov = 48;
      lookAtBone = 'body';
    } else if (framing === 'mcu') {
      dist = 2.35;
      camY = 1.54;
      lookY = 1.38;
      fov = 40;
      lookAtBone = 'head';
    } else if (framing === 'closeup') {
      dist = 1.75;
      camY = 1.52;
      lookY = 1.44;
      fov = 38;
      lookAtBone = 'head';
    } else if (framing === 'extremeCloseup') {
      dist = 1.15;
      camY = 1.52;
      lookY = 1.47;
      fov = 34;
      lookAtBone = 'head';
    } else if (framing === 'lowAngle') {
      dist = 3.2;
      camY = 0.7;
      lookY = 1.1;
      fov = 42;
      lookAtBone = 'chest';
    }

    let azDeg = 28;
    if (side === 'front') azDeg = 10;
    else if (side === 'side') azDeg = 82;
    else if (side === 'behind') azDeg = 165;
    const azRad = (azDeg * Math.PI) / 180;
    return { dist, camY, lookY, fov, azRad, lookAtBone };
  };

  interface CompiledShotCameraPlan {
    startSec: number;
    endSec: number;
    label: string;
    charId: string | null;
    cameraId: string | null;
    cameraMode: 'static' | 'manual' | 'autoFollow';
    cameraMove: NonNullable<StoryStoryboardShot['cameraMove']>;
    framing: StoryStoryboardShot['cameraFraming'];
    side: StoryStoryboardShot['cameraSide'];
    anchorPos: [number, number, number];
    endAnchorPos: [number, number, number];
    manualCamPos?: [number, number, number];
    manualCamTarget?: [number, number, number];
  }
  const cameraPlans: CompiledShotCameraPlan[] = [];
  const refCamPos: [number, number, number] =
    sceneState.cameras[0]?.position ?? [4.2, 2.6, 5.4];

  let cursorSec = 0;
  for (let i = 0; i < safeShots.length; i++) {
    const shot = safeShots[i];
    const startSec = Number(cursorSec.toFixed(2));
    const durSec = Math.max(1.0, shot.durationSec);
    const endSec = Number((startSec + durSec).toFixed(2));
    cursorSec = endSec;

    const targetChar =
      chars.find((c) => c.id === shot.characterId) ??
      chars.find((c) => c.name.toLowerCase() === shot.characterName.toLowerCase()) ??
      chars[0];

    if (!targetChar) continue;
    const m = getOrInitMachine(targetChar, shot);

    if (shot.dialogueText) {
      if (m.dialogueStartSec === undefined) m.dialogueStartSec = startSec;
      m.dialogueLines.push(shot.dialogueText);
    }

    // Face & head cues for this shot
    const validExp = STORY_EXPRESSION_PRESETS.some((e) => e.id === shot.expressionId)
      ? shot.expressionId
      : 'neutral';
    m.keyframes.push({
      id: `kf_${uid()}`,
      time: toNorm(startSec),
      kind: 'face',
      position: [0, 0, 0],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      expressionId: validExp,
      faceParams: { attachMouth: !shot.dialogueText },
    });

    if (
      Math.abs(shot.headTiltLRDeg ?? 0) > 0.5 ||
      Math.abs(shot.headTiltFBDeg ?? 0) > 0.5 ||
      Math.abs(shot.headTurnLRDeg ?? 0) > 0.5
    ) {
      m.headKeyframes.push({
        id: `kf_${uid()}`,
        time: toNorm(startSec),
        kind: 'face',
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        faceHeadPose: {
          tiltLRDeg: clampNum(shot.headTiltLRDeg ?? 0, -45, 45),
          tiltFBDeg: clampNum(shot.headTiltFBDeg ?? 0, -45, 45),
          turnLRDeg: clampNum(shot.headTurnLRDeg ?? 0, -75, 75),
          shiftFB: 0,
          shiftLR: 0,
        },
      });
    }

    // Resolve target prop & desired posture/location for this shot
    const propItem =
      (shot.targetPropId
        ? sceneState.items.find((p) => p.id === shot.targetPropId && p.kind === 'object')
        : undefined) ??
      (shot.targetPropName
        ? sceneState.items.find(
            (p) => p.kind === 'object' && p.name.toLowerCase() === shot.targetPropName!.toLowerCase()
          )
        : undefined) ??
      (shot.motionPresetId === 'mot_sit'
        ? sceneState.items.find(
            (p) =>
              p.kind === 'object' &&
              p.visible &&
              /log|bench|chair|seat|stump|crate|sofa|couch/i.test(p.name)
          )
        : undefined);

    const wantsSit = shot.motionPresetId === 'mot_sit';
    const wantsCrouch = !wantsSit && !isLocomotionPreset(shot.motionPresetId) && CROUCH_BEAT_RE.test(shot.beatSummary);
    const desiredPosture: CharPosture = wantsSit ? 'seated' : wantsCrouch ? 'crouching' : 'standing';
    const desiredSide: NonNullable<StoryStoryboardShot['propSide']> = wantsSit
      ? 'onTop'
      : shot.propSide === 'onTop'
      ? 'front'
      : shot.propSide ?? 'front';

    const propBounds = propItem ? propBoundsMap.get(propItem.id) ?? null : null;
    const resolvedAnchor = propItem
      ? resolvePropAnchor(
          propItem,
          propBounds,
          desiredSide,
          shot.propOffset ?? [0, 0, 0],
          sampleGroundY
        )
      : null;

    let tCur = startSec;

    // 0) If this shot has explicit compartmentalized Action Capsules, compile them sequentially with smooth transitions!
    if (shot.actions && shot.actions.length > 0) {
      const sumCapDur = shot.actions.reduce((acc, a) => acc + Math.max(0.3, a.durationSec), 0);
      const scaleDur = sumCapDur > 0 ? durSec / sumCapDur : 1;
      for (let ci = 0; ci < shot.actions.length; ci++) {
        const cap = shot.actions[ci];
        const capDur = Math.max(0.3, Number((cap.durationSec * scaleDur).toFixed(2)));
        const capEnd = ci === shot.actions.length - 1 ? endSec : Math.min(endSec, Number((tCur + capDur).toFixed(2)));
        const capStepOver = Math.max(cap.stepOverLeft ?? 0, cap.stepOverRight ?? 0);
        const capIsLoco = isLocomotionPreset(cap.motionPresetId);

        if (cap.expressionId && STORY_EXPRESSION_PRESETS.some((e) => e.id === cap.expressionId)) {
          m.keyframes.push({
            id: `kf_${uid()}`,
            time: toNorm(tCur),
            kind: 'face',
            position: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            expressionId: cap.expressionId,
            faceParams: { attachMouth: !shot.dialogueText },
          });
        }
        if (Math.abs(cap.headTurnLRDeg ?? 0) > 0.5 || Math.abs(cap.headTiltLRDeg ?? 0) > 0.5) {
          m.headKeyframes.push({
            id: `kf_${uid()}`,
            time: toNorm(tCur),
            kind: 'face',
            position: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            faceHeadPose: {
              tiltLRDeg: clampNum(cap.headTiltLRDeg ?? 0, -45, 45),
              tiltFBDeg: clampNum(shot.headTiltFBDeg ?? 0, -45, 45),
              turnLRDeg: clampNum(cap.headTurnLRDeg ?? 0, -75, 75),
              shiftFB: 0,
              shiftLR: 0,
            },
          });
        }

        if (capIsLoco) {
          // If usePinPath is enabled and this character has a Pin Path plan, use its Red Pin destination!
          const pinPlan = cap.usePinPath ? sceneState.pinPathPlans?.[targetChar.id] : undefined;
          let capDest: [number, number, number] = resolvedAnchor ? [...resolvedAnchor.targetPos] : [...m.pos];
          if (pinPlan?.redTargetPos) {
            capDest = [
              round3(pinPlan.redTargetPos[0]),
              Math.max(0, sampleGroundY(pinPlan.redTargetPos[0], pinPlan.redTargetPos[2], propItem?.id)),
              round3(pinPlan.redTargetPos[2]),
            ];
          } else if (Math.hypot(capDest[0] - m.pos[0], capDest[2] - m.pos[2]) < 0.25) {
            // Walk forward/backward ~1.2m along current facing if no separate destination was set
            const rad = (m.yawDeg * Math.PI) / 180;
            const sign = cap.walkDirection === 'backward' ? -1 : 1;
            const distStep = Math.max(0.6, capDur * 0.9 * (cap.speed || 1));
            const nx = m.pos[0] + Math.sin(rad) * distStep * sign;
            const nz = m.pos[2] + Math.cos(rad) * distStep * sign;
            capDest = [round3(nx), Math.max(0, sampleGroundY(nx, nz, propItem?.id)), round3(nz)];
          }
          emitWalkSegment(m, capDest, tCur, capEnd, {
            presetId: cap.motionPresetId,
            customPresetId: cap.customMotionPresetId ?? shot.customMotionPresetId,
            walkStyle: cap.walkStyle ?? shot.walkStyle ?? 'casual',
            walkDirection: cap.walkDirection ?? 'forward',
            walkGait: cap.walkGait,
            stepOverBoost: capStepOver,
            autoSyncPace: cap.autoSyncWalkPace !== false,
            speed: cap.speed,
            obstaclePropId: propItem?.id ?? null,
            obstacleCenterXZ: resolvedAnchor?.propCenterXZ ?? null,
          });
          m.posture = 'standing';
        } else {
          pushMotionStep(m, cap.motionPresetId, tCur, Math.max(0.25, capEnd - tCur), {
            customPresetId: cap.customMotionPresetId,
            speed: cap.speed,
            walkStyle: cap.walkStyle,
            walkGait: cap.walkGait,
            stepOverBoost: capStepOver,
          });
          if (typeof cap.sitBlendStart === 'number' || typeof cap.sitBlendEnd === 'number') {
            const sb0 = clampNum(cap.sitBlendStart ?? 0, 0, 1);
            const sb1 = clampNum(cap.sitBlendEnd ?? sb0, 0, 1);
            m.keyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(tCur),
              kind: 'pose',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              puppetPose: buildSitBlendPuppetPose(sb0, cap.stepOverLeft, cap.stepOverRight),
            });
            m.keyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(capEnd),
              kind: 'pose',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              puppetPose: buildSitBlendPuppetPose(sb1, cap.stepOverLeft, cap.stepOverRight),
            });
            m.posture = sb1 > 0.7 ? 'seated' : 'standing';
          } else {
            m.posture = cap.motionPresetId === 'mot_sit' ? 'seated' : 'standing';
          }
          pushTransformKf(m, tCur, m.pos, m.yawDeg);
          pushTransformKf(m, capEnd, m.pos, m.yawDeg);
        }
        tCur = capEnd;
      }

      // Emit color-coded shotKeys (movement, body, camera) for multi-capsule shots too
      if (shot.shotKeys && shot.shotKeys.length > 0) {
        const sortedKeys = [...shot.shotKeys].sort((a, b) => a.t - b.t);
        for (const sk of sortedKeys) {
          const kSec = Number((startSec + clampNum(sk.t, 0, 1) * durSec).toFixed(2));
          if (sk.category === 'movement' && sk.position) {
            pushTransformKf(m, kSec, sk.position, sk.rotationDeg?.[1] ?? m.yawDeg);
          }
          if (
            typeof sk.sitBlend === 'number' ||
            typeof sk.stepOverLeft === 'number' ||
            typeof sk.stepOverRight === 'number'
          ) {
            m.keyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(kSec),
              kind: 'pose',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              puppetPose: buildSitBlendPuppetPose(
                sk.sitBlend ?? 0,
                sk.stepOverLeft ?? 0,
                sk.stepOverRight ?? 0
              ),
            });
          }
          if (typeof sk.headTurnLRDeg === 'number' || typeof sk.headTiltLRDeg === 'number') {
            m.headKeyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(kSec),
              kind: 'face',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              faceHeadPose: {
                tiltLRDeg: clampNum(sk.headTiltLRDeg ?? shot.headTiltLRDeg ?? 0, -45, 45),
                tiltFBDeg: clampNum(shot.headTiltFBDeg ?? 0, -45, 45),
                turnLRDeg: clampNum(sk.headTurnLRDeg ?? shot.headTurnLRDeg ?? 0, -75, 75),
                shiftFB: 0,
                shiftLR: 0,
              },
            });
          }
        }
      }

      const firstCamKey = shot.shotKeys?.find((k) => k.category === 'camera' && k.cameraPos);
      const capMove: NonNullable<StoryStoryboardShot['cameraMove']> =
        shot.cameraMove ?? (shot.cameraFollow || shot.cameraMode === 'autoFollow' ? 'follow' : 'static');
      const capMode: 'static' | 'manual' | 'autoFollow' =
        capMove === 'follow' || shot.cameraFollow
          ? 'autoFollow'
          : shot.cameraMode ?? 'static';
      cameraPlans.push({
        startSec,
        endSec,
        label: shot.title,
        charId: targetChar.id,
        cameraId: shot.cameraId ?? null,
        cameraMode: capMode,
        cameraMove: capMove,
        framing: shot.cameraFraming,
        side: shot.cameraSide,
        anchorPos: [...m.pos],
        endAnchorPos: [...m.pos],
        manualCamPos: firstCamKey?.cameraPos,
        manualCamTarget: firstCamKey?.cameraTarget,
      });
      continue;
    }

    const shotStartPos: [number, number, number] = [...m.pos];
    const shotMove: NonNullable<StoryStoryboardShot['cameraMove']> =
      shot.cameraMove ?? (shot.cameraFollow || shot.cameraMode === 'autoFollow' ? 'follow' : 'static');
    const shotCamMode: 'static' | 'manual' | 'autoFollow' =
      shotMove === 'follow' || shot.cameraFollow
        ? 'autoFollow'
        : shot.cameraMode ?? 'static';

    // Update per-shot look-at target when the shot asks to look/turn toward camera
    if (shot.turnToLook || shot.lookAtTargetName === 'camera') {
      m.lookAtTargetId = 'camera';
    } else if (shot.lookAtTargetName) {
      const lookItem = sceneState.items.find(
        (it) => it.name.toLowerCase() === shot.lookAtTargetName!.toLowerCase()
      );
      if (lookItem) m.lookAtTargetId = lookItem.id;
    }

    // Shot-1 "in the distance" blocking rule: place character farther back from the reference camera at t=0
    if (i === 0 && shot.startInDistance && !resolvedAnchor) {
      const desiredBackDist = clampNum(
        shot.distanceMeters ?? (shot.distanceSteps ? shot.distanceSteps * 0.55 : 9.0),
        4.5,
        18
      );
      const fromCamX = m.pos[0] - refCamPos[0];
      const fromCamZ = m.pos[2] - refCamPos[2];
      const fromCamLen = Math.hypot(fromCamX, fromCamZ);
      const dirX = fromCamLen > 0.25 ? fromCamX / fromCamLen : 0;
      const dirZ = fromCamLen > 0.25 ? fromCamZ / fromCamLen : -1;
      const sx = refCamPos[0] + dirX * (desiredBackDist + 2.4);
      const sz = refCamPos[2] + dirZ * (desiredBackDist + 2.4);
      const sy = Math.max(0, sampleGroundY(sx, sz));
      const faceToCamYaw = (Math.atan2(refCamPos[0] - sx, refCamPos[2] - sz) * 180) / Math.PI;
      pushTransformKf(m, 0, [sx, sy, sz], faceToCamYaw);
      shotStartPos[0] = m.pos[0];
      shotStartPos[1] = m.pos[1];
      shotStartPos[2] = m.pos[2];
    }

    // Shot-1 Starting-Stage Rule:
    // If the very first shot is a non-travel shot anchored to a prop (e.g. "Nigel is sitting on the log"),
    // the character automatically BEGINS there at t=0 (zero floating or walk-in from viewport spawn).
    if (
      i === 0 &&
      resolvedAnchor &&
      !isLocomotionPreset(shot.motionPresetId) &&
      !(shot.actions && shot.actions.length > 0 && isLocomotionPreset(shot.actions[0].motionPresetId))
    ) {
      const startYaw = round1(resolvedAnchor.facingYawDeg);
      pushTransformKf(m, 0, resolvedAnchor.targetPos, startYaw);
      m.posture = desiredPosture;
      m.propId = propItem?.id ?? null;
      m.propSide = desiredSide;
      m.standOffPos = desiredPosture === 'seated' ? resolvedAnchor.standOffPos : null;
    }

    // 1) Determine whether we need to relocate from current physical state
    const destPos: [number, number, number] = resolvedAnchor ? resolvedAnchor.targetPos : [...m.pos];
    const destYawRaw = resolvedAnchor ? resolvedAnchor.facingYawDeg : m.yawDeg;
    const distToDest = Math.hypot(destPos[0] - m.pos[0], destPos[2] - m.pos[2]);
    const stayingSeatedSameProp =
      m.posture === 'seated' &&
      desiredPosture === 'seated' &&
      (!propItem || m.propId === propItem.id) &&
      distToDest < 0.35;

    if (stayingSeatedSameProp) {
      // Exact locked contact on the prop: zero sliding!
      const lockYaw = unwrapAngleDeg(m.yawDeg, destYawRaw);
      pushTransformKf(m, tCur, destPos, lockYaw);
      pushTransformKf(m, endSec, destPos, lockYaw);
      pushMotionStep(m, 'mot_sit', tCur, endSec - tCur, { speed: shot.motionSpeed });
    } else {
      // 2) If currently seated and we need to stand up or go elsewhere, emit explicit Stand-Up & Step-Off transition!
      const needsStepOff =
        m.posture === 'seated' && (desiredPosture !== 'seated' || distToDest >= 0.35);
      if (needsStepOff) {
        const stepOffDur = Math.min(0.45, durSec * 0.22);
        const stepOffPos: [number, number, number] = m.standOffPos ?? [
          m.pos[0],
          Math.max(0, sampleGroundY(m.pos[0], m.pos[2], m.propId ?? undefined)),
          m.pos[2] + 0.55,
        ];
        pushMotionStep(m, 'mot_idle', tCur, stepOffDur, { speed: 1.0, blendIn: 0.18, blendOut: 0.18 });
        pushTransformKf(m, tCur, m.pos, m.yawDeg);
        pushTransformKf(m, tCur + stepOffDur, stepOffPos, m.yawDeg);
        tCur = Number((tCur + stepOffDur).toFixed(2));
        m.posture = 'standing';
        m.standOffPos = null;
      }

      // 3) If currently crouching and we need to stand up or walk, smoothly clear crouch pose
      if (m.posture === 'crouching' && desiredPosture !== 'crouching') {
        const riseDur = Math.min(0.3, (endSec - tCur) * 0.2);
        m.keyframes.push({
          id: `kf_${uid()}`,
          time: toNorm(tCur + riseDur),
          kind: 'pose',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          puppetPose: STANDING_PUPPET_POSE,
        });
        m.posture = 'standing';
      }

      const remSec = Math.max(0.4, endSec - tCur);
      const stepOverBoost = Math.max(shot.stepOverLeft ?? 0, shot.stepOverRight ?? 0);

      if (desiredPosture === 'seated' && resolvedAnchor) {
        // Walk to front approach (detouring around prop if behind it) -> Pivot & Back-Up upright -> Squat -> Sit!
        const approachPos = resolvedAnchor.standOffPos;
        const distToApproach = Math.hypot(approachPos[0] - m.pos[0], approachPos[2] - m.pos[2]);
        const pivotDur = Math.min(0.42, remSec * 0.16);
        const squatDur = Math.min(0.42, remSec * 0.16);
        const totalSettleDur = pivotDur + squatDur;

        if (distToApproach > 0.3) {
          const walkDur = clampNum(
            Number((distToApproach * 0.85).toFixed(2)),
            0.55,
            Math.max(0.55, remSec - totalSettleDur - 0.35)
          );
          emitWalkSegment(m, approachPos, tCur, tCur + walkDur, {
            presetId: 'mot_walk',
            walkStyle: shot.walkStyle ?? 'casual',
            walkDirection: shot.walkDirection ?? 'forward',
            walkGait: shot.walkGait,
            stepOverBoost,
            autoSyncPace: shot.autoSyncWalkPace !== false,
            speed: shot.motionSpeed,
            obstaclePropId: propItem?.id ?? null,
            obstacleCenterXZ: resolvedAnchor.propCenterXZ,
          });
          tCur = Number((tCur + walkDur).toFixed(2));
        }

        // Phase A: Pivot 180° & back up to the front edge of the log while STILL STANDING (never dropping through floor!)
        const targetSeatYaw = unwrapAngleDeg(m.yawDeg, resolvedAnchor.facingYawDeg);
        const edgeBackPos: [number, number, number] = [
          round3(m.pos[0] + (destPos[0] - m.pos[0]) * 0.6),
          m.pos[1],
          round3(m.pos[2] + (destPos[2] - m.pos[2]) * 0.6),
        ];
        const pivotEndTime = Number((tCur + pivotDur).toFixed(2));
        pushMotionStep(m, 'mot_walk', tCur, pivotDur, {
          speed: 0.65,
          walkStyle: 'slow',
          blendIn: 0.18,
          blendOut: 0.18,
        });
        pushTransformKf(m, pivotEndTime, edgeBackPos, targetSeatYaw);

        // Phase B: Smooth squat down onto exact seat contact, then hand off cleanly to mot_sit AT log height!
        const squatEndTime = Number((pivotEndTime + squatDur).toFixed(2));
        pushMotionStep(m, 'mot_idle', pivotEndTime, squatDur, {
          speed: 1.0,
          blendIn: 0.16,
          blendOut: 0.18,
        });
        m.keyframes.push({
          id: `kf_${uid()}`,
          time: toNorm(pivotEndTime),
          kind: 'pose',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          puppetPose: buildSitBlendPuppetPose(0),
        });
        m.keyframes.push({
          id: `kf_${uid()}`,
          time: toNorm(Number((pivotEndTime + squatDur * 0.7).toFixed(2))),
          kind: 'pose',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          puppetPose: buildSitBlendPuppetPose(0.85),
        });
        m.keyframes.push({
          id: `kf_${uid()}`,
          time: toNorm(squatEndTime),
          kind: 'pose',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          puppetPose: STANDING_PUPPET_POSE,
        });
        pushTransformKf(m, squatEndTime, destPos, targetSeatYaw);
        pushTransformKf(m, endSec, destPos, targetSeatYaw);

        pushMotionStep(m, 'mot_sit', squatEndTime, Math.max(0.35, endSec - squatEndTime), {
          speed: shot.motionSpeed,
          blendIn: 0.22,
          blendOut: 0.24,
        });

        m.posture = 'seated';
        m.propId = propItem?.id ?? null;
        m.propSide = 'onTop';
        m.standOffPos = approachPos;
      } else {
        // Standing or crouching shot (including prop-less travel toward/away from camera!)
        const distNow = Math.hypot(destPos[0] - m.pos[0], destPos[2] - m.pos[2]);
        const isPureWalkShot = isLocomotionPreset(shot.motionPresetId) && !wantsCrouch;
        const explicitTravelDist =
          !resolvedAnchor && isPureWalkShot && shot.travelMode !== 'none'
            ? clampNum(
                shot.distanceMeters ??
                  (shot.distanceSteps ? shot.distanceSteps * 0.55 : Math.max(1.5, remSec * 1.15)),
                1.2,
                18
              )
            : 0;

        let effectiveDest: [number, number, number] = [...destPos];
        let effectiveDestYaw = destYawRaw;
        if (explicitTravelDist > 0.35) {
          const camTargetXZ: [number, number] = [refCamPos[0], refCamPos[2]];
          const toCamX = camTargetXZ[0] - m.pos[0];
          const toCamZ = camTargetXZ[1] - m.pos[2];
          const distToCam = Math.hypot(toCamX, toCamZ);
          let dirX = Math.sin((m.yawDeg * Math.PI) / 180);
          let dirZ = Math.cos((m.yawDeg * Math.PI) / 180);
          let travelDist = explicitTravelDist;

          if (shot.travelMode === 'towardCamera' && distToCam > 0.3) {
            dirX = toCamX / distToCam;
            dirZ = toCamZ / distToCam;
            // Stop cleanly ~2.2m in front of lens so the hero never walks through the camera
            travelDist = Math.max(1.2, Math.min(explicitTravelDist, distToCam - 2.2));
          } else if (shot.travelMode === 'awayFromCamera' && distToCam > 0.3) {
            dirX = -toCamX / distToCam;
            dirZ = -toCamZ / distToCam;
          }

          const tx = m.pos[0] + dirX * travelDist;
          const tz = m.pos[2] + dirZ * travelDist;
          const ty = Math.max(0, sampleGroundY(tx, tz));
          effectiveDest = [round3(tx), round3(ty), round3(tz)];
          effectiveDestYaw = (Math.atan2(dirX, dirZ) * 180) / Math.PI;
        }

        const effectiveDistNow = Math.hypot(effectiveDest[0] - m.pos[0], effectiveDest[2] - m.pos[2]);
        if (effectiveDistNow > 0.35) {
          const walkDur = isPureWalkShot
            ? remSec
            : clampNum(Number((effectiveDistNow * 0.85).toFixed(2)), 0.55, Math.max(0.55, remSec * 0.6));
          emitWalkSegment(m, effectiveDest, tCur, tCur + walkDur, {
            presetId: isLocomotionPreset(shot.motionPresetId) ? shot.motionPresetId : 'mot_walk',
            customPresetId: shot.customMotionPresetId,
            coreMotionSlotId: shot.coreMotionSlotId,
            walkStyle: shot.walkStyle ?? 'casual',
            walkDirection: shot.walkDirection ?? 'forward',
            walkGait: shot.walkGait,
            stepOverBoost,
            autoSyncPace: shot.autoSyncWalkPace !== false,
            speed: isLocomotionPreset(shot.motionPresetId) ? shot.motionSpeed : 1.0,
            obstaclePropId: propItem?.id ?? null,
            obstacleCenterXZ: resolvedAnchor?.propCenterXZ ?? null,
          });
          tCur = Number((tCur + walkDur).toFixed(2));
        }

        // Turn smoothly toward prop/camera target and play settled action (idle/talk/wave/crouch/etc.)
        const finalYaw = shot.turnToLook
          ? unwrapAngleDeg(
              m.yawDeg,
              (Math.atan2(refCamPos[0] - effectiveDest[0], refCamPos[2] - effectiveDest[2]) * 180) /
                Math.PI
            )
          : unwrapAngleDeg(m.yawDeg, effectiveDestYaw);
        if (endSec - tCur >= 0.2) {
          const settledPreset = isLocomotionPreset(shot.motionPresetId)
            ? 'mot_idle'
            : shot.motionPresetId;
          pushMotionStep(m, settledPreset, tCur, endSec - tCur, {
            customPresetId: isLocomotionPreset(shot.motionPresetId)
              ? undefined
              : shot.customMotionPresetId,
            coreMotionSlotId: isLocomotionPreset(shot.motionPresetId)
              ? undefined
              : shot.coreMotionSlotId,
            speed: shot.motionSpeed,
            walkStyle: shot.walkStyle,
            walkGait: shot.walkGait,
            stepOverBoost,
          });
          pushTransformKf(m, Math.min(endSec, tCur + 0.25), effectiveDest, finalYaw);
          pushTransformKf(m, endSec, effectiveDest, finalYaw);
        }

        if (wantsCrouch) {
          m.keyframes.push({
            id: `kf_${uid()}`,
            time: toNorm(tCur),
            kind: 'pose',
            position: [0, 0, 0],
            rotationDeg: [0, 0, 0],
            scale: [1, 1, 1],
            puppetPose: CROUCH_PUPPET_POSE,
          });
          m.posture = 'crouching';
        } else if (
          typeof shot.sitBlendStart === 'number' ||
          typeof shot.sitBlendEnd === 'number'
        ) {
          const sb0 = clampNum(shot.sitBlendStart ?? 0, 0, 1);
          const sb1 = clampNum(shot.sitBlendEnd ?? sb0, 0, 1);
          if (sb0 > 0.01 || sb1 > 0.01) {
            m.keyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(startSec),
              kind: 'pose',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              puppetPose: buildSitBlendPuppetPose(sb0, shot.stepOverLeft, shot.stepOverRight),
            });
            m.keyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(endSec),
              kind: 'pose',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              puppetPose: buildSitBlendPuppetPose(sb1, shot.stepOverLeft, shot.stepOverRight),
            });
          }
          m.posture = sb1 > 0.7 ? 'seated' : 'standing';
        } else {
          m.posture = 'standing';
        }
        m.propId = propItem?.id ?? m.propId;
        m.propSide = propItem ? desiredSide : m.propSide;
      }

      // Emit any per-shot micro-keys captured with the Modify panel mini-scrubber
      if (shot.shotKeys && shot.shotKeys.length > 0) {
        const sortedKeys = [...shot.shotKeys].sort((a, b) => a.t - b.t);
        for (const sk of sortedKeys) {
          const kSec = Number((startSec + clampNum(sk.t, 0, 1) * durSec).toFixed(2));
          if (
            typeof sk.sitBlend === 'number' ||
            typeof sk.stepOverLeft === 'number' ||
            typeof sk.stepOverRight === 'number'
          ) {
            m.keyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(kSec),
              kind: 'pose',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              puppetPose: buildSitBlendPuppetPose(
                sk.sitBlend ?? 0,
                sk.stepOverLeft ?? 0,
                sk.stepOverRight ?? 0
              ),
            });
          }
          if (typeof sk.headTurnLRDeg === 'number' || typeof sk.headTiltLRDeg === 'number') {
            m.headKeyframes.push({
              id: `kf_${uid()}`,
              time: toNorm(kSec),
              kind: 'face',
              position: [0, 0, 0],
              rotationDeg: [0, 0, 0],
              scale: [1, 1, 1],
              faceHeadPose: {
                tiltLRDeg: clampNum(sk.headTiltLRDeg ?? shot.headTiltLRDeg ?? 0, -45, 45),
                tiltFBDeg: clampNum(shot.headTiltFBDeg ?? 0, -45, 45),
                turnLRDeg: clampNum(sk.headTurnLRDeg ?? shot.headTurnLRDeg ?? 0, -75, 75),
                shiftFB: 0,
                shiftLR: 0,
              },
            });
          }
        }
      }
    }

      // Layer optional upper-body/additive Core Motion gesture or custom overlay over the shot window
      if (shot.overlayMotionSlotId || shot.overlayCustomPresetId) {
        pushOverlayMotionStep(
          m,
          shot.overlayMotionSlotId,
          startSec,
          durSec,
          shot.motionSpeed,
          shot.overlayCustomPresetId
        );
      }

      // Per-shot explicit "turns to camera" head-turn keyframe so seated characters visibly turn toward the lens
      if (shot.turnToLook) {
        const spec = computeFramingSpec(shot.cameraFraming, shot.cameraSide);
        const plannedCamX = m.pos[0] + Math.sin(spec.azRad) * spec.dist;
        const plannedCamZ = m.pos[2] + Math.cos(spec.azRad) * spec.dist;
        const desiredCamYaw =
          (Math.atan2(plannedCamX - m.pos[0], plannedCamZ - m.pos[2]) * 180) / Math.PI;
        const relYaw = ((desiredCamYaw - m.yawDeg + 540) % 360) - 180;
        m.headKeyframes.push({
          id: `kf_${uid()}`,
          time: toNorm(Math.min(endSec, startSec + Math.min(0.65, durSec * 0.35))),
          kind: 'face',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          faceHeadPose: {
            tiltLRDeg: clampNum(shot.headTiltLRDeg ?? 0, -45, 45),
            tiltFBDeg: clampNum(shot.headTiltFBDeg ?? 0, -45, 45),
            turnLRDeg: clampNum(round1(relYaw), -52, 52),
            shiftFB: 0,
            shiftLR: 0,
          },
        });
      }

      const firstCamKey = shot.shotKeys?.find((k) => k.category === 'camera' && k.cameraPos);
      cameraPlans.push({
        startSec,
        endSec,
        label: shot.title,
        charId: targetChar.id,
        cameraId: shot.cameraId ?? null,
        cameraMode: shotCamMode,
        cameraMove: shotMove,
        framing: shot.cameraFraming,
        side: shot.cameraSide,
        anchorPos: shotMove === 'follow' ? [...shotStartPos] : [...m.pos],
        endAnchorPos: [...m.pos],
        manualCamPos: firstCamKey?.cameraPos,
        manualCamTarget: firstCamKey?.cameraTarget,
      });
    }

  // Apply compiled timelines onto characters
  const nextItems = sceneState.items.map((item) => {
    const m = charMachines.get(item.id);
    if (!m) return item;
    m.keyframes.sort((a, b) => a.time - b.time);

    const headLayers =
      m.headKeyframes.length > 0
        ? [
            {
              id: 'layer_base',
              name: 'Base',
              isBase: true,
              visible: true,
              solo: false,
              weight: 1,
              blendMode: 'override' as const,
              mask: 'fullBody' as const,
              fadeIn: 0,
              fadeOut: 0,
              keyframes: [],
            },
            {
              id: 'layer_head_puppet',
              name: 'Head Puppet',
              isBase: false,
              visible: true,
              solo: false,
              weight: 1,
              blendMode: 'override' as const,
              mask: 'headFace' as const,
              fadeIn: 0.1,
              fadeOut: 0.1,
              keyframes: m.headKeyframes.sort((a, b) => a.time - b.time),
            },
          ]
        : item.animationLayers;

    const firstStep = m.motionChain[0];
    const firstTransformKf = m.keyframes.find((k) => !k.kind || k.kind === 'transform');
    return {
      ...item,
      position: firstTransformKf
        ? ([...firstTransformKf.position] as [number, number, number])
        : item.position,
      rotationDeg: firstTransformKf
        ? ([...firstTransformKf.rotationDeg] as [number, number, number])
        : item.rotationDeg,
      animSlot: firstStep?.slot ?? item.animSlot,
      animSpeed: firstStep?.speed ?? item.animSpeed,
      expressionId: m.expressionId,
      keyframes: m.keyframes,
      motionChain: m.motionChain,
      animationLayers: headLayers,
      dialogueText: m.dialogueLines.length > 0 ? m.dialogueLines.join(' ') : item.dialogueText,
      dialogueStartNorm:
        m.dialogueStartSec !== undefined ? toNorm(m.dialogueStartSec) : item.dialogueStartNorm,
      livingLife: item.livingLife
        ? { ...item.livingLife, lookAtTargetId: m.lookAtTargetId }
        : undefined,
    };
  });

  // Build stable Stage-Space Cameras (180°-rule: world-space angles, never spinning with body yaw!)
  const baseCam = sceneState.cameras[0] ?? {
    id: 'cam_main',
    name: 'Main Camera',
    position: [4.2, 2.6, 5.4] as [number, number, number],
    target: [0, 1.0, 0] as [number, number, number],
    fov: 45,
  };
  const nextCameras: StoryCameraItem[] = sceneState.cameras.map((c) => ({ ...c }));
  if (nextCameras.length === 0) {
    nextCameras.push({ ...baseCam });
  }
  const cameraCues: StoryCameraLookCue[] = [];
  const camReuseMap = new Map<string, StoryCameraItem>();

  for (let i = 0; i < cameraPlans.length; i++) {
    const plan = cameraPlans[i];
    let cam: StoryCameraItem | undefined;

    if (plan.cameraId) {
      const existingCam = nextCameras.find((c) => c.id === plan.cameraId);
      if (existingCam) {
        const camPos = plan.manualCamPos ?? existingCam.position;
        const camTarget = plan.manualCamTarget ?? existingCam.target;
        const followOffset: [number, number, number] | undefined =
          plan.cameraMode === 'autoFollow'
            ? [
                round3(camPos[0] - plan.anchorPos[0]),
                round3(camPos[1] - plan.anchorPos[1]),
                round3(camPos[2] - plan.anchorPos[2]),
              ]
            : undefined;
        cam = {
          ...existingCam,
          position: camPos,
          target: camTarget,
          lookAtItemId: plan.cameraMode === 'static' ? existingCam.lookAtItemId ?? plan.charId : plan.charId,
          followItemId: plan.cameraMode === 'autoFollow' ? plan.charId : null,
          followOffset,
        };
        const idxInList = nextCameras.findIndex((c) => c.id === existingCam.id);
        if (idxInList >= 0) nextCameras[idxInList] = cam;
      }
    }

    const reuseKey = `${plan.charId ?? 'none'}_${plan.framing}_${plan.side}_${plan.cameraMode}_${plan.cameraMove}`;
    if (!cam) cam = camReuseMap.get(reuseKey);

    const spec = computeFramingSpec(plan.framing, plan.side);
    const { dist, camY, lookY, fov, azRad, lookAtBone } = spec;

    if (!cam) {
      const camPos: [number, number, number] = plan.manualCamPos ?? [
        round3(plan.anchorPos[0] + Math.sin(azRad) * dist),
        round3(Math.max(0.5, plan.anchorPos[1] + camY)),
        round3(plan.anchorPos[2] + Math.cos(azRad) * dist),
      ];
      const camTarget: [number, number, number] = plan.manualCamTarget ?? [
        round3(plan.anchorPos[0]),
        round3(plan.anchorPos[1] + lookY),
        round3(plan.anchorPos[2]),
      ];

      const followOffset: [number, number, number] | undefined =
        plan.cameraMode === 'autoFollow'
          ? [
              round3(camPos[0] - plan.anchorPos[0]),
              round3(camPos[1] - plan.anchorPos[1]),
              round3(camPos[2] - plan.anchorPos[2]),
            ]
          : undefined;

      const framingLabel =
        plan.framing === 'mcu'
          ? 'MCU'
          : plan.framing === 'extremeCloseup'
          ? 'ECU'
          : plan.framing.toUpperCase();
      cam = {
        id: `cam_sb_${uid()}`,
        name: `${framingLabel} (${plan.side})${plan.cameraMove !== 'static' ? ` · ${plan.cameraMove}` : ''}`,
        position: camPos,
        target: camTarget,
        fov,
        lookAtItemId: plan.charId,
        followItemId: plan.cameraMode === 'autoFollow' ? plan.charId : null,
        followOffset,
        lookAtBone,
        lookAtOffsetY: lookY,
        dofEnabled:
          plan.framing === 'mcu' ||
          plan.framing === 'closeup' ||
          plan.framing === 'extremeCloseup',
        visible: false, // Keep storyboard camera avatars hidden in viewport by default (still active in Scene & cuts)
      };
      nextCameras.push(cam);
      camReuseMap.set(reuseKey, cam);
    }

    // Emit keyframed Cam & Look cues with explicit pose + ease (so pushIn/pullOut glide smoothly on timeline!)
    const startCuePos: [number, number, number] = plan.manualCamPos
      ? [...plan.manualCamPos]
      : [...cam.position];
    const startCueTarget: [number, number, number] = plan.manualCamTarget
      ? [...plan.manualCamTarget]
      : [...cam.target];

    const prevCue = cameraCues[cameraCues.length - 1];
    if (!prevCue || prevCue.cameraId !== cam.id || plan.cameraMove === 'pushIn' || plan.cameraMove === 'pullOut') {
      cameraCues.push({
        id: `cue_${uid()}`,
        time: toNorm(plan.startSec),
        kind: 'camera',
        label: plan.label,
        cameraId: cam.id,
        position: startCuePos,
        target: startCueTarget,
        fov: cam.fov,
        ease: plan.cameraMove === 'static' ? 'hold' : 'smooth',
      });
    }

    if (plan.cameraMove === 'pushIn' || plan.cameraMove === 'pullOut') {
      const scale = plan.cameraMove === 'pushIn' ? 0.68 : 1.38;
      const dx = startCuePos[0] - startCueTarget[0];
      const dy = startCuePos[1] - startCueTarget[1];
      const dz = startCuePos[2] - startCueTarget[2];
      const endPos: [number, number, number] = [
        round3(startCueTarget[0] + dx * scale),
        round3(Math.max(0.5, startCueTarget[1] + dy * scale)),
        round3(startCueTarget[2] + dz * scale),
      ];
      cameraCues.push({
        id: `cue_${uid()}`,
        time: toNorm(Math.max(plan.startSec + 0.25, plan.endSec - 0.05)),
        kind: 'camera',
        label: `${plan.label} (${plan.cameraMove === 'pushIn' ? 'In' : 'Out'})`,
        cameraId: cam.id,
        position: endPos,
        target: startCueTarget,
        fov: cam.fov,
        ease: 'smooth',
      });
    }
  }

  const firstCamId = cameraCues[0]?.cameraId ?? nextCameras[0]?.id ?? sceneState.activeCameraId;

  return {
    nextScene: {
      ...sceneState,
      duration: totalDuration,
      items: nextItems,
      cameras: nextCameras,
      cameraLookCues: cameraCues,
      activeCameraId: firstCamId,
    },
    summary: `Compiled ${safeShots.length} storyboard shots (${totalDuration}s, ${nextCameras.length - 1} stage cameras).`,
  };
}

/**
 * Non-destructive per-shot "Add to Timeline":
 * Compiles only the selected shot's window [shotStartNorm .. shotEndNorm] and splices it into
 * the existing timeline without overwriting any other finished shots!
 */
export function bakeSingleStoryboardShotToScene(
  shotId: string,
  shots: StoryStoryboardShot[],
  sceneState: StorySceneState,
  options?: StoryboardCompileOptions
): { nextScene: StorySceneState; summary: string; shotStartNorm: number; shotEndNorm: number } {
  const shotIdx = shots.findIndex((s) => s.id === shotId);
  if (shotIdx < 0) {
    return { nextScene: sceneState, summary: 'Shot not found.', shotStartNorm: 0, shotEndNorm: 0 };
  }

  const full = compileStoryboardStateMachine(shots, sceneState, options).nextScene;
  const totalDur = Math.max(4, full.duration);
  let startSec = 0;
  for (let i = 0; i < shotIdx; i++) {
    startSec += Math.max(1.0, shots[i].durationSec);
  }
  const durSec = Math.max(1.0, shots[shotIdx].durationSec);
  const shotStartNorm = clampNum(Number((startSec / totalDur).toFixed(4)), 0, 1);
  const shotEndNorm = clampNum(Number(((startSec + durSec) / totalDur).toFixed(4)), 0, 1);
  const eps = 0.002;

  const targetShot = shots[shotIdx];
  const mergedItems = sceneState.items.map((oldItem) => {
    const newItem = full.items.find((i) => i.id === oldItem.id);
    if (!newItem || oldItem.kind !== 'character') return oldItem;
    if (targetShot.characterId && oldItem.id !== targetShot.characterId) return oldItem;

    // Keep existing keyframes outside [shotStartNorm..shotEndNorm], splice in new shot's keyframes inside window
    const keptKfs = (oldItem.keyframes ?? []).filter(
      (k) => k.time < shotStartNorm - eps || k.time > shotEndNorm + eps
    );
    const splicedKfs = (newItem.keyframes ?? []).filter(
      (k) => k.time >= shotStartNorm - eps && k.time <= shotEndNorm + eps
    );

    const keptChain = (oldItem.motionChain ?? []).filter((st) => {
      const s0 = st.startTime ?? 0;
      const s1 = s0 + (st.durationNorm ?? 0);
      return s1 <= shotStartNorm + eps || s0 >= shotEndNorm - eps;
    });
    const splicedChain = (newItem.motionChain ?? []).filter((st) => {
      const s0 = st.startTime ?? 0;
      const s1 = s0 + (st.durationNorm ?? 0);
      return s1 > shotStartNorm + eps && s0 < shotEndNorm - eps;
    });

    return {
      ...oldItem,
      keyframes: [...keptKfs, ...splicedKfs].sort((a, b) => a.time - b.time),
      motionChain: [...keptChain, ...splicedChain].sort(
        (a, b) => (a.startTime ?? 0) - (b.startTime ?? 0)
      ),
      animationLayers: newItem.animationLayers ?? oldItem.animationLayers,
    };
  });

  const keptCues = (sceneState.cameraLookCues ?? []).filter(
    (c) => c.time < shotStartNorm - eps || c.time > shotEndNorm + eps
  );
  const splicedCues = (full.cameraLookCues ?? []).filter(
    (c) => c.time >= shotStartNorm - eps && c.time <= shotEndNorm + eps
  );

  return {
    nextScene: {
      ...sceneState,
      duration: totalDur,
      items: mergedItems,
      cameras: full.cameras,
      cameraLookCues: [...keptCues, ...splicedCues].sort((a, b) => a.time - b.time),
    },
    summary: `Baked "${targetShot.title}" (${startSec.toFixed(1)}s–${(startSec + durSec).toFixed(1)}s) to timeline.`,
    shotStartNorm,
    shotEndNorm,
  };
}

/**
 * Immediately stages the Shot-1 character at their first shot's starting pose & prop anchor
 * as soon as the storyboard is generated (no preview or timeline bake required).
 */
export function stageCharacterForFirstStoryboardShot(
  firstShot: StoryStoryboardShot,
  sceneState: StorySceneState,
  options?: StoryboardCompileOptions
): StorySceneState {
  if (!firstShot || isLocomotionPreset(firstShot.motionPresetId)) return sceneState;
  const chars = sceneState.items.filter((i) => i.kind === 'character');
  const targetChar =
    chars.find((c) => c.id === firstShot.characterId) ??
    chars.find((c) => c.name.toLowerCase() === firstShot.characterName.toLowerCase()) ??
    chars[0];
  if (!targetChar) return sceneState;

  const propItem =
    (firstShot.targetPropId
      ? sceneState.items.find((p) => p.id === firstShot.targetPropId && p.kind === 'object')
      : undefined) ??
    (firstShot.targetPropName
      ? sceneState.items.find(
          (p) => p.kind === 'object' && p.name.toLowerCase() === firstShot.targetPropName!.toLowerCase()
        )
      : undefined) ??
    (firstShot.motionPresetId === 'mot_sit'
      ? sceneState.items.find(
          (p) =>
            p.kind === 'object' &&
            p.visible &&
            /log|bench|chair|seat|stump|crate|sofa|couch/i.test(p.name)
        )
      : undefined);

  if (!propItem) return sceneState;

  const sampleGroundY = (x: number, z: number, excludePropId?: string) => {
    const raw = options?.sampleGroundY ? options.sampleGroundY(x, z, excludePropId) : 0;
    return Number.isFinite(raw) ? raw : 0;
  };
  const wantsSit = firstShot.motionPresetId === 'mot_sit';
  const side: NonNullable<StoryStoryboardShot['propSide']> = wantsSit
    ? 'onTop'
    : firstShot.propSide === 'onTop'
    ? 'front'
    : firstShot.propSide ?? 'front';

  const bounds = options?.measureItemBounds?.(propItem.id) ?? null;
  const anchor = resolvePropAnchor(
    propItem,
    bounds,
    side,
    firstShot.propOffset ?? [0, 0, 0],
    sampleGroundY
  );
  const preset = resolveMotionPreset(firstShot.motionPresetId);

  return {
    ...sceneState,
    items: sceneState.items.map((it) =>
      it.id === targetChar.id
        ? {
            ...it,
            position: [...anchor.targetPos],
            rotationDeg: [0, round1(anchor.facingYawDeg), 0],
            animSlot: preset.slot,
            expressionId: STORY_EXPRESSION_PRESETS.some((e) => e.id === firstShot.expressionId)
              ? firstShot.expressionId
              : it.expressionId,
          }
        : it
    ),
  };
}
