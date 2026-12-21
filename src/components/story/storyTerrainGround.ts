import type {
  EntityKind,
  GameLevel,
  MotionActorTarget,
  StoryCameraItem,
  StoryPuppetJointPose,
  StoryPuppetPartId,
  StorySceneItem,
} from '../../types/maker';
import {
  sampleFrozenWaterIceSurfaceY,
  sampleLevelHeight,
} from '../../utils/terrain';

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export interface StoryWorldBridgeCamera {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  /** Terrain ground Y sampled at target (x, z) when leaving Story Mode. */
  refTerrainY: number;
}

export interface StoryWorldBridgeItem {
  id: string;
  name: string;
  subtitle?: string;
  kind: 'character' | 'object';
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: [number, number, number];
  keepFeetPlanted: boolean;
  /** Vertical offset above the World Maker terrain surface at capture time (0 when planted). */
  elevationAboveTerrain: number;
  animSlot?: StorySceneItem['animSlot'];
  puppetPose?: Partial<Record<StoryPuppetPartId, StoryPuppetJointPose>>;
  actorTarget?: MotionActorTarget;
  customAssetId?: string;
  entityKind?: EntityKind;
  styleTint?: string;
}

export interface StoryWorldBridgeState {
  active: boolean;
  levelId: string;
  camera: StoryWorldBridgeCamera;
  items: StoryWorldBridgeItem[];
  showCast: boolean;
  cameraSyncNonce: number;
}

/**
 * Samples the exact walkable ground Y on an imported World Maker level at world (x, z).
 * Matches the rendered chunked terrain mesh (including caves, ramps, and winter ice sheets)
 * without raycast overhead or accidental tree-canopy hits.
 */
export function sampleStoryWorldGroundY(
  level: GameLevel | null | undefined,
  x: number,
  z: number,
  actorY?: number
): number {
  if (!level) return 0;
  let y = sampleLevelHeight(level, x, z, actorY);
  if (!Number.isFinite(y)) y = 0;

  // Allow walking across frozen water surfaces when the World Maker level is snowy/frozen
  const iceY = sampleFrozenWaterIceSurfaceY(level, x, z, 1, level.weather === 'snow');
  if (iceY !== null && Number.isFinite(iceY) && iceY > y) {
    y = iceY;
  }
  return y;
}

/**
 * Computes the live vertical Y position for a Story Mode character at world (worldX, worldZ).
 * - When `worldImported` is false, preserves the classic y = 0 studio floor clamp.
 * - When `worldImported` is true and `keepFeetPlanted` is enabled:
 *   - If the character is grounded (at or below the base terrain surface, within 0.12m),
 *     tracks both uphill and downhill terrain contours continuously as they walk.
 *   - If intentionally elevated above terrain (e.g., sitting on a prop or jumping/flying),
 *     preserves their elevation while preventing them from sinking beneath rising terrain.
 */
export function resolvePlantedWorldY(params: {
  worldImported: boolean;
  level: GameLevel | null | undefined;
  baseX: number;
  baseY: number;
  baseZ: number;
  worldX: number;
  worldZ: number;
  keepFeetPlanted: boolean;
}): number {
  const { worldImported, level, baseX, baseY, baseZ, worldX, worldZ, keepFeetPlanted } = params;
  if (!worldImported || !level) {
    return keepFeetPlanted ? Math.max(0, baseY) : baseY;
  }
  if (!keepFeetPlanted) {
    return baseY;
  }

  const baseTerrainY = sampleStoryWorldGroundY(level, baseX, baseZ, baseY);
  const destTerrainY = sampleStoryWorldGroundY(level, worldX, worldZ, baseY);
  const heightAboveBase = baseY - baseTerrainY;

  if (heightAboveBase <= 0.12) {
    return destTerrainY;
  }
  return Math.max(destTerrainY, baseY);
}

/**
 * Computes the live stand-in Y position inside World Mode while sculpting terrain beneath a
 * Story Mode character or prop so grounded cast members ride hills and valleys smoothly in real time.
 */
export function resolveStoryStandInY(
  level: GameLevel | null | undefined,
  x: number,
  z: number,
  keepFeetPlanted: boolean,
  elevationAboveTerrain: number,
  fallbackY: number
): number {
  if (!level) return fallbackY;
  const gndY = sampleStoryWorldGroundY(level, x, z, fallbackY);
  if (!keepFeetPlanted) {
    return fallbackY;
  }
  if (elevationAboveTerrain <= 0.12) {
    return gndY;
  }
  return Math.max(gndY, gndY + elevationAboveTerrain);
}

