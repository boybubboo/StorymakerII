import * as THREE from 'three';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  dot,
  exp,
  float,
  length,
  max,
  mix,
  normalize,
  normalView,
  positionView,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import type { StoryCinemaRenderSettings, StoryLightShaft } from '../../types/maker';

interface BeamDef {
  offsetX: number;
  offsetZ: number;
  topRadius: number;
  bottomRadius: number;
  height: number;
  phase: number;
  opacityScale: number;
}

const BEAM_DEFS: BeamDef[] = [
  { offsetX: 0.0, offsetZ: -0.4, topRadius: 0.55, bottomRadius: 1.65, height: 11.5, phase: 0.2, opacityScale: 1.0 },
  { offsetX: -2.1, offsetZ: -1.6, topRadius: 0.45, bottomRadius: 1.45, height: 11.0, phase: 1.7, opacityScale: 0.78 },
  { offsetX: 2.2, offsetZ: -1.1, topRadius: 0.48, bottomRadius: 1.5, height: 11.2, phase: 3.1, opacityScale: 0.82 },
  { offsetX: -1.2, offsetZ: 1.7, topRadius: 0.4, bottomRadius: 1.25, height: 10.5, phase: 4.4, opacityScale: 0.65 },
  { offsetX: 1.6, offsetZ: 1.8, topRadius: 0.42, bottomRadius: 1.35, height: 10.8, phase: 5.5, opacityScale: 0.68 },
  { offsetX: -3.5, offsetZ: 0.3, topRadius: 0.52, bottomRadius: 1.6, height: 11.8, phase: 2.5, opacityScale: 0.55 },
  { offsetX: 3.4, offsetZ: -2.4, topRadius: 0.5, bottomRadius: 1.55, height: 11.6, phase: 0.9, opacityScale: 0.58 },
];

const MOTE_COUNT = 140;

interface MoteSeed {
  baseX: number;
  baseY: number;
  baseZ: number;
  size: number;
  speed: number;
  phase: number;
  driftRadius: number;
  bobAmp: number;
  brightness: number;
}

function hash01(seed: number): number {
  let x = (seed | 0) * 374761393;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 4294967295;
}

const _upAxis = new THREE.Vector3(0, 1, 0);
const _lightAxis = new THREE.Vector3();
const _beamQuat = new THREE.Quaternion();
const _motePos = new THREE.Vector3();
const _moteScale = new THREE.Vector3();
const _moteMatrix = new THREE.Matrix4();
const _camWorldPos = new THREE.Vector3();
const _warmMoteTint = new THREE.Color('#FFF8E4');

/**
 * Phase 2 3D Volumetric Sunbeams & Sunlit Woodland Dust Motes for Story Stage.
 * - Soft edge-free TSL Fresnel-attenuated canopy light shafts aligned to the key light
 *   (visible even when the sun is off-camera).
 * - Single-draw-call InstancedMesh billboarded dust motes with circular bokeh discs
 *   (renders cleanly on both WebGPU and WebGL2 without 1px point-size limits).
 */
export class StoryVolumetricLightRig {
  public readonly group = new THREE.Group();
  private readonly beamsGroup = new THREE.Group();
  private readonly beamMeshes: THREE.Mesh[] = [];
  private readonly beamGeos: THREE.BufferGeometry[] = [];
  private readonly beamMats: MeshBasicNodeMaterial[] = [];

  private readonly motesMesh: THREE.InstancedMesh;
  private readonly moteGeo: THREE.PlaneGeometry;
  private readonly moteMat: MeshBasicNodeMaterial;
  private readonly moteSeeds: MoteSeed[] = [];

  private readonly uTime = uniform(0);
  private readonly uBeamColor = uniform(new THREE.Color('#FFE6A8'));
  private readonly uBeamIntensity = uniform(0.55);
  private readonly uLightDir = uniform(new THREE.Vector3(0.45, 0.72, 0.52).normalize());
  private readonly uMoteColor = uniform(new THREE.Color('#FFF0C2'));
  private readonly uMoteOpacity = uniform(0.65);

  constructor() {
    this.group.name = 'StoryVolumetricLightRig';
    this.beamsGroup.name = 'StoryVolumetricBeams';
    this.group.add(this.beamsGroup);

    // 1. Build 7 staggered edge-free volumetric light shafts
    for (let i = 0; i < BEAM_DEFS.length; i++) {
      const def = BEAM_DEFS[i];
      const geo = new THREE.CylinderGeometry(
        def.topRadius,
        def.bottomRadius,
        def.height,
        24,
        1,
        true
      );
      const mat = this.createBeamMaterial(def.phase, def.opacityScale);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(def.offsetX, def.height * 0.44, def.offsetZ);
      mesh.frustumCulled = false;
      mesh.renderOrder = 14;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.beamsGroup.add(mesh);
      this.beamMeshes.push(mesh);
      this.beamGeos.push(geo);
      this.beamMats.push(mat);
    }

    // 2. Build 140 camera-billboarded circular-bokeh sunlit dust motes
    // Slight padding around the quad keeps the radial fade strictly zero well before the border.
    this.moteGeo = new THREE.PlaneGeometry(1.18, 1.18);
    this.moteMat = this.createMoteMaterial();
    this.motesMesh = new THREE.InstancedMesh(this.moteGeo, this.moteMat, MOTE_COUNT);
    this.motesMesh.name = 'StorySunlitDustMotes';
    this.motesMesh.frustumCulled = false;
    this.motesMesh.renderOrder = 15;
    this.motesMesh.castShadow = false;
    this.motesMesh.receiveShadow = false;

    for (let i = 0; i < MOTE_COUNT; i++) {
      const angle = hash01(i * 17 + 3) * Math.PI * 2;
      const radius = 0.55 + Math.pow(hash01(i * 31 + 11), 0.72) * 6.8;
      this.moteSeeds.push({
        baseX: Math.cos(angle) * radius,
        baseY: 0.25 + hash01(i * 47 + 19) * 4.4,
        baseZ: Math.sin(angle) * radius,
        size: 0.018 + hash01(i * 61 + 29) * 0.042,
        speed: 0.22 + hash01(i * 73 + 37) * 0.45,
        phase: hash01(i * 89 + 43) * Math.PI * 2,
        driftRadius: 0.14 + hash01(i * 101 + 53) * 0.36,
        bobAmp: 0.08 + hash01(i * 113 + 59) * 0.26,
        brightness: 0.55 + hash01(i * 127 + 67) * 0.65,
      });
    }

    this.group.add(this.motesMesh);
    this.beamsGroup.visible = false;
    this.motesMesh.visible = false;
  }

  private createBeamMaterial(phaseOffset: number, opacityScale: number): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.depthTest = true;
    mat.side = THREE.DoubleSide;
    mat.blending = THREE.AdditiveBlending;

    const uTime = this.uTime;
    const uBeamColor = this.uBeamColor;
    const uBeamIntensity = this.uBeamIntensity;
    const uLightDir = this.uLightDir;

    const uvCoord = uv();
    const viewDir = normalize(positionView.negate());
    const nV = normalize(normalView);

    // Smooth grazing fade eliminates hard cylinder silhouette edges completely
    const edgeSoft = pow(clamp(abs(dot(nV, viewDir)), 0.0, 1.0), 1.9);

