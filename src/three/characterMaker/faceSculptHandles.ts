import * as THREE from 'three';
import type { CharacterMakerDoc } from '../../types/maker';
import { resolveCharacterExtras } from '../characterMakerBuilder';
import type { BuiltCharacterAsset } from './types';

export type FaceSculptHandleId =
  | 'snout'
  | 'cheekL'
  | 'cheekR'
  | 'browL'
  | 'browR'
  | 'eyeL'
  | 'eyeR'
  | 'jaw'
  | 'earL'
  | 'earR'
  | 'mouth';

export type FaceSculptGroupId =
  | 'snout'
  | 'eyes'
  | 'brow'
  | 'cheeks'
  | 'mouth'
  | 'jaw'
  | 'ears';

export interface FaceSculptGroupDef {
  id: FaceSculptGroupId;
  label: string;
  hint: string;
  color: string;
  handles: FaceSculptHandleId[];
}

export const FACE_SCULPT_GROUPS: FaceSculptGroupDef[] = [
  {
    id: 'eyes',
    label: 'Eyes',
    hint: 'Drag wider for spacing · up/down for height',
    color: '#38BDF8',
    handles: ['eyeL', 'eyeR'],
  },
  {
    id: 'brow',
    label: 'Brows',
    hint: 'Drag up/down for height · out for ridge',
    color: '#34D399',
    handles: ['browL', 'browR'],
  },
  {
    id: 'snout',
    label: 'Nose / Snout',
    hint: 'Drag out to extend · up/down to lift',
    color: '#F3C454',
    handles: ['snout'],
  },
  {
    id: 'cheeks',
    label: 'Cheeks',
    hint: 'Drag out to puff · up/down to shift',
    color: '#FB7185',
    handles: ['cheekL', 'cheekR'],
  },
  {
    id: 'mouth',
    label: 'Mouth',
    hint: 'Drag wide for width · up/down to shift',
    color: '#F472B6',
    handles: ['mouth'],
  },
  {
    id: 'jaw',
    label: 'Jaw & Chin',
    hint: 'Drag wide for jaw width · up/down for chin',
    color: '#A78BFA',
    handles: ['jaw'],
  },
  {
    id: 'ears',
    label: 'Ears',
    hint: 'Drag up for length · out to spread',
    color: '#2DD4BF',
    handles: ['earL', 'earR'],
  },
];

export interface FaceSculptActiveFeedback {
  handleId: FaceSculptHandleId;
  groupId: FaceSculptGroupId;
  label: string;
  hint: string;
}

interface HandleMeta {
  id: FaceSculptHandleId;
  groupId: FaceSculptGroupId;
  label: string;
  hint: string;
  color: string;
  side: -1 | 0 | 1;
}

const HANDLE_SPECS: HandleMeta[] = [
  { id: 'snout', groupId: 'snout', label: 'Nose / Snout', hint: 'Drag out to extend · up/down to lift', color: '#F3C454', side: 0 },
  { id: 'cheekL', groupId: 'cheeks', label: 'Cheeks', hint: 'Drag out to puff · up/down to shift', color: '#FB7185', side: 1 },
  { id: 'cheekR', groupId: 'cheeks', label: 'Cheeks', hint: 'Drag out to puff · up/down to shift', color: '#FB7185', side: -1 },
  { id: 'browL', groupId: 'brow', label: 'Brows', hint: 'Drag up/down for height · out for ridge', color: '#34D399', side: 1 },
  { id: 'browR', groupId: 'brow', label: 'Brows', hint: 'Drag up/down for height · out for ridge', color: '#34D399', side: -1 },
  { id: 'eyeL', groupId: 'eyes', label: 'Eyes', hint: 'Drag wider for spacing · up/down for height', color: '#38BDF8', side: 1 },
  { id: 'eyeR', groupId: 'eyes', label: 'Eyes', hint: 'Drag wider for spacing · up/down for height', color: '#38BDF8', side: -1 },
  { id: 'jaw', groupId: 'jaw', label: 'Jaw & Chin', hint: 'Drag wide for jaw width · up/down for chin', color: '#A78BFA', side: 0 },
  { id: 'earL', groupId: 'ears', label: 'Ears', hint: 'Drag up for length · out to spread', color: '#2DD4BF', side: 1 },
  { id: 'earR', groupId: 'ears', label: 'Ears', hint: 'Drag up for length · out to spread', color: '#2DD4BF', side: -1 },
  { id: 'mouth', groupId: 'mouth', label: 'Mouth', hint: 'Drag wide for width · up/down to shift', color: '#F472B6', side: 0 },
];

