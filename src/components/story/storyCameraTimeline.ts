import type {
  StoryCameraEase,
  StoryCameraItem,
  StoryCameraLookCue,
  StorySceneState,
} from '../../types/story';

export interface ResolvedCameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}

export interface EvaluatedCameraTimelineState {
  cameraId: string;
  cameraDef: StoryCameraItem | null;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  isMoving: boolean;
  fromCueId: string;
  toCueId: string | null;
}

export interface CameraTimelineSpan {
  id: string;
  cameraId: string;
  cameraName: string;
  fromCueId: string;
  toCueId: string;
  startTime: number;
  endTime: number;
  isMoving: boolean;
  ease: StoryCameraEase;
}

const EPS = 0.0005;

export function getCameraCuePose(
  cue: StoryCameraLookCue,
  cameras: StoryCameraItem[]
): ResolvedCameraPose | null {
  if (cue.kind !== 'camera') return null;
  const cam = cameras.find((c) => c.id === cue.cameraId);
  if (cue.position && cue.target) {
    return {
      position: cue.position,
      target: cue.target,
      fov: cue.fov ?? cam?.fov ?? 45,
    };
  }
  if (!cam) return null;
  return {
    position: cam.position,
    target: cam.target,
    fov: cue.fov ?? cam.fov ?? 45,
  };
}

export function hasCameraPoseDelta(
  a: ResolvedCameraPose,
  b: ResolvedCameraPose,
  posTol = 0.04,
  fovTol = 0.5
): boolean {
  const posDist = Math.hypot(
    a.position[0] - b.position[0],
    a.position[1] - b.position[1],
    a.position[2] - b.position[2]
  );
  if (posDist > posTol) return true;
  const tgtDist = Math.hypot(
    a.target[0] - b.target[0],
    a.target[1] - b.target[1],
    a.target[2] - b.target[2]
  );
  if (tgtDist > posTol) return true;
  return Math.abs(a.fov - b.fov) > fovTol;
}

export function applyCameraEase(u: number, ease: StoryCameraEase = 'smooth'): number {
  const clamped = Math.max(0, Math.min(1, u));
  if (ease === 'hold') return 0;
  if (ease === 'linear') return clamped;
  // Smooth ease-in-out (cubic smoothstep)
  return clamped * clamped * (3 - 2 * clamped);
}

function lerpVec3(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function cameraHasTimelineCues(
  cues: StoryCameraLookCue[] | undefined,
  cameraId: string | null | undefined
): boolean {
  if (!cues || !cameraId || cameraId === 'studio') return false;
  return cues.some((c) => c.kind === 'camera' && c.cameraId === cameraId);
}

export function getSortedCameraCues(
  cues: StoryCameraLookCue[] | undefined
): StoryCameraLookCue[] {
  return (cues ?? [])
    .filter((c) => c.kind === 'camera' && Boolean(c.cameraId))
    .slice()
    .sort((a, b) => a.time - b.time);
}

/**
 * Evaluates the active camera and interpolated lens pose at normalized timeline time `timeNorm`.
 * - Two consecutive cues on the SAME camera glide smoothly (unless ease === 'hold').
 * - Two consecutive cues on DIFFERENT cameras perform a crisp hard cut at the second cue's timestamp.
 */
export function evaluateCameraCueStateAtTime(
  sceneState: Pick<StorySceneState, 'cameras' | 'cameraLookCues'>,
  timeNorm: number
): EvaluatedCameraTimelineState | null {
  const camCues = getSortedCameraCues(sceneState.cameraLookCues);
  if (camCues.length === 0) return null;

  const t = Math.max(0, Math.min(1, timeNorm));
  let prevIdx = 0;
  for (let i = 0; i < camCues.length; i++) {
    if (camCues[i].time <= t + EPS) {
      prevIdx = i;
    } else {
      break;
    }
  }

  const prev = camCues[prevIdx];
  const camId = prev.cameraId ?? 'studio';
  const cameraDef = sceneState.cameras.find((c) => c.id === camId) ?? null;
  const prevPose = getCameraCuePose(prev, sceneState.cameras);
  if (!prevPose) return null;

  const next = camCues[prevIdx + 1] ?? null;
  if (
    next &&
    next.cameraId === prev.cameraId &&
    (prev.ease ?? 'smooth') !== 'hold' &&
    next.time - prev.time > EPS &&
    t > prev.time
  ) {
    const nextPose = getCameraCuePose(next, sceneState.cameras);
    if (nextPose && hasCameraPoseDelta(prevPose, nextPose)) {
      const u = (t - prev.time) / Math.max(EPS, next.time - prev.time);
      const eased = applyCameraEase(u, prev.ease ?? 'smooth');
      return {
        cameraId: camId,
        cameraDef,
        position: lerpVec3(prevPose.position, nextPose.position, eased),
        target: lerpVec3(prevPose.target, nextPose.target, eased),
        fov: prevPose.fov + (nextPose.fov - prevPose.fov) * eased,
        isMoving: true,
        fromCueId: prev.id,
        toCueId: next.id,
      };
    }
  }

  return {
    cameraId: camId,
    cameraDef,
    position: prevPose.position,
    target: prevPose.target,
    fov: prevPose.fov,
    isMoving: false,
    fromCueId: prev.id,
    toCueId: null,
  };
}

/**
 * Builds connected timeline glide/hold spans between consecutive cues belonging to the same camera,
 * plus a per-cue classification (`isMoving`) so the timeline can clearly label each shot "Moving" or "Static".
 */
export function buildCameraTimelineSpans(
  cues: StoryCameraLookCue[] | undefined,
  cameras: StoryCameraItem[]
): {
  spans: CameraTimelineSpan[];
  cueRole: Map<string, 'moving' | 'static'>;
} {
  const camCues = getSortedCameraCues(cues);
  const spans: CameraTimelineSpan[] = [];
  const cueRole = new Map<string, 'moving' | 'static'>();

  for (const cue of camCues) {
    cueRole.set(cue.id, 'static');
  }

  for (let i = 0; i < camCues.length - 1; i++) {
    const a = camCues[i];
    const b = camCues[i + 1];
    if (!a.cameraId || a.cameraId !== b.cameraId) continue;
    const poseA = getCameraCuePose(a, cameras);
    const poseB = getCameraCuePose(b, cameras);
    const ease: StoryCameraEase = a.ease ?? 'smooth';
    const isMoving =
      ease !== 'hold' &&
      Boolean(poseA && poseB && hasCameraPoseDelta(poseA, poseB));
    const camName =
      a.cameraId === 'studio'
        ? 'Studio Orbit'
        : cameras.find((c) => c.id === a.cameraId)?.name ?? a.label ?? 'Camera';

    spans.push({
      id: `${a.id}__${b.id}`,
      cameraId: a.cameraId,
      cameraName: camName,
      fromCueId: a.id,
      toCueId: b.id,
      startTime: a.time,
      endTime: b.time,
      isMoving,
      ease,
    });

    if (isMoving) {
      cueRole.set(a.id, 'moving');
      cueRole.set(b.id, 'moving');
    }
  }

  return { spans, cueRole };
}