    // Longitudinal falloff: dissolves smoothly into canopy at top and softly pools near ground
    const bottomFade = smoothstep(0.0, 0.22, uvCoord.y);
    const topFade = smoothstep(1.0, 0.28, uvCoord.y);
    const verticalGrad = bottomFade.mul(topFade).mul(mix(float(1.15), float(0.42), uvCoord.y));

    // Animated procedural dappled canopy streaks & drifting volumetric dust wisps
    const streakAngle = uvCoord.x.mul(Math.PI * 2.0);
    const gobo1 = sin(streakAngle.mul(3.0).add(phaseOffset).add(uTime.mul(0.22))).mul(0.5).add(0.5);
    const gobo2 = cos(
      streakAngle.mul(5.0).sub(uvCoord.y.mul(3.2)).add(phaseOffset * 1.7).sub(uTime.mul(0.16))
    )
      .mul(0.5)
      .add(0.5);
    const wisp = sin(positionWorld.y.mul(0.95).sub(uTime.mul(0.35)).add(positionWorld.x.mul(0.55)))
      .mul(0.5)
      .add(0.5);
    const canopyDapple = float(0.42).add(gobo1.mul(0.34)).add(gobo2.mul(0.16)).add(wisp.mul(0.08));

    // Henyey-Greenstein-inspired forward Mie scatter boost when camera views across/into the light
    const camToFrag = normalize(positionWorld.sub(cameraPosition).add(vec3(0.0001)));
    const cosTheta = dot(camToFrag, uLightDir);
    const miePhase = float(0.68).add(pow(max(0.0, cosTheta.mul(0.5).add(0.5)), 3.2).mul(0.62));

    // Near-camera safety fade so beams never clip harshly into the lens
    const camDist = length(positionWorld.sub(cameraPosition));
    const nearFade = smoothstep(1.1, 3.2, camDist);

    const alpha = clamp(
      edgeSoft
        .mul(verticalGrad)
        .mul(canopyDapple)
        .mul(miePhase)
        .mul(nearFade)
        .mul(uBeamIntensity)
        .mul(opacityScale * 0.14),
      0.0,
      0.42
    );

    mat.colorNode = uBeamColor.mul(float(0.92).add(wisp.mul(0.22)));
    mat.opacityNode = alpha;
    return mat;
  }

  private createMoteMaterial(): MeshBasicNodeMaterial {
    const mat = new MeshBasicNodeMaterial();
    mat.transparent = true;
    mat.depthWrite = false;
    mat.depthTest = true;
    mat.side = THREE.DoubleSide;
    mat.blending = THREE.AdditiveBlending;

    const uvCoord = uv();
    const centered = uvCoord.sub(vec2(0.5, 0.5)).mul(2.0);
    const r2 = dot(centered, centered);
    // Strict circular zero-cutoff well inside the quad perimeter so additive blending
    // and bloom can never reveal a soft or pixelated square edge.
    const edgeMask = smoothstep(0.76, 0.16, r2);
    const disc = exp(r2.mul(-6.2)).mul(edgeMask);
    const core = exp(r2.mul(-18.0)).mul(edgeMask).mul(0.55);

    const twinkle = sin(
      this.uTime.mul(1.8).add(positionWorld.x.mul(3.1)).add(positionWorld.z.mul(2.7))
    )
      .mul(0.28)
      .add(0.72);

    const camDist = length(positionWorld.sub(cameraPosition));
    const nearFade = smoothstep(0.95, 1.85, camDist);
    const farFade = float(1.0).sub(smoothstep(9.0, 18.0, camDist));
    const alpha = clamp(
      disc.add(core.mul(0.4)).mul(twinkle).mul(nearFade).mul(farFade).mul(this.uMoteOpacity).mul(0.72),
      0.0,
      0.88
    );

    // Premultiply emitted RGB by edge & near fade so culled border pixels add pure zero.
    mat.colorNode = mix(this.uMoteColor, vec3(1.0, 0.98, 0.92), core).mul(edgeMask).mul(nearFade);
    mat.opacityNode = alpha;
    return mat;
  }

  public update(
    cinema: StoryCinemaRenderSettings,
    camera: THREE.Camera,
    focusCenter: THREE.Vector3,
    keyLightDir: THREE.Vector3,
    elapsedSec: number
  ): void {
    const beamsOn = Boolean(cinema.volumetricBeamsEnabled && cinema.volumetricBeamIntensity > 0.01);
    const motesOn = Boolean(cinema.dustMotesEnabled && cinema.dustMotesDensity > 0.02);

    this.beamsGroup.visible = beamsOn;
    this.motesMesh.visible = motesOn;
    if (!beamsOn && !motesOn) return;

    this.uTime.value = elapsedSec;
    this.uLightDir.value.copy(keyLightDir).normalize();

    if (beamsOn) {
      this.uBeamColor.value.set(cinema.volumetricBeamColor || '#FFE6A8');
      this.uBeamIntensity.value = THREE.MathUtils.clamp(cinema.volumetricBeamIntensity ?? 0.55, 0, 1.5);

      // Anchor shaft cluster around the focal subject and tilt along the key directional light vector
      this.beamsGroup.position.set(focusCenter.x, Math.max(-0.4, focusCenter.y - 0.8), focusCenter.z);
      _lightAxis.copy(keyLightDir);
      if (_lightAxis.y < 0.22) _lightAxis.y = 0.22;
      _lightAxis.normalize();
      _beamQuat.setFromUnitVectors(_upAxis, _lightAxis);
      this.beamsGroup.quaternion.copy(_beamQuat);
    }

    if (motesOn) {
      const density = THREE.MathUtils.clamp(cinema.dustMotesDensity ?? 0.65, 0.1, 1.5);
      this.uMoteColor.value
        .set(cinema.volumetricBeamColor || '#FFE6A8')
        .lerp(_warmMoteTint, 0.35);
      this.uMoteOpacity.value = THREE.MathUtils.clamp(0.45 + density * 0.42, 0.2, 1.0);

      const activeCount = Math.min(MOTE_COUNT, Math.max(18, Math.round(MOTE_COUNT * Math.min(1, density / 1.15))));
      this.motesMesh.count = activeCount;
      const camQuat = camera.quaternion;
      camera.getWorldPosition(_camWorldPos);

      for (let i = 0; i < activeCount; i++) {
        const s = this.moteSeeds[i];
        const t = elapsedSec * s.speed + s.phase;
        const x = focusCenter.x + s.baseX + Math.cos(t * 0.72) * s.driftRadius;
        const y =
          Math.max(0.12, focusCenter.y - 0.6) +
          s.baseY +
          Math.sin(t * 0.55) * s.bobAmp +
          ((elapsedSec * 0.06 * s.speed + s.phase) % 1.2) * 0.35;
        const z = focusCenter.z + s.baseZ + Math.sin(t * 0.64) * s.driftRadius;

        const targetSize = s.size * (0.85 + 0.25 * Math.sin(t * 1.4));
        _motePos.set(x, y, z);
        const distToCam = _motePos.distanceTo(_camWorldPos);
        const fadeInner = Math.max(0.95, targetSize * 26);
        const fadeOuter = fadeInner + 0.95;
        if (distToCam <= fadeInner) {
          _moteScale.set(0.0001, 0.0001, 0.0001);
        } else {
          const nearFrac = THREE.MathUtils.clamp((distToCam - fadeInner) / (fadeOuter - fadeInner), 0, 1);
          const nearSmooth = nearFrac * nearFrac * (3 - 2 * nearFrac);
          const maxWorldSize = distToCam * 0.018;
          const finalSize = Math.min(targetSize, maxWorldSize) * nearSmooth;
          _moteScale.set(finalSize, finalSize, finalSize);
        }
        _moteMatrix.compose(_motePos, camQuat, _moteScale);
        this.motesMesh.setMatrixAt(i, _moteMatrix);
      }
      this.motesMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    for (const geo of this.beamGeos) geo.dispose();
    for (const mat of this.beamMats) mat.dispose();
    this.moteGeo.dispose();
    this.moteMat.dispose();
  }
}

