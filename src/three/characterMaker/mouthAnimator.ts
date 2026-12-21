import * as THREE from 'three';
import type { SpeechVisemeFrame } from '../../utils/audio/gibberishSpeech';
import type { JawHingeAxis, MeshJawRigSettings, RigBoneRole } from '../../types/motion';
import {
  attachTeethSpeechMorphTargets,
  attachTongueSpeechMorphTargets,
} from './mouthInternalsBuilder';
import {
  MOUTH_MORPH_TARGET_NAMES,
  type MouthMorphMetrics,
  type MouthMorphTargetName,
} from './mouthRecessGeometry';

export interface ExternalMouthMorphChannels {
  open: number[];
  openExtreme: number[];
  close: number[];
  round: number[];
  pucker: number[];
  wide: number[];
  smile: number[];
  snarlUp: number[];
  snarlDown: number[];
  lowerDrop: number[];
  dental: number[];
  rollUpperIn: number[];
  rollUpperOut: number[];
  rollLowerIn: number[];
  rollLowerOut: number[];
  shrugUpper: number[];
  shrugLower: number[];
  cheekPuff: number[];
  tongueOut: number[];
  tongueIn: number[];
  tongueUp: number[];
  tongueDown: number[];
  tongueTipUp: number[];
  tongueTipDown: number[];
  tongueWide: number[];
  tongueNarrow: number[];
  teethUpU: number[];
  teethDownU: number[];
  teethFwdU: number[];
  teethBackU: number[];
  teethUpD: number[];
  teethDownD: number[];
  teethFwdD: number[];
  teethBackD: number[];
}

interface MorphBinding {
  mesh: THREE.Mesh;
  indices: Record<MouthMorphTargetName, number>;
  mouthLowerCurveIdx: number;
  hasNative: boolean;
  /** External GLB blendshape channel indices (CC4/CC5 ExpressionSet 6, ARKit 52, VRM, Visemes). */
  ext: ExternalMouthMorphChannels;
}

interface ExternalBoneRigPart {
  bone: THREE.Object3D;
  restQuat: THREE.Quaternion;
  restPos: THREE.Vector3;
  restScale: THREE.Vector3;
  /** Character-space +X axis expressed in bone.parent local coordinates (positive angle opens jaw / drops tip). */
  openAxisParent: THREE.Vector3;
  /** Bone-local rest X/Y/Z axes expressed in bone.parent local coordinates for explicit jawHingeAxis overrides. */
  localXAxisParent: THREE.Vector3;
  localYAxisParent: THREE.Vector3;
  localZAxisParent: THREE.Vector3;
  /** Character-space +Z axis expressed in bone.parent local coordinates (unit vector). */
  forwardAxisParent: THREE.Vector3;
  /** Character-space +Y (up) axis expressed in bone local coordinates (unit vector) for vertical height scaling. */
  upAxisBoneLocal: THREE.Vector3;
  /** Character-space +X (right/left width) axis expressed in bone local coordinates (unit vector) for horizontal width scaling. */
  rightAxisBoneLocal: THREE.Vector3;
  /** Scale-compensated character-space +Y (up) displacement vector in bone.parent local units for slider=1.0. */
  upTravelParent: THREE.Vector3;
  /** Scale-compensated character-space +Z (forward) displacement vector in bone.parent local units for slider=1.0. */
  forwardTravelParent: THREE.Vector3;
}

export const DEFAULT_MESH_JAW_RIG: Required<MeshJawRigSettings> = {
  mode: 'auto',
  pivotY: 0.34,
  pivotZ: 0.44,
  splitY: 0.42,
};

interface SynthMeshJawBinding {
  mesh: THREE.Mesh;
  openIdx: number;
  wideIdx: number;
  roundIdx: number;
  smileIdx: number;
}

function isSynthMorphName(name: string): boolean {
  return name.startsWith('_synth') || name.startsWith('proc_');
}

export interface VoiceRigInspectionReport {
  mode:
    | 'characterMaker'
    | 'proceduralFaceRig'
    | 'blendshapes'
    | 'jawBone'
    | 'meshJaw'
    | 'hybrid'
    | 'fallbackFlat'
    | 'none';
  isCCBaseHybrid: boolean;
  proceduralFaceRigActive: boolean;
  meshCount: number;
  meshesWithMorphs: { name: string; morphCount: number; sampleNames: string[] }[];
  totalMorphTargets: number;
  matchedMouthChannels: Record<string, string[]>;
  matchedFaceChannels: Record<string, string[]>;
  jawBoneName: string | null;
  jawBoneVertexCount: number;
  eyeBoneVertexCounts: Record<string, number>;
  boneVertexCounts: Record<string, number>;
  meshJawActive: boolean;
  meshJawVertexCount: number;
  tongueBoneNames: string[];
  teethBoneNames: string[];
  eyeBoneNames: string[];
  eyelidBoneNames: string[];
  browBoneNames: string[];
  headBoneName: string | null;
  allMorphNames: string[];
  allBoneNames: string[];
  materials: {
    name: string;
    meshName: string;
    transparent: boolean;
    roughness: number;
    metalness: number;
  }[];
}

export interface MouthAnimTargets {
  morphBindings: MorphBinding[];
  synthMeshJawBindings: SynthMeshJawBinding[];
  hasNativeMouth: boolean;
  hasExternalJawOpenMorph: boolean;
  /** True for Reallusion CC4/CC5 rigs where Jaw_Open / V_Open require CC_Base_JawRoot bone rotation alongside morphs. */
  isCCBaseHybrid: boolean;
  lowerTeeth: THREE.Object3D | null;
  lowerTeethRestPos: THREE.Vector3;
  lowerTeethRestRotX: number;
  lowerTeethRestScale: THREE.Vector3;
  upperTeeth: THREE.Object3D | null;
  upperTeethRestPos: THREE.Vector3;
  upperTeethRestRotX: number;
  upperTeethRestScale: THREE.Vector3;
  tongue: THREE.Object3D | null;
  tongueRestPos: THREE.Vector3;
  tongueRestRotX: number;
  metrics: MouthMorphMetrics;
  fallbackFlatMouth: THREE.Object3D | null;
  fallbackFlatMouthRestScale: THREE.Vector3;
  fallbackFlatMouthRestPosY: number;
  fallbackJawBone: THREE.Object3D | null;
  fallbackJawRestRotX: number;
  jawRig: ExternalBoneRigPart | null;
  upperTeethBoneRig: ExternalBoneRigPart | null;
  lowerTeethBoneRig: ExternalBoneRigPart | null;
  tongueBones: ExternalBoneRigPart[];
  /** Optional runtime override for external GLBs: null = auto (ON for CC_Base hybrid or bone-only rigs). */
  forceDriveJawBone: boolean | null;
  flipJawAxis: boolean;
  jawHingeAxis: JawHingeAxis;
  // Smoothed state (zero per-frame allocations)
  curClose: number;
  curOpenAh: number;
  curRoundOo: number;
  curWideEe: number;
  curSmile: number;
  curSnarl: number;
  curUpperMouthCurve: number;
  curUpperTeethCurve: number;
  curLowerTeethCurve: number;
  curMouthSize: number;
  curTeeth: number;
  curPursed: number;
  curUpperTeeth: number;
  curLowerTeeth: number;
  curUpperTeethDepth: number;
  curLowerTeethDepth: number;
  curUpperTeethThickness: number;
  curLowerTeethThickness: number;
  curUpperTeethWidth: number;
  curLowerTeethWidth: number;
  curUpperTeethSize: number;
  curLowerTeethSize: number;
  upperTeethRootY: number;
  lowerTeethRootY: number;
  curTongueWidth: number;
  curTongueRootWidth: number;
  curTongueTipWidth: number;
  curTongueSize: number;
  curTongueOut: number;
  curTongueLift: number;
  curTongueTip: number;
  curJawForward: number;
  curLipFlatten: number;
  curUpperLipPurse: number;
  curLowerLipPurse: number;
  curMouthFunnelO: number;
  curUpperLipRoll: number;
  curLowerLipRoll: number;
  curUpperLipRaise: number;
  curLowerLipRaise: number;
  curCheekPuff: number;
  curUpperTeethPitch: number;
  curLowerTeethPitch: number;
  /** Direct raw GLB shape-key lookup across all non-native character meshes for exact custom viseme sculpting. */
  directMorphIndexMap: Map<string, { mesh: THREE.Mesh; idx: number }[]>;
  /** Smoothed current weights for sculpted morphOverrides (zero-pop transitions between visemes). */
  curMorphOverrides: Map<string, number>;
  /** Smoothed direct jaw bone drop amount (0..1) in Direct Morph mode. */
  curJawDirect: number;
  /** Smoothed 0..1 mix between auto-mapped channels (0) and direct sculpted morphs (1). */
  curDirectMix: number;
  hasActiveTarget: boolean;
}

const DEFAULT_METRICS: MouthMorphMetrics = {
  halfWidth: 0.048,
  dropHeight: 0.024,
  openTravel: 0.028,
  closeTravel: 0.023,
  safeDepth: 0.036,
  vCorner: 0.01,
  effSmile: 0.006,
  roundness: 2.0,
};

const _tmpAxis = new THREE.Vector3();
const _tmpAxisB = new THREE.Vector3();
const _tmpQuatA = new THREE.Quaternion();
const _tmpQuatB = new THREE.Quaternion();
const _tmpQuatC = new THREE.Quaternion();
const _tmpQuatDelta = new THREE.Quaternion();
const _tmpParentScale = new THREE.Vector3();
const _charX = new THREE.Vector3(1, 0, 0);
const _charY = new THREE.Vector3(0, 1, 0);
const _charZ = new THREE.Vector3(0, 0, 1);

function teethBoundY(obj: THREE.Object3D | null, edge: 'min' | 'max'): number {
  const mesh = obj as THREE.Mesh | null;
  if (!mesh || !mesh.geometry) return 0;
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  return box ? box[edge].y : 0;
}

function smoothstepRange(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

interface NativeTongueWidthCache {
  restPositions: Float32Array;
  uCoords: Float32Array;
  lastSig: string;
}

function deformNativeTongueWidth(obj: THREE.Object3D, rootW: number, tipW: number) {
  const mesh = obj as THREE.Mesh;
  const geo = mesh.geometry as THREE.BufferGeometry | undefined;
  if (!geo) return;
  const posAttr = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!posAttr) return;

  let cache = geo.userData._nativeTongueWidthCache as NativeTongueWidthCache | undefined;
  if (!cache) {
    if (Math.abs(rootW) < 1e-4 && Math.abs(tipW) < 1e-4) return;
    const count = posAttr.count;
    const arr = posAttr.array as Float32Array;
    const restPositions = new Float32Array(arr);
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const z = restPositions[i * 3 + 2];
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const spanZ = Math.max(1e-5, maxZ - minZ);
    const uCoords = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      uCoords[i] = THREE.MathUtils.clamp((restPositions[i * 3 + 2] - minZ) / spanZ, 0, 1);
    }
    cache = { restPositions, uCoords, lastSig: '0|0' };
    geo.userData._nativeTongueWidthCache = cache;
  }

  const sig = `${Math.round(rootW * 200)}|${Math.round(tipW * 200)}`;
  if (sig === cache.lastSig) return;
  cache.lastSig = sig;

  const arr = posAttr.array as Float32Array;
  const rest = cache.restPositions;
  const uCoords = cache.uCoords;
  const count = posAttr.count;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const u = uCoords[i];
    const rootMask = 1 - smoothstepRange(0.05, 0.85, u);
    const tipMask = smoothstepRange(0.20, 0.95, u);
    const mult = Math.max(0.2, 1 + rootW * 0.65 * rootMask) * Math.max(0.15, 1 + tipW * 0.75 * tipMask);
    arr[i3] = rest[i3] * mult;
  }
  posAttr.needsUpdate = true;
}

/**
 * Normalizes morph target names across CC4/CC5 (e.g. `A25_Jaw_Open`, `Mouth_Smile_L`, `V_Explosive`),
 * ARKit (`jawOpen`, `mouthSmileLeft`), VRM (`vrc.v_aa`), and Blender exports.
 */
export function normalizeMorphKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/^(?:cc_?|std_?|arkit_?|head_?|mesh_?)/i, '')
    .replace(/^[a-z]\d{1,3}[_-]/i, '')
    .replace(/[^a-z0-9]/g, '');
}

function createEmptyExternalChannels(): ExternalMouthMorphChannels {
  return {
    open: [],
    openExtreme: [],
    close: [],
    round: [],
    pucker: [],
    wide: [],
    smile: [],
    snarlUp: [],
    snarlDown: [],
    lowerDrop: [],
    dental: [],
    rollUpperIn: [],
    rollUpperOut: [],
    rollLowerIn: [],
    rollLowerOut: [],
    shrugUpper: [],
    shrugLower: [],
    cheekPuff: [],
    tongueOut: [],
    tongueIn: [],
    tongueUp: [],
    tongueDown: [],
    tongueTipUp: [],
    tongueTipDown: [],
    tongueWide: [],
    tongueNarrow: [],
    teethUpU: [],
    teethDownU: [],
    teethFwdU: [],
    teethBackU: [],
    teethUpD: [],
    teethDownD: [],
    teethFwdD: [],
    teethBackD: [],
  };
}

/**
 * Classifies external GLB morph targets across CC4/CC5 Extended (ExpressionSet 6), ARKit 52, and VRM.
 * Uses prioritized family selection per channel so paired anatomical splits (`_L`/`_R` or `_UL`/`_UR`/`_DL`/`_DR`)
 * animate symmetrically together while redundant synonym families (e.g. `Jaw_Open` + `V_Open`, or
 * `Mouth_Corner_Pull_*` + `Mouth_SharpCorner_Pull_*`) never double-stack on the same mesh.
 */
