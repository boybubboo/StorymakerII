import * as THREE from 'three';
import { MeshPhysicalNodeMaterial } from 'three/webgpu';
import {
  abs,
  cameraPosition,
  clamp,
  cos,
  diffuseColor,
  dot,
  float,
  materialEmissive,
  materialRoughness,
  max,
  min,
  mix,
  normalize,
  normalWorld,
  positionLocal,
  positionWorld,
  pow,
  sin,
  smoothstep,
  uniform,
  vec3,
} from 'three/tsl';
import type { StoryCinemaRenderSettings } from '../../types/maker';

export type StoryCinemaMaterialRole = 'skin' | 'furCloth' | 'eye' | 'rigid';

export interface StoryIsolatedLightInput {
  isDirectional: boolean;
  position: [number, number, number];
  dirToLight: [number, number, number];
  colorR: number;
  colorG: number;
  colorB: number;
  falloffDist: number;
}

const MAX_ISO_LIGHT_SLOTS = 4;

function createIsolatedLightSlot() {
  return {
    uPos: uniform(new THREE.Vector3(0, 2, 2)),
    uDir: uniform(new THREE.Vector3(0, 0.7, 0.7).normalize()),
    uColor: uniform(new THREE.Vector3(0, 0, 0)),
    /** x = active (0|1), y = isDirectional (0|1), z = falloffDist, w = reserved */
    uParams: uniform(new THREE.Vector4(0, 0, 12, 0)),
  };
}

type StoryIsolatedLightSlot = ReturnType<typeof createIsolatedLightSlot>;

interface StoryIsolatedLightsBundle {
  slots: StoryIsolatedLightSlot[];
  nodes: Map<string, TslVec3Node>;
}

function getOrCreateIsolatedLightsBundle(root: THREE.Object3D): StoryIsolatedLightsBundle {
  const existing = root.userData.__storyIsoLightsBundle as StoryIsolatedLightsBundle | undefined;
  if (existing) return existing;
  const bundle: StoryIsolatedLightsBundle = {
    slots: Array.from({ length: MAX_ISO_LIGHT_SLOTS }, () => createIsolatedLightSlot()),
    nodes: new Map<string, TslVec3Node>(),
  };
  root.userData.__storyIsoLightsBundle = bundle;
  return bundle;
}

function getIsolatedLightsEmissiveNode(
  bundle: StoryIsolatedLightsBundle,
  role: StoryCinemaMaterialRole,
  isEyelid: boolean
): TslVec3Node {
  const key = `${role}::${isEyelid ? 'lid' : 'std'}`;
  const cached = bundle.nodes.get(key);
  if (cached) return cached;

  const viewDir = normalize(cameraPosition.sub(positionWorld).add(vec3(0.0001)));
  const nW = normalize(normalWorld);
  const ndv = clamp(abs(dot(nW, viewDir)), 0.0, 1.0);
  const fresnelSoft = pow(float(1.0).sub(ndv), 2.35);

  let total: TslVec3Node = vec3(0.0);

  for (let i = 0; i < bundle.slots.length; i++) {
    const slot = bundle.slots[i];
    const active = slot.uParams.x;
    const isDir = slot.uParams.y;
    const falloff = max(slot.uParams.z, 0.5);

    const toLight = slot.uPos.sub(positionWorld);
    const dist = max(dot(toLight, toLight), 0.0001).sqrt();
    const ptDir = toLight.div(dist);
    const lDir = normalize(mix(ptDir, slot.uDir, isDir));
    const ptAtten = pow(clamp(float(1.0).sub(dist.div(falloff)), 0.0, 1.0), 1.65);
    const atten = mix(ptAtten, float(1.0), isDir).mul(active);

    if (role === 'eye') {
      // Wet cornea specular catchlight only (no chalky diffuse blow-out over iris/pupil)
      const halfV = normalize(lDir.add(viewDir));
      const glint = pow(max(0.0, dot(nW, halfV)), 84.0).mul(0.95);
      total = total.add(slot.uColor.mul(glint).mul(atten));
    } else {
      const ndl = dot(nW, lDir);
      const wrap = isEyelid ? 0.16 : role === 'furCloth' ? 0.28 : 0.24;
      const wrappedNdl = clamp(ndl.add(wrap).div(float(1.0).add(wrap)), 0.0, 1.0);
      const litDiffuse = diffuseColor.rgb.mul(slot.uColor).mul(wrappedNdl).mul(0.55);

      if (isEyelid) {
        // Eyelids stay strictly matte: diffuse only, zero rim/specular boost
        total = total.add(litDiffuse.mul(atten));
      } else {
        const rimMask = smoothstep(-0.45, 0.55, ndl).mul(fresnelSoft);
        const rimTint = mix(diffuseColor.rgb.mul(1.15).add(vec3(0.08)), vec3(1.0), 0.45);
        const rimBoost = rimTint
          .mul(slot.uColor)
          .mul(rimMask)
          .mul(role === 'furCloth' ? 0.55 : 0.38);
        total = total.add(litDiffuse.add(rimBoost).mul(atten));
      }
    }
  }

  const clamped = role === 'eye' ? min(total, vec3(1.8)) : min(total, vec3(2.8));
  bundle.nodes.set(key, clamped);
  return clamped;
}