interface HandleMeshEntry {
  meta: HandleMeta;
  group: THREE.Group;
  sphere: THREE.Mesh;
  ring: THREE.Mesh;
  halo: THREE.Mesh;
  baseColor: THREE.Color;
}

interface HeadLocalSurfaceCache {
  minY: number;
  maxY: number;
  minX: number;
  maxX: number;
  maxZ: number;
  chinLocal: THREE.Vector3;
  vertsLocal: Float32Array;
  vertCount: number;
}

function buildHeadSurfaceCache(built: BuiltCharacterAsset): HeadLocalSurfaceCache | null {
  const headBone = built.bonesByName.Head;
  if (!headBone) return null;
  const headIdx = built.bones.indexOf(headBone);
  if (headIdx < 0) return null;

  const geo = built.skinnedMesh.geometry;
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute | undefined;
  const siAttr = geo.getAttribute('skinIndex') as THREE.BufferAttribute | undefined;
  const swAttr = geo.getAttribute('skinWeight') as THREE.BufferAttribute | undefined;
  if (!posAttr || !siAttr || !swAttr) return null;

  const headInv = built.skeleton.boneInverses[headIdx];
  if (!headInv) return null;

  const v = new THREE.Vector3();
  const collected: number[] = [];
  let minY = Infinity;
  let maxY = -Infinity;
  let minX = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;

  const step = Math.max(1, Math.floor(posAttr.count / 3200));
  for (let i = 0; i < posAttr.count; i += step) {
    let headWeight = 0;
    for (let k = 0; k < 4; k++) {
      if (siAttr.getComponent(i, k) === headIdx) {
        headWeight += swAttr.getComponent(i, k);
      }
    }
    if (headWeight < 0.52) continue;

    v.fromBufferAttribute(posAttr, i).applyMatrix4(headInv);
    collected.push(v.x, v.y, v.z);
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.z > maxZ) maxZ = v.z;
  }

  const vertCount = collected.length / 3;
  if (vertCount === 0 || !Number.isFinite(minY)) return null;

  const vertsLocal = new Float32Array(collected);
  const headH = Math.max(0.14, maxY - minY);
  const headW = Math.max(0.14, maxX - minX);

  // Locate front bottom chin point accurately on head-local surface
  let bestChinScore = -Infinity;
  const chinLocal = new THREE.Vector3(0, minY + headH * 0.1, maxZ * 0.65);
  for (let i = 0; i < vertCount; i++) {
    const lx = vertsLocal[i * 3];
    const ly = vertsLocal[i * 3 + 1];
    const lz = vertsLocal[i * 3 + 2];
    if (Math.abs(lx) > headW * 0.16) continue;
    if (ly > minY + headH * 0.25) continue;
    if (lz < 0) continue;
    const score = lz * 0.72 - (ly - minY) * 1.1;
    if (score > bestChinScore) {
      bestChinScore = score;
      chinLocal.set(0, ly + 0.008, lz + 0.012);
    }
  }

  return {
    minY,
    maxY,
    minX,
    maxX,
    maxZ,
    chinLocal,
    vertsLocal,
    vertCount,
  };
}

function sampleCheekLocal(
  cache: HeadLocalSurfaceCache,
  side: -1 | 1,
  targetX: number,
  targetY: number,
  out: THREE.Vector3
): void {
  let bestDist = Infinity;
  let bestX = targetX;
  let bestY = targetY;
  let bestZ = cache.maxZ * 0.65;

  for (let i = 0; i < cache.vertCount; i++) {
    const lx = cache.vertsLocal[i * 3];
    if (lx * side < 0.01) continue;
    const ly = cache.vertsLocal[i * 3 + 1];
    const lz = cache.vertsLocal[i * 3 + 2];
    if (lz < 0) continue;
    const dx = lx - targetX;
    const dy = ly - targetY;
    const dist = dx * dx + dy * dy * 1.35 - lz * 0.08;
    if (dist < bestDist) {
      bestDist = dist;
      bestX = lx;
      bestY = ly;
      bestZ = lz;
    }
  }
  out.set(bestX + side * 0.005, bestY, bestZ + 0.012);
}