function classifyExternalMouthMorphs(
  dict: Record<string, number>,
  outMatchedNames?: Record<string, string[]>
): ExternalMouthMorphChannels {
  const ch = createEmptyExternalChannels();
  const entries = Object.entries(dict).map(([rawName, idx]) => ({
    rawName,
    idx,
    norm: normalizeMorphKey(rawName),
  }));

  const pickBestFamily = (
    key: keyof ExternalMouthMorphChannels,
    families: ((norm: string) => boolean)[]
  ) => {
    for (let f = 0; f < families.length; f++) {
      const matcher = families[f];
      const hits = entries.filter((e) => matcher(e.norm));
      if (hits.length > 0) {
        for (let h = 0; h < hits.length; h++) {
          const hit = hits[h];
          if (!ch[key].includes(hit.idx)) ch[key].push(hit.idx);
          if (outMatchedNames) {
            if (!outMatchedNames[key]) outMatchedNames[key] = [];
            if (!outMatchedNames[key].includes(hit.rawName)) outMatchedNames[key].push(hit.rawName);
          }
        }
        return;
      }
    }
  };

  // 1. Jaw / Mouth Open (pick single best family so Jaw_Open + V_Open never double-stretch)
  pickBestFamily('open', [
    (n) => n === 'jawopen',
    (n) => n === 'vopen',
    (n) => n === 'mouthopen',
    (n) => n === 'vlipopen',
    (n) => n === 'visemeaa' || n === 'vrcvaa' || n === 'aa' || n === 'ah' || n === 'a',
  ]);
  pickBestFamily('openExtreme', [(n) => n === 'jawopenextreme']);

  // 2. Mouth Close / Pressed Lips (M, B, P)
  pickBestFamily('close', [
    (n) => n === 'vexplosive',
    (n) => n === 'mouthclose',
    (n) => n.startsWith('mouthlipstogether'),
    (n) => n.startsWith('mouthlipspress'),
    (n) => n.startsWith('mouthmouthpress'),
    (n) => n.startsWith('mouthpress'),
    (n) => n.startsWith('mouthlipstighten'),
    (n) => n === 'visemepp' || n === 'vrcvpp' || n === 'mouthshut',
  ]);

  // 3. Round / Funnel (O / OH / OO)
  pickBestFamily('round', [
    (n) => n.startsWith('mouthfunnel'),
    (n) => n === 'vtighto',
    (n) => n === 'visemeou' || n === 'visemeoh' || n === 'vrcvou' || n === 'vrcvoh',
    (n) => n === 'ou' || n === 'oh' || n === 'o' || n === 'moutho',
  ]);

  // 4. Pucker / Pursed (OO / W / whistle)
  pickBestFamily('pucker', [
    (n) => n.startsWith('mouthlipspurse'),
    (n) => n.startsWith('mouthpucker'),
    (n) => n === 'vtight',
    (n) => n === 'whistle' || n === 'mouthwhistle' || n === 'pucker',
  ]);

  // 5. Wide / Stretch (EE / E / IH)
  pickBestFamily('wide', [
    (n) => n === 'vwide',
    (n) => n.startsWith('mouthstretch') && !n.includes('close'),
    (n) => n.startsWith('mouthcornerwide'),
    (n) => n === 'visemeee' || n === 'visemeih' || n === 'visemee' || n === 'vrcve' || n === 'vrcvih',
    (n) => n === 'ee' || n === 'ih' || n.startsWith('mouthpull'),
  ]);

  // 6. Smile (CC5 Extended uses Mouth_Corner_Pull_L/R; ARKit uses mouthSmileLeft/Right)
  pickBestFamily('smile', [
    (n) => n.startsWith('mouthsmile'),
    (n) => n.startsWith('mouthcornerpull'),
    (n) => n.startsWith('mouthsharpcornerpull'),
    (n) => n.startsWith('mouthcornerup'),
    (n) => n === 'smile' || n === 'smilel' || n === 'smiler' || n === 'smileleft' || n === 'smileright' || n === 'happy',
  ]);

  // 7. Upper Lip Lift / Snarl (CC5 Extended uses Mouth_UpperLip_Raise_L/R; ARKit uses mouthUpperUpLeft/Right)
  pickBestFamily('snarlUp', [
    (n) => n.startsWith('mouthupperlipraise'),
    (n) => n.startsWith('mouthupperup'),
    (n) => n.startsWith('mouthshrugupper'),
    (n) => n.startsWith('nosesneer') || n.startsWith('nosewrinkle'),
    (n) => n.includes('mouthsnarl') || n.startsWith('lipupperup'),
  ]);

  // 8. Upper Lip Curl Down / Frown (CC5 Extended uses Mouth_Corner_Depress_L/R & Mouth_UpperLip_RollIn_L/R)
  pickBestFamily('snarlDown', [
    (n) => n.startsWith('mouthfrown'),
    (n) => n.startsWith('mouthcornerdepress'),
    (n) => n.startsWith('mouthcornerdown'),
    (n) => n.startsWith('mouthupperliprollin') || n.startsWith('mouthrollupper') || n.startsWith('mouthrollinupper'),
  ]);

  // 9. Lower Lip Drop (CC5 Extended uses Mouth_LowerLip_Depress_L/R; ARKit uses mouthLowerDownLeft/Right)
  pickBestFamily('lowerDrop', [
    (n) => n.startsWith('mouthlowerlipdepress'),
    (n) => n.startsWith('mouthlowerdown'),
    (n) => n.startsWith('mouthlowerliprollout'),
    (n) => n.startsWith('mouthshruglower') || n.startsWith('liplowerdown'),
  ]);

  // 10. Dental / F-V / Affricate
  pickBestFamily('dental', [
    (n) => n === 'vdentallip',
    (n) => n.startsWith('mouthlowerlipbite'),
    (n) => n === 'vaffricate',
    (n) => n === 'visemeff' || n === 'visemeth' || n === 'vrcvff',
    (n) => n.startsWith('mouthrolllower') || n.includes('bitelip'),
  ]);

  // 10b. Independent Per-Lip Roll, Shrug & Cheek Puff (ARKit / CC5 Extended)
  pickBestFamily('rollUpperIn', [
    (n) => n.startsWith('mouthrollupper') || n.startsWith('mouthupperliprollin') || n.startsWith('mouthrollinupper'),
  ]);
  pickBestFamily('rollUpperOut', [
    (n) => n.startsWith('mouthupperliprollout') || n.startsWith('mouthrolloutupper'),
  ]);
  pickBestFamily('rollLowerIn', [
    (n) => n.startsWith('mouthrolllower') || n.startsWith('mouthlowerliprollin') || n.startsWith('mouthrollinlower'),
  ]);
  pickBestFamily('rollLowerOut', [
    (n) => n.startsWith('mouthlowerliprollout') || n.startsWith('mouthrolloutlower'),
  ]);
  pickBestFamily('shrugUpper', [(n) => n.startsWith('mouthshrugupper')]);
  pickBestFamily('shrugLower', [(n) => n.startsWith('mouthshruglower')]);
  pickBestFamily('cheekPuff', [(n) => n === 'cheekpuff' || n.startsWith('cheekpuff') || n.startsWith('mouthcheekpuff')]);

  // 11. Tongue morphs (CC5 Extended Tongue_* & V_Tongue_* + ARKit tongueOut)
  pickBestFamily('tongueOut', [
    (n) => n === 'tongueout',
    (n) => n === 'vtongueout',
    (n) => n.includes('tongueextend') || n.includes('tongueprotrude'),
  ]);
  pickBestFamily('tongueIn', [(n) => n === 'tonguein']);
  pickBestFamily('tongueUp', [
    (n) => n === 'tongueup',
    (n) => n === 'vtongueraise' || n === 'vtongueup',
    (n) => n === 'tonguebendup',
  ]);
  pickBestFamily('tongueDown', [
    (n) => n === 'tonguedown',
    (n) => n === 'vtonguelower',
    (n) => n === 'tonguebenddown',
  ]);
  pickBestFamily('tongueTipUp', [
    (n) => n === 'tonguetipup',
    (n) => n === 'vtonguecurlu',
  ]);
  pickBestFamily('tongueTipDown', [
    (n) => n === 'tonguetipdown',
    (n) => n === 'vtonguecurld',
  ]);
  pickBestFamily('tongueWide', [(n) => n === 'tonguewide', (n) => n === 'tonguethick']);
  pickBestFamily('tongueNarrow', [
    (n) => n === 'tonguenarrow',
    (n) => n === 'vtonguenarrow',
    (n) => n === 'tonguethin',
  ]);

  // 12. CC5 Teeth offset morphs (Teeth_Up/Down/Fwd/Back_U & _D)
  pickBestFamily('teethUpU', [(n) => n === 'teethupu']);
  pickBestFamily('teethDownU', [(n) => n === 'teethdownu']);
  pickBestFamily('teethFwdU', [(n) => n === 'teethfwdu']);
  pickBestFamily('teethBackU', [(n) => n === 'teethbacku']);
  pickBestFamily('teethUpD', [(n) => n === 'teethupd']);
  pickBestFamily('teethDownD', [(n) => n === 'teethdownd']);
  pickBestFamily('teethFwdD', [(n) => n === 'teethfwdd']);
  pickBestFamily('teethBackD', [(n) => n === 'teethbackd']);

  return ch;
}

function hasAnyExternalMorph(ext: ExternalMouthMorphChannels): boolean {
  return (
    ext.open.length > 0 ||
    ext.openExtreme.length > 0 ||
    ext.close.length > 0 ||
    ext.round.length > 0 ||
    ext.pucker.length > 0 ||
    ext.wide.length > 0 ||
    ext.smile.length > 0 ||
    ext.snarlUp.length > 0 ||
    ext.snarlDown.length > 0 ||
    ext.lowerDrop.length > 0 ||
    ext.dental.length > 0 ||
    ext.rollUpperIn.length > 0 ||
    ext.rollUpperOut.length > 0 ||
    ext.rollLowerIn.length > 0 ||
    ext.rollLowerOut.length > 0 ||
    ext.shrugUpper.length > 0 ||
    ext.shrugLower.length > 0 ||
    ext.cheekPuff.length > 0 ||
    ext.tongueOut.length > 0 ||
    ext.tongueIn.length > 0 ||
    ext.tongueUp.length > 0 ||
    ext.tongueDown.length > 0 ||
    ext.tongueTipUp.length > 0 ||
    ext.tongueTipDown.length > 0 ||
    ext.tongueWide.length > 0 ||
    ext.tongueNarrow.length > 0 ||
    ext.teethUpU.length > 0 ||
    ext.teethDownU.length > 0 ||
    ext.teethFwdU.length > 0 ||
    ext.teethBackU.length > 0 ||
    ext.teethUpD.length > 0 ||
    ext.teethDownD.length > 0 ||
    ext.teethFwdD.length > 0 ||
    ext.teethBackD.length > 0
  );
}

function hasNativeMouthMorphs(geo: THREE.BufferGeometry): boolean {
  const posMorphs = geo.morphAttributes?.position;
  if (!posMorphs || posMorphs.length === 0) return false;
  return posMorphs.some((attr) =>
    MOUTH_MORPH_TARGET_NAMES.includes(attr.name as MouthMorphTargetName)
  );
}

export function scoreJawBoneName(name: string): number {
  const low = name.toLowerCase().trim();
  if (!low) return 0;
  if (/(upper|end|nub|tip|effector|ik|target|pole|socket|twist|roll|jawline)/.test(low)) {
    return 0;
  }
  if (low === 'cc_base_jawroot' || low === 'rl_jawroot' || low === 'jawroot' || low === 'jaw_root') {
    return 12;
  }
  if (/^(?:cc_base_|rl_|tripo_|mixamorig\d*:?|bip\d*[_.\-\s]?|def[_.\-]|j_bip_)?(?:lower_?)?jaw(?:$|[_.\-\s]?(?:root|bone|jnt|joint|base|main|mid|m|c|0?1))$/.test(low)) {
    return 10;
  }
  if (/(?:^|[_.\-:\s])(?:lower_?)?jaw(?:$|[_.\-:\s\d]|root|bone|jnt|joint|ctrl|base|lower|mid|main)/.test(low)) {
    return 8;
  }
  if (/^(?:cc_base_|rl_|tripo_)?jaw/.test(low) && !/upper|end|nub|tip/.test(low)) {
    return 7;
  }
  if (/(?:^|[_.\-:\s])(?:mandible|lower_?mouth|mouth_?lower|mouth_?jaw)(?:$|[_.\-:\s\d])/.test(low)) {
    return 6;
  }
  if (/(?:^|[_.\-:\s]|cc_base_|rl_|tripo_|mixamorig\d*:?)chin(?:$|[_.\-:\s\d])/.test(low)) {
    return 4;
  }
  return 0;
}

export function isJawBoneName(name: string): boolean {
  return scoreJawBoneName(name) > 0;
}

export function isEyeballBoneName(name: string): boolean {
  const low = name.toLowerCase().trim();
  if (!low) return false;
  if (/(brow|lash|lid|socket|end|nub|tip|target|ik|pole|aim|look|corner|bag|cheek|squint|tear|caruncle|occlusion|highlight)/.test(low)) {
    return false;
  }
  return (
    /^(?:cc_base_[lr]_eye|eye_?[lr]|[lr]_?eye|left_?eye|right_?eye|eye_?left|eye_?right|eyeball_?[lr]|[lr]_?eyeball)(?:[_.\-\s]?\d+)?$/.test(low) ||
    /(?:^|[_.\-:\s]|mixamorig\d*|cc_base_|rl_|tripo_|bip\d*[_.\-\s]?|def[_.\-]|j_bip_)(?:l|r|left|right)[_.\-\s]?(?:eyeball|eye)(?:$|[_.\-:\s\d])/.test(low) ||
    /(?:^|[_.\-:\s]|mixamorig\d*|cc_base_|rl_|tripo_|bip\d*[_.\-\s]?|def[_.\-]|j_bip_)(?:eyeball|eye)[_.\-\s]?(?:l|r|left|right)(?:$|[_.\-:\s\d])/.test(low)
  );
}

export function isEyelidBoneName(name: string): boolean {
  const low = name.toLowerCase().trim();
  if (!low) return false;
  if (/(end|nub|tip|effector|ik|target|pole|lash|brow|socket)/.test(low)) return false;
  return /(?:eye_?lid|upper_?lid|lower_?lid|top_?lid|bot(?:tom)?_?lid|(?:^|[_.\-:\s])lid(?:$|[_.\-:\s\d]|_[lr]|_u|_d|up|down|top|bot))/.test(low);
}

export function isBrowBoneName(name: string): boolean {
  const low = name.toLowerCase().trim();
  if (!low) return false;
  if (/(end|nub|tip|effector|ik|target|pole)/.test(low)) return false;
  return /(?:eye_?brow|(?:^|[_.\-:\s]|cc_base_|rl_|tripo_|def[_.\-]|mixamorig\d*:?)brow(?:$|[_.\-:\s\d]|_[lr]|in|out|mid|inner|outer|left|right))/.test(low);
}

export function isTongueBoneName(name: string): boolean {
  const low = name.toLowerCase();
  if (low.includes('end') || low.includes('nub') || low.includes('effector')) return false;
  return low.includes('tongue');
}

export function isTeethBoneName(name: string): boolean {
  const low = name.toLowerCase();
  if (low.includes('end') || low.includes('nub') || low.includes('effector')) return false;
  return low.includes('teeth') || low.includes('tooth');
}

function captureExternalBoneRigPart(
  bone: THREE.Object3D,
  charRoot: THREE.Object3D,
  worldTravelMeters = 0.045
): ExternalBoneRigPart {
  if (!bone.userData._mouthAnimRestQuat) {
    bone.userData._mouthAnimRestQuat = bone.quaternion.clone();
    bone.userData._mouthAnimRestPos = bone.position.clone();
    bone.userData._mouthAnimRestScale = bone.scale.clone();
  }
  const restQuat = (bone.userData._mouthAnimRestQuat as THREE.Quaternion).clone();
  const restPos = (bone.userData._mouthAnimRestPos as THREE.Vector3).clone();
  const restScale = ((bone.userData._mouthAnimRestScale as THREE.Vector3 | undefined) ?? bone.scale).clone();

  charRoot.updateWorldMatrix(true, true);
  charRoot.getWorldQuaternion(_tmpQuatA); // charRoot -> world
  bone.getWorldQuaternion(_tmpQuatC); // bone -> world
  _tmpQuatC.invert().multiply(_tmpQuatA); // charRoot -> bone local
  const upAxisBoneLocal = _charY.clone().applyQuaternion(_tmpQuatC).normalize();
  const rightAxisBoneLocal = _charX.clone().applyQuaternion(_tmpQuatC).normalize();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(_tmpQuatB); // parent -> world
    bone.parent.getWorldScale(_tmpParentScale);
    _tmpQuatB.invert().multiply(_tmpQuatA); // charRoot -> parent
  } else {
    _tmpQuatB.copy(_tmpQuatA);
    _tmpParentScale.set(1, 1, 1);
  }
  const openAxisParent = _charX.clone().applyQuaternion(_tmpQuatB).normalize();
  const upAxisParent = _charY.clone().applyQuaternion(_tmpQuatB).normalize();
  const forwardAxisParent = _charZ.clone().applyQuaternion(_tmpQuatB).normalize();

  // Bone-local rest axes expressed in bone.parent local coordinates (for explicit X/Y/Z hinge overrides)
  const localXAxisParent = new THREE.Vector3(1, 0, 0).applyQuaternion(restQuat).normalize();
  const localYAxisParent = new THREE.Vector3(0, 1, 0).applyQuaternion(restQuat).normalize();
  const localZAxisParent = new THREE.Vector3(0, 0, 1).applyQuaternion(restQuat).normalize();

  // Scale-compensated translation step in bone.parent local coordinates so centimeter (0.01)
  // and meter (1.0) FBX->GLB armatures move the exact same visible distance in world space.
  const sx = Math.max(1e-4, Math.abs(_tmpParentScale.x));
  const sy = Math.max(1e-4, Math.abs(_tmpParentScale.y));
  const sz = Math.max(1e-4, Math.abs(_tmpParentScale.z));
  const upTravelParent = new THREE.Vector3(
    (upAxisParent.x * worldTravelMeters) / sx,
    (upAxisParent.y * worldTravelMeters) / sy,
    (upAxisParent.z * worldTravelMeters) / sz
  );
  const forwardTravelParent = new THREE.Vector3(
    (forwardAxisParent.x * worldTravelMeters) / sx,
    (forwardAxisParent.y * worldTravelMeters) / sy,
    (forwardAxisParent.z * worldTravelMeters) / sz
  );

  return {
    bone,
    restQuat,
    restPos,
    restScale,
    openAxisParent,
    localXAxisParent,
    localYAxisParent,
    localZAxisParent,
    forwardAxisParent,
    upAxisBoneLocal,
    rightAxisBoneLocal,
    upTravelParent,
    forwardTravelParent,
  };
}