/**
 * Updates per-character isolated lights (max 4 active slots) in place with zero allocations.
 */
export function syncStoryCharacterIsolatedLights(
  root: THREE.Object3D,
  lights: readonly StoryIsolatedLightInput[]
): void {
  const bundle = root.userData.__storyIsoLightsBundle as StoryIsolatedLightsBundle | undefined;
  if (!bundle) return;

  const count = Math.min(lights.length, bundle.slots.length);
  for (let i = 0; i < count; i++) {
    const src = lights[i];
    const slot = bundle.slots[i];
    slot.uPos.value.set(src.position[0], src.position[1], src.position[2]);
    slot.uDir.value.set(src.dirToLight[0], src.dirToLight[1], src.dirToLight[2]);
    if (slot.uDir.value.lengthSq() > 0.00001) {
      slot.uDir.value.normalize();
    } else {
      slot.uDir.value.set(0, 0.7, 0.7).normalize();
    }
    slot.uColor.value.set(src.colorR, src.colorG, src.colorB);
    slot.uParams.value.set(
      1.0,
      src.isDirectional ? 1.0 : 0.0,
      Math.max(0.5, src.falloffDist),
      0.0
    );
  }
  for (let i = count; i < bundle.slots.length; i++) {
    const slot = bundle.slots[i];
    slot.uParams.value.set(0.0, 0.0, 12.0, 0.0);
    slot.uColor.value.set(0, 0, 0);
  }
}

function createSharedUniforms() {
  return {
    uKeyDir: uniform(new THREE.Vector3(0.45, 0.72, 0.52).normalize()),
    uKeyColor: uniform(new THREE.Color('#FFF4DE')),
    uRimDir: uniform(new THREE.Vector3(-0.62, 0.48, -0.62).normalize()),
    uRimColor: uniform(new THREE.Color('#FFE4A8')),
    uSssStrength: uniform(0.0),
    uSssTint: uniform(new THREE.Color('#E86442')),
    uSssWrap: uniform(0.48),
    uVelvetStrength: uniform(0.0),
    uWetEyesStrength: uniform(0.0),
    // Phase 3: Tactile Miniature Micro-Surface & Ground Contact Bounce
    uTactileGrainStrength: uniform(0.0),
    uGroundBounceStrength: uniform(0.0),
    uGroundBounceColor: uniform(new THREE.Color('#5A7D3A')),
  };
}

export type StoryCinemaMaterialUniforms = ReturnType<typeof createSharedUniforms>;

type TslVec3Node = typeof normalWorld;
type TslFloatNode = typeof normalWorld.x;

