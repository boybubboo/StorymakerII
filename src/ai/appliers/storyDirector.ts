import type { MakerStore } from '../../store/useMakerStore';
import {
  createDefaultLivingLife,
  type CustomClipSlot,
  type StoryAnimLayerMask,
  type StoryBeatMarker,
  type StoryCameraItem,
  type StoryCameraLookCue,
  type StoryMotionChainStep,
  type StorySceneItem,
  type StorySceneKeyframe,
  type StorySceneState,
} from '../../types/maker';
import {
  clampNum,
  STORY_BACKDROPS,
  STORY_EXPRESSION_PRESETS,
  STORY_LOOK_PRESETS,
  STORY_MOTION_PRESETS,
} from '../../components/story/storyHelpers';
import {
  computeAutoTravelOffsetAtTime,
  getWalkGaitPresetById,
  isLocomotionSlot,
  normalizeWalkGait,
} from '../../components/story/storyWalkGait';
import { uid } from '../../utils/terrain';

const BACKWARD_INTENT_RE =
  /\b(backward|backwards|reverse|retreat|retreating|moonwalk|back\s+up|backing\s+up|step\s+back|steps\s+back)\b/i;

const BEHIND_CAMERA_INTENT_RE =
  /\b(from\s+behind|behind\s+him|behind\s+her|behind\s+them|over\s+the\s+shoulder|over-the-shoulder|back\s+view|rear\s+view|chase\s+cam|his\s+back|her\s+back)\b/i;

const FOLLOW_CAMERA_INTENT_RE =
  /\b(follow|follows|following|track|tracks|tracking|dolly|stay\s+with|stays\s+with|walk\s+with|move\s+with)\b/i;

const VALID_MASKS = new Set<StoryAnimLayerMask>([
  'fullBody',
  'upperBody',
  'armsOnly',
  'headFace',
  'legsOnly',
]);

const VALID_FRAMINGS = new Set(['wide', 'medium', 'closeup', 'lowAngle']);

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function vec3(v: unknown, fallback: [number, number, number]): [number, number, number] {
  if (!Array.isArray(v) || v.length < 3) return fallback;
  return [
    num(v[0], fallback[0]),
    num(v[1], fallback[1]),
    num(v[2], fallback[2]),
  ];
}

function findSceneItemByIdOrName(
  items: StorySceneItem[],
  idRaw: unknown,
  nameRaw: unknown,
  kindFilter?: 'character' | 'object'
): StorySceneItem | undefined {
  const candidates = kindFilter ? items.filter((i) => i.kind === kindFilter) : items;
  if (typeof idRaw === 'string' && idRaw.trim()) {
    const byId = candidates.find((i) => i.id === idRaw.trim());
    if (byId) return byId;
  }
  if (typeof nameRaw === 'string' && nameRaw.trim()) {
    const q = nameRaw.trim().toLowerCase();
    const exact = candidates.find((i) => i.name.toLowerCase() === q);
    if (exact) return exact;
    const partial = candidates.find(
      (i) => i.name.toLowerCase().includes(q) || q.includes(i.name.toLowerCase())
    );
    if (partial) return partial;
  }
  return undefined;
}

function resolvePreset(rawPresetId: unknown, rawSlot: unknown) {
  if (typeof rawPresetId === 'string') {
    const byId = STORY_MOTION_PRESETS.find((p) => p.id === rawPresetId);
    if (byId) return byId;
    const q = rawPresetId.trim().toLowerCase();
    const byLabel = STORY_MOTION_PRESETS.find(
      (p) => p.label.toLowerCase() === q || p.slot.toLowerCase() === q
    );
    if (byLabel) return byLabel;
  }
  if (typeof rawSlot === 'string') {
    const q = rawSlot.trim().toLowerCase();
    const bySlot = STORY_MOTION_PRESETS.find((p) => p.slot.toLowerCase() === q);
    if (bySlot) return bySlot;
  }
  return STORY_MOTION_PRESETS[0];
}

function hasHorizontalMotionInSpan(
  keyframes: StorySceneKeyframe[],
  startNorm: number,
  endNorm: number
): boolean {
  for (let i = 0; i < keyframes.length - 1; i++) {
    const k0 = keyframes[i];
    const k1 = keyframes[i + 1];
    if (k0.holdPose) continue;
    const overlapStart = Math.max(startNorm, k0.time);
    const overlapEnd = Math.min(endNorm, k1.time);
    if (overlapEnd <= overlapStart + 0.005) continue;
    if (Math.hypot(k1.position[0] - k0.position[0], k1.position[2] - k0.position[2]) > 0.08) {
      return true;
    }
  }
  return false;
}