// =========================================================================
// CUSTOM SHAPED VOLUMETRIC LIGHT SHAFTS (per-character or custom 3D line)
// =========================================================================

export interface ShaftDrawPreviewState {
  active: boolean;
  step: 'target' | 'source';
  targetPos?: [number, number, number];
  hoverPos?: [number, number, number];
}

const CUSTOM_MAX_SUB_SHAFTS = 7;
const CUSTOM_RADIAL_SEGS = 32;
const CUSTOM_MOTE_MAX = 220;

interface CustomMoteSeed {
  heightFrac: number; // 0 (target) .. 1 (source)
  radialFrac: number; // 0..1 inside radius
  angle: number;
  size: number;
  speed: number;
  phaseX: number;
  phaseY: number;
  phaseZ: number;
  freqX: number;
  freqY: number;
  freqZ: number;
}

interface CustomSubOffset {
  offX: number;
  offZ: number;
  rScale: number;
  opacityScale: number;
  phase: number;
}

const CUSTOM_SUB_OFFSETS: CustomSubOffset[] = [
  { offX: 0, offZ: 0, rScale: 1.0, opacityScale: 1.0, phase: 0.2 },
  { offX: -0.68, offZ: -0.45, rScale: 0.62, opacityScale: 0.65, phase: 1.55 },
  { offX: 0.72, offZ: -0.35, rScale: 0.66, opacityScale: 0.68, phase: 2.9 },
  { offX: -0.42, offZ: 0.68, rScale: 0.56, opacityScale: 0.55, phase: 4.15 },
  { offX: 0.54, offZ: 0.62, rScale: 0.58, opacityScale: 0.58, phase: 5.3 },
  { offX: -1.05, offZ: 0.14, rScale: 0.5, opacityScale: 0.44, phase: 2.1 },
  { offX: 1.02, offZ: -0.78, rScale: 0.52, opacityScale: 0.46, phase: 0.85 },
];

interface ShellDef {
  radiusFrac: number;
  crispWeight: number;
  softWeight: number;
}

const PRIMARY_SHELL_DEFS: ShellDef[] = [
  { radiusFrac: 1.0, crispWeight: 0.34, softWeight: 0.04 },
  { radiusFrac: 0.84, crispWeight: 0.24, softWeight: 0.09 },
  { radiusFrac: 0.68, crispWeight: 0.16, softWeight: 0.15 },
  { radiusFrac: 0.52, crispWeight: 0.11, softWeight: 0.21 },
  { radiusFrac: 0.36, crispWeight: 0.08, softWeight: 0.25 },
  { radiusFrac: 0.22, crispWeight: 0.07, softWeight: 0.26 },
];

const SECONDARY_SHELL_DEFS: ShellDef[] = [
  { radiusFrac: 1.0, crispWeight: 0.48, softWeight: 0.1 },
  { radiusFrac: 0.7, crispWeight: 0.3, softWeight: 0.36 },
  { radiusFrac: 0.4, crispWeight: 0.22, softWeight: 0.54 },
];

interface CustomShaftShell {
  mesh: THREE.Mesh;
  geo: THREE.CylinderGeometry;
  mat: MeshBasicNodeMaterial;
  radiusFrac: number;
}

interface CustomSubShaft {
  group: THREE.Group;
  shells: CustomShaftShell[];
}

type ShaftFloatUniform = ReturnType<typeof makeShaftFloatUniform>;
type ShaftColorUniform = ReturnType<typeof makeShaftColorUniform>;
type ShaftVec3Uniform = ReturnType<typeof makeShaftVec3Uniform>;
const makeShaftFloatUniform = (v: number) => uniform(v);
const makeShaftColorUniform = (c: THREE.Color) => uniform(c);
const makeShaftVec3Uniform = (v: THREE.Vector3) => uniform(v);

export type ShaftHandlePart = 'whole' | 'target' | 'source';

export interface ShaftEditorOverlayOptions {
  showHandles: boolean;
  selectedShaftId: string | null;
  activeHandleMode: ShaftHandlePart;
}

/**
 * Resolves the world-space bottom (landing/target) and top (origin/source) endpoints of a StoryLightShaft.
 * Used by both the volumetric beam renderer and the interactive 3D gizmo/handle system.
 */
export function resolveStoryLightShaftEndpoints(
  def: StoryLightShaft,
  itemGroups: ReadonlyMap<string, { group: THREE.Group }>,
  sunDirToLight: THREE.Vector3,
  outStart: THREE.Vector3,
  outEnd: THREE.Vector3
): void {
  if (def.sourceMode === 'customLine') {
    outStart.set(def.targetPos[0], def.targetPos[1], def.targetPos[2]);
    outEnd.set(def.sourcePos[0], def.sourcePos[1], def.sourcePos[2]);
    _cDir.subVectors(outEnd, outStart);
    if (_cDir.lengthSq() < 0.05) {
      _cDir.set(0, Math.max(1, def.length || 6), 0);
      outEnd.copy(outStart).add(_cDir);
    }
    return;
  }

  const anchorEntry = def.anchorItemId ? itemGroups.get(def.anchorItemId) : undefined;
  if (anchorEntry) {
    const off = def.anchorOffset;
    outStart.set(
      anchorEntry.group.position.x + (off ? off[0] : 0),
      anchorEntry.group.position.y + (off ? off[1] : 0),
      anchorEntry.group.position.z + (off ? off[2] : 0)
    );
  } else {
    outStart.set(def.targetPos[0], def.targetPos[1], def.targetPos[2]);
  }
  _cDir.copy(sunDirToLight);
  if (_cDir.lengthSq() < 0.01) _cDir.set(0.4, 0.85, 0.35);
  _cDir.normalize();
  const len = Math.max(1.5, def.length || 12);
  outEnd.copy(outStart).addScaledVector(_cDir, len);
}