let _sharedUniforms: StoryCinemaMaterialUniforms | null = null;
const _roleEmissiveCache = new Map<StoryCinemaMaterialRole, TslVec3Node>();
const _roleRoughnessDeltaCache = new Map<StoryCinemaMaterialRole, TslFloatNode>();

export function getStoryCinemaMaterialUniforms(): StoryCinemaMaterialUniforms {
  if (_sharedUniforms) return _sharedUniforms;
  _sharedUniforms = createSharedUniforms();
  return _sharedUniforms;
}

/**
 * Updates shared Phase 2 character shader uniforms once per frame (zero allocations).
 */
export function syncStoryCinemaMaterialUniforms(
  cinema: StoryCinemaRenderSettings,
  keyDir: THREE.Vector3,
  keyColor: THREE.Color,
  rimDir: THREE.Vector3,
  rimColor: THREE.Color
): void {
  const u = getStoryCinemaMaterialUniforms();
  u.uKeyDir.value.copy(keyDir).normalize();
  u.uKeyColor.value.copy(keyColor);
  u.uRimDir.value.copy(rimDir).normalize();
  u.uRimColor.value.copy(rimColor);

  u.uSssStrength.value = cinema.skinSssEnabled
    ? THREE.MathUtils.clamp(cinema.skinSssStrength ?? 0.55, 0, 1.5)
    : 0;
  u.uSssTint.value.set(cinema.skinSssTint || '#E86442');
  u.uSssWrap.value = THREE.MathUtils.clamp(cinema.skinSssWrap ?? 0.48, 0.1, 0.9);
  u.uVelvetStrength.value = cinema.velvetSheenEnabled
    ? THREE.MathUtils.clamp(cinema.velvetSheenStrength ?? 0.62, 0, 1.4)
    : 0;
  u.uWetEyesStrength.value = cinema.wetEyesEnabled ? 1.0 : 0.0;
  u.uTactileGrainStrength.value = cinema.tactileGrainEnabled
    ? THREE.MathUtils.clamp(cinema.tactileGrainStrength ?? 0.62, 0, 1.5)
    : 0;
  u.uGroundBounceStrength.value = cinema.groundBounceEnabled
    ? THREE.MathUtils.clamp(cinema.groundBounceStrength ?? 0.55, 0, 1.5)
    : 0;
  u.uGroundBounceColor.value.set(cinema.groundBounceColor || '#5A7D3A');
}

const EYELID_RE =
  /(?:eyelid|(?:upper|lower|top|bot|bottom|left|right|eye)[_\-\s]?lid|(?:^|[^a-z])lid(?=$|[^a-z]|[A-Z])|blink|eyecap|eye[_\-\s]?cap)/i;
const EYE_INCLUDE_RE = /(eye|cornea|iris|sclera|pupil|eyeball)/i;
const EYE_EXCLUDE_RE =
  /(?:eyelid|(?:upper|lower|top|bot|bottom|left|right|eye)[_\-\s]?lid|(?:^|[^a-z])lid(?=$|[^a-z]|[A-Z])|blink|eyecap|eye[_\-\s]?cap|eyebrow|eyelash|brow|lash|socket|glass|frame|rim|spectacle)/i;
const FUR_CLOTH_RE =
  /(fur|coat|tuft|fuzz|plume|mane|wool|fleece|velvet|felt|cape|cloak|tunic|shirt|pants|trouser|dress|skirt|hood|hat|scarf|hair|brow|lash|tail|wing|feather|cloth|fabric|vest|sleeve|collar|glove|mitten|leaf|foliage|petal)/i;
const RIGID_RE =
  /(teeth|tooth|fang|claw|nail|horn|antler|metal|buckle|armor|armour|sword|shield|glass|lens|frame|shoe|boot|sole|belt|button|gem|jewel|crown|blade|staff|wand|wood|bark|rock|stone)/i;