function sampleItemPositionAtNorm(item: StorySceneItem, tNorm: number): [number, number, number] {
  const kfs = [...(item.keyframes ?? [])]
    .filter((k) => !k.kind || k.kind === 'transform')
    .sort((a, b) => a.time - b.time);
  if (kfs.length === 0) return item.position;
  if (tNorm <= kfs[0].time) return kfs[0].position;
  const last = kfs[kfs.length - 1];
  if (tNorm >= last.time) return last.position;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (tNorm >= a.time && tNorm <= b.time) {
      if (a.holdPose || b.time - a.time < 1e-4) return a.position;
      const u = (tNorm - a.time) / (b.time - a.time);
      return [
        a.position[0] + (b.position[0] - a.position[0]) * u,
        a.position[1] + (b.position[1] - a.position[1]) * u,
        a.position[2] + (b.position[2] - a.position[2]) * u,
      ];
    }
  }
  return item.position;
}

function sampleItemYawAtNorm(item: StorySceneItem, tNorm: number): number {
  const kfs = [...(item.keyframes ?? [])]
    .filter((k) => !k.kind || k.kind === 'transform')
    .sort((a, b) => a.time - b.time);
  if (kfs.length === 0) return item.rotationDeg[1] ?? 0;
  if (tNorm <= kfs[0].time) return kfs[0].rotationDeg[1] ?? 0;
  const last = kfs[kfs.length - 1];
  if (tNorm >= last.time) return last.rotationDeg[1] ?? 0;
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = kfs[i];
    const b = kfs[i + 1];
    if (tNorm >= a.time && tNorm <= b.time) {
      if (a.holdPose || b.time - a.time < 1e-4) return a.rotationDeg[1] ?? 0;
      const u = (tNorm - a.time) / (b.time - a.time);
      const aYaw = a.rotationDeg[1] ?? 0;
      const bYaw = b.rotationDeg[1] ?? 0;
      return aYaw + (bYaw - aYaw) * u;
    }
  }
  return item.rotationDeg[1] ?? 0;
}

function sampleItemWorldPosWithAutoTravel(
  item: StorySceneItem,
  tNorm: number,
  durationSec: number
): [number, number, number] {
  const base = sampleItemPositionAtNorm(item, tNorm);
  if (item.kind !== 'character' || !(item.motionChain?.length)) return base;
  const [tx, tz] = computeAutoTravelOffsetAtTime({
    item,
    timeNorm: tNorm,
    durationSec,
    legLengthMeters: 0.78,
    evaluateYawDegAtTime: (tn) => sampleItemYawAtNorm(item, tn),
  });
  return [base[0] + tx, base[1], base[2] + tz];
}