interface CustomShaftInstance {
  group: THREE.Group;
  beamAnchor: THREE.Group;
  subShafts: CustomSubShaft[];
  lastTopR: number;
  lastBotR: number;
  lastLen: number;
  lastRand: number;
  motesMesh: THREE.InstancedMesh;
  moteGeo: THREE.PlaneGeometry;
  moteMat: MeshBasicNodeMaterial;
  moteSeeds: CustomMoteSeed[];
  uTime: ShaftFloatUniform;
  uColor: ShaftColorUniform;
  uIntensity: ShaftFloatUniform;
  uFalloff: ShaftFloatUniform;
  uEdgeSoftness: ShaftFloatUniform;
  uDappleAmount: ShaftFloatUniform;
  uDappleScale: ShaftFloatUniform;
  uRandomness: ShaftFloatUniform;
  uLightDir: ShaftVec3Uniform;
  uMoteColor: ShaftColorUniform;
  uMoteOpacity: ShaftFloatUniform;
  // Editor-only viewport selection & manipulation handles (lives under handlesGroup)
  handleRoot: THREE.Group;
  targetHandle: THREE.Group;
  sourceHandle: THREE.Group;
  midHandle: THREE.Mesh;
  axisLine: THREE.Line;
  axisLineGeo: THREE.BufferGeometry;
  targetMat: THREE.MeshBasicMaterial;
  sourceMat: THREE.MeshBasicMaterial;
  midMat: THREE.MeshBasicMaterial;
  lineMat: THREE.LineBasicMaterial;
  lastStart: THREE.Vector3;
  lastEnd: THREE.Vector3;
  lastMid: THREE.Vector3;
  lastDir: THREE.Vector3;
  hasValidEndpoints: boolean;
}

function updateCylinderRadiiInPlace(
  geo: THREE.CylinderGeometry,
  topRadius: number,
  bottomRadius: number
): void {
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nrm = geo.getAttribute('normal') as THREE.BufferAttribute;
  const segs = CUSTOM_RADIAL_SEGS;
  // CylinderGeometry(openEnded=true, heightSegments=1) puts top ring [0..segs], bottom ring [segs+1..2*segs+1]
  const slope = bottomRadius - topRadius;
  const normLen = Math.hypot(1, slope);
  const ny = slope / normLen;
  const nr = 1 / normLen;
  for (let i = 0; i <= segs; i++) {
    const theta = (i / segs) * Math.PI * 2;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    // Top ring (y = +0.5)
    pos.setXYZ(i, sinT * topRadius, 0.5, cosT * topRadius);
    nrm.setXYZ(i, sinT * nr, ny, cosT * nr);
    // Bottom ring (y = -0.5)
    const bIdx = segs + 1 + i;
    pos.setXYZ(bIdx, sinT * bottomRadius, -0.5, cosT * bottomRadius);
    nrm.setXYZ(bIdx, sinT * nr, ny, cosT * nr);
  }
  pos.needsUpdate = true;
  nrm.needsUpdate = true;
  geo.computeBoundingSphere();
}

const _cStart = new THREE.Vector3();
const _cEnd = new THREE.Vector3();
const _cDir = new THREE.Vector3();
const _cMid = new THREE.Vector3();
const _cQuat = new THREE.Quaternion();
const _cRight = new THREE.Vector3();
const _cFwd = new THREE.Vector3();
const _cMoteLocal = new THREE.Vector3();
const _cMoteWorld = new THREE.Vector3();
const _cMoteScale = new THREE.Vector3();
const _cMoteMatrix = new THREE.Matrix4();
const _cMoteTint = new THREE.Color('#FFFBF0');
const _cShaftTint = new THREE.Color();
const _cSelectedGold = new THREE.Color('#F3C454');
const _cTargetEmerald = new THREE.Color('#6EE7B7');
const _cFallbackX = new THREE.Vector3(1, 0, 0);
const _cFallbackZ = new THREE.Vector3(0, 0, 1);

/**
 * Renders any number of custom user-shaped volumetric light shafts (sun-linked OR drawn 3D line),
 * plus editor-only clickable viewport handles and an interactive preview line/rings while drawing.
 */
export class StoryCustomShaftRig {
  public readonly group = new THREE.Group();
  public readonly handlesGroup = new THREE.Group();
  private readonly shafts = new Map<string, CustomShaftInstance>();
  private readonly pickTargetsScratch: THREE.Object3D[] = [];

  // Shared handle geometries (disposed once in dispose())
  private readonly handleTargetRingGeo: THREE.RingGeometry;
  private readonly handleTargetCoreGeo: THREE.SphereGeometry;
  private readonly handleSourceOrbGeo: THREE.SphereGeometry;
  private readonly handleSourceRingGeo: THREE.RingGeometry;
  private readonly handleMidDiamondGeo: THREE.OctahedronGeometry;

  // Interactive 2-click drawing preview visuals
  public readonly previewGroup = new THREE.Group();
  private readonly previewLineGeo: THREE.BufferGeometry;
  private readonly previewLine: THREE.Line;
  private readonly previewTargetRing: THREE.Mesh;
  private readonly previewSourceRing: THREE.Mesh;
  private readonly previewDisposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.group.name = 'StoryCustomShaftRig';
    this.handlesGroup.name = 'StoryLightShaftHandles';
    this.previewGroup.name = 'StoryShaftDrawPreview';
    this.previewGroup.visible = false;

    this.handleTargetRingGeo = new THREE.RingGeometry(0.19, 0.27, 28);
    this.handleTargetRingGeo.rotateX(-Math.PI / 2);
    this.handleTargetCoreGeo = new THREE.SphereGeometry(0.11, 14, 10);
    this.handleSourceOrbGeo = new THREE.SphereGeometry(0.16, 16, 12);
    this.handleSourceRingGeo = new THREE.RingGeometry(0.24, 0.31, 28);
    this.handleSourceRingGeo.rotateX(-Math.PI / 2);
    this.handleMidDiamondGeo = new THREE.OctahedronGeometry(0.13, 0);

    const linePositions = new Float32Array(6);
    this.previewLineGeo = new THREE.BufferGeometry();
    this.previewLineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: '#F3C454',
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.previewLine = new THREE.Line(this.previewLineGeo, lineMat);
    this.previewLine.renderOrder = 1002;
    this.previewLine.frustumCulled = false;
    this.previewGroup.add(this.previewLine);

    const ringGeo = new THREE.RingGeometry(0.14, 0.24, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const targetMat = new THREE.MeshBasicMaterial({
      color: '#6EE7B7',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthTest: false,
    });
    const sourceMat = new THREE.MeshBasicMaterial({
      color: '#F3C454',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthTest: false,
    });
    this.previewTargetRing = new THREE.Mesh(ringGeo, targetMat);
    this.previewTargetRing.renderOrder = 1003;
    this.previewSourceRing = new THREE.Mesh(ringGeo, sourceMat);
    this.previewSourceRing.renderOrder = 1003;
    this.previewGroup.add(this.previewTargetRing, this.previewSourceRing);

    this.previewDisposables.push(
      this.previewLineGeo,
      lineMat,
      ringGeo,
      targetMat,
      sourceMat,
      this.handleTargetRingGeo,
      this.handleTargetCoreGeo,
      this.handleSourceOrbGeo,
      this.handleSourceRingGeo,
      this.handleMidDiamondGeo
    );
    this.group.add(this.handlesGroup);
    this.group.add(this.previewGroup);
  }

