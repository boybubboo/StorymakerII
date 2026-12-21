export type SculptBrushId =
  | 'grab'
  | 'pushPull'
  | 'inflate'
  | 'smooth'
  | 'pinch'
  | 'crease'
  | 'extrude';

export type SculptWorkMode = 'silhouette' | 'detail';

/**
 * Sparse non-destructive vertex offset delta layer stored per mesh.
 * Preserves vertex count, indices, UVs, skin weights, and facial morph targets 100%.
 */
export interface SculptMeshDelta {
  /** Expected base geometry vertex count so mismatched procedural rebuilds skip safely */
  vertexCount: number;
  /** Flat array of modified vertex indices */
  indices: number[];
  /** Flat array of [dx, dy, dz, ...] local-space offsets matching `indices` (rounded to 4 decimals) */
  offsets: number[];
}

/**
 * Topology-modifying extrude op allowed ONLY on static non-rigged objects (e.g. hero trees, rocks).
 */
export interface SculptExtrudeOp {
  id: string;
  meshKey: string;
  /** Center point in mesh local coordinates */
  center: [number, number, number];
  /** Outward extrusion direction in mesh local coordinates */
  normal: [number, number, number];
  radius: number;
  amount: number;
  mirrorX?: boolean;
}

/**
 * Non-destructive sculpt layer persisted on a `CustomAssetMeta` record.
 */
export interface SculptAssetData {
  version: 1;
  /** Rigged character protects vertex count & topology; static enables Extrude */
  targetKind: 'character' | 'static';
  /** Toggle sculpt visibility on/off without losing strokes */
  layerVisible: boolean;
  /** Global multiplier (0..1) over all vertex deltas */
  layerStrength: number;
  /** Per-mesh sparse vertex offsets (never changes vertex count) */
  deltas: Record<string, SculptMeshDelta>;
  /** Per-mesh baked tangent-space normal maps (PNG data URLs) from Fine Detail subdivision sculpts */
  normalMaps: Record<string, string>;
  /** Optional replayable extrude operations (static non-rigged objects ONLY) */
  extrudeOps?: SculptExtrudeOp[];
  /** Optional subdivision level used for last normal bake */
  bakedSubdivLevel?: number;
  /** Timestamp ISO string */
  updatedAt: string;
}

export function createEmptySculptAssetData(
  targetKind: 'character' | 'static'
): SculptAssetData {
  return {
    version: 1,
    targetKind,
    layerVisible: true,
    layerStrength: 1,
    deltas: {},
    normalMaps: {},
    extrudeOps: targetKind === 'static' ? [] : undefined,
    updatedAt: new Date().toISOString(),
  };
}

export function hasSculptEdits(data?: SculptAssetData | null): boolean {
  if (!data) return false;
  if (Object.keys(data.deltas ?? {}).length > 0) return true;
  if (Object.keys(data.normalMaps ?? {}).length > 0) return true;
  if ((data.extrudeOps?.length ?? 0) > 0) return true;
  return false;
}