function isEyelidObject(mesh: THREE.Mesh, mat: THREE.Material): boolean {
  const combined = `${mesh.name || ''} ${mesh.parent?.name || ''} ${mat.name || ''}`;
  return EYELID_RE.test(combined);
}

/**
 * Classifies a character mesh/material so skin receives warm SSS, fur/fabric receives
 * velvety peach-fuzz sheen, eyes receive wet cornea sparkle, and metals/teeth stay crisp.
 */
export function classifyStoryCharacterMaterialRole(
  mesh: THREE.Mesh,
  mat: THREE.Material
): StoryCinemaMaterialRole {
  const meshName = mesh.name || '';
  const parentName = mesh.parent?.name || '';
  const matName = mat.name || '';
  const combined = `${meshName} ${parentName} ${matName}`;

  if (EYE_INCLUDE_RE.test(combined) && !EYE_EXCLUDE_RE.test(combined)) {
    return 'eye';
  }
  const std = mat as THREE.MeshStandardMaterial;
  if (typeof std.metalness === 'number' && std.metalness >= 0.45) {
    return 'rigid';
  }
  if (RIGID_RE.test(combined)) {
    return 'rigid';
  }
  if (FUR_CLOTH_RE.test(combined)) {
    return 'furCloth';
  }
  return 'skin';
}