/**
 * Counts how many mesh vertices each bone actually deforms across all SkinnedMeshes
 * (plus any rigid Mesh directly parented under a bone). Helps detect unweighted facial
 * bones common in auto-rigged GLB exports (e.g. Tripo AI ActorCore).
 */
export function computeSkinnedBoneVertexCounts(root: THREE.Object3D): Map<string, number> {
  const counts = new Map<string, number>();
  const addCount = (name: string, n: number) => {
    if (!name || n <= 0) return;
    counts.set(name, (counts.get(name) ?? 0) + n);
  };

  root.traverse((obj) => {
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton && sm.geometry) {
      const sIdx = sm.geometry.getAttribute('skinIndex');
      const sWgt = sm.geometry.getAttribute('skinWeight');
      const bones = sm.skeleton.bones;
      if (sIdx && sWgt && bones.length > 0) {
        const boneCounts = new Uint32Array(bones.length);
        const count = Math.min(sIdx.count, sWgt.count);
        for (let i = 0; i < count; i++) {
          const w0 = sWgt.getX(i);
          const w1 = sWgt.getY(i);
          const w2 = sWgt.getZ(i);
          const w3 = sWgt.getW(i);
          const i0 = w0 > 0.01 ? Math.round(sIdx.getX(i)) : -1;
          const i1 = w1 > 0.01 ? Math.round(sIdx.getY(i)) : -1;
          const i2 = w2 > 0.01 ? Math.round(sIdx.getZ(i)) : -1;
          const i3 = w3 > 0.01 ? Math.round(sIdx.getW(i)) : -1;
          if (i0 >= 0 && i0 < bones.length) boneCounts[i0]++;
          if (i1 >= 0 && i1 < bones.length && i1 !== i0) boneCounts[i1]++;
          if (i2 >= 0 && i2 < bones.length && i2 !== i0 && i2 !== i1) boneCounts[i2]++;
          if (i3 >= 0 && i3 < bones.length && i3 !== i0 && i3 !== i1 && i3 !== i2) boneCounts[i3]++;
        }
        for (let b = 0; b < bones.length; b++) {
          if (boneCounts[b] > 0 && bones[b]?.name) {
            addCount(bones[b].name, boneCounts[b]);
          }
        }
        return;
      }
    }

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && !sm.isSkinnedMesh && mesh.geometry) {
      const pos = mesh.geometry.getAttribute('position');
      if (!pos || pos.count === 0) return;
      let p: THREE.Object3D | null = mesh.parent;
      while (p && p !== root) {
        if ((p as THREE.Bone).isBone && p.name) {
          addCount(p.name, pos.count);
          break;
        }
        p = p.parent;
      }
    }
  });

  return counts;
}

function clearSynthMeshJawTargets(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    const baseGeom = mesh.userData._synthJawBaseGeometry as THREE.BufferGeometry | undefined;
    const activeGeom = mesh.userData._synthJawActiveGeometry as THREE.BufferGeometry | undefined;
    if (baseGeom && mesh.geometry === activeGeom) {
      mesh.geometry = baseGeom;
      mesh.updateMorphTargets();
      activeGeom?.dispose();
    }
    delete mesh.userData._synthJawActiveGeometry;
    delete mesh.userData._synthJawActive;
    delete mesh.userData._synthJawVertexCount;
  });
}

function buildSynthMeshJawBindings(
  candidateMeshes: THREE.Mesh[],
  root: THREE.Object3D,
  charRoot: THREE.Object3D,
  headBone: THREE.Object3D | null,
  cfgInput?: MeshJawRigSettings
): SynthMeshJawBinding[] {
  const cfg = {
    pivotY: THREE.MathUtils.clamp(cfgInput?.pivotY ?? DEFAULT_MESH_JAW_RIG.pivotY, 0.05, 0.85),
    pivotZ: THREE.MathUtils.clamp(cfgInput?.pivotZ ?? DEFAULT_MESH_JAW_RIG.pivotZ, 0.0, 0.95),
    splitY: THREE.MathUtils.clamp(cfgInput?.splitY ?? DEFAULT_MESH_JAW_RIG.splitY, 0.1, 0.85),
  };

  const headDescendantBones = new Set<THREE.Object3D>();
  if (headBone) {
    headBone.traverse((n) => headDescendantBones.add(n));
  }

  charRoot.updateWorldMatrix(true, true);
  const rootWorldInv = charRoot.matrixWorld.clone().invert();
  const charBox = new THREE.Box3().setFromObject(root);
  const charBoxMinChar = charBox.min.clone().applyMatrix4(rootWorldInv);
  const charBoxMaxChar = charBox.max.clone().applyMatrix4(rootWorldInv);
  const charMinY = Math.min(charBoxMinChar.y, charBoxMaxChar.y);
  const charMaxY = Math.max(charBoxMinChar.y, charBoxMaxChar.y);
  const charH = Math.max(0.05, charMaxY - charMinY);

  interface MeshHeadPrep {
    mesh: THREE.Mesh;
    baseGeom: THREE.BufferGeometry;
    meshToChar: THREE.Matrix4;
    charToMeshLinear: THREE.Matrix3;
    wHead: Float32Array;
    headVertCount: number;
  }

  const preps: MeshHeadPrep[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  const vTmp = new THREE.Vector3();

  for (let mIdx = 0; mIdx < candidateMeshes.length; mIdx++) {
    const mesh = candidateMeshes[mIdx];
    const baseGeom = (mesh.userData._synthJawBaseGeometry as THREE.BufferGeometry | undefined) ?? mesh.geometry;
    if (!baseGeom) continue;
    // Never overwrite real GLB morph targets
    if ((baseGeom.morphAttributes?.position?.length ?? 0) > 0) continue;
    const posAttr = baseGeom.getAttribute('position');
    if (!posAttr || posAttr.count < 6) continue;

    const meshToChar = new THREE.Matrix4().multiplyMatrices(rootWorldInv, mesh.matrixWorld);
    const charToMesh = meshToChar.clone().invert();
    const charToMeshLinear = new THREE.Matrix3().setFromMatrix4(charToMesh);

    const sm = mesh as THREE.SkinnedMesh;
    const sIdx = sm.isSkinnedMesh ? baseGeom.getAttribute('skinIndex') : null;
    const sWgt = sm.isSkinnedMesh ? baseGeom.getAttribute('skinWeight') : null;
    const headIndices = new Set<number>();
    if (sm.isSkinnedMesh && sm.skeleton && headDescendantBones.size > 0) {
      sm.skeleton.bones.forEach((b, idx) => {
        if (headDescendantBones.has(b)) headIndices.add(idx);
      });
    }

    const vCount = posAttr.count;
    const wHead = new Float32Array(vCount);
    let headVertCount = 0;

    if (sIdx && sWgt && headIndices.size > 0) {
      for (let i = 0; i < vCount; i++) {
        let w = 0;
        if (headIndices.has(Math.round(sIdx.getX(i)))) w += sWgt.getX(i);
        if (headIndices.has(Math.round(sIdx.getY(i)))) w += sWgt.getY(i);
        if (headIndices.has(Math.round(sIdx.getZ(i)))) w += sWgt.getZ(i);
        if (headIndices.has(Math.round(sIdx.getW(i)))) w += sWgt.getW(i);
        if (w > 0.02) {
          wHead[i] = Math.min(1, w);
          if (w >= 0.35) {
            vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(meshToChar);
            if (vTmp.x < minX) minX = vTmp.x;
            if (vTmp.x > maxX) maxX = vTmp.x;
            if (vTmp.y < minY) minY = vTmp.y;
            if (vTmp.y > maxY) maxY = vTmp.y;
            if (vTmp.z < minZ) minZ = vTmp.z;
            if (vTmp.z > maxZ) maxZ = vTmp.z;
            headVertCount++;
          }
        }
      }
    } else if (!sm.isSkinnedMesh || headIndices.size === 0) {
      // Unskinned mesh or no head bone: use top 32% of character height
      const yCutLo = charMinY + charH * 0.68;
      const yCutHi = charMinY + charH * 0.76;
      for (let i = 0; i < vCount; i++) {
        vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(meshToChar);
        const w = THREE.MathUtils.smoothstep(vTmp.y, yCutLo, yCutHi);
        if (w > 0.02) {
          wHead[i] = w;
          if (w >= 0.35) {
            if (vTmp.x < minX) minX = vTmp.x;
            if (vTmp.x > maxX) maxX = vTmp.x;
            if (vTmp.y < minY) minY = vTmp.y;
            if (vTmp.y > maxY) maxY = vTmp.y;
            if (vTmp.z < minZ) minZ = vTmp.z;
            if (vTmp.z > maxZ) maxZ = vTmp.z;
            headVertCount++;
          }
        }
      }
    }

    if (headVertCount >= 6) {
      preps.push({ mesh, baseGeom, meshToChar, charToMeshLinear, wHead, headVertCount });
    }
  }

  if (preps.length === 0 || !Number.isFinite(minY) || maxY - minY < 1e-4) {
    return [];
  }

  const headW = Math.max(1e-4, maxX - minX);
  const headH = Math.max(1e-4, maxY - minY);
  const headD = Math.max(1e-4, maxZ - minZ);
  const midX = (minX + maxX) * 0.5;
  const pivotY = minY + headH * cfg.pivotY;
  const pivotZ = minZ + headD * cfg.pivotZ;
  const splitY = minY + headH * cfg.splitY;
  const bandY = headH * 0.16;
  const openAngleRad = 0.44; // ~25 deg hinge drop around +X
  const cosA = Math.cos(openAngleRad);
  const sinA = Math.sin(openAngleRad);
  const deltaChar = new THREE.Vector3();
  const deltaLocal = new THREE.Vector3();
  const bindings: SynthMeshJawBinding[] = [];

  for (let pIdx = 0; pIdx < preps.length; pIdx++) {
    const { mesh, baseGeom, meshToChar, charToMeshLinear, wHead } = preps[pIdx];
    const posAttr = baseGeom.getAttribute('position');
    const vCount = posAttr.count;
    const openArr = new Float32Array(vCount * 3);
    const wideArr = new Float32Array(vCount * 3);
    const roundArr = new Float32Array(vCount * 3);
    const smileArr = new Float32Array(vCount * 3);
    let affectedCount = 0;

    for (let i = 0; i < vCount; i++) {
      const wh = wHead[i];
      if (wh <= 0.01) continue;
      vTmp.fromBufferAttribute(posAttr, i).applyMatrix4(meshToChar);

      // Forward mask: 0 behind jaw pivot, smoothly 1 forward toward chin/snout
      const mZ = THREE.MathUtils.smoothstep(vTmp.z, pivotZ - headD * 0.06, pivotZ + headD * 0.22);
      if (mZ <= 0.005) continue;

      // Vertical lower-jaw mask: 1 below mouth split line, smooth feather above it so upper snout/eyes stay locked
      const mY = 1 - THREE.MathUtils.smoothstep(vTmp.y, splitY - bandY * 0.35, splitY + bandY * 0.65);
      const wJaw = wh * mY * mZ;

      // Localized lip band around mouth split line for wide / round / smile shaping
      const dySplit = (vTmp.y - splitY) / Math.max(1e-4, headH * 0.18);
      const mLipY = Math.exp(-dySplit * dySplit);
      const mLipZ = THREE.MathUtils.smoothstep(vTmp.z, pivotZ + headD * 0.05, pivotZ + headD * 0.34);
      const wMouth = wh * mLipY * mLipZ;

      if (wJaw <= 0.005 && wMouth <= 0.005) continue;
      if (wJaw > 0.08) affectedCount++;

      const idx3 = i * 3;
      const relX = vTmp.x - midX;

      if (wJaw > 0.005) {
        // Rotate (P - jawPivot) around Character +X by +openAngleRad (drops front snout/chin downward)
        const ry = vTmp.y - pivotY;
        const rz = vTmp.z - pivotZ;
        const rotY = ry * cosA - rz * sinA;
        const rotZ = ry * sinA + rz * cosA;
        deltaChar.set(
          0,
          (rotY - ry - headH * 0.038) * wJaw,
          (rotZ - rz) * wJaw
        );
        deltaLocal.copy(deltaChar).applyMatrix3(charToMeshLinear);
        openArr[idx3] = deltaLocal.x;
        openArr[idx3 + 1] = deltaLocal.y;
        openArr[idx3 + 2] = deltaLocal.z;
      }

      if (wMouth > 0.005 || wJaw > 0.005) {
        // Wide (Ee)
        deltaChar.set(
          relX * 0.16 * wMouth,
          -headH * 0.022 * wJaw,
          -headD * 0.024 * wMouth
        );
        deltaLocal.copy(deltaChar).applyMatrix3(charToMeshLinear);
        wideArr[idx3] = deltaLocal.x;
        wideArr[idx3 + 1] = deltaLocal.y;
        wideArr[idx3 + 2] = deltaLocal.z;

        // Round (Oo / Pursed)
        deltaChar.set(
          -relX * 0.22 * wMouth,
          -headH * 0.036 * wJaw,
          headD * 0.055 * wMouth
        );
        deltaLocal.copy(deltaChar).applyMatrix3(charToMeshLinear);
        roundArr[idx3] = deltaLocal.x;
        roundArr[idx3 + 1] = deltaLocal.y;
        roundArr[idx3 + 2] = deltaLocal.z;

        // Smile (lift outer mouth corners upward & slightly outward)
        const corner = THREE.MathUtils.smoothstep(Math.abs(relX), headW * 0.05, headW * 0.3);
        deltaChar.set(
          relX * 0.1 * wMouth,
          headH * 0.075 * corner * wMouth,
          -headD * 0.02 * corner * wMouth
        );
        deltaLocal.copy(deltaChar).applyMatrix3(charToMeshLinear);
        smileArr[idx3] = deltaLocal.x;
        smileArr[idx3 + 1] = deltaLocal.y;
        smileArr[idx3 + 2] = deltaLocal.z;
      }
    }

    if (affectedCount === 0) continue;

    const prevSynthGeom = mesh.userData._synthJawActiveGeometry as THREE.BufferGeometry | undefined;
    if (!mesh.userData._synthJawBaseGeometry) {
      mesh.userData._synthJawBaseGeometry = baseGeom;
    }

    const hadMorphsBefore = (mesh.geometry?.morphAttributes?.position?.length ?? 0) > 0;
    const synthGeom = baseGeom.clone();
    const attrOpen = new THREE.Float32BufferAttribute(openArr, 3);
    attrOpen.name = '_synthJawOpen';
    const attrWide = new THREE.Float32BufferAttribute(wideArr, 3);
    attrWide.name = '_synthMouthWide';
    const attrRound = new THREE.Float32BufferAttribute(roundArr, 3);
    attrRound.name = '_synthMouthRound';
    const attrSmile = new THREE.Float32BufferAttribute(smileArr, 3);
    attrSmile.name = '_synthMouthSmile';

    synthGeom.morphAttributes.position = [attrOpen, attrWide, attrRound, attrSmile];
    synthGeom.morphTargetsRelative = true;
    mesh.geometry = synthGeom;
    mesh.updateMorphTargets();
    if (!hadMorphsBefore) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat) mat.needsUpdate = true;
      }
    }
    if (prevSynthGeom && prevSynthGeom !== baseGeom) {
      prevSynthGeom.dispose();
    }
    mesh.userData._synthJawActiveGeometry = synthGeom;
    mesh.userData._synthJawActive = true;
    mesh.userData._synthJawVertexCount = affectedCount;

    const dict = mesh.morphTargetDictionary ?? {};
    bindings.push({
      mesh,
      openIdx: dict._synthJawOpen ?? -1,
      wideIdx: dict._synthMouthWide ?? -1,
      roundIdx: dict._synthMouthRound ?? -1,
      smileIdx: dict._synthMouthSmile ?? -1,
    });
  }

  return bindings;
}