  private buildShaftInstance(id: string): CustomShaftInstance {
    const group = new THREE.Group();
    group.name = `CustomLightShaft_${id}`;
    const beamAnchor = new THREE.Group();
    group.add(beamAnchor);

    const uTime = uniform(0);
    const uColor = uniform(new THREE.Color('#FFE6A8'));
    const uIntensity = uniform(0.95);
    const uFalloff = uniform(1.0);
    const uEdgeSoftness = uniform(1.85);
    const uDappleAmount = uniform(0.55);
    const uDappleScale = uniform(4.5);
    const uRandomness = uniform(0.45);
    const uLightDir = uniform(new THREE.Vector3(0.4, 0.8, 0.4).normalize());
    const uMoteColor = uniform(new THREE.Color('#FFF4D4'));
    const uMoteOpacity = uniform(0.75);

    const subShafts: CustomSubShaft[] = [];

    for (let i = 0; i < CUSTOM_MAX_SUB_SHAFTS; i++) {
      const sub = CUSTOM_SUB_OFFSETS[i];
      const subGroup = new THREE.Group();
      subGroup.visible = i === 0;
      const shellDefs = i === 0 ? PRIMARY_SHELL_DEFS : SECONDARY_SHELL_DEFS;
      const shells: CustomShaftShell[] = [];

      for (let sIdx = 0; sIdx < shellDefs.length; sIdx++) {
        const sDef = shellDefs[sIdx];
        const geo = new THREE.CylinderGeometry(
          0.45 * sDef.radiusFrac,
          1.85 * sDef.radiusFrac,
          1,
          CUSTOM_RADIAL_SEGS,
          1,
          true
        );
        const mat = new MeshBasicNodeMaterial();
        mat.transparent = true;
        mat.depthWrite = false;
        mat.depthTest = true;
        mat.side = THREE.DoubleSide;
        mat.blending = THREE.AdditiveBlending;

        const uvCoord = uv();
        const viewDir = normalize(positionView.negate());
        const nV = normalize(normalView);

        // Normalized Edge Softness slider (0 = crisp theatrical beam, 1 = ultra-soft mist)
        const softNorm = clamp(uEdgeSoftness.sub(0.6).div(3.4), 0.0, 1.0);

        // True silhouette zero-derivative feather so the physical outer edge melts to 0 before the rim
        const ndotv = clamp(abs(dot(nV, viewDir)), 0.0, 1.0);
        const rimShoulder = smoothstep(float(0.0), mix(float(0.05), float(0.5), softNorm), ndotv);
        const edgeSoft = rimShoulder.mul(pow(ndotv, mix(float(0.55), float(3.4), softNorm)));

        // Concentric Gaussian weight shift: high softness dims outer shells into a faint veil
        // and gathers luminous volume inside so grass/terrain intersections lose harsh borders
        const shellWeight = mix(float(sDef.crispWeight), float(sDef.softWeight), softNorm);

        // Longitudinal falloff: uv.y = 1 at source (top), 0 at target (bottom)
        // Both ends feather progressively wider as Edge Softness increases
        const endFeather = mix(float(0.12), float(0.38), softNorm);
        const topSoft = smoothstep(1.0, float(1.0).sub(endFeather), uvCoord.y);
        const botSoft = smoothstep(0.0, endFeather, uvCoord.y);
        const beamDecay = pow(clamp(uvCoord.y.mul(0.92).add(0.08), 0.0, 1.0), uFalloff.mul(0.75));
        const verticalGrad = topSoft
          .mul(botSoft)
          .mul(mix(float(1.0), beamDecay, clamp(uFalloff.mul(0.55), 0.0, 1.0)));

        // Seamless integer-harmonic dappled streaks (eliminates any uv.x = 0/1 vertical seam)
        const streakAngle = uvCoord.x.mul(Math.PI * 2.0);
        const s1 = sin(
          streakAngle.mul(uDappleScale).add(sub.phase + sIdx * 0.41).add(uTime.mul(0.14).mul(uRandomness.add(0.25)))
        )
          .mul(0.5)
          .add(0.5);
        const s2 = cos(
          streakAngle
            .mul(uDappleScale.mul(2.0))
            .sub(uvCoord.y.mul(2.8))
            .add(sub.phase * 1.7 + sIdx * 0.67)
            .sub(uTime.mul(0.1).mul(uRandomness.add(0.2)))
        )
          .mul(0.5)
          .add(0.5);
        const dappleRaw = pow(clamp(s1.mul(0.62).add(s2.mul(0.38)), 0.0, 1.0), 1.35);
        const dappleMask = mix(float(1.0), float(0.18).add(dappleRaw.mul(1.12)), clamp(uDappleAmount, 0.0, 1.0));

        // Organic drifting volumetric wisps driven by Randomness (also softens outer mist contour)
        const wispA = sin(
          positionWorld.y.mul(1.1).sub(uTime.mul(0.42)).add(positionWorld.x.mul(0.75)).add(sub.phase + sIdx * 0.5)
        )
          .mul(0.5)
          .add(0.5);
        const wispB = cos(
          positionWorld.z.mul(0.95).add(uTime.mul(0.28)).sub(positionWorld.y.mul(0.65)).add(sub.phase * 2.1 + sIdx * 0.8)
        )
          .mul(0.5)
          .add(0.5);
        const wispAmt = clamp(uRandomness.add(softNorm.mul(0.25)), 0.0, 1.0);
        const turbMask = mix(float(1.0), float(0.42).add(wispA.mul(wispB).mul(1.12)), wispAmt);

        // Forward Mie scatter boost when camera looks across/towards light source
        const camToFrag = normalize(positionWorld.sub(cameraPosition).add(vec3(0.0001)));
        const cosTheta = dot(camToFrag, uLightDir);
        const miePhase = float(0.72).add(pow(max(0.0, cosTheta.mul(0.5).add(0.5)), 2.8).mul(0.52));

        // Smooth fade right in front of lens so camera inside beam doesn't clip harshly
        const camDist = length(positionWorld.sub(cameraPosition));
        const nearFade = smoothstep(0.55, 2.25, camDist);

        // Soft volumetric lift compensated for concentric shell integration
        const alpha = clamp(
          edgeSoft
            .mul(shellWeight)
            .mul(verticalGrad)
            .mul(dappleMask)
            .mul(turbMask)
            .mul(miePhase)
            .mul(nearFade)
            .mul(uIntensity)
            .mul(sub.opacityScale * 0.34),
          0.0,
          0.42
        );

        mat.colorNode = uColor.mul(float(0.92).add(wispA.mul(uRandomness).mul(0.22)));
        mat.opacityNode = alpha;

        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 14;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        subGroup.add(mesh);
        shells.push({ mesh, geo, mat, radiusFrac: sDef.radiusFrac });
      }

      beamAnchor.add(subGroup);
      subShafts.push({ group: subGroup, shells });
    }

    // Fine-to-thick optical dust motes (billboarded circular pinpoint/bokeh discs)
    // Slight padding around the quad keeps the radial fade strictly zero well before the border.
    const moteGeo = new THREE.PlaneGeometry(1.18, 1.18);
    const moteMat = new MeshBasicNodeMaterial();
    moteMat.transparent = true;
    moteMat.depthWrite = false;
    moteMat.depthTest = true;
    moteMat.side = THREE.DoubleSide;
    moteMat.blending = THREE.AdditiveBlending;

    const mUv = uv();
    const mCentered = mUv.sub(vec2(0.5, 0.5)).mul(2.0);
    const r2 = dot(mCentered, mCentered);
    // Strict circular zero-cutoff inside the quad perimeter prevents soft/pixelated square boxes.
    const mEdgeMask = smoothstep(0.76, 0.16, r2);
    const crispCore = exp(r2.mul(-18.0)).mul(mEdgeMask);
    const softHalo = exp(r2.mul(-6.2)).mul(mEdgeMask).mul(0.55);
    const twinkle = sin(uTime.mul(2.4).add(positionWorld.x.mul(5.7)).add(positionWorld.y.mul(4.3)).add(positionWorld.z.mul(5.1)))
      .mul(0.38)
      .add(0.62);
    const mCamDist = length(positionWorld.sub(cameraPosition));
    const mNearFade = smoothstep(0.95, 1.85, mCamDist);
    const mFarFade = float(1.0).sub(smoothstep(14.0, 32.0, mCamDist));
    moteMat.colorNode = mix(uMoteColor, vec3(1.0, 0.99, 0.96), crispCore).mul(mEdgeMask).mul(mNearFade);
    moteMat.opacityNode = clamp(
      crispCore.add(softHalo).mul(twinkle).mul(mNearFade).mul(mFarFade).mul(uMoteOpacity).mul(0.85),
      0.0,
      0.95
    );

    const motesMesh = new THREE.InstancedMesh(moteGeo, moteMat, CUSTOM_MOTE_MAX);
    motesMesh.frustumCulled = false;
    motesMesh.renderOrder = 15;
    motesMesh.castShadow = false;
    motesMesh.receiveShadow = false;
    group.add(motesMesh);

    const seedBase = id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 13, 17);
    const moteSeeds: CustomMoteSeed[] = [];
    for (let i = 0; i < CUSTOM_MOTE_MAX; i++) {
      const k = seedBase + i * 37;
      moteSeeds.push({
        heightFrac: 0.04 + hash01(k + 1) * 0.92,
        radialFrac: Math.sqrt(hash01(k + 3)) * 0.96,
        angle: hash01(k + 5) * Math.PI * 2,
        // Much finer baseline so dustSize ~0.2-0.5 reads as crisp delicate floating specks!
        size: 0.0065 + Math.pow(hash01(k + 7), 1.65) * 0.022,
        speed: 0.35 + hash01(k + 11) * 0.95,
        phaseX: hash01(k + 13) * Math.PI * 2,
        phaseY: hash01(k + 17) * Math.PI * 2,
        phaseZ: hash01(k + 19) * Math.PI * 2,
        freqX: 0.45 + hash01(k + 23) * 0.95,
        freqY: 0.3 + hash01(k + 29) * 0.85,
        freqZ: 0.4 + hash01(k + 31) * 0.9,
      });
    }