function getRoleCinemaEmissiveNode(role: StoryCinemaMaterialRole): TslVec3Node {
  const cached = _roleEmissiveCache.get(role);
  if (cached) return cached;

  const u = getStoryCinemaMaterialUniforms();
  const viewDir = normalize(cameraPosition.sub(positionWorld).add(vec3(0.0001)));
  const nW = normalize(normalWorld);
  const keyDir = normalize(u.uKeyDir);
  const rimDir = normalize(u.uRimDir);

  const ndv = clamp(abs(dot(nW, viewDir)), 0.0, 1.0);
  const ndlKey = dot(nW, keyDir);
  const ndlRim = dot(nW, rimDir);
  const fresnelSoft = pow(float(1.0).sub(ndv), 2.4);
  const fresnelVelvet = pow(float(1.0).sub(ndv), 3.15);

  let extra: TslVec3Node;

  // Phase 3: Miniature Ground Contact Bounce (warm mossy/earthen light reflecting upward onto chins, bellies & undersides)
  const downFacing = smoothstep(0.12, -0.88, nW.y);
  const lowHeightMask = float(1.0).sub(smoothstep(0.25, 2.8, positionWorld.y)).mul(0.55).add(0.45);
  const groundBounce = diffuseColor.rgb
    .mul(mix(u.uGroundBounceColor, vec3(1.0), 0.18))
    .mul(downFacing)
    .mul(lowHeightMask)
    .mul(u.uGroundBounceStrength);

  if (role === 'eye') {
    // Living wet cornea catchlight: subtle dual specular sparkle from key + rim lights
    const halfKey = normalize(keyDir.add(viewDir));
    const halfRim = normalize(rimDir.add(viewDir));
    const glintKey = pow(max(0.0, dot(nW, halfKey)), 96.0).mul(0.85);
    const glintRim = pow(max(0.0, dot(nW, halfRim)), 64.0).mul(0.38);
    const skyGlint = pow(max(0.0, dot(nW, normalize(vec3(0.18, 0.88, 0.42).add(viewDir)))), 42.0).mul(0.26);
    const corneaSparkle = u.uKeyColor
      .mul(glintKey)
      .add(u.uRimColor.mul(glintRim))
      .add(vec3(0.92, 0.96, 1.0).mul(skyGlint))
      .mul(u.uWetEyesStrength);
    extra = min(corneaSparkle, vec3(0.95));
  } else if (role === 'skin') {
    // 1. Half-Lambert wrapped terminator SSS: turns harsh grey shadow borders into warm rosy skin
    const wrap = clamp(u.uSssWrap, 0.1, 0.9);
    const wrappedKey = clamp(ndlKey.add(wrap).div(float(1.0).add(wrap)), 0.0, 1.0);
    const directKey = max(0.0, ndlKey);
    const terminatorBand = clamp(wrappedKey.sub(directKey), 0.0, 0.72);
    const terminatorScatter = diffuseColor.rgb
      .mul(mix(vec3(1.0), u.uSssTint, 0.78))
      .mul(u.uKeyColor)
      .mul(terminatorBand)
      .mul(0.58);

    // 2. View-dependent backlit translucency (glows warmly through ears, nose tip, fingers & cheeks)
    const backKeyDir = normalize(keyDir.add(nW.mul(0.42))).negate();
    const backRimDir = normalize(rimDir.add(nW.mul(0.42))).negate();
    const backKey = pow(max(0.0, dot(viewDir, backKeyDir)), 2.8);
    const backRim = pow(max(0.0, dot(viewDir, backRimDir)), 2.6);
    const edgeThickness = float(0.28).add(fresnelSoft.mul(0.72));
    const backlitGlow = diffuseColor.rgb
      .mul(u.uSssTint)
      .mul(
        u.uKeyColor
          .mul(backKey.mul(0.65))
          .add(u.uRimColor.mul(backRim.mul(0.52)))
      )
      .mul(edgeThickness);

    const sssTotal = terminatorScatter.add(backlitGlow).mul(u.uSssStrength);

    // 3. Gentle peach-fuzz skin sheen at grazing angles (Pixar/Gruffalo tactile softness)
    const litMask = float(0.32).add(smoothstep(-0.35, 0.65, max(ndlKey, ndlRim)).mul(0.68));
    const peachFuzzTint = mix(diffuseColor.rgb.mul(1.25).add(vec3(0.14)), u.uRimColor, 0.42);
    const peachFuzz = peachFuzzTint
      .mul(fresnelVelvet)
      .mul(litMask)
      .mul(u.uVelvetStrength)
      .mul(0.22);

    extra = min(sssTotal.add(peachFuzz).add(groundBounce.mul(0.38)), vec3(0.68));
  } else if (role === 'furCloth') {
    // Tactile Gruffalo-style velvet/felt/fur grazing sheen + soft backlit fuzz halo
    const litMask = float(0.28).add(smoothstep(-0.4, 0.65, max(ndlKey, ndlRim)).mul(0.72));
    const fuzzColor = mix(diffuseColor.rgb.mul(1.35).add(vec3(0.16)), u.uRimColor, 0.36);
    const velvetHalo = fuzzColor
      .mul(fresnelSoft.mul(0.45).add(fresnelVelvet.mul(0.55)))
      .mul(litMask)
      .mul(u.uVelvetStrength)
      .mul(0.36);

    // Gentle backlit fiber scatter (sunlight catching the fluffy outer fur tips)
    const backFiber = pow(max(0.0, dot(viewDir, keyDir.negate())), 2.6)
      .mul(0.55)
      .add(pow(max(0.0, dot(viewDir, rimDir.negate())), 2.4).mul(0.45));
    const fiberGlow = mix(diffuseColor.rgb, u.uKeyColor, 0.5)
      .mul(backFiber)
      .mul(fresnelSoft)
      .mul(u.uVelvetStrength)
      .mul(0.28);

    // Fine tactile felt/wool micro-sparkle in grazing light
    const pFelt = positionLocal.mul(46.0);
    const feltWeave = sin(pFelt.x.add(cos(pFelt.y.mul(1.3)))).mul(cos(pFelt.z.add(sin(pFelt.x.mul(1.17)))));
    const feltLuster = diffuseColor.rgb
      .mul(max(0.0, feltWeave))
      .mul(fresnelSoft)
      .mul(u.uTactileGrainStrength)
      .mul(0.12);

    extra = min(velvetHalo.add(fiberGlow).add(feltLuster).add(groundBounce.mul(0.34)), vec3(0.6));
  } else {
    // Rigid / metal / teeth: minimal grazing warmth so they sit harmoniously in the frame
    extra = vec3(0.0);
  }

  _roleEmissiveCache.set(role, extra);
  return extra;
}