/**
 * Adjusts a saved Story camera pose when returning from World Mode if the user sculpted
 * the terrain higher or lower beneath the camera's look target.
 */
export function resolveReturnedStoryCameraPose(
  saved: StoryWorldBridgeCamera,
  level: GameLevel | null | undefined
): StoryWorldBridgeCamera {
  if (!level) return saved;
  const newTerrainY = sampleStoryWorldGroundY(level, saved.target[0], saved.target[2]);
  const deltaY = newTerrainY - saved.refTerrainY;
  if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 0.05) {
    return saved;
  }
  return {
    position: [saved.position[0], round3(saved.position[1] + deltaY), saved.position[2]],
    target: [saved.target[0], round3(saved.target[1] + deltaY), saved.target[2]],
    fov: saved.fov,
    refTerrainY: round3(newTerrainY),
  };
}

/**
 * Re-grounds unparented Story Mode characters and props when toggling `worldImported`
 * on or off, preserving intentional height offsets (e.g. props resting on tables or
 * characters standing on elevated platforms) while lifting grounded items flush onto
 * the World Maker terrain surface.
 */
export function regroundStoryItemsForWorldToggle(
  items: StorySceneItem[],
  prevWorldImported: boolean,
  nextWorldImported: boolean,
  level: GameLevel | null | undefined
): StorySceneItem[] {
  if (prevWorldImported === nextWorldImported || !level) {
    return items;
  }

  const adjustPos = (
    pos: [number, number, number],
    allowClampToSurface: boolean
  ): [number, number, number] => {
    const terrainY = sampleStoryWorldGroundY(level, pos[0], pos[2]);
    if (nextWorldImported) {
      // Flat studio floor (y = 0) -> World Maker terrain (y = terrainY)
      const elevationAboveFlat = allowClampToSurface ? Math.max(0, pos[1]) : pos[1];
      return [pos[0], round3(terrainY + elevationAboveFlat), pos[2]];
    }
    // World Maker terrain -> flat studio floor (y = 0)
    const elevationAboveTerrain = pos[1] - terrainY;
    const nextY = allowClampToSurface
      ? Math.max(0, Math.abs(elevationAboveTerrain) <= 0.12 ? 0 : elevationAboveTerrain)
      : elevationAboveTerrain;
    return [pos[0], round3(nextY), pos[2]];
  };

  return items.map((item) => {
    if (item.kind === 'audio' || item.parentItemId) return item;
    const clampSurface = item.kind === 'character' ? item.keepFeetPlanted !== false : true;
    const nextPosition = adjustPos(item.position, clampSurface);
    const nextKeyframes = (item.keyframes ?? []).map((kf) =>
      kf.position
        ? { ...kf, position: adjustPos(kf.position, clampSurface) }
        : kf
    );
    const nextLayers = item.animationLayers
      ? item.animationLayers.map((layer) =>
          layer.isBase
            ? {
                ...layer,
                keyframes: (layer.keyframes ?? []).map((kf) =>
                  kf.position
                    ? { ...kf, position: adjustPos(kf.position, clampSurface) }
                    : kf
                ),
              }
            : layer
        )
      : item.animationLayers;

    return {
      ...item,
      position: nextPosition,
      keyframes: nextKeyframes,
      ...(nextLayers ? { animationLayers: nextLayers } : {}),
    };
  });
}

/**
 * Shifts studio cameras vertically by the terrain height at the camera's look target
 * when toggling World Maker terrain on/off so cameras don't end up underground looking at dirt.
 */
export function shiftStoryCamerasForWorldToggle(
  cameras: StoryCameraItem[],
  prevWorldImported: boolean,
  nextWorldImported: boolean,
  level: GameLevel | null | undefined
): StoryCameraItem[] {
  if (prevWorldImported === nextWorldImported || !level) {
    return cameras;
  }
  const sign = nextWorldImported ? 1 : -1;
  return cameras.map((cam) => {
    const refTerrainY = sampleStoryWorldGroundY(level, cam.target[0], cam.target[2]);
    if (Math.abs(refTerrainY) < 0.01) return cam;
    const deltaY = sign * refTerrainY;
    return {
      ...cam,
      position: [cam.position[0], round3(cam.position[1] + deltaY), cam.position[2]],
      target: [cam.target[0], round3(cam.target[1] + deltaY), cam.target[2]],
    };
  });
}