    // Editor-only viewport selection & manipulation handles
    const handleRoot = new THREE.Group();
    handleRoot.name = `LightShaftHandle_${id}`;
    handleRoot.userData.storyLightShaftId = id;

    const targetMat = new THREE.MeshBasicMaterial({
      color: '#6EE7B7',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sourceMat = new THREE.MeshBasicMaterial({
      color: '#FFE6A8',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const midMat = new THREE.MeshBasicMaterial({
      color: '#F3C454',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const lineMat = new THREE.LineBasicMaterial({
      color: '#F3C454',
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    });

    const targetHandle = new THREE.Group();
    targetHandle.userData.storyLightShaftId = id;
    targetHandle.userData.shaftHandlePart = 'target' as ShaftHandlePart;
    const targetRing = new THREE.Mesh(this.handleTargetRingGeo, targetMat);
    targetRing.userData.storyLightShaftId = id;
    targetRing.userData.shaftHandlePart = 'target' as ShaftHandlePart;
    targetRing.renderOrder = 995;
    const targetCore = new THREE.Mesh(this.handleTargetCoreGeo, targetMat);
    targetCore.position.y = 0.05;
    targetCore.userData.storyLightShaftId = id;
    targetCore.userData.shaftHandlePart = 'target' as ShaftHandlePart;
    targetCore.renderOrder = 996;
    targetHandle.add(targetRing, targetCore);

    const sourceHandle = new THREE.Group();
    sourceHandle.userData.storyLightShaftId = id;
    sourceHandle.userData.shaftHandlePart = 'source' as ShaftHandlePart;
    const sourceOrb = new THREE.Mesh(this.handleSourceOrbGeo, sourceMat);
    sourceOrb.userData.storyLightShaftId = id;
    sourceOrb.userData.shaftHandlePart = 'source' as ShaftHandlePart;
    sourceOrb.renderOrder = 996;
    const sourceRing = new THREE.Mesh(this.handleSourceRingGeo, sourceMat);
    sourceRing.userData.storyLightShaftId = id;
    sourceRing.userData.shaftHandlePart = 'source' as ShaftHandlePart;
    sourceRing.renderOrder = 995;
    sourceHandle.add(sourceOrb, sourceRing);

    const midHandle = new THREE.Mesh(this.handleMidDiamondGeo, midMat);
    midHandle.userData.storyLightShaftId = id;
    midHandle.userData.shaftHandlePart = 'whole' as ShaftHandlePart;
    midHandle.renderOrder = 996;

    const axisLineGeo = new THREE.BufferGeometry();
    axisLineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const axisLine = new THREE.Line(axisLineGeo, lineMat);
    axisLine.frustumCulled = false;
    axisLine.renderOrder = 994;

    handleRoot.add(axisLine, targetHandle, sourceHandle, midHandle);
    this.handlesGroup.add(handleRoot);

    const inst: CustomShaftInstance = {
      group,
      beamAnchor,
      subShafts,
      lastTopR: 0.45,
      lastBotR: 1.85,
      lastLen: -1,
      lastRand: -1,
      motesMesh,
      moteGeo,
      moteMat,
      moteSeeds,
      uTime,
      uColor,
      uIntensity,
      uFalloff,
      uEdgeSoftness,
      uDappleAmount,
      uDappleScale,
      uRandomness,
      uLightDir,
      uMoteColor,
      uMoteOpacity,
      handleRoot,
      targetHandle,
      sourceHandle,
      midHandle,
      axisLine,
      axisLineGeo,
      targetMat,
      sourceMat,
      midMat,
      lineMat,
      lastStart: new THREE.Vector3(),
      lastEnd: new THREE.Vector3(),
      lastMid: new THREE.Vector3(),
      lastDir: new THREE.Vector3(0, 1, 0),
      hasValidEndpoints: false,
    };
    this.group.add(group);
    return inst;
  }

  public getPickTargets(): THREE.Object3D[] {
    this.pickTargetsScratch.length = 0;
    if (!this.handlesGroup.visible) return this.pickTargetsScratch;
    for (const inst of this.shafts.values()) {
      if (!inst.handleRoot.visible) continue;
      if (inst.targetHandle.visible) this.pickTargetsScratch.push(inst.targetHandle);
      if (inst.sourceHandle.visible) this.pickTargetsScratch.push(inst.sourceHandle);
      if (inst.midHandle.visible) this.pickTargetsScratch.push(inst.midHandle);
    }
    return this.pickTargetsScratch;
  }

  public getShaftEndpoints(
    id: string
  ): { start: THREE.Vector3; end: THREE.Vector3; mid: THREE.Vector3; dir: THREE.Vector3 } | null {
    const inst = this.shafts.get(id);
    if (!inst || !inst.hasValidEndpoints) return null;
    return {
      start: inst.lastStart,
      end: inst.lastEnd,
      mid: inst.lastMid,
      dir: inst.lastDir,
    };
  }

  public updateDrawPreview(preview: ShaftDrawPreviewState | null): void {
    if (!preview || !preview.active) {
      this.previewGroup.visible = false;
      return;
    }
    this.previewGroup.visible = true;
    const target = preview.targetPos ?? preview.hoverPos;
    const source = preview.step === 'source' ? preview.hoverPos : undefined;

    if (target) {
      this.previewTargetRing.visible = true;
      this.previewTargetRing.position.set(target[0], target[1] + 0.03, target[2]);
    } else {
      this.previewTargetRing.visible = false;
    }

    if (target && source) {
      this.previewSourceRing.visible = true;
      this.previewSourceRing.position.set(source[0], source[1], source[2]);
      const posAttr = this.previewLineGeo.getAttribute('position') as THREE.BufferAttribute;
      posAttr.setXYZ(0, target[0], target[1], target[2]);
      posAttr.setXYZ(1, source[0], source[1], source[2]);
      posAttr.needsUpdate = true;
      this.previewLine.visible = true;
    } else {
      this.previewSourceRing.visible = false;
      this.previewLine.visible = false;
    }
  }

  public update(
    shaftDefs: readonly StoryLightShaft[] | undefined,
    itemGroups: ReadonlyMap<string, { group: THREE.Group }>,
    camera: THREE.Camera,
    sunDirToLight: THREE.Vector3,
    elapsedSec: number,
    overlay?: ShaftEditorOverlayOptions
  ): void {
    const defs = shaftDefs ?? [];
    const activeIds = new Set<string>();
    for (const d of defs) activeIds.add(d.id);

    // Dispose removed shafts
    for (const [id, inst] of this.shafts) {
      if (!activeIds.has(id)) {
        this.disposeInstance(inst);
        this.shafts.delete(id);
      }
    }

    const showHandles = Boolean(overlay?.showHandles);
    const selectedShaftId = overlay?.selectedShaftId ?? null;
    const activeHandleMode = overlay?.activeHandleMode ?? 'whole';
    this.handlesGroup.visible = showHandles;

    const camQuat = camera.quaternion;
    camera.getWorldPosition(_camWorldPos);

    for (const def of defs) {
      let inst = this.shafts.get(def.id);
      const isSelected = selectedShaftId === def.id;
      const isVolVisible = Boolean(def.enabled && def.intensity > 0.005);

      if (!inst && (isVolVisible || isSelected || showHandles)) {
        inst = this.buildShaftInstance(def.id);
        this.shafts.set(def.id, inst);
      }
      if (!inst) continue;

      // Always resolve live endpoints so selection handles and gizmos stay synchronized
      resolveStoryLightShaftEndpoints(def, itemGroups, sunDirToLight, _cStart, _cEnd);
      _cDir.subVectors(_cEnd, _cStart);
      const shaftLen = Math.max(0.8, _cDir.length());
      _cDir.normalize();
      _cMid.copy(_cStart).addScaledVector(_cDir, shaftLen * 0.5);
      _cQuat.setFromUnitVectors(_upAxis, _cDir);

      inst.lastStart.copy(_cStart);
      inst.lastEnd.copy(_cEnd);
      inst.lastMid.copy(_cMid);
      inst.lastDir.copy(_cDir);
      inst.hasValidEndpoints = true;

      // Contextual editor handles: reveal source/target icons only for the active selected shaft
      const handleVisible = showHandles && isSelected;
      inst.handleRoot.visible = handleVisible;
      if (handleVisible) {
        inst.targetHandle.position.set(_cStart.x, _cStart.y + 0.03, _cStart.z);
        inst.sourceHandle.position.copy(_cEnd);
        inst.sourceHandle.quaternion.copy(_cQuat);
        inst.midHandle.position.copy(_cStart).addScaledVector(_cDir, Math.min(shaftLen * 0.5, 2.2));
        inst.midHandle.visible = isSelected;

        const linePos = inst.axisLineGeo.getAttribute('position') as THREE.BufferAttribute;
        linePos.setXYZ(0, _cStart.x, _cStart.y + 0.03, _cStart.z);
        linePos.setXYZ(1, _cEnd.x, _cEnd.y, _cEnd.z);
        linePos.needsUpdate = true;
        inst.axisLine.visible = isSelected;

        _cShaftTint.set(def.color || '#FFE6A8');
        if (isSelected) {
          inst.targetMat.color.copy(
            activeHandleMode === 'target' ? _cSelectedGold : _cTargetEmerald
          );
          inst.targetMat.opacity = activeHandleMode === 'target' ? 0.96 : 0.78;
          inst.targetHandle.scale.setScalar(activeHandleMode === 'target' ? 1.24 : 1.0);

          inst.sourceMat.color.copy(
            activeHandleMode === 'source' ? _cSelectedGold : _cShaftTint
          );
          inst.sourceMat.opacity = activeHandleMode === 'source' ? 0.96 : 0.8;
          inst.sourceHandle.scale.setScalar(activeHandleMode === 'source' ? 1.24 : 1.0);

          inst.midMat.color.copy(activeHandleMode === 'whole' ? _cSelectedGold : _cShaftTint);
          inst.midMat.opacity = activeHandleMode === 'whole' ? 0.95 : 0.65;
          inst.midHandle.scale.setScalar(activeHandleMode === 'whole' ? 1.25 : 0.95);

          inst.lineMat.color.copy(_cSelectedGold);
          inst.lineMat.opacity = def.enabled ? 0.52 : 0.28;
        } else {
          // Subtle unobtrusive fixture dots when unselected — easy to click without clutter
          inst.targetMat.color.copy(_cShaftTint);
          inst.targetMat.opacity = 0.42;
          inst.targetHandle.scale.setScalar(0.85);

          inst.sourceMat.color.copy(_cShaftTint);
          inst.sourceMat.opacity = 0.52;
          inst.sourceHandle.scale.setScalar(0.85);
        }
      }

      if (!isVolVisible) {
        inst.group.visible = false;
        continue;
      }
      inst.group.visible = true;

      inst.beamAnchor.position.copy(_cMid);
      inst.beamAnchor.quaternion.copy(_cQuat);
      inst.beamAnchor.scale.set(1, shaftLen, 1);

      // Update uniforms
      inst.uTime.value = elapsedSec;
      inst.uColor.value.set(def.color || '#FFE6A8');
      inst.uIntensity.value = THREE.MathUtils.clamp(def.intensity, 0, 2.5);
      inst.uFalloff.value = THREE.MathUtils.clamp(def.falloff ?? 1.0, 0.15, 3.0);
      inst.uEdgeSoftness.value = THREE.MathUtils.clamp(def.edgeSoftness ?? 1.85, 0.35, 4.5);
      inst.uDappleAmount.value = THREE.MathUtils.clamp(def.dappleAmount ?? 0.55, 0, 1);
      // Integer-locked dapple scale ensures seamless 360° wrapping with zero vertical UV seam
      inst.uDappleScale.value = Math.max(1, Math.round(THREE.MathUtils.clamp(def.dappleScale ?? 4, 1, 14)));
      inst.uRandomness.value = THREE.MathUtils.clamp(def.randomness ?? 0.45, 0, 1);
      inst.uLightDir.value.copy(_cDir);

      const topR = Math.max(0.05, def.sourceRadius ?? 0.45);
      const botR = Math.max(0.08, def.targetRadius ?? 1.85);
      const count = THREE.MathUtils.clamp(Math.round(def.shaftCount ?? 1), 1, CUSTOM_MAX_SUB_SHAFTS);
      const rand = THREE.MathUtils.clamp(def.randomness ?? 0.45, 0, 1);

      const radiiDirty =
        Math.abs(topR - inst.lastTopR) > 0.005 ||
        Math.abs(botR - inst.lastBotR) > 0.005 ||
        Math.abs(rand - inst.lastRand) > 0.01;

      for (let i = 0; i < CUSTOM_MAX_SUB_SHAFTS; i++) {
        const subShaft = inst.subShafts[i];
        subShaft.group.visible = i < count;
        if (!subShaft.group.visible) continue;
        const sub = CUSTOM_SUB_OFFSETS[i];
        const spread = Math.max(botR, topR) * (0.42 + rand * 0.65);
        subShaft.group.position.set(sub.offX * spread, 0, sub.offZ * spread);
        if (radiiDirty || inst.lastLen < 0) {
          const rScale = i === 0 ? 1.0 : sub.rScale * (0.85 + rand * 0.3);
          for (const shell of subShaft.shells) {
            updateCylinderRadiiInPlace(
              shell.geo,
              topR * rScale * shell.radiusFrac,
              botR * rScale * shell.radiusFrac
            );
          }
        }
      }
      inst.lastTopR = topR;
      inst.lastBotR = botR;
      inst.lastLen = shaftLen;
      inst.lastRand = rand;

      // Dust motes (fine specks to lush bokeh, randomly flying inside or around the shaft)
      const dustOn = Boolean(def.dustEnabled && (def.dustDensity ?? 0) > 0.01);
      inst.motesMesh.visible = dustOn;
      if (dustOn) {
        const density = THREE.MathUtils.clamp(def.dustDensity ?? 0.85, 0.05, 2.0);
        const sizeMul = THREE.MathUtils.clamp(def.dustSize ?? 0.38, 0.12, 2.2);
        const speedMul = THREE.MathUtils.clamp(def.dustSpeed ?? 0.55, 0, 3.0);
        const driftRand = THREE.MathUtils.clamp(def.dustRandomness ?? 0.7, 0, 2.5);
        const confine = def.dustConfineToShaft !== false;

        inst.uMoteColor.value.set(def.color || '#FFE6A8').lerp(_cMoteTint, 0.45);
        inst.uMoteOpacity.value = THREE.MathUtils.clamp(0.45 + density * 0.35, 0.25, 1.0);

        const activeMotes = Math.min(
          CUSTOM_MOTE_MAX,
          Math.max(12, Math.round(CUSTOM_MOTE_MAX * Math.min(1, density / 1.4)))
        );
        inst.motesMesh.count = activeMotes;

        // Orthonormal basis perpendicular to shaft axis
        const refAxis = Math.abs(_cDir.y) > 0.92 ? _cFallbackX : _cFallbackZ;
        _cRight.crossVectors(_cDir, refAxis).normalize();
        _cFwd.crossVectors(_cRight, _cDir).normalize();

        for (let i = 0; i < activeMotes; i++) {
          const s = inst.moteSeeds[i];
          const t = elapsedSec * s.speed * speedMul;
          const h = s.heightFrac;
          const baseRadiusAtH = THREE.MathUtils.lerp(botR, topR, h);
          const spanScale = confine ? (count > 1 ? 1.45 : 0.98) : 2.8;
          const rad = baseRadiusAtH * s.radialFrac * spanScale;

          const wobbleX = Math.sin(t * s.freqX + s.phaseX) * 0.16 * driftRand * Math.max(0.4, baseRadiusAtH);
          const wobbleZ = Math.cos(t * s.freqZ + s.phaseZ) * 0.16 * driftRand * Math.max(0.4, baseRadiusAtH);
          const wobbleY = Math.sin(t * s.freqY + s.phaseY) * 0.22 * driftRand;

          const lx = Math.cos(s.angle + t * 0.08 * driftRand) * rad + wobbleX;
          const lz = Math.sin(s.angle + t * 0.08 * driftRand) * rad + wobbleZ;
          const ly = h * shaftLen + wobbleY;

          _cMoteLocal.set(lx, ly, lz);
          _cMoteWorld
            .copy(_cStart)
            .addScaledVector(_cDir, THREE.MathUtils.clamp(_cMoteLocal.y, 0.05, shaftLen - 0.05))
            .addScaledVector(_cRight, _cMoteLocal.x)
            .addScaledVector(_cFwd, _cMoteLocal.z);

          const twinkleScale = s.size * sizeMul * (0.8 + 0.3 * Math.sin(t * 1.9 + s.phaseX));
          const distToCam = _cMoteWorld.distanceTo(_camWorldPos);
          const fadeInner = Math.max(0.95, twinkleScale * 26);
          const fadeOuter = fadeInner + 0.95;
          if (distToCam <= fadeInner) {
            _cMoteScale.set(0.0001, 0.0001, 0.0001);
          } else {
            const nearFrac = THREE.MathUtils.clamp((distToCam - fadeInner) / (fadeOuter - fadeInner), 0, 1);
            const nearSmooth = nearFrac * nearFrac * (3 - 2 * nearFrac);
            const maxWorldSize = distToCam * 0.018;
            const finalSize = Math.min(twinkleScale, maxWorldSize) * nearSmooth;
            _cMoteScale.set(finalSize, finalSize, finalSize);
          }
          _cMoteMatrix.compose(_cMoteWorld, camQuat, _cMoteScale);
          inst.motesMesh.setMatrixAt(i, _cMoteMatrix);
        }
        inst.motesMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  private disposeInstance(inst: CustomShaftInstance): void {
    this.group.remove(inst.group);
    this.handlesGroup.remove(inst.handleRoot);
    for (const subShaft of inst.subShafts) {
      for (const shell of subShaft.shells) {
        shell.geo.dispose();
        shell.mat.dispose();
      }
    }
    inst.moteGeo.dispose();
    inst.moteMat.dispose();
    inst.axisLineGeo.dispose();
    inst.targetMat.dispose();
    inst.sourceMat.dispose();
    inst.midMat.dispose();
    inst.lineMat.dispose();
  }

  public dispose(): void {
    for (const inst of this.shafts.values()) {
      this.disposeInstance(inst);
    }
    this.shafts.clear();
    for (const d of this.previewDisposables) d.dispose();
  }
}