/**
 * Phase 3 Tactile Micro-Grain roughness breakup (zero-UV 3D object-space organic pattern).
 * Prevents plastic CGI sheen on skin/clay and adds woven wool/felt texture micro-variation.
 */
function getRoleCinemaRoughnessDeltaNode(role: StoryCinemaMaterialRole): TslFloatNode | null {
  if (role === 'eye' || role === 'rigid') return null;
  const cached = _roleRoughnessDeltaCache.get(role);
  if (cached) return cached;

  const u = getStoryCinemaMaterialUniforms();
  const freq = role === 'furCloth' ? 68.0 : 42.0;
  const amp = role === 'furCloth' ? 0.16 : 0.095;
  const p = positionLocal.mul(freq);
  const w1 = sin(p.x.add(p.y.mul(0.73)).add(cos(p.z.mul(1.19))));
  const w2 = cos(p.y.mul(1.41).sub(p.z.mul(0.87)).add(sin(p.x.mul(1.31))));
  const w3 = sin(p.z.mul(1.67).add(p.x.mul(0.61)).sub(p.y.mul(1.09)));
  const microGrain = w1.mul(w2).add(w3.mul(0.45)).mul(0.5);
  const delta = clamp(microGrain.mul(amp).mul(u.uTactileGrainStrength), -0.22, 0.22);

  _roleRoughnessDeltaCache.set(role, delta);
  return delta;
}

function copyStandardPropsToPhysicalNode(
  src: THREE.MeshStandardMaterial & Partial<THREE.MeshPhysicalMaterial>
): MeshPhysicalNodeMaterial {
  const phys = new MeshPhysicalNodeMaterial();
  phys.name = src.name;
  phys.color.copy(src.color ?? new THREE.Color('#ffffff'));
  phys.map = src.map ?? null;
  phys.alphaMap = src.alphaMap ?? null;
  phys.normalMap = src.normalMap ?? null;
  if (src.normalScale) phys.normalScale.copy(src.normalScale);
  phys.bumpMap = src.bumpMap ?? null;
  phys.bumpScale = src.bumpScale ?? 1;
  phys.roughness = typeof src.roughness === 'number' ? src.roughness : 0.65;
  phys.metalness = typeof src.metalness === 'number' ? src.metalness : 0.0;
  phys.roughnessMap = src.roughnessMap ?? null;
  phys.metalnessMap = src.metalnessMap ?? null;
  phys.emissive.copy(src.emissive ?? new THREE.Color('#000000'));
  phys.emissiveIntensity = src.emissiveIntensity ?? 1;
  phys.emissiveMap = src.emissiveMap ?? null;
  phys.aoMap = src.aoMap ?? null;
  phys.aoMapIntensity = src.aoMapIntensity ?? 1;
  phys.envMapIntensity = src.envMapIntensity ?? 1;
  phys.clearcoat = src.clearcoat ?? 0;
  phys.clearcoatRoughness = src.clearcoatRoughness ?? 0;
  phys.sheen = src.sheen ?? 0;
  phys.sheenRoughness = src.sheenRoughness ?? 0.85;
  if (src.sheenColor) phys.sheenColor.copy(src.sheenColor);
  phys.ior = src.ior ?? 1.5;

  phys.vertexColors = src.vertexColors;
  phys.side = src.side;
  phys.transparent = src.transparent;
  phys.opacity = src.opacity;
  phys.alphaTest = src.alphaTest;
  phys.depthWrite = src.depthWrite;
  phys.depthTest = src.depthTest;
  phys.flatShading = src.flatShading;
  phys.fog = src.fog;
  phys.blending = src.blending;
  phys.polygonOffset = src.polygonOffset;
  phys.polygonOffsetFactor = src.polygonOffsetFactor;
  phys.polygonOffsetUnits = src.polygonOffsetUnits;
  phys.userData = { ...src.userData };
  return phys;
}