function sampleFrontLocalAtY(
  cache: HeadLocalSurfaceCache,
  targetY: number,
  out: THREE.Vector3
): void {
  let bestZ = -Infinity;
  let bestY = targetY;
  const band = Math.max(0.024, (cache.maxY - cache.minY) * 0.1);
  for (let i = 0; i < cache.vertCount; i++) {
    const lx = cache.vertsLocal[i * 3];
    if (Math.abs(lx) > 0.032) continue;
    const ly = cache.vertsLocal[i * 3 + 1];
    if (Math.abs(ly - targetY) > band) continue;
    const lz = cache.vertsLocal[i * 3 + 2];
    if (lz > bestZ) {
      bestZ = lz;
      bestY = ly;
    }
  }
  out.set(0, bestY, Number.isFinite(bestZ) ? bestZ + 0.012 : cache.maxZ + 0.012);
}

export class FaceSculptHandleSession {
  private rootGroup = new THREE.Group();
  private entries = new Map<FaceSculptHandleId, HandleMeshEntry>();
  private pickMeshes: THREE.Mesh[] = [];
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private dragPlane = new THREE.Plane();
  private dragStartWorld = new THREE.Vector3();
  private dragCurWorld = new THREE.Vector3();
  private dragDelta = new THREE.Vector3();
  private camDir = new THREE.Vector3();
  private headWorldPos = new THREE.Vector3();
  private tmpBox = new THREE.Box3();
  private tmpVec = new THREE.Vector3();
  private tmpVec2 = new THREE.Vector3();
  private surfaceCacheMap = new WeakMap<BuiltCharacterAsset, HeadLocalSurfaceCache | null>();

  private activeId: FaceSculptHandleId | null = null;
  private hoveredId: FaceSculptHandleId | null = null;
  private activeGroupFilter: FaceSculptGroupId | null = null;
  private startDocSnapshot: CharacterMakerDoc | null = null;
  private visible = false;

  constructor(scene: THREE.Scene) {
    this.rootGroup.name = 'FaceSculptHandleOverlay';
    this.rootGroup.visible = false;
    this.rootGroup.renderOrder = 960;
    this.rootGroup.userData.noVertexPaint = true;

    const sphereGeo = new THREE.SphereGeometry(0.0115, 16, 12);
    const ringGeo = new THREE.RingGeometry(0.0135, 0.0178, 24);
    const haloGeo = new THREE.RingGeometry(0.0178, 0.0215, 24);

    for (const meta of HANDLE_SPECS) {
      const g = new THREE.Group();
      g.userData.handleId = meta.id;
      g.userData.noVertexPaint = true;

      const baseColor = new THREE.Color(meta.color);
      const sphereMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.96,
      });
      const sphere = new THREE.Mesh(sphereGeo, sphereMat);
      sphere.renderOrder = 963;
      sphere.userData.handleId = meta.id;
      sphere.userData.noVertexPaint = true;

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#FFFFFF',
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.renderOrder = 962;
      ring.userData.handleId = meta.id;
      ring.userData.noVertexPaint = true;