export function sanitizeAndApplyStoryDirectorResult(
  scene: StorySceneState,
  raw: Record<string, unknown>,
  options?: { modifyExisting?: boolean; userPrompt?: string }
): { nextScene: StorySceneState; summary: string } {
  const modifyExisting = options?.modifyExisting ?? true;
  const durationSec = clampNum(num(raw.durationSec, scene.duration), 4, 60);
  const intentText = [
    options?.userPrompt ?? '',
    typeof raw.summary === 'string' ? raw.summary : '',
  ].join(' ');
  const allowBackwardWalk = BACKWARD_INTENT_RE.test(intentText);

  let nextLook = { ...scene.look };
  let nextWorldImported = scene.worldImported;
  let nextLights = scene.lights.map((l) => ({ ...l }));

  const lookPresetId = typeof raw.lookPresetId === 'string' ? raw.lookPresetId.trim() : '';
  const lookDef = STORY_LOOK_PRESETS.find((p) => p.id === lookPresetId);
  if (lookDef) {
    nextLook = {
      ...nextLook,
      ...lookDef.patch,
      presetId: lookDef.id,
    };
    const bd = lookDef.patch.backdropId
      ? STORY_BACKDROPS.find((b) => b.id === lookDef.patch.backdropId)
      : undefined;
    if (bd) {
      nextWorldImported = Boolean(bd.worldImported);
    }
    const rad = ((lookDef.patch.sunAngleDeg ?? 42) * Math.PI) / 180;
    const keyPos: [number, number, number] = [
      Number((Math.cos(rad) * 8).toFixed(2)),
      7.5,
      Number((Math.sin(rad) * 8).toFixed(2)),
    ];
    nextLights = nextLights.map((l, idx) =>
      idx === 0 || l.id === 'light_key_sun' || l.id === 'key_light'
        ? {
            ...l,
            color: lookDef.keyColor,
            intensity: lookDef.keyIntensity,
            position: keyPos,
          }
        : l
    );
  }

  if (typeof raw.godRaysEnabled === 'boolean') {
    nextLook.godRaysEnabled = raw.godRaysEnabled;
    if (raw.godRaysEnabled && (nextLook.godRaysIntensity ?? 0) <= 0) {
      nextLook.godRaysIntensity = 0.85;
    }
  }

  let nextItems = scene.items.map((i) => ({ ...i }));
  const charDirectives = Array.isArray(raw.characters) ? raw.characters : [];
  const touchedCharIds = new Set<string>();
  let updatedMotionCount = 0;
  let updatedDialogueCount = 0;

  charDirectives.forEach((rawChar, cIdx) => {
    if (!rawChar || typeof rawChar !== 'object') return;
    const c = rawChar as Record<string, unknown>;
    const charItems = nextItems.filter((i) => i.kind === 'character');
    let targetItem =
      findSceneItemByIdOrName(nextItems, c.characterId, c.characterName, 'character') ??
      (cIdx < charItems.length && !touchedCharIds.has(charItems[cIdx].id)
        ? charItems[cIdx]
        : undefined);
    if (!targetItem) return;
    touchedCharIds.add(targetItem.id);

    const existingLife = targetItem.livingLife ?? createDefaultLivingLife();
    const rawLife =
      c.livingLife && typeof c.livingLife === 'object'
        ? (c.livingLife as Record<string, unknown>)
        : null;

    let resolvedLookAtId: string | null | undefined = existingLife.lookAtTargetId;
    if (c.lookAtTargetName === null || c.lookAtTargetName === 'none') {
      resolvedLookAtId = null;
    } else if (typeof c.lookAtTargetName === 'string' && c.lookAtTargetName.trim()) {
      const targetStr = c.lookAtTargetName.trim();
      if (targetStr.toLowerCase() === 'camera' || targetStr.toLowerCase() === 'active camera') {
        resolvedLookAtId = 'camera';
      } else {
        const tgt = findSceneItemByIdOrName(nextItems, undefined, targetStr);
        if (tgt && tgt.id !== targetItem.id) {
          resolvedLookAtId = tgt.id;
        }
      }
    }

    const expressionId =
      typeof c.expressionId === 'string' &&
      STORY_EXPRESSION_PRESETS.some((e) => e.id === c.expressionId)
        ? c.expressionId
        : targetItem.expressionId ?? 'neutral';

    const charBackwardAllowed =
      allowBackwardWalk ||
      Boolean(c.allowBackwardMotion) ||
      (typeof c.dialogueText === 'string' && BACKWARD_INTENT_RE.test(c.dialogueText));

    // Build transform path keyframes first so we can coordinate autoTravel & validate forward direction
    const rawPath = Array.isArray(c.pathPoints) ? c.pathPoints : [];
    const newKeyframes: StorySceneKeyframe[] = [];
    for (const rawPt of rawPath) {
      if (!rawPt || typeof rawPt !== 'object') continue;
      const pt = rawPt as Record<string, unknown>;
      const tNorm = clampNum(num(pt.timeSec, 0) / durationSec, 0, 1);
      newKeyframes.push({
        id: `kf_${uid()}`,
        time: tNorm,
        kind: 'transform',
        holdPose: Boolean(pt.hold),
        position: vec3(pt.position, targetItem.position),
        rotationDeg: vec3(pt.rotationDeg, targetItem.rotationDeg),
        scale: [...targetItem.scale],
      });
    }
    newKeyframes.sort((a, b) => a.time - b.time);

    // Build motion chain steps
    const rawSteps = Array.isArray(c.motionSteps) ? c.motionSteps : [];
    const newChain: StoryMotionChainStep[] = [];
    const stepFaceKeyframes: StorySceneKeyframe[] = [];
    for (const rawStep of rawSteps) {
      if (!rawStep || typeof rawStep !== 'object') continue;
      const st = rawStep as Record<string, unknown>;
      const preset = resolvePreset(st.presetId, st.slot);
      const bodyMaskRaw = typeof st.bodyMask === 'string' ? st.bodyMask : 'fullBody';
      const bodyMask: StoryAnimLayerMask = VALID_MASKS.has(bodyMaskRaw as StoryAnimLayerMask)
        ? (bodyMaskRaw as StoryAnimLayerMask)
        : 'fullBody';
      const startSec = clampNum(num(st.startSec, 0), 0, Math.max(0.2, durationSec - 0.3));
      const stepDurSec = clampNum(num(st.durationSec, 2.5), 0.35, durationSec);
      const startTime = clampNum(startSec / durationSec, 0, 0.96);
      const durationNorm = clampNum(stepDurSec / durationSec, 0.04, 1 - startTime);
      if (
        typeof st.expressionId === 'string' &&
        STORY_EXPRESSION_PRESETS.some((e) => e.id === st.expressionId)
      ) {
        stepFaceKeyframes.push({
          id: `kf_${uid()}`,
          time: startTime,
          kind: 'face',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          expressionId: st.expressionId,
          faceParams:
            typeof c.dialogueText === 'string' && c.dialogueText.trim().length > 0
              ? { attachMouth: false }
              : undefined,
        });
      }
      const resolvedSlot = (st.slot as CustomClipSlot) || preset.slot;
      const isLoco = isLocomotionSlot(resolvedSlot);

      const gaitPreset =
        typeof st.walkStyle === 'string' ? getWalkGaitPresetById(st.walkStyle) : undefined;
      const rawWalkGait =
        st.walkGait && typeof st.walkGait === 'object'
          ? normalizeWalkGait({
              ...(gaitPreset?.gait ?? {}),
              ...(st.walkGait as Record<string, unknown>),
            })
          : gaitPreset
          ? normalizeWalkGait(gaitPreset.gait)
          : undefined;

      const defaultSpeed =
        typeof st.speed === 'number' && Number.isFinite(st.speed)
          ? st.speed
          : gaitPreset?.recommendedSpeed ?? preset.defaultSpeed;

      const hasPathMove = hasHorizontalMotionInSpan(
        newKeyframes,
        startTime,
        Math.min(1, startTime + durationNorm)
      );
      const autoTravel = isLoco
        ? typeof st.autoTravel === 'boolean'
          ? st.autoTravel && !hasPathMove
          : !hasPathMove
        : undefined;

      const isCyclicAction =
        resolvedSlot === 'idle' ||
        resolvedSlot === 'sit' ||
        resolvedSlot === 'walk' ||
        resolvedSlot === 'run' ||
        resolvedSlot === 'wave' ||
        resolvedSlot === 'talk' ||
        resolvedSlot === 'dance' ||
        resolvedSlot === 'laugh' ||
        resolvedSlot === 'cheer' ||
        resolvedSlot === 'celebrate';
      const allowFreezePose = /\b(freeze|frozen|statue|still frame|hold (the |that )?pose)\b/i.test(
        options?.userPrompt ?? ''
      );
      const safeHoldPose = Boolean(st.holdPose) && (!isCyclicAction || allowFreezePose);
      const safeLoop = isCyclicAction
        ? true
        : typeof st.loop === 'boolean'
        ? st.loop
        : true;

      newChain.push({
        id: `mstep_${uid()}`,
        presetId: preset.id,
        label: preset.label,
        slot: resolvedSlot,
        bodyMask,
        speed: clampNum(defaultSpeed, 0.3, 2.2),
        blendIn: clampNum(num(st.blendIn, 0.32), 0.12, 0.65),
        blendOut: clampNum(num(st.blendOut, 0.28), 0.1, 0.65),
        holdPose: safeHoldPose,
        mirror: Boolean(st.mirror),
        loop: safeLoop,
        startTime,
        durationNorm,
        autoTravel,
        walkGait: isLoco ? rawWalkGait : undefined,
      });
    }

    // Close tiny unintended gaps (<= 3.5% of timeline) between consecutive full-body steps
    // so the rig never flashes idle between e.g. walk and wave.
    const fullBodySteps = newChain
      .filter((s) => !s.bodyMask || s.bodyMask === 'fullBody')
      .sort((a, b) => (a.startTime ?? 0) - (b.startTime ?? 0));
    for (let i = 0; i < fullBodySteps.length - 1; i++) {
      const cur = fullBodySteps[i];
      const next = fullBodySteps[i + 1];
      const curEnd = (cur.startTime ?? 0) + (cur.durationNorm ?? 0);
      const nextStart = next.startTime ?? curEnd;
      const gap = nextStart - curEnd;
      if (gap > 0.001 && gap <= 0.04) {
        cur.durationNorm = clampNum((cur.durationNorm ?? 0) + gap, 0.04, 1 - (cur.startTime ?? 0));
      }
    }

    // Forward-direction safeguard: if an AI-generated walk/run path translates the character
    // strongly backward relative to their facing yaw (e.g. -Z when facing +Z at yaw=0)
    // and backward walking was NOT requested, flip that segment forward and keep later keyframes continuous.
    if (!charBackwardAllowed && newKeyframes.length >= 2) {
      const locoSteps = newChain.filter((s) => isLocomotionSlot(s.slot) && !s.holdPose);
      for (let i = 0; i < newKeyframes.length - 1; i++) {
        const k0 = newKeyframes[i];
        const k1 = newKeyframes[i + 1];
        if (k0.holdPose) continue;
        const dx = k1.position[0] - k0.position[0];
        const dz = k1.position[2] - k0.position[2];
        const dist = Math.hypot(dx, dz);
        if (dist <= 0.15) continue;

        const hasOverlappingLoco = locoSteps.some((s) => {
          const sStart = s.startTime ?? 0;
          const sEnd = sStart + (s.durationNorm ?? 0);
          return Math.min(k1.time, sEnd) - Math.max(k0.time, sStart) > 0.01;
        });
        if (!hasOverlappingLoco) continue;

        const yawRad = ((k0.rotationDeg?.[1] ?? 0) * Math.PI) / 180;
        const fwdX = Math.sin(yawRad);
        const fwdZ = Math.cos(yawRad);
        const dotFwd = (dx / dist) * fwdX + (dz / dist) * fwdZ;
        if (dotFwd < -0.55) {
          const flippedDx = -dx;
          const flippedDz = -dz;
          const shiftX = flippedDx - dx;
          const shiftZ = flippedDz - dz;
          for (let j = i + 1; j < newKeyframes.length; j++) {
            newKeyframes[j] = {
              ...newKeyframes[j],
              position: [
                Number((newKeyframes[j].position[0] + shiftX).toFixed(3)),
                newKeyframes[j].position[1],
                Number((newKeyframes[j].position[2] + shiftZ).toFixed(3)),
              ],
            };
          }
        }
      }
    }

    updatedMotionCount += newChain.length;

    const dialogueText =
      typeof c.dialogueText === 'string'
        ? c.dialogueText.trim()
        : targetItem.dialogueText ?? '';
    if (typeof c.dialogueText === 'string' && c.dialogueText.trim()) {
      updatedDialogueCount += 1;
    }
    const dialogueStartNorm =
      typeof c.dialogueStartSec === 'number' && Number.isFinite(c.dialogueStartSec)
        ? clampNum(c.dialogueStartSec / durationSec, 0, 0.94)
        : targetItem.dialogueStartNorm;
    const dialogueDurationNorm =
      typeof c.dialogueDurationSec === 'number' && Number.isFinite(c.dialogueDurationSec)
        ? clampNum(c.dialogueDurationSec / durationSec, 0.05, 1)
        : targetItem.dialogueDurationNorm;

    // Build timed facial performance keyframes (faceCues + step expressions)
    const rawFaceCues = Array.isArray(c.faceCues) ? c.faceCues : [];
    const rawHeadCues = Array.isArray(c.headCues) ? c.headCues : [];
    const aiFaceKeyframes: StorySceneKeyframe[] = [...stepFaceKeyframes];
    const aiHeadLayerKeyframes: StorySceneKeyframe[] = [];

    for (const rawFc of rawFaceCues) {
      if (!rawFc || typeof rawFc !== 'object') continue;
      const fc = rawFc as Record<string, unknown>;
      const tNorm = clampNum(num(fc.timeSec, 0) / durationSec, 0, 1);
      const fcExp =
        typeof fc.expressionId === 'string' &&
        STORY_EXPRESSION_PRESETS.some((e) => e.id === fc.expressionId)
          ? fc.expressionId
          : expressionId;
      const fp: Record<string, number | boolean> = {};
      if (typeof fc.browRaise === 'number' && Number.isFinite(fc.browRaise)) {
        const br = clampNum(fc.browRaise, -1, 1.2);
        fp.browRaise = br;
        fp.browInner = br;
        fp.browMid = br;
        fp.browOuter = br;
      }
      if (typeof fc.smile === 'number' && Number.isFinite(fc.smile)) {
        fp.smile = clampNum(fc.smile, -1, 1.5);
        fp.mouthCornerY = clampNum(fc.smile, -1, 1.2);
      }
      if (typeof fc.eyeSquint === 'number' && Number.isFinite(fc.eyeSquint)) {
        fp.eyeSquint = clampNum(fc.eyeSquint, 0, 1);
      }
      if (typeof fc.cheekPuff === 'number' && Number.isFinite(fc.cheekPuff)) {
        fp.cheekPuff = clampNum(fc.cheekPuff, -0.5, 1);
      }
      if (typeof fc.nostrilFlare === 'number' && Number.isFinite(fc.nostrilFlare)) {
        fp.nostrilFlare = clampNum(fc.nostrilFlare, 0, 1.5);
      }
      if (typeof fc.attachMouth === 'boolean') {
        fp.attachMouth = fc.attachMouth;
      } else if (dialogueText.length > 0) {
        fp.attachMouth = false;
      }

      aiFaceKeyframes.push({
        id: `kf_${uid()}`,
        time: tNorm,
        kind: 'face',
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        expressionId: fcExp,
        faceParams: Object.keys(fp).length > 0 ? (fp as StorySceneKeyframe['faceParams']) : undefined,
      });

      const hasInlineHead =
        typeof fc.headTiltLR === 'number' ||
        typeof fc.headTiltFB === 'number' ||
        typeof fc.headTurnLR === 'number';
      if (hasInlineHead) {
        aiHeadLayerKeyframes.push({
          id: `kf_${uid()}`,
          time: tNorm,
          kind: 'face',
          position: [0, 0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
          faceHeadPose: {
            tiltLRDeg: typeof fc.headTiltLR === 'number' ? clampNum(fc.headTiltLR, -45, 45) : 0,
            tiltFBDeg: typeof fc.headTiltFB === 'number' ? clampNum(fc.headTiltFB, -45, 45) : 0,
            turnLRDeg: typeof fc.headTurnLR === 'number' ? clampNum(fc.headTurnLR, -75, 75) : 0,
          },
        });
      }
    }

    for (const rawHc of rawHeadCues) {
      if (!rawHc || typeof rawHc !== 'object') continue;
      const hc = rawHc as Record<string, unknown>;
      const tNorm = clampNum(num(hc.timeSec, 0) / durationSec, 0, 1);
      aiHeadLayerKeyframes.push({
        id: `kf_${uid()}`,
        time: tNorm,
        kind: 'face',
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        faceHeadPose: {
          tiltLRDeg: typeof hc.tiltLRDeg === 'number' ? clampNum(hc.tiltLRDeg, -45, 45) : 0,
          tiltFBDeg: typeof hc.tiltFBDeg === 'number' ? clampNum(hc.tiltFBDeg, -45, 45) : 0,
          turnLRDeg: typeof hc.turnLRDeg === 'number' ? clampNum(hc.turnLRDeg, -75, 75) : 0,
          shiftFB: typeof hc.shiftFB === 'number' ? clampNum(hc.shiftFB, -0.18, 0.18) : 0,
          shiftLR: typeof hc.shiftLR === 'number' ? clampNum(hc.shiftLR, -0.18, 0.18) : 0,
        },
      });
    }

    const baseKeyframes =
      newKeyframes.length > 0
        ? newKeyframes
        : targetItem.keyframes;
    const mergedKeyframes =
      aiFaceKeyframes.length > 0
        ? [
            ...baseKeyframes.filter((k) => k.kind !== 'face'),
            ...aiFaceKeyframes,
          ].sort((a, b) => a.time - b.time)
        : baseKeyframes;

    const aiHeadLayers =
      aiHeadLayerKeyframes.length > 0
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
              keyframes: aiHeadLayerKeyframes.sort((a, b) => a.time - b.time),
            },
          ]
        : undefined;

    const firstPos = newKeyframes[0]?.position ?? targetItem.position;
    const firstRot = newKeyframes[0]?.rotationDeg ?? targetItem.rotationDeg;

    const updatedItem: StorySceneItem = {
      ...targetItem,
      position: firstPos,
      rotationDeg: firstRot,
      expressionId,
      dialogueText,
      dialogueStartNorm,
      dialogueDurationNorm,
      animSlot: newChain.length > 0 ? 'idle' : targetItem.animSlot,
      animSpeed: newChain.length > 0 ? 1 : targetItem.animSpeed,
      motionChain:
        newChain.length > 0
          ? newChain
          : modifyExisting
          ? targetItem.motionChain
          : [],
      keyframes: mergedKeyframes,
      animationLayers: aiHeadLayers,
      activeLayerId: undefined,
      livingLife: {
        ...existingLife,
        enabled: true,
        autoBlink: rawLife && typeof rawLife.autoBlink === 'boolean' ? rawLife.autoBlink : existingLife.autoBlink,
        eyeSaccades: rawLife && typeof rawLife.eyeSaccades === 'boolean' ? rawLife.eyeSaccades : existingLife.eyeSaccades,
        breathing: rawLife && typeof rawLife.breathing === 'boolean' ? rawLife.breathing : existingLife.breathing,
        dialogueHeadMotion:
          rawLife && typeof rawLife.dialogueHeadMotion === 'boolean'
            ? rawLife.dialogueHeadMotion
            : existingLife.dialogueHeadMotion,
        lookAtTargetId: resolvedLookAtId,
      },
    };

    nextItems = nextItems.map((it) => (it.id === updatedItem.id ? updatedItem : it));
  });

  // Camera Cuts -> create/update front-facing director cameras + cameraLookCues
  const rawCuts = Array.isArray(raw.cameraCuts) ? raw.cameraCuts : [];
  const defaultMainCam: StoryCameraItem = scene.cameras[0] ?? {
    id: 'cam_main',
    name: 'Main Camera',
    position: [0, 2.2, 6.2],
    target: [0, 0.9, 0],
    fov: 45,
  };
  // When AI generates new camera cuts, replace previous AI-created cameras (`cam_ai_...`)
  // so repeated prompts never accumulate stale angles or hit the camera cap.
  let nextCameras: StoryCameraItem[] =
    rawCuts.length > 0
      ? [
          { ...defaultMainCam },
          ...scene.cameras
            .slice(1)
            .filter((c) => !c.id.startsWith('cam_ai_'))
            .map((c) => ({ ...c })),
        ]
      : modifyExisting
      ? scene.cameras.map((c) => ({ ...c }))
      : [{ ...defaultMainCam }];
  const newCameraCues: StoryCameraLookCue[] = [];
  const promptWantsBehind = BEHIND_CAMERA_INTENT_RE.test(intentText);
  const promptWantsFollow = FOLLOW_CAMERA_INTENT_RE.test(intentText);

  rawCuts.forEach((rawCut, idx) => {
    if (!rawCut || typeof rawCut !== 'object') return;
    const cut = rawCut as Record<string, unknown>;
    const tNorm = clampNum(
      num(cut.timeSec, idx * (durationSec / Math.max(1, rawCuts.length))) / durationSec,
      0,
      0.98
    );
    const label =
      typeof cut.label === 'string' && cut.label.trim()
        ? cut.label.trim()
        : `Shot ${idx + 1}`;
    const framing =
      typeof cut.framing === 'string' && VALID_FRAMINGS.has(cut.framing)
        ? (cut.framing as 'wide' | 'medium' | 'closeup' | 'lowAngle')
        : 'medium';
    const rawSide = typeof cut.side === 'string' ? cut.side.trim().toLowerCase() : '';
    const allowBehindThisCut =
      promptWantsBehind || BEHIND_CAMERA_INTENT_RE.test(label);
    const effectiveSide =
      rawSide === 'behind' && allowBehindThisCut
        ? 'behind'
        : rawSide === 'profile'
        ? 'profile'
        : rawSide === 'front'
        ? 'front'
        : 'threeQuarter';

    const focusTNorm = clampNum(
      num(cut.focusTimeSec, num(cut.timeSec, idx * (durationSec / Math.max(1, rawCuts.length)))) /
        durationSec,
      0,
      0.99
    );
    const targetItem =
      findSceneItemByIdOrName(nextItems, undefined, cut.targetCharacterName, 'character') ??
      nextItems.find((i) => i.kind === 'character');
    const anchor = targetItem
      ? sampleItemWorldPosWithAutoTravel(targetItem, focusTNorm, durationSec)
      : ([0, 0, 0] as [number, number, number]);
    const charYawDeg = targetItem ? sampleItemYawAtNorm(targetItem, focusTNorm) : 0;
    const yawRad = (charYawDeg * Math.PI) / 180;
    // Character facing forward (+Z at yaw=0) and right (+X at yaw=0)
    const fwdX = Math.sin(yawRad);
    const fwdZ = Math.cos(yawRad);
    const rightX = Math.cos(yawRad);
    const rightZ = -Math.sin(yawRad);

    // Character-relative [right, up, forward] offset (forward > 0 is ALWAYS in front of character's face!)
    let relOffset: [number, number, number] = [0.75, 1.48, 3.0];
    let lookAtBone: 'head' | 'chest' | 'body' = 'chest';
    let lookAtOffsetY = 1.15;
    let fov = 44;

    if (framing === 'wide') {
      relOffset = effectiveSide === 'front' ? [0.85, 2.0, 5.4] : [1.55, 2.05, 5.2];
      lookAtBone = 'body';
      lookAtOffsetY = 0.95;
      fov = 48;
    } else if (framing === 'closeup') {
      // Generous head-and-shoulders framing: full head + headroom + shoulders + waving hand
      relOffset = effectiveSide === 'front' ? [0.12, 0.04, 2.05] : [0.28, 0.05, 2.15];
      lookAtBone = 'head';
      lookAtOffsetY = 1.48;
      fov = 40;
    } else if (framing === 'lowAngle') {
      relOffset = [0.85, 0.55, 2.75];
      lookAtBone = 'chest';
      lookAtOffsetY = 1.15;
      fov = 40;
    } else if (effectiveSide === 'front') {
      relOffset = [0.32, 1.45, 2.95];
    }

    if (effectiveSide === 'profile') {
      relOffset =
        framing === 'wide'
          ? [5.0, 1.9, 0.7]
          : framing === 'closeup'
          ? [1.35, 0.04, 0.25]
          : [3.2, 1.45, 0.45];
    } else if (effectiveSide === 'behind') {
      relOffset = [relOffset[0], relOffset[1], -Math.abs(relOffset[2])];
    }

    const wantsFollow =
      cut.follow === true ||
      FOLLOW_CAMERA_INTENT_RE.test(label) ||
      (promptWantsFollow && framing !== 'closeup');

    const staticCamY =
      lookAtBone === 'head' ? anchor[1] + lookAtOffsetY + relOffset[1] : anchor[1] + relOffset[1];
    const camPos: [number, number, number] = [
      Number((anchor[0] + rightX * relOffset[0] + fwdX * relOffset[2]).toFixed(3)),
      Number(staticCamY.toFixed(3)),
      Number((anchor[2] + rightZ * relOffset[0] + fwdZ * relOffset[2]).toFixed(3)),
    ];
    const camTarget: [number, number, number] = [
      Number(anchor[0].toFixed(3)),
      Number((anchor[1] + lookAtOffsetY).toFixed(3)),
      Number(anchor[2].toFixed(3)),
    ];

    const builtCam: StoryCameraItem = {
      id: `cam_ai_${uid()}`,
      name: label,
      position: camPos,
      target: camTarget,
      fov,
      lookAtItemId: targetItem?.id ?? null,
      followItemId: wantsFollow && targetItem ? targetItem.id : null,
      followOffset:
        wantsFollow && targetItem
          ? [
              Number((camPos[0] - anchor[0]).toFixed(3)),
              relOffset[1],
              Number((camPos[2] - anchor[2]).toFixed(3)),
            ]
          : undefined,
      lookAtBone: targetItem ? lookAtBone : undefined,
      lookAtOffsetY,
      dofEnabled:
        typeof raw.dofEnabled === 'boolean' ? raw.dofEnabled : framing === 'closeup',
    };

    const existingIdx = nextCameras.findIndex(
      (c, cI) => cI > 0 && c.name.toLowerCase() === label.toLowerCase()
    );
    let cam: StoryCameraItem;
    if (existingIdx >= 0) {
      cam = { ...builtCam, id: nextCameras[existingIdx].id };
      nextCameras[existingIdx] = cam;
    } else if (nextCameras.length < 8) {
      cam = builtCam;
      nextCameras.push(cam);
    } else {
      const replaceIdx = Math.max(1, (idx % (nextCameras.length - 1)) + 1);
      cam = { ...builtCam, id: nextCameras[replaceIdx].id };
      nextCameras[replaceIdx] = cam;
    }

    newCameraCues.push({
      id: `cue_${uid()}`,
      time: tNorm,
      kind: 'camera',
      label,
      cameraId: cam.id,
    });
  });
  newCameraCues.sort((a, b) => a.time - b.time);

  if (typeof raw.dofEnabled === 'boolean') {
    nextCameras = nextCameras.map((c) => ({
      ...c,
      dofEnabled: raw.dofEnabled as boolean,
      dofBokehScale: c.dofBokehScale ?? 3.0,
      dofFocalLength: c.dofFocalLength ?? 28,
    }));
  }

  // Beats
  const rawBeats = Array.isArray(raw.beats) ? raw.beats : [];
  const newBeats: StoryBeatMarker[] = [];
  rawBeats.forEach((rawBeat, idx) => {
    if (!rawBeat || typeof rawBeat !== 'object') return;
    const b = rawBeat as Record<string, unknown>;
    const name =
      typeof b.label === 'string' && b.label.trim()
        ? b.label.trim()
        : typeof b.name === 'string' && b.name.trim()
        ? b.name.trim()
        : `Beat ${idx + 1}`;
    newBeats.push({
      id: `beat_${uid()}`,
      time: clampNum(num(b.timeSec, 0) / durationSec, 0, 1),
      name,
      color: typeof b.color === 'string' ? b.color : '#F3C454',
    });
  });

  const nextCameraLookCues =
    newCameraCues.length > 0
      ? newCameraCues
      : modifyExisting
      ? scene.cameraLookCues ?? []
      : [];

  const nextBeats =
    newBeats.length > 0
      ? newBeats
      : modifyExisting
      ? scene.beats ?? []
      : [];

  const nextScene: StorySceneState = {
    ...scene,
    duration: durationSec,
    worldImported: nextWorldImported,
    look: nextLook,
    lights: nextLights,
    items: nextItems,
    cameras: nextCameras,
    activeCameraId: newCameraCues[0]?.cameraId ?? scene.activeCameraId,
    cameraLookCues: nextCameraLookCues,
    beats: nextBeats,
  };

  const summaryParts: string[] = [];
  if (typeof raw.summary === 'string' && raw.summary.trim()) {
    summaryParts.push(raw.summary.trim());
  } else {
    summaryParts.push(`Directed ${touchedCharIds.size} character(s) across ${durationSec.toFixed(1)}s`);
  }
  if (updatedMotionCount > 0) summaryParts.push(`${updatedMotionCount} motion clips`);
  if (updatedDialogueCount > 0) summaryParts.push(`${updatedDialogueCount} dialogue lines`);
  if (newCameraCues.length > 0) summaryParts.push(`${newCameraCues.length} camera cuts`);

  return {
    nextScene,
    summary: summaryParts.join(' · '),
  };
}

export function applyStoryDirectorToStore(
  store: MakerStore,
  raw: Record<string, unknown>,
  options?: { modifyExisting?: boolean; userPrompt?: string }
): string {
  const currentScene = store.currentProject?.storyScene;
  if (!currentScene) {
    return 'Open Story Studio first to direct this scene.';
  }
  const { nextScene, summary } = sanitizeAndApplyStoryDirectorResult(currentScene, raw, options);
  store.updateProject('AI Direct Scene', (proj) => ({
    ...proj,
    storyScene: nextScene,
  }));
  return summary;
}