/**
 * Upgrades all eligible materials inside a Story character hierarchy to WebGPU-native
 * MeshPhysicalNodeMaterial with shared TSL Subsurface Scattering, Velvet Fuzz Sheen,
 * and Wet Cornea Eye clearcoat. Completely idempotent and safe with `applyMaterialLookOverrides`.
 */
export function upgradeStoryCharacterCinemaMaterials(root: THREE.Object3D): void {
  const upgradedMap = new Map<string, MeshPhysicalNodeMaterial>();
  const isoBundle = getOrCreateIsolatedLightsBundle(root);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const isArr = Array.isArray(mesh.material);
    const mats = isArr ? (mesh.material as THREE.Material[]) : [mesh.material as THREE.Material];
    let changed = false;

    const nextMats = mats.map((rawMat) => {
      if (!rawMat || typeof rawMat !== 'object') return rawMat;
      if (rawMat.userData?.__storyCinemaRole) {
        return rawMat;
      }

      const isStdOrPhys =
        (rawMat as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
        (rawMat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial;
      if (!isStdOrPhys) return rawMat;

      const isEyelid = isEyelidObject(mesh, rawMat);
      const role = isEyelid ? 'skin' : classifyStoryCharacterMaterialRole(mesh, rawMat);
      if (role === 'rigid') {
        rawMat.userData.__storyCinemaRole = 'rigid';
        return rawMat;
      }

      const cacheKey = `${rawMat.uuid}::${role}::${isEyelid ? 'lid' : 'std'}`;
      const existing = upgradedMap.get(cacheKey);
      if (existing) {
        changed = true;
        return existing;
      }

      const phys =
        rawMat instanceof MeshPhysicalNodeMaterial
          ? rawMat
          : copyStandardPropsToPhysicalNode(
              rawMat as THREE.MeshStandardMaterial & Partial<THREE.MeshPhysicalMaterial>
            );

      phys.userData.__storyCinemaRole = role;
      phys.userData.__storyCinemaIsEyelid = isEyelid;
      phys.userData.__storyCinemaBaseClearcoat = phys.clearcoat ?? 0;
      phys.userData.__storyCinemaBaseClearcoatRoughness = phys.clearcoatRoughness ?? 0.1;
      phys.userData.__storyCinemaBaseSheen = phys.sheen ?? 0;
      phys.userData.__storyCinemaBaseSheenRoughness = phys.sheenRoughness ?? 0.85;
      phys.userData.__storyCinemaBaseEnv = phys.envMapIntensity ?? 1;
      phys.userData.__storyCinemaBaseRoughness = isEyelid
        ? Math.max(phys.roughness ?? 0.86, 0.86)
        : phys.roughness ?? 0.65;

      if (isEyelid) {
        phys.clearcoat = 0;
        phys.clearcoatRoughness = 1.0;
        phys.roughness = Math.max(phys.roughness ?? 0.86, 0.86);
        phys.metalness = 0;
        phys.envMapIntensity = Math.min(phys.envMapIntensity ?? 1, 0.55);
      }

      const extraNode = getRoleCinemaEmissiveNode(role);
      const isoNode = getIsolatedLightsEmissiveNode(isoBundle, role, isEyelid);
      const combinedExtra = extraNode.add(isoNode);
      const prevEmissive = phys.emissiveNode;
      if (prevEmissive && (prevEmissive as unknown as { isNode?: boolean }).isNode) {
        phys.emissiveNode = vec3(prevEmissive as unknown as TslVec3Node).add(combinedExtra);
      } else {
        phys.emissiveNode = materialEmissive.add(combinedExtra);
      }

      const roughDelta = getRoleCinemaRoughnessDeltaNode(role);
      if (roughDelta && !phys.roughnessNode) {
        phys.roughnessNode = clamp(
          materialRoughness.add(roughDelta),
          isEyelid ? 0.78 : 0.14,
          0.98
        );
      }
      phys.needsUpdate = true;

      if (phys !== rawMat) {
        upgradedMap.set(cacheKey, phys);
        changed = true;
      }
      return phys;
    });

    if (changed) {
      mesh.material = isArr ? nextMats : nextMats[0];
    }
  });
}