      const haloMat = new THREE.MeshBasicMaterial({
        color: '#0A140E',
        depthTest: false,
        depthWrite: false,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.renderOrder = 961;
      halo.userData.handleId = meta.id;
      halo.userData.noVertexPaint = true;

      g.add(halo, ring, sphere);
      this.rootGroup.add(g);
      this.pickMeshes.push(sphere);
      this.entries.set(meta.id, { meta, group: g, sphere, ring, halo, baseColor });
    }

    scene.add(this.rootGroup);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.rootGroup);
    let disposedShared = false;
    this.entries.forEach((e) => {
      if (!disposedShared) {
        e.sphere.geometry.dispose();
        e.ring.geometry.dispose();
        e.halo.geometry.dispose();
        disposedShared = true;
      }
      (e.sphere.material as THREE.Material).dispose();
      (e.ring.material as THREE.Material).dispose();
      (e.halo.material as THREE.Material).dispose();
    });
    this.entries.clear();
    this.pickMeshes = [];
  }

  setVisible(vis: boolean): void {
    this.visible = vis;
    this.rootGroup.visible = vis;
    if (!vis) {
      this.activeId = null;
      this.hoveredId = null;
      this.startDocSnapshot = null;
    }
  }

  setGroupFilter(groupId: FaceSculptGroupId | null): void {
    this.activeGroupFilter = groupId;
    if (groupId && this.hoveredId) {
      const h = this.entries.get(this.hoveredId);
      if (h && h.meta.groupId !== groupId) {
        this.hoveredId = null;
      }
    }
  }

  getGroupFilter(): FaceSculptGroupId | null {
    return this.activeGroupFilter;
  }

  get dragging(): boolean {
    return this.activeId !== null;
  }

  get currentFeedback(): FaceSculptActiveFeedback | null {
    const id = this.activeId ?? this.hoveredId;
    if (!id) return null;
    const e = this.entries.get(id);
    if (!e) return null;
    return {
      handleId: id,
      groupId: e.meta.groupId,
      label: e.meta.label,
      hint: e.meta.hint,
    };
  }

  private getSurfaceCache(built: BuiltCharacterAsset): HeadLocalSurfaceCache | null {
    if (this.surfaceCacheMap.has(built)) {
      return this.surfaceCacheMap.get(built) ?? null;
    }
    const builtCache = buildHeadSurfaceCache(built);
    this.surfaceCacheMap.set(built, builtCache);
    return builtCache;
  }

  /**
   * Synchronizes all 3D pin positions directly onto the rendered facial geometry &
   * child attachments (eyes, eyebrows, nose, mouth, ears, cheeks, chin) and billboards rings.
   */
  syncToCharacter(
    built: BuiltCharacterAsset | null,
    doc: CharacterMakerDoc,
    camera: THREE.Camera
  ): void {
    if (!this.visible || !built) {
      this.rootGroup.visible = false;
      return;
    }
    this.rootGroup.visible = true;

    const headBone = built.bonesByName.Head;
    if (!headBone) return;
    headBone.updateWorldMatrix(true, true);
    headBone.getWorldPosition(this.headWorldPos);

    const cache = this.getSurfaceCache(built);
    const ext = resolveCharacterExtras(doc);
    const headR = Math.max(0.11, doc.head.midRadius);
    const headRx = Math.max(0.1, headR * (doc.head.squashX ?? 1.0));
    const headRz = Math.max(0.1, headR * (doc.head.squashZ ?? 1.04));

    // Locate real rendered facial feature objects attached inside headBone
    let eye0: THREE.Object3D | null = null;
    let eye1: THREE.Object3D | null = null;
    let brow0: THREE.Object3D | null = null;
    let brow1: THREE.Object3D | null = null;
    let noseObj: THREE.Object3D | null = null;
    let mouthObj: THREE.Object3D | null = null;
    let earLeftObj: THREE.Object3D | null = null;
    let earRightObj: THREE.Object3D | null = null;

    headBone.traverse((obj) => {
      if (obj === headBone) return;
      switch (obj.name) {
        case 'CharEye_0':
          eye0 = obj;
          break;
        case 'CharEye_1':
          eye1 = obj;
          break;
        case 'CharEyebrow_0':
          brow0 = obj;
          break;
        case 'CharEyebrow_1':
          brow1 = obj;
          break;
        case 'CharNose':
          noseObj = obj;
          break;
        case 'CharMouth':
        case 'Mouth3DCavityContents':
          if (!mouthObj) mouthObj = obj;
          break;
        case 'SculptedLeftEar':
        case 'SculptedLeftAntenna':
          earLeftObj = obj;
          break;
        case 'SculptedRightEar':
        case 'SculptedRightAntenna':
          earRightObj = obj;
          break;
      }
    });

    const isAllowedByFilter = (id: FaceSculptHandleId): boolean => {
      if (!this.activeGroupFilter) return true;
      const e = this.entries.get(id);
      return e ? e.meta.groupId === this.activeGroupFilter : true;
    };

    const setPin = (id: FaceSculptHandleId, x: number, y: number, z: number, show = true) => {
      const entry = this.entries.get(id);
      if (!entry) return;
      entry.group.visible = show && isAllowedByFilter(id);
      entry.group.position.set(x, y, z);
      entry.ring.quaternion.copy(camera.quaternion);
      entry.halo.quaternion.copy(camera.quaternion);
      const isHot = this.activeId === id || this.hoveredId === id;
      entry.group.scale.setScalar(isHot ? 1.35 : 1.0);
      (entry.ring.material as THREE.MeshBasicMaterial).color.set(
        this.activeId === id ? '#F3C454' : '#FFFFFF'
      );
    };

    // 1. Eyes (center of actual front eyeball dome!)
    const eyeWorldL = new THREE.Vector3();
    const eyeWorldR = new THREE.Vector3();
    const eyeFrontOffset = Math.max(0.012, doc.eyeSize * (doc.eyeFlatness ?? 0.55) * 0.92 + 0.006);
    if (doc.eyeCount === 1 && eye0) {
      this.tmpVec.set(0, 0, eyeFrontOffset).applyMatrix4((eye0 as THREE.Object3D).matrixWorld);
      eyeWorldL.copy(this.tmpVec);
      setPin('eyeL', eyeWorldL.x, eyeWorldL.y, eyeWorldL.z, true);
      setPin('eyeR', 0, 0, 0, false);
    } else if (eye0 && eye1) {
      this.tmpVec.set(0, 0, eyeFrontOffset).applyMatrix4((eye0 as THREE.Object3D).matrixWorld);
      eyeWorldL.copy(this.tmpVec);
      this.tmpVec2.set(0, 0, eyeFrontOffset).applyMatrix4((eye1 as THREE.Object3D).matrixWorld);
      eyeWorldR.copy(this.tmpVec2);
      setPin('eyeL', eyeWorldL.x, eyeWorldL.y, eyeWorldL.z, true);
      setPin('eyeR', eyeWorldR.x, eyeWorldR.y, eyeWorldR.z, true);
    } else {
      const eyeY = this.headWorldPos.y + doc.eyeHeight;
      const eyeZ = this.headWorldPos.z + headRz + 0.014;
      eyeWorldL.set(doc.eyeSpacing, eyeY, eyeZ);
      eyeWorldR.set(-doc.eyeSpacing, eyeY, eyeZ);
      setPin('eyeL', eyeWorldL.x, eyeWorldL.y, eyeWorldL.z, true);
      setPin('eyeR', eyeWorldR.x, eyeWorldR.y, eyeWorldR.z, doc.eyeCount !== 1);
    }

    // 2. Eyebrows / Brow Arch (directly on each eyebrow center!)
    if (doc.eyeCount === 1 && brow0) {
      this.tmpBox.setFromObject(brow0);
      this.tmpBox.getCenter(this.tmpVec);
      setPin('browL', this.tmpVec.x, this.tmpVec.y, this.tmpBox.max.z + 0.008, true);
      setPin('browR', 0, 0, 0, false);
    } else if (brow0 && brow1) {
      this.tmpBox.setFromObject(brow0);
      this.tmpBox.getCenter(this.tmpVec);
      setPin('browL', this.tmpVec.x, this.tmpVec.y, this.tmpBox.max.z + 0.008, true);
      this.tmpBox.setFromObject(brow1);
      this.tmpBox.getCenter(this.tmpVec);
      setPin('browR', this.tmpVec.x, this.tmpVec.y, this.tmpBox.max.z + 0.008, true);
    } else {
      const browTopOff = doc.eyeSize * 1.18 + ext.browRidgePosY;
      setPin('browL', eyeWorldL.x, eyeWorldL.y + browTopOff, eyeWorldL.z + 0.004, true);
      setPin('browR', eyeWorldR.x, eyeWorldR.y + browTopOff, eyeWorldR.z + 0.004, doc.eyeCount !== 1);
    }

    // 3. Nose / Snout (directly on nose tip or muzzle front tip!)
    const hasMuzzle = ext.muzzle.preset !== 'none';
    if (noseObj) {
      this.tmpBox.setFromObject(noseObj);
      this.tmpBox.getCenter(this.tmpVec);
      setPin('snout', this.tmpVec.x, this.tmpVec.y, this.tmpBox.max.z + 0.008, true);
    } else if (cache) {
      const localSnoutRefY = (hasMuzzle ? -headR * 0.14 + (ext.muzzle.yOffset ?? 0) : -0.015) + ext.noseOffsetY;
      sampleFrontLocalAtY(cache, localSnoutRefY, this.tmpVec);
      this.tmpVec.applyMatrix4(headBone.matrixWorld);
      setPin('snout', this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, true);
    } else {
      setPin('snout', 0, this.headWorldPos.y - 0.015 + ext.noseOffsetY, this.headWorldPos.z + headRz + 0.02, true);
    }

    // 4. Mouth (directly centered on mouth / lips!)
    let mouthWorldY = this.headWorldPos.y - headR * 0.45;
    if (mouthObj) {
      this.tmpBox.setFromObject(mouthObj);
      this.tmpBox.getCenter(this.tmpVec);
      mouthWorldY = this.tmpVec.y;
      setPin('mouth', this.tmpVec.x, this.tmpVec.y, this.tmpBox.max.z + 0.01, true);
    } else if (cache) {
      const localMouthRefY = -headR * 0.42 + ext.mouthOffsetY;
      sampleFrontLocalAtY(cache, localMouthRefY, this.tmpVec);
      this.tmpVec.applyMatrix4(headBone.matrixWorld);
      mouthWorldY = this.tmpVec.y;
      setPin('mouth', this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, true);
    } else {
      setPin('mouth', 0, mouthWorldY, this.headWorldPos.z + headRz + 0.015, true);
    }

    // 5. Cheeks (on actual cheek skin apples between eyes and mouth!)
    if (cache) {
      const cheekLocalY =
        (((eyeWorldL.y + mouthWorldY) * 0.5) - this.headWorldPos.y) + ext.cheekPosY * 0.4;
      const targetCheekX = headRx * 0.62 + ext.cheekPosX;
      sampleCheekLocal(cache, 1, targetCheekX, cheekLocalY, this.tmpVec);
      this.tmpVec.applyMatrix4(headBone.matrixWorld);
      setPin('cheekL', this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, true);

      sampleCheekLocal(cache, -1, -targetCheekX, cheekLocalY, this.tmpVec);
      this.tmpVec.applyMatrix4(headBone.matrixWorld);
      setPin('cheekR', this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, true);
    } else {
      const cheekY = (eyeWorldL.y + mouthWorldY) * 0.5;
      const cheekZ = this.headWorldPos.z + headRz * 0.72 + 0.012;
      setPin('cheekL', headRx * 0.62, cheekY, cheekZ, true);
      setPin('cheekR', -headRx * 0.62, cheekY, cheekZ, true);
    }

    // 6. Jaw & Chin (directly on front bottom chin curve!)
    if (cache) {
      this.tmpVec.copy(cache.chinLocal).applyMatrix4(headBone.matrixWorld);
      setPin('jaw', this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, true);
    } else {
      setPin('jaw', 0, this.headWorldPos.y - headR * 0.92, this.headWorldPos.z + headRz * 0.62, true);
    }

    // 7. Ears (directly on the sculpted ear meshes!)
    const hasEars = doc.earStyle !== 'none';
    if (hasEars && earLeftObj && earRightObj) {
      this.tmpBox.setFromObject(earLeftObj);
      this.tmpBox.getCenter(this.tmpVec);
      const earFrontL = THREE.MathUtils.lerp(this.tmpVec.z, this.tmpBox.max.z, 0.55) + 0.008;
      setPin('earL', this.tmpVec.x, this.tmpVec.y, earFrontL, true);

      this.tmpBox.setFromObject(earRightObj);
      this.tmpBox.getCenter(this.tmpVec);
      const earFrontR = THREE.MathUtils.lerp(this.tmpVec.z, this.tmpBox.max.z, 0.55) + 0.008;
      setPin('earR', this.tmpVec.x, this.tmpVec.y, earFrontR, true);
    } else {
      const earX = headRx * 0.98 + ext.earOffsetX;
      const earY = this.headWorldPos.y + ext.earOffsetY;
      setPin('earL', earX, earY, this.headWorldPos.z + ext.earOffsetZ, hasEars);
      setPin('earR', -earX, earY, this.headWorldPos.z + ext.earOffsetZ, hasEars);
    }
  }

  private raycastHandle(
    clientX: number,
    clientY: number,
    domEl: HTMLElement,
    camera: THREE.Camera
  ): HandleMeshEntry | null {
    if (!this.visible) return null;
    const rect = domEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, camera);
    const hits = this.raycaster.intersectObjects(this.pickMeshes, false);
    for (let i = 0; i < hits.length; i++) {
      const obj = hits[i].object;
      if (!obj.parent?.visible) continue;
      const id = obj.userData.handleId as FaceSculptHandleId | undefined;
      if (id) {
        const entry = this.entries.get(id);
        if (entry) return entry;
      }
    }
    return null;
  }

  handleHover(
    event: PointerEvent,
    domEl: HTMLElement,
    camera: THREE.Camera
  ): FaceSculptActiveFeedback | null {
    if (!this.visible || this.activeId) return this.currentFeedback;
    const hit = this.raycastHandle(event.clientX, event.clientY, domEl, camera);
    this.hoveredId = hit ? hit.meta.id : null;
    domEl.style.cursor = this.hoveredId ? 'grab' : '';
    return this.currentFeedback;
  }

  handlePointerDown(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    doc: CharacterMakerDoc;
  }): FaceSculptActiveFeedback | null {
    if (!this.visible || params.event.button !== 0) return null;
    const hit = this.raycastHandle(
      params.event.clientX,
      params.event.clientY,
      params.domEl,
      params.camera
    );
    if (!hit) return null;

    this.activeId = hit.meta.id;
    this.hoveredId = hit.meta.id;
    this.startDocSnapshot = JSON.parse(JSON.stringify(params.doc)) as CharacterMakerDoc;

    // Camera-facing drag plane passing through the grabbed pin
    params.camera.getWorldDirection(this.camDir);
    this.dragPlane.setFromNormalAndCoplanarPoint(this.camDir.clone().negate(), hit.group.position);
    this.raycaster.ray.intersectPlane(this.dragPlane, this.dragStartWorld);
    params.domEl.style.cursor = 'grabbing';
    try {
      params.domEl.setPointerCapture(params.event.pointerId);
    } catch {
      // ignore
    }
    return this.currentFeedback;
  }

  handlePointerMove(params: {
    event: PointerEvent;
    domEl: HTMLElement;
    camera: THREE.Camera;
    onApplyDoc: (nextDoc: CharacterMakerDoc) => void;
  }): boolean {
    if (!this.activeId || !this.startDocSnapshot) return false;
    const rect = params.domEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.ndc.x = ((params.event.clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((params.event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, params.camera);
    if (!this.raycaster.ray.intersectPlane(this.dragPlane, this.dragCurWorld)) {
      return false;
    }

    this.dragDelta.subVectors(this.dragCurWorld, this.dragStartWorld);
    const base = this.startDocSnapshot;
    const baseExt = resolveCharacterExtras(base);
    const next: CharacterMakerDoc = JSON.parse(JSON.stringify(base)) as CharacterMakerDoc;

    const dx = this.dragDelta.x;
    const dy = this.dragDelta.y;
    const dz = this.dragDelta.z;
    const id = this.activeId;
    const sideSign = this.entries.get(id)?.meta.side ?? 0;
    const outX = sideSign !== 0 ? dx * sideSign : dx;

    if (id === 'snout') {
      if (baseExt.muzzle.preset !== 'none') {
        const curM = { ...baseExt.muzzle };
        const pushOut = dz * 0.95 + Math.abs(dx) * 0.25 * (dx >= 0 ? 1 : -1);
        curM.length = THREE.MathUtils.clamp(curM.length + pushOut, 0.04, 0.42);
        curM.yOffset = THREE.MathUtils.clamp((curM.yOffset ?? -0.02) + dy * 0.75, -0.14, 0.14);
        next.muzzle = curM;
      } else {
        next.noseOffsetZ = THREE.MathUtils.clamp(baseExt.noseOffsetZ + dz * 0.9, -0.06, 0.12);
        next.noseOffsetY = THREE.MathUtils.clamp(baseExt.noseOffsetY + dy * 0.85, -0.1, 0.1);
        next.noseSize = THREE.MathUtils.clamp(baseExt.noseSize + dx * 2.2, 0.4, 2.2);
      }
    } else if (id === 'cheekL' || id === 'cheekR') {
      next.cheekPuff = THREE.MathUtils.clamp(baseExt.cheekPuff + outX * 4.5 + dz * 2.5, 0, 1.35);
      next.faceCheekFullness = THREE.MathUtils.clamp(
        baseExt.faceCheekFullness + outX * 3.2,
        0,
        1.25
      );
      next.cheekPosY = THREE.MathUtils.clamp(baseExt.cheekPosY + dy * 0.8, -0.06, 0.06);
    } else if (id === 'browL' || id === 'browR') {
      if (base.eyebrowEnabled) {
        const nextBrowH = THREE.MathUtils.clamp(base.eyebrowHeight + dy * 0.85, -0.01, 0.065);
        next.eyebrowHeight = nextBrowH;
        next.eyebrowArch = THREE.MathUtils.clamp(base.eyebrowArch + outX * 2.8, -0.2, 1.2);
        if (next.eyebrowSideConfig) {
          next.eyebrowSideConfig = {
            ...next.eyebrowSideConfig,
            left: { ...next.eyebrowSideConfig.left, height: nextBrowH, arch: next.eyebrowArch },
            right: { ...next.eyebrowSideConfig.right, height: nextBrowH, arch: next.eyebrowArch },
          };
        }
      } else {
        next.browRidgeEnabled = true;
        next.browRidgePosY = THREE.MathUtils.clamp(baseExt.browRidgePosY + dy * 0.9, -0.08, 0.1);
        next.browRidgeDepth = THREE.MathUtils.clamp(
          baseExt.browRidgeDepth + dz * 3.5 + outX * 1.4,
          0.05,
          1.6
        );
      }
    } else if (id === 'eyeL' || id === 'eyeR') {
      const nextSpacing = THREE.MathUtils.clamp(base.eyeSpacing + outX * 0.75, 0.02, 0.15);
      const nextHeight = THREE.MathUtils.clamp(base.eyeHeight + dy * 0.85, -0.08, 0.24);
      next.eyeSpacing = nextSpacing;
      next.eyeHeight = nextHeight;
      if (next.eyeSideConfig) {
        next.eyeSideConfig = {
          ...next.eyeSideConfig,
          left: { ...next.eyeSideConfig.left, spacing: nextSpacing, height: nextHeight },
          right: { ...next.eyeSideConfig.right, spacing: nextSpacing, height: nextHeight },
        };
      }
    } else if (id === 'jaw') {
      next.faceLowerWidth = THREE.MathUtils.clamp((base.faceLowerWidth ?? 0) + dx * 2.6, -0.45, 1.0);
      next.faceChinFlatten = THREE.MathUtils.clamp((base.faceChinFlatten ?? 0) + dy * 2.8, -0.35, 1.25);
    } else if (id === 'earL' || id === 'earR') {
      next.earLengthScale = THREE.MathUtils.clamp(baseExt.earLengthScale + dy * 3.5, 0.4, 2.2);
      next.earOffsetX = THREE.MathUtils.clamp(baseExt.earOffsetX + outX * 0.85, -0.1, 0.14);
    } else if (id === 'mouth') {
      const nextMouthY = THREE.MathUtils.clamp(baseExt.mouthOffsetY + dy * 0.9, -0.12, 0.12);
      const nextMouthW = THREE.MathUtils.clamp(baseExt.mouthWidthScale + dx * 3.8, 0.45, 2.0);
      next.mouthOffsetY = nextMouthY;
      next.mouthWidthScale = nextMouthW;
      if (next.mouthSideConfig) {
        next.mouthSideConfig = {
          ...next.mouthSideConfig,
          left: { ...next.mouthSideConfig.left, offsetY: nextMouthY, widthScale: nextMouthW },
          right: { ...next.mouthSideConfig.right, offsetY: nextMouthY, widthScale: nextMouthW },
        };
      }
    }

    params.onApplyDoc(next);
    return true;
  }

  finishDrag(domEl?: HTMLElement, pointerId?: number): boolean {
    if (domEl && pointerId !== undefined) {
      try {
        if (domEl.hasPointerCapture(pointerId)) {
          domEl.releasePointerCapture(pointerId);
        }
      } catch {
        // ignore
      }
    }
    if (!this.activeId) return false;
    this.activeId = null;
    this.startDocSnapshot = null;
    if (domEl) domEl.style.cursor = this.hoveredId ? 'grab' : '';
    return true;
  }
}