/**
 * Discovers all speech-animatable mouth structures on a character root:
 * 1. Sculpted 3D recessed mouth morph targets on `OrganicBodyMesh`
 * 2. External GLB blendshapes (CC4/CC5/iClone 8 ExPlus, ARKit 52, VRM/Visemes, including paired L/R targets)
 * 3. 3D `Mouth3DLowerTeeth`, `Mouth3DUpperTeeth`, and `Mouth3DTongue` inside `Mouth3DCavityContents`
 * 4. External jaw, upper/lower teeth & tongue bones (`CC_Base_JawRoot`, `Jaw_01`, `CC_Base_Teeth01/02`, `CC_Base_Tongue01–03`, or explicit `boneMap` overrides)
 * 5. Automatic Procedural Mesh-Jaw GPU morph synthesis when an external GLB has 0 mouth morphs and no weighted jaw bone
 * 6. Legacy flat `CharOpenMouth` / `CharMouth` fallback
 */
export function collectMouthAnimTargets(
  root: THREE.Object3D,
  charRoot: THREE.Object3D = root,
  boneMap?: Partial<Record<RigBoneRole, string>>,
  meshJawRig?: MeshJawRigSettings
): MouthAnimTargets {
  const morphBindings: MorphBinding[] = [];
  const candidateMeshes: THREE.Mesh[] = [];
  let lowerTeeth: THREE.Object3D | null = null;
  let upperTeeth: THREE.Object3D | null = null;
  let tongue: THREE.Object3D | null = null;
  let fallbackFlatMouth: THREE.Object3D | null = null;
  let fallbackJawBone: THREE.Object3D | null = null;
  let detectedHeadBone: THREE.Object3D | null = null;
  let bestJawScore = 0;
  const detectedTongueBones: THREE.Object3D[] = [];
  const detectedTeethBones: THREE.Object3D[] = [];
  const nodeByName = new Map<string, THREE.Object3D>();
  const skeletonBoneSet = new Set<THREE.Object3D>();
  let metrics: MouthMorphMetrics = { ...DEFAULT_METRICS };

  root.traverse((obj) => {
    if (obj.name && !nodeByName.has(obj.name)) {
      nodeByName.set(obj.name, obj);
    }
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      for (const b of sm.skeleton.bones) {
        skeletonBoneSet.add(b);
        if (b.name && !nodeByName.has(b.name)) nodeByName.set(b.name, b);
      }
    }
  });

  root.traverse((obj) => {
    if (obj.name === 'Mouth3DCavityContents' && obj.userData?.mouthMetrics) {
      metrics = { ...DEFAULT_METRICS, ...(obj.userData.mouthMetrics as Partial<MouthMorphMetrics>) };
    } else if (obj.name === 'Mouth3DLowerTeeth') {
      lowerTeeth = obj;
    } else if (obj.name === 'Mouth3DUpperTeeth') {
      upperTeeth = obj;
    } else if (obj.name === 'Mouth3DTongue') {
      tongue = obj;
    } else if (obj.name === 'CharOpenMouth' || (obj.name === 'CharMouth' && !fallbackFlatMouth)) {
      fallbackFlatMouth = obj;
    }

    if (obj.userData?._isProceduralFaceBone || obj.userData?._isProceduralFaceMesh) {
      return;
    }
    const isBoneLike = Boolean((obj as THREE.Bone).isBone) || skeletonBoneSet.has(obj);
    if (isBoneLike) {
      const low = obj.name.toLowerCase();
      if (!detectedHeadBone && low.includes('head') && !low.includes('end') && !low.includes('top') && !low.includes('nub')) {
        detectedHeadBone = obj;
      }
      const jScore = scoreJawBoneName(obj.name);
      if (jScore > bestJawScore) {
        bestJawScore = jScore;
        fallbackJawBone = obj;
      } else if (isTeethBoneName(obj.name)) {
        detectedTeethBones.push(obj);
      } else if (isTongueBoneName(obj.name)) {
        detectedTongueBones.push(obj);
      }
    }

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      if (mesh.geometry.userData?.mouthMetrics) {
        metrics = { ...DEFAULT_METRICS, ...(mesh.geometry.userData.mouthMetrics as Partial<MouthMorphMetrics>) };
      }
      candidateMeshes.push(mesh);
    }
  });

  // Honor explicit user boneMap overrides for facial bones (works for any bone name or node)
  if (boneMap?.jaw) {
    const explicitJaw = nodeByName.get(boneMap.jaw);
    if (explicitJaw) fallbackJawBone = explicitJaw;
  }

  // Sort external tongue bones so root comes first and tip comes last (e.g. Tongue01 -> Tongue02 -> Tongue03)
  detectedTongueBones.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (boneMap?.tongue) {
    const explicitTongue = nodeByName.get(boneMap.tongue);
    if (explicitTongue) {
      const idx = detectedTongueBones.indexOf(explicitTongue);
      if (idx > 0) detectedTongueBones.splice(idx, 1);
      if (idx !== 0) detectedTongueBones.unshift(explicitTongue);
    }
  }

  // Identify upper vs lower teeth bones (CC_Base_Teeth01 = Upper, CC_Base_Teeth02 = Lower; fallback by world Y)
  let upperTeethBone: THREE.Object3D | null = boneMap?.upperTeeth ? (nodeByName.get(boneMap.upperTeeth) ?? null) : null;
  let lowerTeethBone: THREE.Object3D | null = boneMap?.lowerTeeth ? (nodeByName.get(boneMap.lowerTeeth) ?? null) : null;
  for (const tb of detectedTeethBones) {
    const low = tb.name.toLowerCase();
    if (!upperTeethBone && /(upper|top|teeth0?1|tooth0?1|teeth_?u\b|tooth_?u\b)/.test(low)) {
      upperTeethBone = tb;
    } else if (!lowerTeethBone && /(lower|bottom|teeth0?2|tooth0?2|teeth_?d\b|tooth_?d\b)/.test(low)) {
      lowerTeethBone = tb;
    }
  }
  if ((!upperTeethBone || !lowerTeethBone) && detectedTeethBones.length > 0) {
    charRoot.updateWorldMatrix(true, true);
    const remaining = detectedTeethBones.filter((b) => b !== upperTeethBone && b !== lowerTeethBone);
    remaining.sort((a, b) => {
      a.getWorldPosition(_tmpAxis);
      b.getWorldPosition(_tmpAxisB);
      return _tmpAxisB.y - _tmpAxis.y; // higher world Y first -> upper teeth
    });
    if (!upperTeethBone && remaining.length > 0) upperTeethBone = remaining.shift()!;
    if (!lowerTeethBone && remaining.length > 0) lowerTeethBone = remaining.shift()!;
  }

  // Ensure 3D teeth & tongue meshes always have the lip-sync morph targets (even on pre-exported GLBs)
  const ensurePartMorphs = (obj: THREE.Object3D | null, kind: 'upperTeeth' | 'lowerTeeth' | 'tongue') => {
    const mesh = obj as THREE.Mesh | null;
    if (!mesh || !mesh.isMesh || !mesh.geometry) return;
    const missingLowerCurve =
      kind === 'lowerTeeth' &&
      !mesh.geometry.morphAttributes?.position?.some((attr) => attr.name === 'mouthLowerCurve');
    if (!hasNativeMouthMorphs(mesh.geometry) || missingLowerCurve) {
      if (kind === 'upperTeeth') {
        attachTeethSpeechMorphTargets(mesh.geometry, metrics, false);
      } else if (kind === 'lowerTeeth') {
        attachTeethSpeechMorphTargets(mesh.geometry, metrics, true);
      } else {
        attachTongueSpeechMorphTargets(mesh.geometry, metrics);
      }
      mesh.updateMorphTargets();
    }
  };
  ensurePartMorphs(upperTeeth, 'upperTeeth');
  ensurePartMorphs(lowerTeeth, 'lowerTeeth');
  ensurePartMorphs(tongue, 'tongue');

  let hasNativeMouth = false;
  let hasExternalJawOpenMorph = false;
  const directMorphIndexMap = new Map<string, { mesh: THREE.Mesh; idx: number }[]>();

  for (let i = 0; i < candidateMeshes.length; i++) {
    const mesh = candidateMeshes[i];
    const posMorphs = mesh.geometry.morphAttributes?.position;
    if (posMorphs && posMorphs.length > 0 && (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences)) {
      mesh.updateMorphTargets();
    }
    const dict = mesh.morphTargetDictionary;
    if (dict && mesh.morphTargetInfluences) {
      const indices: Record<MouthMorphTargetName, number> = {
        mouthClose: dict.mouthClose ?? -1,
        mouthOpenAh: dict.mouthOpenAh ?? -1,
        mouthRoundOo: dict.mouthRoundOo ?? -1,
        mouthWideEe: dict.mouthWideEe ?? -1,
        mouthSmile: dict.mouthSmile ?? -1,
        mouthSnarl: dict.mouthSnarl ?? -1,
        mouthUpperCurve: dict.mouthUpperCurve ?? -1,
        mouthScale: dict.mouthScale ?? -1,
      };
      const mouthLowerCurveIdx = dict.mouthLowerCurve ?? -1;
      const hasNative = MOUTH_MORPH_TARGET_NAMES.some((n) => indices[n] >= 0) || mouthLowerCurveIdx >= 0;
      if (hasNative) hasNativeMouth = true;

      if (!hasNative) {
        for (const [rawName, idx] of Object.entries(dict)) {
          if (isSynthMorphName(rawName)) continue;
          let list = directMorphIndexMap.get(rawName);
          if (!list) {
            list = [];
            directMorphIndexMap.set(rawName, list);
          }
          list.push({ mesh, idx });
        }
      }

      const nonSynthDict: Record<string, number> = {};
      for (const [rawName, idx] of Object.entries(dict)) {
        if (!isSynthMorphName(rawName)) nonSynthDict[rawName] = idx;
      }
      const ext = hasNative ? createEmptyExternalChannels() : classifyExternalMouthMorphs(nonSynthDict);
      if (ext.open.length > 0) hasExternalJawOpenMorph = true;

      if (hasNative || hasAnyExternalMorph(ext)) {
        morphBindings.push({
          mesh,
          indices,
          mouthLowerCurveIdx,
          hasNative,
          ext,
        });
      }
    }
  }

  // Preserve original rest transforms in userData so repeated controller creations never drift
  const captureRest = (
    obj: THREE.Object3D | null
  ): { pos: THREE.Vector3; rotX: number; scale: THREE.Vector3 } => {
    if (!obj) {
      return {
        pos: new THREE.Vector3(),
        rotX: 0,
        scale: new THREE.Vector3(1, 1, 1),
      };
    }
    if (!obj.userData._mouthAnimRestPos) {
      obj.userData._mouthAnimRestPos = obj.position.clone();
      obj.userData._mouthAnimRestRotX = obj.rotation.x;
      obj.userData._mouthAnimRestScale = obj.scale.clone();
    }
    return {
      pos: (obj.userData._mouthAnimRestPos as THREE.Vector3).clone(),
      rotX: obj.userData._mouthAnimRestRotX as number,
      scale: (obj.userData._mouthAnimRestScale as THREE.Vector3).clone(),
    };
  };

  const lowerRest = captureRest(lowerTeeth);
  const upperRest = captureRest(upperTeeth);
  const tongueRest = captureRest(tongue);
  const flatRest = captureRest(fallbackFlatMouth);
  const jawRest = captureRest(fallbackJawBone);

  const charHeight = (() => {
    const box = new THREE.Box3().setFromObject(charRoot);
    const h = box.isEmpty() ? 1.8 : box.getSize(_tmpAxis).y;
    return THREE.MathUtils.clamp(h, 0.3, 6.0);
  })();
  const teethWorldTravel = charHeight * 0.03; // ~5.4cm on a 1.8m character (full up/down & fwd/back range)
  const tongueWorldTravel = charHeight * 0.022;

  const jawRig = fallbackJawBone ? captureExternalBoneRigPart(fallbackJawBone, charRoot, teethWorldTravel) : null;
  const upperTeethBoneRig =
    !upperTeeth && upperTeethBone ? captureExternalBoneRigPart(upperTeethBone, charRoot, teethWorldTravel) : null;
  const lowerTeethBoneRig =
    !lowerTeeth && lowerTeethBone ? captureExternalBoneRigPart(lowerTeethBone, charRoot, teethWorldTravel) : null;
  const tongueBones = !tongue
    ? detectedTongueBones.map((b) => captureExternalBoneRigPart(b, charRoot, tongueWorldTravel))
    : [];

  // Reallusion CC4/CC5 rigs (CC_Base_JawRoot) rely on jaw bone rotation alongside Jaw_Open / V_Open morphs
  // to open the chin, lower teeth, and tongue properly.
  const isCCBaseHybrid =
    jawRig !== null &&
    !hasNativeMouth &&
    /^cc_base_jaw/i.test(jawRig.bone.name);

  // Automatic Procedural Mesh-Jaw fallback for external GLBs (e.g. Tripo AI ActorCore) that have
  // 0 mouth shape keys AND either no jaw bone or a jaw bone with 0 skinned vertices.
  const boneVertexCounts = computeSkinnedBoneVertexCounts(root);
  const jawVertCount = fallbackJawBone ? (boneVertexCounts.get(fallbackJawBone.name) ?? 0) : 0;
  const meshJawMode = meshJawRig?.mode ?? 'auto';
  const canAttachMeshJaw =
    !hasNativeMouth &&
    !fallbackFlatMouth &&
    morphBindings.length === 0 &&
    directMorphIndexMap.size === 0;
  const shouldAttachMeshJaw =
    canAttachMeshJaw &&
    (meshJawMode === 'on' || (meshJawMode === 'auto' && (!fallbackJawBone || jawVertCount === 0)));

  let synthMeshJawBindings: SynthMeshJawBinding[] = [];
  if (shouldAttachMeshJaw) {
    const resolvedHeadBone =
      (boneMap?.head ? nodeByName.get(boneMap.head) : null) ?? detectedHeadBone;
    synthMeshJawBindings = buildSynthMeshJawBindings(
      candidateMeshes,
      root,
      charRoot,
      resolvedHeadBone,
      meshJawRig
    );
  } else {
    clearSynthMeshJawTargets(root);
  }

  const hasActiveTarget =
    morphBindings.length > 0 ||
    synthMeshJawBindings.length > 0 ||
    directMorphIndexMap.size > 0 ||
    upperTeeth !== null ||
    lowerTeeth !== null ||
    upperTeethBoneRig !== null ||
    lowerTeethBoneRig !== null ||
    tongue !== null ||
    fallbackFlatMouth !== null ||
    fallbackJawBone !== null ||
    tongueBones.length > 0;

  return {
    morphBindings,
    synthMeshJawBindings,
    hasNativeMouth,
    hasExternalJawOpenMorph,
    isCCBaseHybrid,
    lowerTeeth,
    lowerTeethRestPos: lowerRest.pos,
    lowerTeethRestRotX: lowerRest.rotX,
    lowerTeethRestScale: lowerRest.scale,
    upperTeeth,
    upperTeethRestPos: upperRest.pos,
    upperTeethRestRotX: upperRest.rotX,
    upperTeethRestScale: upperRest.scale,
    tongue,
    tongueRestPos: tongueRest.pos,
    tongueRestRotX: tongueRest.rotX,
    metrics,
    fallbackFlatMouth,
    fallbackFlatMouthRestScale: flatRest.scale,
    fallbackFlatMouthRestPosY: flatRest.pos.y,
    fallbackJawBone,
    fallbackJawRestRotX: jawRest.rotX,
    jawRig,
    upperTeethBoneRig,
    lowerTeethBoneRig,
    tongueBones,
    forceDriveJawBone: null,
    flipJawAxis: false,
    jawHingeAxis: 'auto',
    curClose: 0,
    curOpenAh: 0,
    curRoundOo: 0,
    curWideEe: 0,
    curSmile: 0,
    curSnarl: 0,
    curUpperMouthCurve: 0,
    curUpperTeethCurve: 0,
    curLowerTeethCurve: 0,
    curMouthSize: 0,
    curTeeth: 0,
    curPursed: 0,
    curUpperTeeth: 0,
    curLowerTeeth: 0,
    curUpperTeethDepth: 0,
    curLowerTeethDepth: 0,
    curUpperTeethThickness: 0,
    curLowerTeethThickness: 0,
    curUpperTeethWidth: 0,
    curLowerTeethWidth: 0,
    curUpperTeethSize: 0,
    curLowerTeethSize: 0,
    upperTeethRootY: teethBoundY(upperTeeth, 'max'),
    lowerTeethRootY: teethBoundY(lowerTeeth, 'min'),
    curTongueWidth: 0,
    curTongueRootWidth: 0,
    curTongueTipWidth: 0,
    curTongueSize: 0,
    curTongueOut: 0,
    curTongueLift: 0,
    curTongueTip: 0,
    curJawForward: 0,
    curLipFlatten: 0,
    curUpperLipPurse: 0,
    curLowerLipPurse: 0,
    curMouthFunnelO: 0,
    curUpperLipRoll: 0,
    curLowerLipRoll: 0,
    curUpperLipRaise: 0,
    curLowerLipRaise: 0,
    curCheekPuff: 0,
    curUpperTeethPitch: 0,
    curLowerTeethPitch: 0,
    directMorphIndexMap,
    curMorphOverrides: new Map(),
    curJawDirect: 0,
    curDirectMix: 0,
    hasActiveTarget,
  };
}