/**
 * Syncs physical material-level properties (wet eye clearcoat, physical Charlie velvet sheen)
 * whenever the user toggles Phase 2 character finish controls.
 */
export function applyStoryCharacterCinemaPhysicalProps(
  root: THREE.Object3D,
  cinema: StoryCinemaRenderSettings
): void {
  const velvetOn = Boolean(cinema.velvetSheenEnabled && cinema.velvetSheenStrength > 0.01);
  const velvetStr = THREE.MathUtils.clamp(cinema.velvetSheenStrength ?? 0.62, 0, 1.4);
  const wetEyesOn = Boolean(cinema.wetEyesEnabled);

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!(m instanceof MeshPhysicalNodeMaterial)) continue;
      const role = m.userData?.__storyCinemaRole as StoryCinemaMaterialRole | undefined;
      if (!role) continue;

      if (role === 'eye' && !m.userData?.__storyCinemaIsEyelid) {
        const baseCc = (m.userData.__storyCinemaBaseClearcoat as number) ?? 0;
        const baseCcR = (m.userData.__storyCinemaBaseClearcoatRoughness as number) ?? 0.1;
        const baseEnv = (m.userData.__storyCinemaBaseEnv as number) ?? 1;
        const baseR = (m.userData.__storyCinemaBaseRoughness as number) ?? 0.25;
        m.clearcoat = wetEyesOn ? 1.0 : baseCc;
        m.clearcoatRoughness = wetEyesOn ? 0.035 : baseCcR;
        m.envMapIntensity = wetEyesOn ? Math.max(baseEnv, 1.45) : baseEnv;
        m.roughness = wetEyesOn ? Math.min(baseR, 0.12) : baseR;
      } else if (m.userData?.__storyCinemaIsEyelid) {
        const baseEnv = (m.userData.__storyCinemaBaseEnv as number) ?? 1;
        const baseR = (m.userData.__storyCinemaBaseRoughness as number) ?? 0.86;
        m.clearcoat = 0;
        m.clearcoatRoughness = 1.0;
        m.metalness = 0;
        m.roughness = Math.max(baseR, 0.86);
        m.envMapIntensity = Math.min(baseEnv, 0.55);
        m.sheen = 0;
      } else if (role === 'furCloth') {
        const baseSheen = (m.userData.__storyCinemaBaseSheen as number) ?? 0;
        const baseSheenR = (m.userData.__storyCinemaBaseSheenRoughness as number) ?? 0.85;
        m.sheen = velvetOn ? THREE.MathUtils.clamp(velvetStr * 0.78, 0, 1) : baseSheen;
        m.sheenRoughness = velvetOn ? 0.68 : baseSheenR;
        if (velvetOn) {
          m.sheenColor.copy(m.color).lerp(new THREE.Color('#FFF4DF'), 0.45);
        }
      } else if (role === 'skin') {
        const baseSheen = (m.userData.__storyCinemaBaseSheen as number) ?? 0;
        const baseSheenR = (m.userData.__storyCinemaBaseSheenRoughness as number) ?? 0.85;
        m.sheen = velvetOn ? THREE.MathUtils.clamp(velvetStr * 0.34, 0, 0.65) : baseSheen;
        m.sheenRoughness = velvetOn ? 0.78 : baseSheenR;
        if (velvetOn) {
          m.sheenColor.set(cinema.skinSssTint || '#E86442').lerp(new THREE.Color('#FFF1E0'), 0.55);
        }
      }
    }
  });
}