function setAllMorphIndices(inf: number[], indices: number[], value: number) {
  const v = THREE.MathUtils.clamp(value, 0, 1.35);
  for (let i = 0; i < indices.length; i++) {
    inf[indices[i]] = v;
  }
}

/**
 * Smoothly applies the sampled `SpeechVisemeFrame` onto sculpted mouth morph targets,
 * CC4/CC5/ARKit/VRM external blendshapes, synchronized 3D upper teeth, lower teeth & tongue,
 * CC_Base_JawRoot / Tongue bones, or fallback flat mouth.
 * Zero heap allocations per call.
 */
export function applySpeechVisemeToMouth(
  targets: MouthAnimTargets,
  frame: SpeechVisemeFrame,
  dt: number
): void {
  if (!targets.hasActiveTarget) return;

  const safeDt = Math.min(Math.max(dt, 0.001), 0.1);

  const rawClose = frame.isSpeaking ? THREE.MathUtils.clamp(frame.close, 0, 1) : 0;
  const openAhIn = frame.isSpeaking ? THREE.MathUtils.clamp(frame.openAh, 0, 1.4) : 0;
  const funnelOIn = frame.isSpeaking ? THREE.MathUtils.clamp(frame.mouthFunnelO ?? 0, 0, 1) : 0;
  const explicitOpenYield = THREE.MathUtils.clamp(openAhIn * 1.4 + funnelOIn * 0.9, 0, 1);
  const tgtClose = rawClose * (1 - explicitOpenYield * 0.85);
  const openFade = 1 - tgtClose;
  const pursedIn = frame.isSpeaking ? THREE.MathUtils.clamp(frame.pursed ?? 0, 0, 1) : 0;
  const tgtUpperLipPurse = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperLipPurse ?? 0, 0, 1) : 0;
  const tgtLowerLipPurse = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerLipPurse ?? 0, 0, 1) : 0;
  const purseMix = Math.max(pursedIn, (tgtUpperLipPurse + tgtLowerLipPurse) * 0.5);
  const tgtOpenAh = frame.isSpeaking ? THREE.MathUtils.clamp(openAhIn + funnelOIn * 0.25, 0, 1.4) * openFade * (1 - purseMix * 0.85) : 0;
  const tgtRoundOo = frame.isSpeaking ? THREE.MathUtils.clamp(frame.roundOo + purseMix * 0.9 + funnelOIn * 0.85, 0, 1.4) * openFade : 0;
  const tgtWideEe = frame.isSpeaking ? THREE.MathUtils.clamp(frame.wideEe, 0, 1.4) * openFade * (1 - purseMix) : 0;
  const tgtLipFlatten = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lipFlatten ?? 0, 0, 1) : 0;
  const tgtSmile = frame.isSpeaking ? THREE.MathUtils.clamp(frame.smile, 0, 1.4) * (1 - purseMix * 0.8) * (1 - tgtLipFlatten * 0.75) : 0;
  const snarlIn = THREE.MathUtils.clamp(frame.snarl, -1, 1);
  const tgtSnarl = frame.isSpeaking ? snarlIn * openFade : 0;
  const upperMouthCurveIn = THREE.MathUtils.clamp(frame.upperMouthCurve ?? 0, -1, 1.35);
  const tgtUpperMouthCurve = frame.isSpeaking ? upperMouthCurveIn * openFade : 0;
  const upperTeethCurveIn = THREE.MathUtils.clamp(frame.upperTeethCurve ?? 0, -1, 1.35);
  const tgtUpperTeethCurve = frame.isSpeaking ? upperTeethCurveIn * openFade : 0;
  const lowerTeethCurveIn = THREE.MathUtils.clamp(frame.lowerTeethCurve ?? 0, -1.35, 1.35);
  const tgtLowerTeethCurve = frame.isSpeaking ? lowerTeethCurveIn * openFade : 0;
  const mouthSizeIn = THREE.MathUtils.clamp(frame.mouthSize ?? 0, -0.65, 0.55);
  const tgtMouthSize = frame.isSpeaking ? mouthSizeIn : 0;
  const tgtTeeth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.teeth ?? 0, 0, 1.4) * openFade : 0;
  const tgtUpperTeeth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeeth ?? 0, -1, 1) : 0;
  const tgtLowerTeeth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeeth ?? 0, -1, 1) : 0;
  const tgtUpperTeethDepth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeethDepth ?? 0, -1, 1) : 0;
  const tgtLowerTeethDepth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeethDepth ?? 0, -1, 1) : 0;
  const tgtUpperTeethThickness = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeethThickness ?? 0, -1, 1) : 0;
  const tgtLowerTeethThickness = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeethThickness ?? 0, -1, 1) : 0;
  const tgtUpperTeethWidth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeethWidth ?? 0, -1, 1) : 0;
  const tgtLowerTeethWidth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeethWidth ?? 0, -1, 1) : 0;
  const tgtUpperTeethSize = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeethSize ?? 0, -1, 1) : 0;
  const tgtLowerTeethSize = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeethSize ?? 0, -1, 1) : 0;
  const tgtUpperTeethPitch = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperTeethPitch ?? 0, -1, 1) : 0;
  const tgtLowerTeethPitch = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerTeethPitch ?? 0, -1, 1) : 0;
  const tgtTongueWidth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueWidth ?? 0, -1, 1) : 0;
  const tgtTongueRootWidth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueRootWidth ?? 0, -1, 1) : 0;
  const tgtTongueTipWidth = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueTipWidth ?? 0, -1, 1) : 0;
  const tgtTongueSize = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueSize ?? 0, -1, 1) : 0;
  const tgtTongueOut = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueOut ?? 0, -1, 1) : 0;
  const tgtTongueLift = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueLift ?? 0, -1, 1) : 0;
  const tgtTongueTip = frame.isSpeaking ? THREE.MathUtils.clamp(frame.tongueTip ?? 0, -1, 1) : 0;
  const tgtJawForward = frame.isSpeaking ? THREE.MathUtils.clamp(frame.jawForward ?? 0, -1, 1) : 0;
  const tgtUpperLipRoll = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperLipRoll ?? 0, -1, 1) : 0;
  const tgtLowerLipRoll = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerLipRoll ?? 0, -1, 1) : 0;
  const tgtUpperLipRaise = frame.isSpeaking ? THREE.MathUtils.clamp(frame.upperLipRaise ?? 0, -1, 1) : 0;
  const tgtLowerLipRaise = frame.isSpeaking ? THREE.MathUtils.clamp(frame.lowerLipRaise ?? 0, -1, 1) : 0;
  const tgtCheekPuff = frame.isSpeaking ? THREE.MathUtils.clamp(frame.cheekPuff ?? 0, -0.35, 1) : 0;

  // Crisp responsive attack so consonants/vowels articulate clearly; smooth release without micro-chatter
  const dampRate = (cur: number, tgt: number) => (tgt > cur ? 44 : 32);
  const sliderDampRate = 38;

  targets.curClose = THREE.MathUtils.damp(targets.curClose, tgtClose, dampRate(targets.curClose, tgtClose), safeDt);
  targets.curOpenAh = THREE.MathUtils.damp(targets.curOpenAh, tgtOpenAh, dampRate(targets.curOpenAh, tgtOpenAh), safeDt);
  targets.curRoundOo = THREE.MathUtils.damp(targets.curRoundOo, tgtRoundOo, dampRate(targets.curRoundOo, tgtRoundOo), safeDt);
  targets.curWideEe = THREE.MathUtils.damp(targets.curWideEe, tgtWideEe, dampRate(targets.curWideEe, tgtWideEe), safeDt);
  targets.curSmile = THREE.MathUtils.damp(targets.curSmile, tgtSmile, dampRate(targets.curSmile, tgtSmile), safeDt);
  targets.curSnarl = THREE.MathUtils.damp(targets.curSnarl, tgtSnarl, dampRate(targets.curSnarl, tgtSnarl), safeDt);
  targets.curUpperMouthCurve = THREE.MathUtils.damp(
    targets.curUpperMouthCurve,
    tgtUpperMouthCurve,
    dampRate(targets.curUpperMouthCurve, tgtUpperMouthCurve),
    safeDt
  );
  targets.curUpperTeethCurve = THREE.MathUtils.damp(
    targets.curUpperTeethCurve,
    tgtUpperTeethCurve,
    dampRate(targets.curUpperTeethCurve, tgtUpperTeethCurve),
    safeDt
  );
  targets.curLowerTeethCurve = THREE.MathUtils.damp(
    targets.curLowerTeethCurve,
    tgtLowerTeethCurve,
    dampRate(targets.curLowerTeethCurve, tgtLowerTeethCurve),
    safeDt
  );
  targets.curMouthSize = THREE.MathUtils.damp(targets.curMouthSize, tgtMouthSize, sliderDampRate, safeDt);
  targets.curTeeth = THREE.MathUtils.damp(targets.curTeeth, tgtTeeth, dampRate(targets.curTeeth, tgtTeeth), safeDt);
  targets.curPursed = THREE.MathUtils.damp(targets.curPursed, purseMix, sliderDampRate, safeDt);
  targets.curUpperTeeth = THREE.MathUtils.damp(targets.curUpperTeeth, tgtUpperTeeth, sliderDampRate, safeDt);
  targets.curLowerTeeth = THREE.MathUtils.damp(targets.curLowerTeeth, tgtLowerTeeth, sliderDampRate, safeDt);
  targets.curUpperTeethDepth = THREE.MathUtils.damp(targets.curUpperTeethDepth, tgtUpperTeethDepth, sliderDampRate, safeDt);
  targets.curLowerTeethDepth = THREE.MathUtils.damp(targets.curLowerTeethDepth, tgtLowerTeethDepth, sliderDampRate, safeDt);
  targets.curUpperTeethThickness = THREE.MathUtils.damp(targets.curUpperTeethThickness, tgtUpperTeethThickness, sliderDampRate, safeDt);
  targets.curLowerTeethThickness = THREE.MathUtils.damp(targets.curLowerTeethThickness, tgtLowerTeethThickness, sliderDampRate, safeDt);
  targets.curUpperTeethWidth = THREE.MathUtils.damp(targets.curUpperTeethWidth, tgtUpperTeethWidth, sliderDampRate, safeDt);
  targets.curLowerTeethWidth = THREE.MathUtils.damp(targets.curLowerTeethWidth, tgtLowerTeethWidth, sliderDampRate, safeDt);
  targets.curUpperTeethSize = THREE.MathUtils.damp(targets.curUpperTeethSize, tgtUpperTeethSize, sliderDampRate, safeDt);
  targets.curLowerTeethSize = THREE.MathUtils.damp(targets.curLowerTeethSize, tgtLowerTeethSize, sliderDampRate, safeDt);
  targets.curUpperTeethPitch = THREE.MathUtils.damp(targets.curUpperTeethPitch, tgtUpperTeethPitch, sliderDampRate, safeDt);
  targets.curLowerTeethPitch = THREE.MathUtils.damp(targets.curLowerTeethPitch, tgtLowerTeethPitch, sliderDampRate, safeDt);
  targets.curTongueWidth = THREE.MathUtils.damp(targets.curTongueWidth, tgtTongueWidth, sliderDampRate, safeDt);
  targets.curTongueRootWidth = THREE.MathUtils.damp(targets.curTongueRootWidth, tgtTongueRootWidth, sliderDampRate, safeDt);
  targets.curTongueTipWidth = THREE.MathUtils.damp(targets.curTongueTipWidth, tgtTongueTipWidth, sliderDampRate, safeDt);
  targets.curTongueSize = THREE.MathUtils.damp(targets.curTongueSize, tgtTongueSize, sliderDampRate, safeDt);
  targets.curTongueOut = THREE.MathUtils.damp(targets.curTongueOut, tgtTongueOut, sliderDampRate, safeDt);
  targets.curTongueLift = THREE.MathUtils.damp(targets.curTongueLift, tgtTongueLift, sliderDampRate, safeDt);
  targets.curTongueTip = THREE.MathUtils.damp(targets.curTongueTip, tgtTongueTip, sliderDampRate, safeDt);
  targets.curJawForward = THREE.MathUtils.damp(targets.curJawForward, tgtJawForward, sliderDampRate, safeDt);
  targets.curLipFlatten = THREE.MathUtils.damp(targets.curLipFlatten, tgtLipFlatten, sliderDampRate, safeDt);
  targets.curUpperLipPurse = THREE.MathUtils.damp(targets.curUpperLipPurse, tgtUpperLipPurse, sliderDampRate, safeDt);
  targets.curLowerLipPurse = THREE.MathUtils.damp(targets.curLowerLipPurse, tgtLowerLipPurse, sliderDampRate, safeDt);
  targets.curMouthFunnelO = THREE.MathUtils.damp(targets.curMouthFunnelO, funnelOIn, sliderDampRate, safeDt);
  targets.curUpperLipRoll = THREE.MathUtils.damp(targets.curUpperLipRoll, tgtUpperLipRoll, sliderDampRate, safeDt);
  targets.curLowerLipRoll = THREE.MathUtils.damp(targets.curLowerLipRoll, tgtLowerLipRoll, sliderDampRate, safeDt);
  targets.curUpperLipRaise = THREE.MathUtils.damp(targets.curUpperLipRaise, tgtUpperLipRaise, sliderDampRate, safeDt);
  targets.curLowerLipRaise = THREE.MathUtils.damp(targets.curLowerLipRaise, tgtLowerLipRaise, sliderDampRate, safeDt);
  targets.curCheekPuff = THREE.MathUtils.damp(targets.curCheekPuff, tgtCheekPuff, sliderDampRate, safeDt);

  // Snap tiny residuals cleanly to exact 0 when silent so resting pose stays pristine
  if (!frame.isSpeaking) {
    if (targets.curClose < 1e-4) targets.curClose = 0;
    if (targets.curOpenAh < 1e-4) targets.curOpenAh = 0;
    if (targets.curRoundOo < 1e-4) targets.curRoundOo = 0;
    if (targets.curWideEe < 1e-4) targets.curWideEe = 0;
    if (targets.curSmile < 1e-4) targets.curSmile = 0;
    if (Math.abs(targets.curSnarl) < 1e-4) targets.curSnarl = 0;
    if (Math.abs(targets.curUpperMouthCurve) < 1e-4) targets.curUpperMouthCurve = 0;
    if (Math.abs(targets.curUpperTeethCurve) < 1e-4) targets.curUpperTeethCurve = 0;
    if (Math.abs(targets.curLowerTeethCurve) < 1e-4) targets.curLowerTeethCurve = 0;
    if (Math.abs(targets.curMouthSize) < 1e-4) targets.curMouthSize = 0;
    if (targets.curTeeth < 1e-4) targets.curTeeth = 0;
    if (targets.curPursed < 1e-4) targets.curPursed = 0;
    if (Math.abs(targets.curUpperTeeth) < 1e-4) targets.curUpperTeeth = 0;
    if (Math.abs(targets.curLowerTeeth) < 1e-4) targets.curLowerTeeth = 0;
    if (Math.abs(targets.curUpperTeethDepth) < 1e-4) targets.curUpperTeethDepth = 0;
    if (Math.abs(targets.curLowerTeethDepth) < 1e-4) targets.curLowerTeethDepth = 0;
    if (Math.abs(targets.curUpperTeethThickness) < 1e-4) targets.curUpperTeethThickness = 0;
    if (Math.abs(targets.curLowerTeethThickness) < 1e-4) targets.curLowerTeethThickness = 0;
    if (Math.abs(targets.curUpperTeethWidth) < 1e-4) targets.curUpperTeethWidth = 0;
    if (Math.abs(targets.curLowerTeethWidth) < 1e-4) targets.curLowerTeethWidth = 0;
    if (Math.abs(targets.curUpperTeethSize) < 1e-4) targets.curUpperTeethSize = 0;
    if (Math.abs(targets.curLowerTeethSize) < 1e-4) targets.curLowerTeethSize = 0;
    if (Math.abs(targets.curUpperTeethPitch) < 1e-4) targets.curUpperTeethPitch = 0;
    if (Math.abs(targets.curLowerTeethPitch) < 1e-4) targets.curLowerTeethPitch = 0;
    if (Math.abs(targets.curTongueWidth) < 1e-4) targets.curTongueWidth = 0;
    if (Math.abs(targets.curTongueRootWidth) < 1e-4) targets.curTongueRootWidth = 0;
    if (Math.abs(targets.curTongueTipWidth) < 1e-4) targets.curTongueTipWidth = 0;
    if (Math.abs(targets.curTongueSize) < 1e-4) targets.curTongueSize = 0;
    if (Math.abs(targets.curTongueOut) < 1e-4) targets.curTongueOut = 0;
    if (Math.abs(targets.curTongueLift) < 1e-4) targets.curTongueLift = 0;
    if (Math.abs(targets.curTongueTip) < 1e-4) targets.curTongueTip = 0;
    if (Math.abs(targets.curJawForward) < 1e-4) targets.curJawForward = 0;
    if (Math.abs(targets.curLipFlatten) < 1e-4) targets.curLipFlatten = 0;
    if (Math.abs(targets.curUpperLipPurse) < 1e-4) targets.curUpperLipPurse = 0;
    if (Math.abs(targets.curLowerLipPurse) < 1e-4) targets.curLowerLipPurse = 0;
    if (Math.abs(targets.curMouthFunnelO) < 1e-4) targets.curMouthFunnelO = 0;
    if (Math.abs(targets.curUpperLipRoll) < 1e-4) targets.curUpperLipRoll = 0;
    if (Math.abs(targets.curLowerLipRoll) < 1e-4) targets.curLowerLipRoll = 0;
    if (Math.abs(targets.curUpperLipRaise) < 1e-4) targets.curUpperLipRaise = 0;
    if (Math.abs(targets.curLowerLipRaise) < 1e-4) targets.curLowerLipRaise = 0;
    if (Math.abs(targets.curCheekPuff) < 1e-4) targets.curCheekPuff = 0;
  }

  // Never let stale useDirectMorphs flags from saved viseme profiles silence bone-only / mesh-jaw rigs
  const hasDirectTargets =
    targets.directMorphIndexMap.size > 0 || typeof frame.jawBoneAmount === 'number';
  const tgtDirectMix = frame.isSpeaking && frame.useDirectMorphs && hasDirectTargets ? 1 : 0;
  targets.curDirectMix = THREE.MathUtils.damp(targets.curDirectMix, tgtDirectMix, 55, safeDt);
  if (targets.curDirectMix < 1e-4) targets.curDirectMix = 0;
  else if (targets.curDirectMix > 0.9999) targets.curDirectMix = 1;

  const tgtJawDirect =
    frame.isSpeaking && typeof frame.jawBoneAmount === 'number'
      ? THREE.MathUtils.clamp(frame.jawBoneAmount, 0, 1.35)
      : 0;
  targets.curJawDirect = THREE.MathUtils.damp(
    targets.curJawDirect,
    tgtJawDirect,
    dampRate(targets.curJawDirect, tgtJawDirect),
    safeDt
  );
  if (targets.curJawDirect < 1e-4) targets.curJawDirect = 0;

  const effScale = Math.max(0.35, 1 + targets.curMouthSize);
  const extIntensity = THREE.MathUtils.clamp(frame.mouthIntensity ?? 1, 0.15, 1.5);
  const autoScale = (1 - targets.curDirectMix) * extIntensity;

  // Clear previously-active direct override indices before writing auto channels so dragging sliders down
  // or crossfading Direct <-> Auto never leaves stale non-ext morph weights on the mesh.
  if (!targets.hasNativeMouth && targets.curMorphOverrides.size > 0) {
    targets.curMorphOverrides.forEach((_val, key) => {
      const bindings = targets.directMorphIndexMap.get(key);
      if (!bindings) return;
      for (let bIdx = 0; bIdx < bindings.length; bIdx++) {
        const { mesh, idx } = bindings[bIdx];
        if (mesh.morphTargetInfluences) mesh.morphTargetInfluences[idx] = 0;
      }
    });
  }

  // 1. Update GPU morph target influences on OrganicBodyMesh, Mouth3DUpperTeeth, Mouth3DLowerTeeth, Mouth3DTongue, or external CC5/ARKit/VRM meshes
  for (let i = 0; i < targets.morphBindings.length; i++) {
    const b = targets.morphBindings[i];
    const inf = b.mesh.morphTargetInfluences;
    if (!inf) continue;

    if (b.hasNative) {
      // Keep Character Maker 3D tongue still during speech (only scale with explicit mouthSize)
      if (b.mesh.name === 'Mouth3DTongue') {
        if (b.indices.mouthScale >= 0) inf[b.indices.mouthScale] = effScale - 1;
        if (b.indices.mouthClose >= 0) inf[b.indices.mouthClose] = 0;
        if (b.indices.mouthOpenAh >= 0) inf[b.indices.mouthOpenAh] = 0;
        if (b.indices.mouthRoundOo >= 0) inf[b.indices.mouthRoundOo] = 0;
        if (b.indices.mouthWideEe >= 0) inf[b.indices.mouthWideEe] = 0;
        if (b.indices.mouthSmile >= 0) inf[b.indices.mouthSmile] = 0;
        if (b.indices.mouthSnarl >= 0) inf[b.indices.mouthSnarl] = 0;
        if (b.indices.mouthUpperCurve >= 0) inf[b.indices.mouthUpperCurve] = 0;
        if (b.mouthLowerCurveIdx >= 0) inf[b.mouthLowerCurveIdx] = 0;
        continue;
      }
      // Exact proportional scaling around mouth center:
      // P_scaled - C = effScale * (P_rest - C + sum w_i * d_i) = (P_rest - C) + (effScale - 1) * (P_rest - C) + sum (effScale * w_i) * d_i
      if (b.indices.mouthScale >= 0) inf[b.indices.mouthScale] = effScale - 1;
      if (b.indices.mouthClose >= 0) inf[b.indices.mouthClose] = targets.curClose * effScale;
      if (b.indices.mouthOpenAh >= 0) inf[b.indices.mouthOpenAh] = targets.curOpenAh * effScale;
      if (b.indices.mouthRoundOo >= 0) inf[b.indices.mouthRoundOo] = targets.curRoundOo * effScale;
      if (b.indices.mouthWideEe >= 0) inf[b.indices.mouthWideEe] = targets.curWideEe * effScale;
      if (b.indices.mouthSmile >= 0) inf[b.indices.mouthSmile] = targets.curSmile * effScale;
      if (b.indices.mouthSnarl >= 0) inf[b.indices.mouthSnarl] = targets.curSnarl * effScale;
      if (b.indices.mouthUpperCurve >= 0) {
        if (b.mesh.name === 'Mouth3DUpperTeeth') {
          inf[b.indices.mouthUpperCurve] = targets.curUpperTeethCurve * effScale;
        } else if (b.mesh.name === 'Mouth3DLowerTeeth') {
          inf[b.indices.mouthUpperCurve] = 0;
        } else {
          inf[b.indices.mouthUpperCurve] = targets.curUpperMouthCurve * effScale;
        }
      }
      if (b.mouthLowerCurveIdx >= 0) {
        inf[b.mouthLowerCurveIdx] =
          b.mesh.name === 'Mouth3DLowerTeeth' ? targets.curLowerTeethCurve * effScale : 0;
      }
      continue;
    }

    // External GLB blendshapes (CC4/CC5 ExpressionSet 6, ARKit 52, VRM)
    // Scaled by autoScale = (1 - curDirectMix) * mouthIntensity so Direct Morph sculpts never fight auto presets.
    const ext = b.ext;
    const extAutoScale = autoScale * effScale;
    const rawOpenVal =
      targets.curOpenAh * 0.92 +
      targets.curRoundOo * 0.32 +
      targets.curWideEe * 0.22 +
      targets.curTeeth * 0.25 -
      targets.curClose * 0.65;
    if (ext.open.length > 0) {
      setAllMorphIndices(inf, ext.open, Math.min(1, rawOpenVal) * extAutoScale);
    }
    if (ext.openExtreme.length > 0) {
      setAllMorphIndices(inf, ext.openExtreme, Math.max(0, (rawOpenVal - 0.85) * 1.4) * extAutoScale);
    }
    if (ext.close.length > 0) {
      setAllMorphIndices(inf, ext.close, targets.curClose * autoScale);
    }
    if (ext.round.length > 0) {
      setAllMorphIndices(inf, ext.round, targets.curRoundOo * (1 - targets.curPursed * 0.35) * extAutoScale);
    }
    if (ext.pucker.length > 0) {
      const shrinkPurseBoost = Math.max(0, 1 - effScale) * 0.55;
      const enlargePurseDamp = effScale > 1 ? 1 / Math.sqrt(effScale) : 1;
      setAllMorphIndices(
        inf,
        ext.pucker,
        (Math.max(targets.curPursed, targets.curRoundOo * 0.6) * enlargePurseDamp + shrinkPurseBoost) * autoScale
      );
    }
    if (ext.wide.length > 0) {
      setAllMorphIndices(inf, ext.wide, targets.curWideEe * extAutoScale);
    }
    if (ext.smile.length > 0) {
      setAllMorphIndices(inf, ext.smile, targets.curSmile * extAutoScale);
    }
    if (ext.snarlUp.length > 0) {
      setAllMorphIndices(
        inf,
        ext.snarlUp,
        (Math.max(0, targets.curSnarl) +
          Math.max(0, targets.curUpperMouthCurve) * 0.75 +
          Math.max(0, targets.curUpperLipRaise) * 0.85 +
          targets.curTeeth * 0.35) *
          extAutoScale
      );
    }
    if (ext.snarlDown.length > 0) {
      setAllMorphIndices(
        inf,
        ext.snarlDown,
        (Math.max(0, -targets.curSnarl) +
          Math.max(0, -targets.curUpperMouthCurve) * 0.55 +
          Math.max(0, targets.curLipFlatten) * 0.3) *
          autoScale
      );
    }
    if (ext.lowerDrop.length > 0) {
      setAllMorphIndices(
        inf,
        ext.lowerDrop,
        (targets.curTeeth * 0.45 + targets.curOpenAh * 0.18 + Math.max(0, -targets.curLowerLipRaise) * 0.85) *
          autoScale
      );
    }
    if (ext.dental.length > 0) {
      setAllMorphIndices(inf, ext.dental, targets.curTeeth * 0.85 * autoScale);
    }
    if (ext.rollUpperIn.length > 0) {
      setAllMorphIndices(inf, ext.rollUpperIn, Math.max(0, targets.curUpperLipRoll) * autoScale);
    }
    if (ext.rollUpperOut.length > 0) {
      setAllMorphIndices(inf, ext.rollUpperOut, Math.max(0, -targets.curUpperLipRoll) * autoScale);
    }
    if (ext.rollLowerIn.length > 0) {
      setAllMorphIndices(inf, ext.rollLowerIn, Math.max(0, targets.curLowerLipRoll) * autoScale);
    }
    if (ext.rollLowerOut.length > 0) {
      setAllMorphIndices(inf, ext.rollLowerOut, Math.max(0, -targets.curLowerLipRoll) * autoScale);
    }
    if (ext.shrugUpper.length > 0) {
      setAllMorphIndices(
        inf,
        ext.shrugUpper,
        Math.max(Math.max(0, targets.curUpperLipRaise), Math.max(0, -targets.curUpperLipRaise) * 0.35) * autoScale
      );
    }
    if (ext.shrugLower.length > 0) {
      setAllMorphIndices(inf, ext.shrugLower, Math.max(0, targets.curLowerLipRaise) * autoScale);
    }
    if (ext.cheekPuff.length > 0) {
      setAllMorphIndices(inf, ext.cheekPuff, Math.max(0, targets.curCheekPuff) * autoScale);
    }
    if (ext.tongueOut.length > 0) {
      setAllMorphIndices(inf, ext.tongueOut, Math.max(0, targets.curTongueOut) * autoScale);
    }
    if (ext.tongueIn.length > 0) {
      setAllMorphIndices(inf, ext.tongueIn, Math.max(0, -targets.curTongueOut) * autoScale);
    }
    if (ext.tongueUp.length > 0) {
      setAllMorphIndices(
        inf,
        ext.tongueUp,
        Math.max(0, targets.curTongueLift + (ext.tongueTipUp.length === 0 ? targets.curTongueTip * 0.65 : 0)) * autoScale
      );
    }
    if (ext.tongueDown.length > 0) {
      setAllMorphIndices(
        inf,
        ext.tongueDown,
        Math.max(0, -targets.curTongueLift + (ext.tongueTipDown.length === 0 ? -targets.curTongueTip * 0.65 : 0)) * autoScale
      );
    }
    if (ext.tongueTipUp.length > 0) {
      setAllMorphIndices(inf, ext.tongueTipUp, Math.max(0, targets.curTongueTip) * autoScale);
    }
    if (ext.tongueTipDown.length > 0) {
      setAllMorphIndices(inf, ext.tongueTipDown, Math.max(0, -targets.curTongueTip) * autoScale);
    }
    if (ext.tongueWide.length > 0) {
      setAllMorphIndices(inf, ext.tongueWide, Math.max(0, targets.curTongueWidth) * autoScale);
    }
    if (ext.tongueNarrow.length > 0) {
      setAllMorphIndices(inf, ext.tongueNarrow, Math.max(0, -targets.curTongueWidth) * autoScale);
    }
    // CC5 Teeth offset morphs (Teeth_Up/Down/Fwd/Back_U & _D)
    if (ext.teethDownU.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethDownU,
        (Math.max(0, targets.curUpperTeeth) + Math.max(0, -targets.curUpperTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethUpU.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethUpU,
        (Math.max(0, -targets.curUpperTeeth) + Math.max(0, targets.curUpperTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethFwdU.length > 0) setAllMorphIndices(inf, ext.teethFwdU, Math.max(0, targets.curUpperTeethDepth) * autoScale);
    if (ext.teethBackU.length > 0) setAllMorphIndices(inf, ext.teethBackU, Math.max(0, -targets.curUpperTeethDepth) * autoScale);
    if (ext.teethUpD.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethUpD,
        (Math.max(0, targets.curLowerTeeth) + Math.max(0, targets.curLowerTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethDownD.length > 0) {
      setAllMorphIndices(
        inf,
        ext.teethDownD,
        (Math.max(0, -targets.curLowerTeeth) + Math.max(0, -targets.curLowerTeethCurve) * 0.35) * autoScale
      );
    }
    if (ext.teethFwdD.length > 0) setAllMorphIndices(inf, ext.teethFwdD, Math.max(0, targets.curLowerTeethDepth) * autoScale);
    if (ext.teethBackD.length > 0) setAllMorphIndices(inf, ext.teethBackD, Math.max(0, -targets.curLowerTeethDepth) * autoScale);
  }

  // 1b. Apply smooth direct native GLB shape-key overrides (e.g. artist-sculpted CC5/ARKit visemes)
  if (!targets.hasNativeMouth && targets.directMorphIndexMap.size > 0) {
    const incoming = frame.isSpeaking ? frame.morphOverrides : undefined;
    if (incoming) {
      for (const key in incoming) {
        if (!targets.curMorphOverrides.has(key) && targets.directMorphIndexMap.has(key)) {
          targets.curMorphOverrides.set(key, 0);
        }
      }
    }
    if (targets.curMorphOverrides.size > 0) {
      targets.curMorphOverrides.forEach((curVal, key) => {
        const rawTgt = incoming && typeof incoming[key] === 'number' ? incoming[key] : 0;
        const normKey = normalizeMorphKey(key);
        const isPurseOrTight =
          normKey.includes('pucker') ||
          normKey.includes('purse') ||
          normKey.includes('tight') ||
          normKey.includes('close') ||
          normKey.includes('press');
        const sizeMult = isPurseOrTight
          ? effScale < 1
            ? 1 + (1 - effScale) * 0.35
            : 1 / Math.sqrt(effScale)
          : effScale;
        const tgtVal = THREE.MathUtils.clamp(rawTgt * sizeMult, 0, 1.35);
        let nextVal = THREE.MathUtils.damp(curVal, tgtVal, dampRate(curVal, tgtVal), safeDt);
        if (tgtVal === 0 && nextVal < 1e-4) nextVal = 0;

        const bindings = targets.directMorphIndexMap.get(key);
        if (bindings) {
          for (let bIdx = 0; bIdx < bindings.length; bIdx++) {
            const { mesh, idx } = bindings[bIdx];
            const inf = mesh.morphTargetInfluences;
            if (!inf) continue;
            inf[idx] = Math.min(1.35, inf[idx] + nextVal);
          }
        }

        if (nextVal === 0 && tgtVal === 0) {
          targets.curMorphOverrides.delete(key);
        } else {
          targets.curMorphOverrides.set(key, nextVal);
        }
      });
    }
  }

  // 1c. Procedural Mesh-Jaw GPU morph fallback (for external GLBs with 0 mouth shape keys & unweighted/missing jaw bone)
  if (targets.synthMeshJawBindings.length > 0) {
    const dir = targets.flipJawAxis ? -1 : 1;
    const rawOpen =
      (targets.curOpenAh * 1.0 +
        targets.curRoundOo * 0.34 +
        targets.curWideEe * 0.24 +
        targets.curTeeth * 0.26 +
        Math.max(0, targets.curSnarl) * 0.14) *
      (1 - targets.curClose * 0.92);
    const openVal = THREE.MathUtils.clamp(rawOpen * extIntensity * effScale, 0, 1.45) * dir;
    const wideVal = THREE.MathUtils.clamp(targets.curWideEe * extIntensity * effScale, 0, 1.25);
    const roundVal = THREE.MathUtils.clamp(
      Math.max(targets.curRoundOo, targets.curPursed * 0.9) * extIntensity * effScale,
      0,
      1.25
    );
    const smileVal = THREE.MathUtils.clamp(targets.curSmile * extIntensity * effScale, 0, 1.25);
    for (let i = 0; i < targets.synthMeshJawBindings.length; i++) {
      const sb = targets.synthMeshJawBindings[i];
      const inf = sb.mesh.morphTargetInfluences;
      if (!inf) continue;
      if (sb.openIdx >= 0) inf[sb.openIdx] = openVal;
      if (sb.wideIdx >= 0) inf[sb.wideIdx] = wideVal;
      if (sb.roundIdx >= 0) inf[sb.roundIdx] = roundVal;
      if (sb.smileIdx >= 0) inf[sb.smileIdx] = smileVal;
    }
  }

  // 2. Synchronize sculpted 3D upper teeth, lower teeth & tongue rigid baseline inside Mouth3DCavityContents
  const { openTravel, closeTravel, dropHeight, vCorner, effSmile = 0.006 } = targets.metrics;
  const vMouthCenter = vCorner - 0.5 * (effSmile + dropHeight);

  if (targets.upperTeeth) {
    const upperLiftY =
      (targets.curOpenAh * (openTravel * 0.06) +
        targets.curTeeth * (openTravel * 0.12) -
        targets.curClose * (dropHeight * 0.05)) *
      effScale;
    const upperSizeScale = Math.max(0.2, 1 + targets.curUpperTeethSize * 0.6);
    const upperWidthScale = Math.max(0.2, 1 + targets.curUpperTeethWidth * 0.6);
    const upperHeightScale = Math.max(0.1, 1 + targets.curUpperTeethThickness * 0.9);
    const upperScaleX = upperSizeScale * upperWidthScale;
    const upperScaleY = upperSizeScale * upperHeightScale;
    const upperScaleZ = upperSizeScale;
    const upperMorphedRootY = vMouthCenter + effScale * (targets.upperTeethRootY - vMouthCenter);
    targets.upperTeeth.scale.set(
      targets.upperTeethRestScale.x * upperScaleX,
      targets.upperTeethRestScale.y * upperScaleY,
      targets.upperTeethRestScale.z * upperScaleZ
    );
    targets.upperTeeth.position.set(
      targets.upperTeethRestPos.x,
      targets.upperTeethRestPos.y +
        upperLiftY +
        targets.curUpperTeeth * -dropHeight * 0.9 * effScale +
        upperMorphedRootY * targets.upperTeethRestScale.y * (1 - upperScaleY),
      targets.upperTeethRestPos.z + targets.curUpperTeethDepth * dropHeight * 0.9 * effScale
    );
    targets.upperTeeth.rotation.x =
      targets.upperTeethRestRotX - targets.curOpenAh * 0.04 + targets.curClose * 0.03 - targets.curUpperTeethPitch * 0.42;
  }

  // Lower jaw vertical displacement in mouth-local V (+Y is up, -Y is down)
  const lowerRigidDropY =
    targets.curOpenAh * (openTravel * 0.22) + targets.curTeeth * (openTravel * 0.12);
  const lowerRigidRiseClose = targets.curClose * Math.min(closeTravel * 0.2, dropHeight * 0.2);
  const netLowerRigidY = (lowerRigidRiseClose - lowerRigidDropY) * effScale;

  if (targets.lowerTeeth) {
    const lowerSizeScale = Math.max(0.2, 1 + targets.curLowerTeethSize * 0.6);
    const lowerWidthScale = Math.max(0.2, 1 + targets.curLowerTeethWidth * 0.6);
    const lowerHeightScale = Math.max(0.1, 1 + targets.curLowerTeethThickness * 0.9);
    const lowerScaleX = lowerSizeScale * lowerWidthScale;
    const lowerScaleY = lowerSizeScale * lowerHeightScale;
    const lowerScaleZ = lowerSizeScale;
    const lowerMorphedRootY = vMouthCenter + effScale * (targets.lowerTeethRootY - vMouthCenter);
    targets.lowerTeeth.scale.set(
      targets.lowerTeethRestScale.x * lowerScaleX,
      targets.lowerTeethRestScale.y * lowerScaleY,
      targets.lowerTeethRestScale.z * lowerScaleZ
    );
    targets.lowerTeeth.position.set(
      targets.lowerTeethRestPos.x,
      targets.lowerTeethRestPos.y +
        netLowerRigidY +
        targets.curLowerTeeth * dropHeight * 0.9 * effScale +
        lowerMorphedRootY * targets.lowerTeethRestScale.y * (1 - lowerScaleY),
      targets.lowerTeethRestPos.z -
        targets.curOpenAh * (openTravel * 0.04) * effScale -
        targets.curClose * 0.0012 * effScale +
        (targets.curLowerTeethDepth + targets.curJawForward * 0.35) * dropHeight * 0.9 * effScale
    );
    targets.lowerTeeth.rotation.x =
      targets.lowerTeethRestRotX + targets.curOpenAh * 0.1 - targets.curClose * 0.04 + targets.curLowerTeethPitch * 0.42;
  }

  if (targets.tongue) {
    targets.tongue.position.set(
      targets.tongueRestPos.x,
      targets.tongueRestPos.y + targets.curTongueLift * dropHeight * 0.5 * effScale,
      targets.tongueRestPos.z + targets.curTongueOut * openTravel * 0.9
    );
    targets.tongue.rotation.x = targets.tongueRestRotX - targets.curTongueTip * 0.5;
    const restScale = targets.tongue.userData._mouthAnimRestScale as THREE.Vector3 | undefined;
    if (restScale) {
      const wide = Math.max(0.25, 1 + targets.curTongueWidth * 0.45);
      const sizeScale = Math.max(0.25, 1 + targets.curTongueSize * 0.6);
      targets.tongue.scale.set(
        restScale.x * wide * sizeScale,
        restScale.y * Math.max(0.25, 1 + targets.curTongueWidth * 0.3) * sizeScale,
        restScale.z * sizeScale
      );
    }
    deformNativeTongueWidth(targets.tongue, targets.curTongueRootWidth, targets.curTongueTipWidth);
  }

  // 3. Fallback for legacy non-recessed flat/open mouths (only when no sculpted morph targets exist)
  if (targets.morphBindings.length === 0 && targets.fallbackFlatMouth) {
    const openAmt = THREE.MathUtils.clamp(
      targets.curOpenAh * 0.85 + targets.curRoundOo * 0.4 + targets.curWideEe * 0.25,
      0,
      1
    );
    const scaleY = Math.max(0.22, (1 + openAmt * 0.75 - targets.curClose * 0.68) * effScale);
    const scaleX = Math.max(0.35, (1 + targets.curWideEe * 0.28 + targets.curSmile * 0.14 - targets.curRoundOo * 0.34) * effScale);
    targets.fallbackFlatMouth.scale.set(
      targets.fallbackFlatMouthRestScale.x * scaleX,
      targets.fallbackFlatMouthRestScale.y * scaleY,
      targets.fallbackFlatMouthRestScale.z
    );
    targets.fallbackFlatMouth.position.y =
      targets.fallbackFlatMouthRestPosY - openAmt * 0.008 * effScale;
  }

  // 4. External Jaw bone (CC_Base_JawRoot, generic Jaw) — uses character-space hinge axis
  // Auto-drives when no jawOpen blendshape exists OR on CC_Base hybrid rigs (where Jaw_Open requires CC_Base_JawRoot
  // rotation to drop the chin, lower teeth, and tongue). Explicit forceDriveJawBone boolean overrides auto mode.
  const autoDriveJaw = !targets.hasExternalJawOpenMorph || targets.isCCBaseHybrid || targets.curJawDirect > 1e-4;
  const shouldDriveJaw =
    targets.jawRig !== null &&
    !targets.hasNativeMouth &&
    (targets.forceDriveJawBone === null ? autoDriveJaw : targets.forceDriveJawBone);
  if (shouldDriveJaw && targets.jawRig) {
    const dir = targets.flipJawAxis ? -1 : 1;
    // CC_Base_JawRoot / ActorCore Jaw uses ~22–28 deg (0.38–0.48 rad) for Jaw_Open; scale cleanly with vowel/consonant energy
    const jawScale = targets.isCCBaseHybrid ? 0.95 : targets.hasExternalJawOpenMorph ? 0.55 : 1.08;
    const autoJawAngle =
      dir *
      jawScale *
      extIntensity *
      effScale *
      (targets.curOpenAh * 0.38 +
        targets.curRoundOo * 0.17 +
        targets.curWideEe * 0.11 +
        targets.curTeeth * 0.11 +
        Math.max(0, targets.curSnarl) * 0.06) *
      (1 - targets.curClose * 0.92);
    const directJawAngle = dir * targets.curJawDirect * effScale * 0.48;
    const jawAngle = THREE.MathUtils.lerp(autoJawAngle, directJawAngle, targets.curDirectMix);
    const hingeAxis =
      targets.jawHingeAxis === 'x'
        ? targets.jawRig.localXAxisParent
        : targets.jawHingeAxis === 'y'
        ? targets.jawRig.localYAxisParent
        : targets.jawHingeAxis === 'z'
        ? targets.jawRig.localZAxisParent
        : targets.jawRig.openAxisParent;
    _tmpQuatDelta.setFromAxisAngle(hingeAxis, jawAngle);
    targets.jawRig.bone.quaternion.copy(_tmpQuatDelta).multiply(targets.jawRig.restQuat);
    _tmpAxisB.copy(targets.jawRig.forwardTravelParent).multiplyScalar(targets.curJawForward * 0.35);
    targets.jawRig.bone.position.copy(targets.jawRig.restPos).add(_tmpAxisB);
  } else if (targets.jawRig && !targets.hasNativeMouth) {
    // Keep jaw bone cleanly at rest when blendshapes handle opening (still allow jawForward slide)
    targets.jawRig.bone.quaternion.copy(targets.jawRig.restQuat);
    _tmpAxisB.copy(targets.jawRig.forwardTravelParent).multiplyScalar(targets.curJawForward * 0.35);
    targets.jawRig.bone.position.copy(targets.jawRig.restPos).add(_tmpAxisB);
  }

  // 5. External Upper & Lower Teeth bones (CC_Base_Teeth01 = Upper, CC_Base_Teeth02 = Lower)
  // Always active in both Simple Sliders and Character Morphs sculpt mode so top & bottom teeth
  // can be independently shifted up/down, forward/back, tilted in/out, and scaled shorter/taller per viseme.
  if (targets.upperTeethBoneRig) {
    const uRig = targets.upperTeethBoneRig;
    // upperTeeth: -1 = up (tucked/hidden), +1 = down (dropped)
    // upperTeethDepth: -1 = back, +1 = forward
    // upperTeethThickness: -1 = short, +1 = tall
    // upperTeethWidth: -1 = narrow, +1 = wide
    // upperTeethSize: -1 = small, +1 = large
    // upperTeethPitch: -1 = tilt in, +1 = tilt out
    _tmpAxis.copy(uRig.upTravelParent).multiplyScalar(-targets.curUpperTeeth);
    _tmpAxisB.copy(uRig.forwardTravelParent).multiplyScalar(targets.curUpperTeethDepth);
    uRig.bone.position.copy(uRig.restPos).add(_tmpAxis).add(_tmpAxisB);
    _tmpQuatDelta.setFromAxisAngle(uRig.openAxisParent, -targets.curUpperTeethPitch * 0.42);
    uRig.bone.quaternion.copy(_tmpQuatDelta).multiply(uRig.restQuat);
    const upperSizeScale = Math.max(0.25, 1 + targets.curUpperTeethSize * 0.6);
    const upperWidthDelta = Math.max(0.25, 1 + targets.curUpperTeethWidth * 0.6) - 1;
    const upperHeightDelta = Math.max(0.15, 1 + targets.curUpperTeethThickness * 0.85) - 1;
    uRig.bone.scale.set(
      uRig.restScale.x * upperSizeScale * (1 + upperHeightDelta * Math.abs(uRig.upAxisBoneLocal.x) + upperWidthDelta * Math.abs(uRig.rightAxisBoneLocal.x)),
      uRig.restScale.y * upperSizeScale * (1 + upperHeightDelta * Math.abs(uRig.upAxisBoneLocal.y) + upperWidthDelta * Math.abs(uRig.rightAxisBoneLocal.y)),
      uRig.restScale.z * upperSizeScale * (1 + upperHeightDelta * Math.abs(uRig.upAxisBoneLocal.z) + upperWidthDelta * Math.abs(uRig.rightAxisBoneLocal.z))
    );
  }
  if (targets.lowerTeethBoneRig) {
    const lRig = targets.lowerTeethBoneRig;
    // lowerTeeth: -1 = down (tucked/hidden), +1 = up (raised)
    // lowerTeethDepth: -1 = back, +1 = forward
    // lowerTeethThickness: -1 = short, +1 = tall
    // lowerTeethWidth: -1 = narrow, +1 = wide
    // lowerTeethSize: -1 = small, +1 = large
    // lowerTeethPitch: -1 = tilt in, +1 = tilt out
    _tmpAxis.copy(lRig.upTravelParent).multiplyScalar(targets.curLowerTeeth);
    _tmpAxisB.copy(lRig.forwardTravelParent).multiplyScalar(targets.curLowerTeethDepth);
    lRig.bone.position.copy(lRig.restPos).add(_tmpAxis).add(_tmpAxisB);
    _tmpQuatDelta.setFromAxisAngle(lRig.openAxisParent, targets.curLowerTeethPitch * 0.42);
    lRig.bone.quaternion.copy(_tmpQuatDelta).multiply(lRig.restQuat);
    const lowerSizeScale = Math.max(0.25, 1 + targets.curLowerTeethSize * 0.6);
    const lowerWidthDelta = Math.max(0.25, 1 + targets.curLowerTeethWidth * 0.6) - 1;
    const lowerHeightDelta = Math.max(0.15, 1 + targets.curLowerTeethThickness * 0.85) - 1;
    lRig.bone.scale.set(
      lRig.restScale.x * lowerSizeScale * (1 + lowerHeightDelta * Math.abs(lRig.upAxisBoneLocal.x) + lowerWidthDelta * Math.abs(lRig.rightAxisBoneLocal.x)),
      lRig.restScale.y * lowerSizeScale * (1 + lowerHeightDelta * Math.abs(lRig.upAxisBoneLocal.y) + lowerWidthDelta * Math.abs(lRig.rightAxisBoneLocal.y)),
      lRig.restScale.z * lowerSizeScale * (1 + lowerHeightDelta * Math.abs(lRig.upAxisBoneLocal.z) + lowerWidthDelta * Math.abs(lRig.rightAxisBoneLocal.z))
    );
  }

  // 6. External Tongue bones (CC_Base_Tongue01..03)
  if (targets.tongueBones.length > 0 && !targets.tongue) {
    const dir = targets.flipJawAxis ? -1 : 1;
    const rootBone = targets.tongueBones[0];
    const liftAngle = dir * (-targets.curTongueLift * 0.32);
    _tmpQuatDelta.setFromAxisAngle(rootBone.openAxisParent, liftAngle);
    rootBone.bone.quaternion.copy(_tmpQuatDelta).multiply(rootBone.restQuat);
    _tmpAxis.copy(rootBone.forwardTravelParent).multiplyScalar(targets.curTongueOut);
    rootBone.bone.position.copy(rootBone.restPos).add(_tmpAxis);
    const tongueSizeScale = Math.max(0.25, 1 + targets.curTongueSize * 0.6);
    const rootOnlyFactor = Math.max(0.2, 1 + targets.curTongueRootWidth * 0.65);
    const singleBoneTipFactor = targets.tongueBones.length === 1 ? Math.max(0.15, 1 + targets.curTongueTipWidth * 0.75) : 1;
    const rootWidthDelta = Math.max(0.2, (1 + targets.curTongueWidth * 0.45) * rootOnlyFactor * singleBoneTipFactor) - 1;
    rootBone.bone.scale.set(
      rootBone.restScale.x * tongueSizeScale * (1 + rootWidthDelta * Math.abs(rootBone.rightAxisBoneLocal.x)),
      rootBone.restScale.y * tongueSizeScale * (1 + rootWidthDelta * Math.abs(rootBone.rightAxisBoneLocal.y)),
      rootBone.restScale.z * tongueSizeScale * (1 + rootWidthDelta * Math.abs(rootBone.rightAxisBoneLocal.z))
    );

    if (targets.tongueBones.length > 1) {
      const tipBone = targets.tongueBones[targets.tongueBones.length - 1];
      const tipAngle = dir * (-targets.curTongueTip * 0.45);
      _tmpQuatDelta.setFromAxisAngle(tipBone.openAxisParent, tipAngle);
      tipBone.bone.quaternion.copy(_tmpQuatDelta).multiply(tipBone.restQuat);
      const tipWidthDelta = Math.max(0.15, 1 + targets.curTongueTipWidth * 0.75) - 1;
      tipBone.bone.scale.set(
        tipBone.restScale.x * (1 + tipWidthDelta * Math.abs(tipBone.rightAxisBoneLocal.x)),
        tipBone.restScale.y * (1 + tipWidthDelta * Math.abs(tipBone.rightAxisBoneLocal.y)),
        tipBone.restScale.z * (1 + tipWidthDelta * Math.abs(tipBone.rightAxisBoneLocal.z))
      );
    }
  }
}

/**
 * Produces a human-readable diagnostic report of a loaded 3D character's facial bones & blendshapes
 * for the Voice Studio Rig Inspector (helps debug CC4/CC5/iClone/Blender GLB exports).
 */
export function inspectCharacterVoiceRig(
  root: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
): VoiceRigInspectionReport {
  let meshCount = 0;
  let totalMorphTargets = 0;
  let hasNative = false;
  let hasFlat = false;
  let meshJawActive = false;
  let meshJawVertexCount = 0;
  let proceduralFaceRigActive = false;
  const meshesWithMorphs: { name: string; morphCount: number; sampleNames: string[] }[] = [];
  const allMorphSet = new Set<string>();
  const allBones: string[] = [];
  const seenBoneSet = new Set<string>();
  const matchedMouthChannels: Record<string, string[]> = {};
  const matchedFaceChannels: Record<string, string[]> = {};
  let jawBoneName: string | null = null;
  let bestJawScore = 0;
  let headBoneName: string | null = null;
  const tongueBoneNames: string[] = [];
  const teethBoneNames: string[] = [];
  const eyeBoneNames: string[] = [];
  const eyelidBoneNames: string[] = [];
  const browBoneNames: string[] = [];
  const materials: VoiceRigInspectionReport['materials'] = [];
  const seenMatKeys = new Set<string>();
  const skeletonBoneSet = new Set<THREE.Object3D>();
  const nodeNameSet = new Set<string>();

  root.traverse((obj) => {
    if (obj.name) nodeNameSet.add(obj.name);
    const sm = obj as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      for (const b of sm.skeleton.bones) {
        skeletonBoneSet.add(b);
        if (b.name) nodeNameSet.add(b.name);
      }
    }
  });

  root.traverse((obj) => {
    if (obj.name === 'ProceduralFaceAnchorRoot') {
      proceduralFaceRigActive = true;
    }
    if (obj.userData?._isProceduralFaceMesh) return;
    if (obj.name === 'CharOpenMouth' || obj.name === 'CharMouth') hasFlat = true;
    const isBoneLike = Boolean((obj as THREE.Bone).isBone) || skeletonBoneSet.has(obj);
    if (isBoneLike && obj.name && !seenBoneSet.has(obj.name)) {
      if (obj.userData?._isProceduralFaceBone) return;
      seenBoneSet.add(obj.name);
      allBones.push(obj.name);
      const low = obj.name.toLowerCase();
      const jScore = scoreJawBoneName(obj.name);
      if (jScore > bestJawScore) {
        bestJawScore = jScore;
        jawBoneName = obj.name;
      } else if (isTongueBoneName(obj.name)) {
        tongueBoneNames.push(obj.name);
      } else if (isTeethBoneName(obj.name)) {
        teethBoneNames.push(obj.name);
      } else if (isEyelidBoneName(obj.name)) {
        eyelidBoneNames.push(obj.name);
      } else if (isBrowBoneName(obj.name)) {
        browBoneNames.push(obj.name);
      } else if (isEyeballBoneName(obj.name)) {
        eyeBoneNames.push(obj.name);
      }
      if (!headBoneName && low.includes('head') && !low.includes('end') && !low.includes('top') && !low.includes('nub')) {
        headBoneName = obj.name;
      }
    }

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    meshCount++;
    if (mesh.userData?._synthJawActive) {
      meshJawActive = true;
      meshJawVertexCount += Number(mesh.userData._synthJawVertexCount ?? 0);
    }
    const matArr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of matArr) {
      if (!m) continue;
      const key = `${mesh.name || 'mesh'}::${m.name || 'mat'}`;
      if (seenMatKeys.has(key)) continue;
      seenMatKeys.add(key);
      const std = m as THREE.MeshStandardMaterial;
      materials.push({
        name: m.name || '(unnamed)',
        meshName: mesh.name || '(mesh)',
        transparent: Boolean(std.transparent),
        roughness: typeof std.roughness === 'number' ? Number(std.roughness.toFixed(2)) : 0,
        metalness: typeof std.metalness === 'number' ? Number(std.metalness.toFixed(2)) : 0,
      });
    }
    const dict = mesh.morphTargetDictionary;
    if (!dict) return;
    const names = Object.keys(dict).filter((n) => !isSynthMorphName(n));
    if (names.length === 0) return;

    totalMorphTargets += names.length;
    meshesWithMorphs.push({
      name: mesh.name || '(unnamed mesh)',
      morphCount: names.length,
      sampleNames: names.slice(0, 12),
    });
    names.forEach((n) => allMorphSet.add(n));

    if (MOUTH_MORPH_TARGET_NAMES.some((n) => dict[n] !== undefined)) {
      hasNative = true;
      for (const n of MOUTH_MORPH_TARGET_NAMES) {
        if (dict[n] !== undefined) {
          if (!matchedMouthChannels[n]) matchedMouthChannels[n] = [];
          matchedMouthChannels[n].push(`${mesh.name || 'mesh'}:${n}`);
        }
      }
      if (dict.mouthLowerCurve !== undefined) {
        if (!matchedMouthChannels.mouthLowerCurve) matchedMouthChannels.mouthLowerCurve = [];
        matchedMouthChannels.mouthLowerCurve.push(`${mesh.name || 'mesh'}:mouthLowerCurve`);
      }
    } else {
      const nonSynthDict: Record<string, number> = {};
      for (const n of names) nonSynthDict[n] = dict[n];
      classifyExternalMouthMorphs(nonSynthDict, matchedMouthChannels);
    }

    // Also detect CC5 Extended / ARKit eye, blink, look & brow blendshapes for the report
    for (const rawName of names) {
      const norm = normalizeMorphKey(rawName);
      const pushFace = (k: string) => {
        if (!matchedFaceChannels[k]) matchedFaceChannels[k] = [];
        if (!matchedFaceChannels[k].includes(rawName)) matchedFaceChannels[k].push(rawName);
      };
      if (norm.includes('eyeblink') || norm === 'blink' || norm.includes('eyesclosed')) pushFace('eyeBlink');
      else if (norm.includes('eyewide') || norm.includes('eyeswide') || norm.startsWith('eyeupperlidup')) pushFace('eyeWide');
      else if (norm.startsWith('eyesquint') || norm.startsWith('eyecheekraise')) pushFace('eyeSquint');
      else if (norm.startsWith('eyelook')) pushFace('eyeLook');
      else if (norm.includes('browinnerup') || norm.includes('browraisein')) pushFace('browInnerUp');
      else if (norm.includes('browouterup') || norm.includes('browraiseouter') || norm === 'browraise' || norm === 'browup') pushFace('browOuterUp');
      else if (norm.includes('browdown') || norm.includes('browdrop') || norm.includes('browangry') || norm.includes('browfurrow') || norm.startsWith('browlateral')) pushFace('browDown');
    }
  });

  // Merge explicit user boneMap overrides into the report
  const addUnique = (arr: string[], name?: string) => {
    if (name && nodeNameSet.has(name) && !arr.includes(name)) arr.unshift(name);
  };
  if (boneMap?.head && nodeNameSet.has(boneMap.head)) headBoneName = boneMap.head;
  if (boneMap?.jaw && nodeNameSet.has(boneMap.jaw)) jawBoneName = boneMap.jaw;
  addUnique(eyeBoneNames, boneMap?.rightEye);
  addUnique(eyeBoneNames, boneMap?.leftEye);
  addUnique(eyelidBoneNames, boneMap?.rightLowerEyelid);
  addUnique(eyelidBoneNames, boneMap?.leftLowerEyelid);
  addUnique(eyelidBoneNames, boneMap?.rightUpperEyelid);
  addUnique(eyelidBoneNames, boneMap?.leftUpperEyelid);
  addUnique(browBoneNames, boneMap?.rightBrow);
  addUnique(browBoneNames, boneMap?.leftBrow);
  addUnique(teethBoneNames, boneMap?.lowerTeeth);
  addUnique(teethBoneNames, boneMap?.upperTeeth);
  addUnique(tongueBoneNames, boneMap?.tongue);

  const countMap = computeSkinnedBoneVertexCounts(root);
  const boneVertexCounts: Record<string, number> = {};
  countMap.forEach((v, k) => {
    boneVertexCounts[k] = v;
  });
  const jawBoneVertexCount = jawBoneName ? (boneVertexCounts[jawBoneName] ?? 0) : 0;
  const eyeBoneVertexCounts: Record<string, number> = {};
  for (const en of eyeBoneNames) {
    eyeBoneVertexCounts[en] = boneVertexCounts[en] ?? 0;
  }

  const hasExtMouth = Object.keys(matchedMouthChannels).length > 0;
  const isCCBaseHybrid = Boolean(jawBoneName && !hasNative && /^cc_base_jaw/i.test(jawBoneName));
  let mode: VoiceRigInspectionReport['mode'] = 'none';
  if (hasNative) mode = 'characterMaker';
  else if (proceduralFaceRigActive) mode = 'proceduralFaceRig';
  else if (hasExtMouth && (jawBoneName || tongueBoneNames.length > 0)) mode = 'hybrid';
  else if (hasExtMouth) mode = 'blendshapes';
  else if (jawBoneName && jawBoneVertexCount > 0) mode = 'jawBone';
  else if (meshJawActive) mode = 'meshJaw';
  else if (jawBoneName) mode = 'jawBone';
  else if (hasFlat) mode = 'fallbackFlat';

  return {
    mode,
    isCCBaseHybrid,
    proceduralFaceRigActive,
    meshCount,
    meshesWithMorphs,
    totalMorphTargets,
    matchedMouthChannels,
    matchedFaceChannels,
    jawBoneName,
    jawBoneVertexCount,
    eyeBoneVertexCounts,
    boneVertexCounts,
    meshJawActive,
    meshJawVertexCount,
    tongueBoneNames,
    teethBoneNames,
    eyeBoneNames,
    eyelidBoneNames,
    browBoneNames,
    headBoneName,
    allMorphNames: Array.from(allMorphSet),
    allBoneNames: allBones,
    materials,
  };
}
