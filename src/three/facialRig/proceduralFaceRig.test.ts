import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  DEFAULT_FACE_RIG_TEST_POSE,
  ProceduralFaceRigController,
  applySavedClosedMouthPose,
  captureClosedMouthPose,
  cloneProceduralFaceRigSettings,
  createDefaultProceduralFaceRigSettings,
  estimateDefaultProceduralFaceRig,
  fitEyeAnchorsFromSocketPicks,
  fitMouthAndTeethFromArchPicks,
} from './proceduralFaceRig';
import {
  EXPRESSION_LANDMARK_IDS,
  EXPRESSION_LANDMARK_META,
  PROC_MORPH_NAMES,
  deriveLandmarksFromCoreAnchors,
  ensureExpressionLandmarks,
} from './proceduralExpressionMorphs';
import {
  DEFAULT_FACE,
  DEFAULT_HEAD,
  MOOD_PRESETS,
  PHONEME_LIBRARY,
  TTS_VOICE_OPTIONS,
  buildTestDialogueSample,
  decodeBase64ToUint8Array,
  faceParamsToMouthShape,
  hydrateMoodPresetList,
  hydratePhonemeLibrary,
  isMoodPresetCustomized,
  loadCharacterMouthIntensity,
  loadSavedLibrary,
  loadSavedMoodPresets,
  moodToSpeechStyle,
  resolveMouthAt,
  sampleKeys,
  saveCharacterMouthIntensity,
  saveLibraryAsDefault,
  saveMoodPresetsForCharacter,
  serializeMoodPresetList,
  serializePhonemeLibrary,
} from '../animation/voiceDirector';
import type { SpeechVisemeFrame } from '../../utils/audio/gibberishSpeech';

/**
 * Build a synthetic Tripo-style imported GLB character:
 * - Hips -> Spine -> Head body skeleton (0 facial bones, 0 morph targets)
 * - SkinnedMesh spanning torso, neck, head, upper muzzle/lip, lower jaw/chin
 */
function buildSyntheticTripoCharacter(): {
  root: THREE.Group;
  hips: THREE.Bone;
  head: THREE.Bone;
  skinnedMesh: THREE.SkinnedMesh;
  upperLipVertIndices: number[];
  lowerJawVertIndices: number[];
  torsoVertIndices: number[];
} {
  const root = new THREE.Group();
  root.name = 'TripoCharacterRoot';

  const hips = new THREE.Bone();
  hips.name = 'Hips';
  hips.position.set(0, 0.9, 0);

  const spine = new THREE.Bone();
  spine.name = 'Spine';
  spine.position.set(0, 0.3, 0);
  hips.add(spine);

  const head = new THREE.Bone();
  head.name = 'Head';
  head.position.set(0, 0.35, 0); // World Y = 1.55
  spine.add(head);

  root.add(hips);
  root.updateMatrixWorld(true);

  const positions: number[] = [];
  const skinIndices: number[] = [];
  const skinWeights: number[] = [];

  const upperLipVertIndices: number[] = [];
  const lowerJawVertIndices: number[] = [];
  const torsoVertIndices: number[] = [];

  // Torso/neck vertices weighted to Hips/Spine (bones 0 & 1)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    torsoVertIndices.push(positions.length / 3);
    positions.push(Math.cos(a) * 0.16, 1.0 + (i % 3) * 0.15, Math.sin(a) * 0.12);
    skinIndices.push(1, 0, 0, 0);
    skinWeights.push(0.8, 0.2, 0, 0);
  }

  // Cranium shell weighted 100% to Head (bone index 2)
  const headCenterY = 1.68;
  const r = 0.16;
  for (let lat = -4; lat <= 4; lat++) {
    const phi = (lat / 4) * (Math.PI * 0.45);
    for (let lon = 0; lon < 12; lon++) {
      const theta = (lon / 12) * Math.PI * 2;
      const x = Math.cos(phi) * Math.sin(theta) * r;
      const y = headCenterY + Math.sin(phi) * r;
      const z = Math.cos(phi) * Math.cos(theta) * r;
      positions.push(x, y, z);
      skinIndices.push(2, 0, 0, 0);
      skinWeights.push(1, 0, 0, 0);
    }
  }

  // Explicit upper muzzle / upper lip vertices (head-local Y ≈ +0.10, Z ≈ +0.15)
  for (let i = -2; i <= 2; i++) {
    upperLipVertIndices.push(positions.length / 3);
    positions.push(i * 0.025, 1.55 + 0.11, 0.155);
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }

  // Explicit brow ridge, cheek, and nostril vertices (all 100% Head bone)
  for (const x of [-0.06, -0.04, -0.02, 0.02, 0.04, 0.06]) {
    positions.push(x, 1.55 + 0.195, 0.145);
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }
  for (const x of [-0.075, 0.075]) {
    positions.push(x, 1.55 + 0.095, 0.125); // cheeks
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }
  for (const x of [-0.022, 0.022]) {
    positions.push(x, 1.55 + 0.12, 0.155); // nostrils
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }

  // Explicit lower lip / chin vertices (head-local Y ≈ +0.02, Z ≈ +0.14)
  for (let i = -2; i <= 2; i++) {
    lowerJawVertIndices.push(positions.length / 3);
    positions.push(i * 0.024, 1.55 + 0.025, 0.145);
    skinIndices.push(2, 0, 0, 0);
    skinWeights.push(1, 0, 0, 0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeBoundingBox();

  const mat = new THREE.MeshStandardMaterial({ color: 0xcc9977 });
  const skinnedMesh = new THREE.SkinnedMesh(geo, mat);
  skinnedMesh.name = 'CharacterBodyMesh';
  const skeleton = new THREE.Skeleton([hips, spine, head]);
  skinnedMesh.bind(skeleton);
  root.add(skinnedMesh);
  root.updateMatrixWorld(true);

  return {
    root,
    hips,
    head,
    skinnedMesh,
    upperLipVertIndices,
    lowerJawVertIndices,
    torsoVertIndices,
  };
}

test('estimateDefaultProceduralFaceRig computes symmetrical head-aligned anchors', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const est = estimateDefaultProceduralFaceRig(root, head);

  assert.equal(est.symmetryX, true);
  assert.ok(est.eyeL.position[0] > 0.02, 'Eye_L should sit on +X side');
  assert.ok(
    Math.abs(est.eyeR.position[0] + est.eyeL.position[0]) < 1e-4,
    'Eye_R should mirror Eye_L on X'
  );
  assert.equal(est.eyeL.position[1], est.eyeR.position[1]);
  assert.ok(
    est.upperJawPivot.position[1] > est.lowerJawPivot.position[1],
    'Upper jaw pivot should sit above lower jaw pivot'
  );
  assert.ok(est.eyeL.radius > 0.005);
  assert.ok(est.mouthCavity.scale[0] > 0.01);
  assert.ok(est.landmarks, 'Auto-fit should generate expression landmarks');
  for (const id of EXPRESSION_LANDMARK_IDS) {
    assert.ok(est.landmarks[id], `Landmark ${id} should be populated`);
  }
  assert.ok(
    Math.abs(est.landmarks.browMidL.position[0] + est.landmarks.browMidR.position[0]) < 1e-3,
    'Brow mid markers should mirror across X'
  );
  assert.equal(est.landmarks.upperLipMid.position[0], 0);
  assert.equal(est.landmarks.lowerLipMid.position[0], 0);
});

test('ProceduralFaceRigController injects Upper_Jaw & Lower_Jaw bones, normalizes weights, and spawns face attachments', () => {
  const { root, head, skinnedMesh, upperLipVertIndices, lowerJawVertIndices, torsoVertIndices } =
    buildSyntheticTripoCharacter();
  const origGeo = skinnedMesh.geometry;
  const origSkeleton = skinnedMesh.skeleton;
  assert.equal(origSkeleton.bones.length, 3);

  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);
  assert.equal(ctrl.isEnabled(), true);

  // 1. Bones parented directly to Head and injected into SkinnedMesh skeleton
  const upperBone = head.getObjectByName('Upper_Jaw') as THREE.Bone | undefined;
  const lowerBone = head.getObjectByName('Lower_Jaw') as THREE.Bone | undefined;
  assert.ok(upperBone && upperBone.isBone, 'Upper_Jaw bone should exist under Head');
  assert.ok(lowerBone && lowerBone.isBone, 'Lower_Jaw bone should exist under Head');
  assert.equal(upperBone.parent, head);
  assert.equal(lowerBone.parent, head);

  assert.equal(skinnedMesh.skeleton.bones.length, 5, 'Skeleton should now contain 3 body + 2 jaw bones');
  const upperBoneIdx = skinnedMesh.skeleton.bones.indexOf(upperBone);
  const lowerBoneIdx = skinnedMesh.skeleton.bones.indexOf(lowerBone);
  assert.ok(upperBoneIdx >= 3 && lowerBoneIdx >= 3);
  for (const inv of skinnedMesh.skeleton.boneInverses) {
    assert.ok(inv.elements.every((n) => Number.isFinite(n)), 'All boneInverses must be finite');
  }

  // 2. Skin weights normalized to 1.0 across every vertex; jaw regions weighted; torso untouched
  const si = skinnedMesh.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
  const sw = skinnedMesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
  for (let v = 0; v < si.count; v++) {
    const sum = sw.getX(v) + sw.getY(v) + sw.getZ(v) + sw.getW(v);
    assert.ok(Math.abs(sum - 1.0) < 1e-3, `Vertex ${v} skinWeight sum must equal 1.0 (got ${sum})`);
  }

  let lowerAssigned = 0;
  for (const v of lowerJawVertIndices) {
    const slots = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)];
    const wts = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
    const idx = slots.indexOf(lowerBoneIdx);
    if (idx >= 0 && wts[idx] > 0.25) lowerAssigned++;
  }
  assert.equal(
    lowerAssigned,
    lowerJawVertIndices.length,
    'Every lower-lip/chin vertex should receive smooth Lower_Jaw weight'
  );

  let upperAssigned = 0;
  for (const v of upperLipVertIndices) {
    const slots = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)];
    const wts = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
    const idx = slots.indexOf(upperBoneIdx);
    if (idx >= 0 && wts[idx] > 0.1) upperAssigned++;
  }
  assert.ok(upperAssigned > 0, 'Upper-lip/muzzle vertices should receive Upper_Jaw weight');

  for (const v of torsoVertIndices) {
    const slots = [si.getX(v), si.getY(v), si.getZ(v), si.getW(v)];
    const wts = [sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)];
    for (let k = 0; k < 4; k++) {
      if (slots[k] === upperBoneIdx || slots[k] === lowerBoneIdx) {
        assert.equal(wts[k], 0, 'Torso vertices must not receive jaw weight');
      }
    }
  }

  // 3. Procedural eyes, eyelids, mouth cavity, upper/lower teeth, and tongue hierarchy
  assert.ok(root.getObjectByName('Procedural_Eye_L'), 'Eye_L group should exist');
  assert.ok(root.getObjectByName('Procedural_Eye_R'), 'Eye_R group should exist');
  assert.ok(root.getObjectByName('Procedural_Mouth_Cavity'), 'Mouth cavity dome should exist');
  assert.ok(upperBone.getObjectByName('Procedural_Upper_Teeth'), 'Upper teeth should be parented to Upper_Jaw');
  assert.ok(lowerBone.getObjectByName('Procedural_Lower_Teeth'), 'Lower teeth should be parented to Lower_Jaw');
  const tongue = lowerBone.getObjectByName('Procedural_Tongue') as THREE.Mesh | undefined;
  assert.ok(tongue && tongue.isMesh, 'Tongue mesh should be parented to Lower_Jaw');

  // 4. Runtime speech animation, tongue phoneme deformation, gaze clamping, and periodic blinks
  const restLowerQuat = lowerBone.quaternion.clone();
  const restUpperQuat = upperBone.quaternion.clone();

  const aaViseme: SpeechVisemeFrame = {
    openAh: 0.95,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    teeth: 0,
    smile: 0,
    snarl: 0,
    energy: 0.9,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
  };
  for (let i = 0; i < 20; i++) {
    ctrl.update(1 / 60, aaViseme, DEFAULT_FACE, {
      cameraWorldPos: new THREE.Vector3(5, 3, 2), // extreme off-axis camera to test clamp
    });
  }
  assert.ok(
    lowerBone.quaternion.angleTo(restLowerQuat) > 0.15,
    'Lower_Jaw should rotate open during wide AA vowel'
  );
  assert.ok(
    upperBone.quaternion.angleTo(restUpperQuat) > 0.02,
    'Upper_Jaw should subtly lift during wide AA vowel'
  );

  // Measure tongue tip Y during AA (flattened) vs L/T/D (lifted tip)
  const tonguePos = tongue.geometry.getAttribute('position') as THREE.BufferAttribute;
  const maxTongueTipY = () => {
    let maxZ = -Infinity;
    for (let i = 0; i < tonguePos.count; i++) {
      if (tonguePos.getZ(i) > maxZ) maxZ = tonguePos.getZ(i);
    }
    let best = -Infinity;
    for (let i = 0; i < tonguePos.count; i++) {
      if (tonguePos.getZ(i) >= maxZ - 0.008 && tonguePos.getY(i) > best) {
        best = tonguePos.getY(i);
      }
    }
    return best;
  };
  const tongueTipY_AA = maxTongueTipY();
  const aaSnap = Float32Array.from(tonguePos.array as Float32Array);
  for (let i = 0; i < 20; i++) {
    ctrl.update(1 / 60, aaViseme, DEFAULT_FACE);
  }
  const aaSnapLater = tonguePos.array as Float32Array;
  let maxSpeechWaveDelta = 0;
  for (let i = 0; i < aaSnap.length; i++) {
    maxSpeechWaveDelta = Math.max(maxSpeechWaveDelta, Math.abs(aaSnap[i] - aaSnapLater[i]));
  }
  assert.ok(
    maxSpeechWaveDelta < 1e-6,
    `Tongue should stay still during ongoing speech without wave animation (delta=${maxSpeechWaveDelta})`
  );

  // Verify talkWave test mode keeps tongue still too
  ctrl.setTestPose({ ...DEFAULT_FACE_RIG_TEST_POSE, active: true, talkWave: true });
  ctrl.update(1 / 60, null, DEFAULT_FACE);
  const talkSnapA = Float32Array.from(tonguePos.array as Float32Array);
  for (let i = 0; i < 18; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  const talkSnapB = tonguePos.array as Float32Array;
  let maxTalkTongueDelta = 0;
  for (let i = 0; i < talkSnapA.length; i++) {
    maxTalkTongueDelta = Math.max(maxTalkTongueDelta, Math.abs(talkSnapA[i] - talkSnapB[i]));
  }
  assert.ok(
    maxTalkTongueDelta < 1e-6,
    `Tongue should stay still during talkWave test (delta=${maxTalkTongueDelta})`
  );
  ctrl.setTestPose(null);

  const ltdViseme: SpeechVisemeFrame = {
    openAh: 0.35,
    roundOo: 0,
    wideEe: 0.35,
    close: 0,
    teeth: 0.9,
    smile: 0,
    snarl: 0,
    energy: 0.6,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
    tongueTip: 0.9,
    tongueLift: 0.75,
  };
  for (let i = 0; i < 25; i++) {
    ctrl.update(1 / 60, ltdViseme, DEFAULT_FACE);
  }
  const tongueTipY_LTD = maxTongueTipY();
  assert.ok(
    tongueTipY_LTD > tongueTipY_AA + 0.004,
    `Explicit manual tongueTip/tongueLift sliders should still move tongue tip (AA=${tongueTipY_AA.toFixed(4)}, LTD=${tongueTipY_LTD.toFixed(4)})`
  );

  // Verify gaze clamping stays within ±28° yaw and ±18° pitch even with extreme target
  const eyeBallL = root.getObjectByName('Eye_L_Sphere');
  assert.ok(eyeBallL);
  assert.ok(Math.abs(eyeBallL.rotation.y) <= THREE.MathUtils.degToRad(29));
  assert.ok(Math.abs(eyeBallL.rotation.x) <= THREE.MathUtils.degToRad(19));

  // Verify periodic automatic blink closes eyelids within 5.5s of simulated time
  const upperLidL = root.getObjectByName('Eye_L_UpperLid');
  assert.ok(upperLidL);
  let maxUpperLidRot = -Infinity;
  let minUpperLidRot = Infinity;
  for (let i = 0; i < 340; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
    if (upperLidL.rotation.x > maxUpperLidRot) maxUpperLidRot = upperLidL.rotation.x;
    if (upperLidL.rotation.x < minUpperLidRot) minUpperLidRot = upperLidL.rotation.x;
  }
  assert.ok(
    maxUpperLidRot - minUpperLidRot > 0.35,
    'Automatic periodic blink should sweep upper eyelid closed over 2-5 seconds'
  );

  // 5. Teardown restores original geometry & skeleton cleanly
  ctrl.dispose();
  assert.equal(skinnedMesh.geometry, origGeo, 'Original geometry should be restored on dispose');
  assert.equal(skinnedMesh.skeleton, origSkeleton, 'Original skeleton should be restored on dispose');
  assert.equal(head.getObjectByName('Upper_Jaw'), undefined);
  assert.equal(head.getObjectByName('Lower_Jaw'), undefined);
});

test('ProceduralFaceRigController bakes all curve-coupled morphs, supports presets, eye states & attachMouth toggle', () => {
  const { root, skinnedMesh, torsoVertIndices } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.enableExpressionMorphs = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const stats = ctrl.getStats();
  assert.equal(stats.bakedMorphCount, PROC_MORPH_NAMES.length);
  assert.ok(stats.expressionVertexCount > 0, 'Head expression vertices should be deformed by baked morphs');

  const dict = skinnedMesh.morphTargetDictionary ?? {};
  const posMorphs = skinnedMesh.geometry.morphAttributes.position ?? [];
  for (const name of PROC_MORPH_NAMES) {
    assert.notEqual(dict[name], undefined, `Baked morph ${name} should exist in morphTargetDictionary`);
    const attr = posMorphs[dict[name]] as THREE.BufferAttribute;
    assert.ok(attr, `BufferAttribute for ${name} should exist`);
    // Verify torso vertices receive zero displacement from any facial morph
    for (const tv of torsoVertIndices) {
      assert.equal(attr.getX(tv), 0);
      assert.equal(attr.getY(tv), 0);
      assert.equal(attr.getZ(tv), 0);
    }
  }

  // Test Mad preset: inner brow furrow + nostril flare + frown
  const mad = MOOD_PRESETS.find((p) => p.id === 'mad')!;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, mad.face);
  }
  const inf = skinnedMesh.morphTargetInfluences!;
  assert.ok(inf[dict.proc_browInnerDown] > 0.6, 'Mad should drive proc_browInnerDown');
  assert.ok(inf[dict.proc_nostrilFlare] > 0.6, 'Mad should drive proc_nostrilFlare');
  assert.ok(inf[dict.proc_mouthFrown] > 0.5, 'Mad with attachMouth=true should drive proc_mouthFrown');

  // Test Happy preset with attachMouth: false -> brows, cheeks & nostrils stay active while mouth clears
  const happy = MOOD_PRESETS.find((p) => p.id === 'happy')!;
  const happyBrowsOnly = { ...happy.face, attachMouth: false };
  for (let i = 0; i < 55; i++) {
    ctrl.update(1 / 60, null, happyBrowsOnly);
  }
  assert.ok(inf[dict.proc_cheekPuff] > 0.15, 'Cheek puff should remain active when mouth is detached');
  assert.ok(inf[dict.proc_mouthSmile] < 0.03, 'proc_mouthSmile should clear to ~0 when attachMouth is false');
  assert.ok(inf[dict.proc_mouthFrown] < 0.03, 'proc_mouthFrown should clear to ~0 when attachMouth is false');

  // Test wide-eyed (Surprised) vs closed upper eyelid angle
  const upperLidL = root.getObjectByName('Eye_L_UpperLid')!;
  const surprised = MOOD_PRESETS.find((p) => p.id === 'surprised')!;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, surprised.face);
  }
  const wideLidAngle = upperLidL.rotation.x;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, eyeOpen: 0 });
  }
  const closedLidAngle = upperLidL.rotation.x;
  assert.ok(wideLidAngle < -1.05, `Wide-eyed should raise upper lid beyond normal (got ${wideLidAngle})`);
  assert.ok(closedLidAngle > -0.05, `Closed eyes should close upper lid (got ${closedLidAngle})`);

  ctrl.dispose();
});

test('ProceduralFaceRigController separates Top Teeth, Bottom Teeth, Tongue anchors and supports Buck Teeth style presets', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  // Independently position & scale Top Teeth, Bottom Teeth, and Tongue (e.g., for an odd horse muzzle)
  settings.upperTeeth = { position: [0.004, 0.105, 0.14], scale: [0.05, 0.035, 0.08] };
  settings.lowerTeeth = { position: [-0.002, 0.05, 0.125], scale: [0.044, 0.03, 0.072] };
  settings.tongue = { position: [0.002, 0.062, 0.105], scale: [0.048, 0.032, 0.095] };
  settings.upperTeethStyle = 'buck';
  settings.lowerTeethStyle = 'none';
  settings.buckTeethSize = 1.45;
  settings.buckTeethTopWidth = 0.75;
  settings.buckTeethBottomWidth = 1.25;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const lowerBone = head.getObjectByName('Lower_Jaw')!;
  const upperTeethGroup = upperBone.getObjectByName('Procedural_Upper_Teeth')!;
  const lowerTeethGroup = lowerBone.getObjectByName('Procedural_Lower_Teeth')!;
  const tongueMesh = lowerBone.getObjectByName('Procedural_Tongue')!;

  assert.ok(Math.abs(upperTeethGroup.position.x - 0.004) < 1e-4);
  assert.ok(Math.abs(upperTeethGroup.position.y - (0.105 - 0.125)) < 1e-4);
  assert.ok(Math.abs(lowerTeethGroup.position.z - (0.125 - 0.03)) < 1e-4);
  assert.ok(Math.abs(tongueMesh.position.z - (0.105 - 0.03)) < 1e-4);

  // Buck style creates upper teeth meshes; 'none' leaves lower teeth group empty
  assert.ok(upperTeethGroup.children.length > 0, 'Buck style should spawn upper teeth meshes');
  assert.equal(lowerTeethGroup.children.length, 0, 'Style "none" should spawn 0 lower teeth meshes');

  ctrl.dispose();
});

test('ProceduralFaceRigController applies & reads back rotationDeg for eyes, teeth, tongue, and mouth cavity', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028, rotationDeg: [12, 18, -8] };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028, rotationDeg: [12, -18, 8] };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = {
    position: [0, 0.065, 0.095],
    scale: [0.06, 0.04, 0.065],
    rotationDeg: [15, 0, 0],
  };
  settings.upperTeeth = {
    position: [0, 0.1, 0.13],
    scale: [0.05, 0.035, 0.07],
    rotationDeg: [22, -6, 4],
  };
  settings.lowerTeeth = {
    position: [0, 0.05, 0.12],
    scale: [0.045, 0.03, 0.065],
    rotationDeg: [-14, 5, -3],
  };
  settings.tongue = {
    position: [0, 0.06, 0.1],
    scale: [0.045, 0.03, 0.08],
    rotationDeg: [10, 0, 0],
  };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const eyeGroupL = root.getObjectByName('Procedural_Eye_L')!;
  const cavityGroup = root.getObjectByName('Procedural_Mouth_Cavity')!;
  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const lowerBone = head.getObjectByName('Lower_Jaw')!;
  const upperTeethGroup = upperBone.getObjectByName('Procedural_Upper_Teeth')!;
  const lowerTeethGroup = lowerBone.getObjectByName('Procedural_Lower_Teeth')!;
  const tongueMesh = lowerBone.getObjectByName('Procedural_Tongue')!;

  assert.ok(Math.abs(THREE.MathUtils.radToDeg(eyeGroupL.rotation.x) - 12) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(cavityGroup.rotation.x) - 15) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(upperTeethGroup.rotation.x) - 22) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(lowerTeethGroup.rotation.x) + 14) < 0.1);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(tongueMesh.rotation.x) - 10) < 0.1);

  // Rotate Top Teeth gizmo handle directly and read back settings + verify live mesh sync
  const upperTeethGizmo = ctrl.getGizmoObject('upperTeeth')!;
  upperTeethGizmo.rotation.set(
    THREE.MathUtils.degToRad(30),
    THREE.MathUtils.degToRad(-12),
    THREE.MathUtils.degToRad(6),
    'XYZ'
  );
  const readUpper = ctrl.readSettingsFromGizmoDrag('upperTeeth', true)!;
  assert.deepEqual(readUpper.upperTeeth?.rotationDeg, [30, -12, 6]);
  assert.ok(Math.abs(THREE.MathUtils.radToDeg(upperTeethGroup.rotation.x) - 30) < 0.1);

  // Rotate Left Eye gizmo with symmetryX=true -> Eye_R receives mirrored [rx, -ry, -rz]
  const eyeLGizmo = ctrl.getGizmoObject('eyeL')!;
  eyeLGizmo.rotation.set(
    THREE.MathUtils.degToRad(8),
    THREE.MathUtils.degToRad(24),
    THREE.MathUtils.degToRad(-10),
    'XYZ'
  );
  const readEye = ctrl.readSettingsFromGizmoDrag('eyeL', true)!;
  assert.deepEqual(readEye.eyeL.rotationDeg, [8, 24, -10]);
  assert.deepEqual(readEye.eyeR.rotationDeg, [8, -24, 10]);

  // Verify showMouthCavity=false hides the backdrop dome while keeping teeth and tongue
  const noDomeSettings = { ...settings, showMouthCavity: false };
  ctrl.applySettings(noDomeSettings);
  assert.equal(root.getObjectByName('Procedural_Mouth_Cavity'), undefined);
  assert.ok(head.getObjectByName('Procedural_Upper_Teeth'));
  assert.ok(head.getObjectByName('Procedural_Lower_Teeth'));
  assert.ok(head.getObjectByName('Procedural_Tongue'));

  // Verify showWireframe defaults to false (clean view) and toggles wireMesh visibility when enabled
  ctrl.setGuidesVisible(true, 'eyeL');
  const eyeGizmoL = ctrl.getGizmoObject('eyeL')!;
  const getWireMesh = (g: THREE.Object3D) =>
    g.children.find((c) => ((c as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined)?.wireframe);
  assert.equal(getWireMesh(eyeGizmoL)?.visible, false, 'Wireframe globe should be hidden by default');
  assert.equal(ctrl.getGizmoObject('eyeR')?.visible, true, 'All pins should be visible when isolateSelectedGuide is false');
  assert.ok(ctrl.getPickableGizmoMeshes().length > 10, 'All pins should be pickable when isolateSelectedGuide is false');

  // Verify isolateSelectedGuide shows ONLY the selected pin/part and hides all other dots
  ctrl.applySettings({ ...noDomeSettings, isolateSelectedGuide: true });
  ctrl.setGuidesVisible(true, 'upperTeeth');
  assert.equal(ctrl.getGizmoObject('upperTeeth')?.visible, true, 'Selected part gizmo should stay visible');
  assert.equal(ctrl.getGizmoObject('eyeL')?.visible, false, 'Non-selected Eye_L dot should be hidden');
  assert.equal(ctrl.getGizmoObject('browMidL')?.visible, false, 'Non-selected brow pin should be hidden');
  assert.equal(ctrl.getPickableGizmoMeshes().length, 1, 'Only the selected gizmo should remain pickable');

  // Switching selection moves visibility to the newly selected pin
  ctrl.setGuidesVisible(true, 'browMidL');
  assert.equal(ctrl.getGizmoObject('browMidL')?.visible, true);
  assert.equal(ctrl.getGizmoObject('upperTeeth')?.visible, false);

  ctrl.applySettings({ ...noDomeSettings, showWireframe: true, isolateSelectedGuide: false });
  ctrl.setGuidesVisible(true, 'eyeL');
  const eyeGizmoLWithWire = ctrl.getGizmoObject('eyeL')!;
  assert.equal(
    getWireMesh(eyeGizmoLWithWire)?.visible,
    true,
    'Wireframe globe should appear when showWireframe is true'
  );

  ctrl.dispose();
});

test('ProceduralFaceRigController supports flat buck teeth ends and iris/pupil size, color & hide controls', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  // Flat-ended buck teeth + custom red pupil with iris hidden
  settings.upperTeethStyle = 'buck';
  settings.buckTeethSize = 1.4;
  settings.buckTeethFlatness = 1.0;
  settings.showIris = false;
  settings.irisSize = 1.3;
  settings.showPupil = true;
  settings.pupilColor = '#FF0000';
  settings.pupilSize = 0.6;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const upperTeethGroup = upperBone.getObjectByName('Procedural_Upper_Teeth')!;
  assert.ok(upperTeethGroup.children.length >= 3, 'Flat buck teeth should build gum + incisor meshes');

  // Verify eye DataTexture hides iris and colors center pupil pixels pure red
  const eyeBallL = root.getObjectByName('Eye_L_Sphere') as THREE.Mesh;
  const eyeMat = eyeBallL.material as THREE.MeshStandardMaterial;
  const texData = (eyeMat.map as THREE.DataTexture).image.data as Uint8Array;
  let redCount = 0;
  let blueCount = 0;
  for (let i = 0; i < texData.length; i += 4) {
    if (texData[i] > 230 && texData[i + 1] < 30 && texData[i + 2] < 30) redCount++;
    if (texData[i + 2] > 180 && texData[i] < 100) blueCount++;
  }
  assert.ok(redCount > 0, 'Pupil center should render custom red pupilColor');
  assert.equal(blueCount, 0, 'Hiding iris should remove iris color pixels');

  // Also test hiding both iris and pupil -> sclera-only eyeball
  ctrl.applySettings({
    ...settings,
    showIris: false,
    showPupil: false,
  });
  const eyeMatHidden = (root.getObjectByName('Eye_L_Sphere') as THREE.Mesh)
    .material as THREE.MeshStandardMaterial;
  const hiddenData = (eyeMatHidden.map as THREE.DataTexture).image.data as Uint8Array;
  for (let i = 0; i < hiddenData.length; i += 4) {
    assert.ok(hiddenData[i] >= 240 && hiddenData[i + 1] >= 240 && hiddenData[i + 2] >= 235);
  }

  ctrl.dispose();
});

test('ProceduralFaceRigController controls upper and lower eyelids strictly independently (animation, rest pose, and visibility)', () => {
  const { root } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const upperL = () => root.getObjectByName('Eye_L_UpperLid')!;
  const lowerL = () => root.getObjectByName('Eye_L_LowerLid')!;
  const sphereL = () => root.getObjectByName('Eye_L_Sphere')!;

  // 1. Settle at neutral (both 1.0)
  for (let i = 0; i < 60; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, upperLidOpen: 1.0, lowerLidOpen: 1.0 });
  }
  const baseUpper = upperL().rotation.x;
  const baseLower = lowerL().rotation.x;

  // 2. Move ONLY upperLidOpen to 0.25 -> upper lid drops significantly, lower lid remains invariant
  for (let i = 0; i < 60; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, upperLidOpen: 0.25, lowerLidOpen: 1.0 });
  }
  assert.ok(
    upperL().rotation.x > baseUpper + 0.5,
    `Upper lid should close toward midline independently (was ${baseUpper}, now ${upperL().rotation.x})`
  );
  assert.ok(
    Math.abs(lowerL().rotation.x - baseLower) < 1e-3,
    `Lower lid must stay invariant when only upperLidOpen changes (base ${baseLower}, now ${lowerL().rotation.x})`
  );

  // 3. Reset upper back to 1.0 and raise ONLY lowerLidOpen -> 0.15 (closed/raised) -> lower lid raises, upper stays at normal
  for (let i = 0; i < 60; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, upperLidOpen: 1.0, lowerLidOpen: 0.15 });
  }
  assert.ok(
    Math.abs(upperL().rotation.x - baseUpper) < 1e-3,
    `Upper lid must return/stay at base when only lowerLidOpen changes (base ${baseUpper}, now ${upperL().rotation.x})`
  );
  assert.ok(
    lowerL().rotation.x < baseLower - 0.5,
    `Lower lid should raise independently when lowerLidOpen decreases (base ${baseLower}, now ${lowerL().rotation.x})`
  );

  // 4. Persistent rest calibration & individual visibility toggles
  ctrl.applySettings({
    ...settings,
    upperLidRest: 1.4,
    lowerLidRest: 0.4,
    showUpperLid: true,
    showLowerLid: false,
  });
  assert.equal(upperL().visible, true, 'Upper lid should remain visible when showLowerLid is false');
  assert.equal(lowerL().visible, false, 'Lower lid should hide when showLowerLid is false');
  assert.equal(sphereL().visible, true, 'Eyeball should remain visible');
  assert.ok(upperL().rotation.x < -1.1, `upperLidRest=1.4 should widen upper lid (got ${upperL().rotation.x})`);
  assert.ok(lowerL().rotation.x < 0.35, `lowerLidRest=0.4 should raise lower lid rest angle (got ${lowerL().rotation.x})`);

  // Flip visibility: hide upper lid, show lower lid
  ctrl.applySettings({
    ...settings,
    showUpperLid: false,
    showLowerLid: true,
  });
  assert.equal(upperL().visible, false, 'Upper lid should hide when showUpperLid is false');
  assert.equal(lowerL().visible, true, 'Lower lid should show when showLowerLid is true');

  ctrl.dispose();
});

test('ProceduralFaceRigController tilts upper and lower eyelids symmetrically via eyelidAngle (uncertain vs displeased)', () => {
  const { root } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.showEyes = true;
  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const upperL = root.getObjectByName('Eye_L_UpperLid')!;
  const upperR = root.getObjectByName('Eye_R_UpperLid')!;
  const lowerL = root.getObjectByName('Eye_L_LowerLid')!;
  const lowerR = root.getObjectByName('Eye_R_LowerLid')!;
  assert.equal(upperL.rotation.order, 'ZXY');
  assert.equal(lowerL.rotation.order, 'ZXY');

  // Displeased / stern (+0.85): Eye_L (+X) tilts +Z (inner down), Eye_R (-X) tilts -Z (mirrored)
  for (let i = 0; i < 60; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, upperLidOpen: 0.75, eyelidAngle: 0.85 });
  }
  assert.ok(upperL.rotation.z > 0.5, `Expected positive Z tilt on Eye_L for displeased, got ${upperL.rotation.z}`);
  assert.ok(Math.abs(upperR.rotation.z + upperL.rotation.z) < 1e-4, 'Eye_R must mirror Eye_L Z tilt');
  assert.ok(Math.abs(lowerL.rotation.z - upperL.rotation.z) < 1e-4, 'Lower lid must match upper lid Z tilt');
  assert.ok(Math.abs(lowerR.rotation.z - upperR.rotation.z) < 1e-4, 'Right lower lid must match right upper lid Z tilt');

  // Uncertain / worried (-0.85): Eye_L tilts -Z (inner up), Eye_R tilts +Z (mirrored)
  for (let i = 0; i < 60; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, upperLidOpen: 0.75, eyelidAngle: -0.85 });
  }
  assert.ok(upperL.rotation.z < -0.5, `Expected negative Z tilt on Eye_L for uncertain, got ${upperL.rotation.z}`);
  assert.ok(upperR.rotation.z > 0.5, `Expected positive Z tilt on Eye_R for uncertain, got ${upperR.rotation.z}`);

  ctrl.dispose();
});

test('ProceduralFaceRigController spawns skin-toned eye socket backing fill and seals long muzzles via side-lip pins + M/B/P closure', () => {
  const { root, head, skinnedMesh, upperLipVertIndices, lowerJawVertIndices } =
    buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyelidColor = '#D4A484';
  settings.showEyeSocketFill = true;
  settings.eyeSocketSize = 1.45;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };
  settings.landmarks = deriveLandmarksFromCoreAnchors(settings);
  settings.landmarks.upperLipMid.position = [0, 0.108, 0.155];
  settings.landmarks.lowerLipMid.position = [0, 0.026, 0.145];
  settings.landmarks.upperLipSideL!.position = [0.045, 0.102, 0.145];
  settings.landmarks.upperLipSideR!.position = [-0.045, 0.102, 0.145];
  settings.landmarks.lowerLipSideL!.position = [0.045, 0.032, 0.138];
  settings.landmarks.lowerLipSideR!.position = [-0.045, 0.032, 0.138];

  // Legacy-compatibility: strip side-lip pins and verify ensureExpressionLandmarks fills them along the lip contour
  const partialLandmarks = { ...settings.landmarks! };
  delete partialLandmarks.upperLipSideL;
  delete partialLandmarks.upperLipSideR;
  delete partialLandmarks.lowerLipSideL;
  delete partialLandmarks.lowerLipSideR;
  const restored = ensureExpressionLandmarks({ ...settings, landmarks: partialLandmarks });
  assert.ok(restored.upperLipSideL && restored.upperLipSideR, 'Missing upperLipSide pins should auto-populate');
  assert.ok(restored.lowerLipSideL && restored.lowerLipSideR, 'Missing lowerLipSide pins should auto-populate');
  assert.ok(restored.upperLipSideL!.position[0] > 0.01 && restored.upperLipSideR!.position[0] < -0.01);

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  // 1. Eye socket backing fill exists behind eyeballs, uses main skin/eyelidColor, and obeys toggle + size
  const socketFillL = root.getObjectByName('Eye_L_SocketFill') as THREE.Mesh;
  const socketFillR = root.getObjectByName('Eye_R_SocketFill') as THREE.Mesh;
  assert.ok(socketFillL && socketFillL.isMesh, 'Eye_L_SocketFill mesh should spawn');
  assert.ok(socketFillR && socketFillR.isMesh, 'Eye_R_SocketFill mesh should spawn');
  assert.equal(socketFillL.visible, true);
  assert.ok(Math.abs(socketFillL.scale.x - 1.45) < 1e-4, 'Socket fill X scale should track eyeSocketSize');
  assert.ok(socketFillL.position.z < 0, 'Socket fill should sit behind eyeball equator');
  const fillMat = socketFillL.material as THREE.MeshStandardMaterial;
  assert.equal(fillMat.side, THREE.DoubleSide);
  assert.equal(`#${fillMat.color.getHexString().toUpperCase()}`, '#D4A484');

  // Verify disabling showEyeSocketFill hides the socket fill meshes
  ctrl.applySettings({ ...settings, showEyeSocketFill: false });
  assert.equal((root.getObjectByName('Eye_L_SocketFill') as THREE.Mesh).visible, false);
  ctrl.applySettings(settings);

  // 2. Verify proc_mouthClose morph pulls upper lip down and lower lip up along the seam
  const dict = skinnedMesh.morphTargetDictionary ?? {};
  const closeIdx = dict.proc_mouthClose;
  assert.notEqual(closeIdx, undefined, 'proc_mouthClose morph must be baked');
  const closeAttr = skinnedMesh.geometry.morphAttributes.position![closeIdx] as THREE.BufferAttribute;
  let upperCloseDeltaY = 0;
  for (const vi of upperLipVertIndices) upperCloseDeltaY += closeAttr.getY(vi);
  let lowerCloseDeltaY = 0;
  for (const vi of lowerJawVertIndices) lowerCloseDeltaY += closeAttr.getY(vi);
  assert.ok(
    upperCloseDeltaY / upperLipVertIndices.length < -0.005,
    `proc_mouthClose should pull upper lip vertices downward (got ${upperCloseDeltaY / upperLipVertIndices.length})`
  );
  assert.ok(
    lowerCloseDeltaY / lowerJawVertIndices.length > 0.005,
    `proc_mouthClose should pull lower lip vertices upward (got ${lowerCloseDeltaY / lowerJawVertIndices.length})`
  );

  // 3. Verify M/B/P viseme closes Lower_Jaw upward (negative X) and drives proc_mouthClose near 1.0
  const lowerBone = head.getObjectByName('Lower_Jaw') as THREE.Bone;
  const mbpViseme: SpeechVisemeFrame = {
    openAh: 0,
    roundOo: 0,
    wideEe: 0,
    close: 1,
    teeth: 0,
    smile: 0,
    snarl: 0,
    energy: 0.5,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, mbpViseme, DEFAULT_FACE);
  }
  const inf = skinnedMesh.morphTargetInfluences!;
  assert.ok(inf[closeIdx] > 0.85, `M/B/P viseme should drive proc_mouthClose (got ${inf[closeIdx]})`);
  assert.ok(
    lowerBone.rotation.x < -0.08,
    `M/B/P closure should rotate Lower_Jaw upward past rest (got ${lowerBone.rotation.x})`
  );

  // 4. Verify persistent restMouthClose seals mouth at neutral idle and yields cleanly when AA opens
  ctrl.applySettings({ ...settings, restMouthClose: 1.0, jawCloseMaxDeg: 16 });
  const lowerBone2 = head.getObjectByName('Lower_Jaw') as THREE.Bone;
  const inf2 = skinnedMesh.morphTargetInfluences!;
  const closeIdx2 = skinnedMesh.morphTargetDictionary!.proc_mouthClose;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  assert.ok(inf2[closeIdx2] > 0.85, `restMouthClose=1 should seal lips in neutral rest (got ${inf2[closeIdx2]})`);
  assert.ok(lowerBone2.rotation.x < -0.1, `restMouthClose=1 should elevate Lower_Jaw at rest (got ${lowerBone2.rotation.x})`);

  const aaViseme: SpeechVisemeFrame = {
    ...mbpViseme,
    openAh: 0.9,
    close: 0,
    energy: 0.85,
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, aaViseme, DEFAULT_FACE);
  }
  assert.ok(inf2[closeIdx2] < 0.1, `proc_mouthClose must yield on wide AA vowel (got ${inf2[closeIdx2]})`);
  assert.ok(lowerBone2.rotation.x > 0.15, `Lower_Jaw must open on AA vowel even with restMouthClose=1 (got ${lowerBone2.rotation.x})`);

  ctrl.dispose();
});

test('ProceduralFaceRigController isolates mid-side lip sealing (proc_mouthCloseSides), inward tuck, and meet-line balance without snap reset', () => {
  const { root, skinnedMesh, upperLipVertIndices, lowerJawVertIndices } =
    buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };
  settings.landmarks = deriveLandmarksFromCoreAnchors(settings);
  settings.landmarks.upperLipMid.position = [0, 0.108, 0.155];
  settings.landmarks.lowerLipMid.position = [0, 0.026, 0.145];
  settings.landmarks.upperLipSideL!.position = [0.042, 0.106, 0.148];
  settings.landmarks.upperLipSideR!.position = [-0.042, 0.106, 0.148];
  settings.landmarks.upperLipBackL!.position = [0.052, 0.104, 0.145];
  settings.landmarks.upperLipBackR!.position = [-0.052, 0.104, 0.145];
  settings.landmarks.lowerLipSideL!.position = [0.042, 0.028, 0.14];
  settings.landmarks.lowerLipSideR!.position = [-0.042, 0.028, 0.14];
  settings.landmarks.lowerLipBackL!.position = [0.052, 0.03, 0.138];
  settings.landmarks.lowerLipBackR!.position = [-0.052, 0.03, 0.138];
  settings.restMouthClose = 1.0;
  settings.mouthCloseFront = 0.85;
  settings.mouthCloseSides = 1.9;
  settings.mouthCloseTuck = 0.8;
  settings.mouthCloseReach = 1.75;
  settings.mouthCloseBalance = 0.5;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const dict = skinnedMesh.morphTargetDictionary ?? {};
  const closeIdx = dict.proc_mouthClose;
  const sidesIdx = dict.proc_mouthCloseSides;
  const tuckIdx = dict.proc_mouthCloseTuck;
  assert.notEqual(sidesIdx, undefined, 'proc_mouthCloseSides should be baked');
  assert.notEqual(tuckIdx, undefined, 'proc_mouthCloseTuck should be baked');

  // Verify proc_mouthCloseSides pulls side vertices strongly while keeping center X=0 quiet
  const sidesAttr = skinnedMesh.geometry.morphAttributes.position![sidesIdx] as THREE.BufferAttribute;
  const centerUpperIdx = upperLipVertIndices[2]; // i = 0 -> x = 0
  const sideUpperLeftIdx = upperLipVertIndices[4]; // i = +2 -> x = +0.05
  const centerLowerIdx = lowerJawVertIndices[2];
  const sideLowerLeftIdx = lowerJawVertIndices[4];
  assert.ok(
    Math.abs(sidesAttr.getY(centerUpperIdx)) < 0.002,
    `Front center upper lip should be isolated from proc_mouthCloseSides (got ${sidesAttr.getY(centerUpperIdx)})`
  );
  assert.ok(
    sidesAttr.getY(sideUpperLeftIdx) < -0.015,
    `Side upper lip should pull downward strongly under proc_mouthCloseSides (got ${sidesAttr.getY(sideUpperLeftIdx)})`
  );
  assert.ok(
    sidesAttr.getY(sideLowerLeftIdx) > 0.025,
    `Side lower lip should lift upward strongly under proc_mouthCloseSides (got ${sidesAttr.getY(sideLowerLeftIdx)})`
  );

  // Check mouthCloseBalance = +0.5 makes lower lip travel farther than upper lip
  const closeAttr = skinnedMesh.geometry.morphAttributes.position![closeIdx] as THREE.BufferAttribute;
  assert.ok(
    Math.abs(closeAttr.getY(centerLowerIdx)) > Math.abs(closeAttr.getY(centerUpperIdx)),
    'Positive mouthCloseBalance should favor lifting lower lip more than dropping upper lip'
  );

  // Check inward tuck pulls side X inward toward midline
  const tuckAttr = skinnedMesh.geometry.morphAttributes.position![tuckIdx] as THREE.BufferAttribute;
  assert.ok(tuckAttr.getX(sideUpperLeftIdx) < -0.001, 'Inward tuck should draw +X lip side inward');

  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  const inf = skinnedMesh.morphTargetInfluences!;
  assert.ok(inf[closeIdx] > 0.75 && inf[closeIdx] < 0.95, `Front seal should match 0.85x (got ${inf[closeIdx]})`);
  assert.ok(inf[sidesIdx] > 1.75, `Side seal should reflect 1.9x multiplier (got ${inf[sidesIdx]})`);
  assert.ok(inf[tuckIdx] > 0.7, `Inward tuck should reflect 0.8x multiplier (got ${inf[tuckIdx]})`);

  // Updating mouthCloseSides live while mouth is closed must NOT snap weights back to 0!
  ctrl.applySettings({ ...settings, mouthCloseSides: 2.1, jawCloseLift: 1.0, jawCloseMaxDeg: 28 });
  const infAfter = skinnedMesh.morphTargetInfluences!;
  const sidesIdxAfter = skinnedMesh.morphTargetDictionary!.proc_mouthCloseSides;
  assert.ok(
    infAfter[sidesIdxAfter] > 1.7,
    `Smooth closed pose must preserve across live slider re-apply (got ${infAfter[sidesIdxAfter]})`
  );

  const lowerJawBone = ctrl.getLowerJawBone()!;
  const restJawY = settings.lowerJawPivot.position[1];
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  assert.ok(
    lowerJawBone.position.y > restJawY + 0.015,
    `jawCloseLift=1.0 should physically lift Lower_Jaw bone upward (got ${lowerJawBone.position.y} vs rest ${restJawY})`
  );
  assert.ok(
    lowerJawBone.rotation.x < -0.35,
    `jawCloseMaxDeg=28 should swing Lower_Jaw strongly upward (got ${lowerJawBone.rotation.x})`
  );

  // Verify jawCloseLift yields cleanly back to rest height when opening mouth on AA vowel
  const aaOpen: SpeechVisemeFrame = {
    openAh: 0.95,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    teeth: 0,
    smile: 0,
    snarl: 0,
    energy: 0.9,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, aaOpen, DEFAULT_FACE);
  }
  assert.ok(
    Math.abs(lowerJawBone.position.y - restJawY) < 0.002,
    `Lower_Jaw close lift must return to rest during open AA speech (got ${lowerJawBone.position.y} vs ${restJawY})`
  );

  ctrl.dispose();
});

test('ProceduralFaceRigController isolates upper side-lip ridge and inner bevel from Lower_Jaw bleed and opposing morph inversion during full close', () => {
  const { root, head, skinnedMesh } = buildSyntheticTripoCharacter();

  // Add realistic curved-muzzle upper side-lip ridge + underside bevel + lower side-lip vertices
  const origPos = skinnedMesh.geometry.attributes.position as THREE.BufferAttribute;
  const origIdx = skinnedMesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
  const origWt = skinnedMesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
  const n = origPos.count;

  const extraVerts: Array<[number, number, number]> = [
    [0.048, 1.55 + 0.104, 0.145], // 0: upper side-lip outer ridge
    [0.048, 1.55 + 0.088, 0.138], // 1: upper side-lip inner/underside bevel (above seam midY=0.067)
    [0.048, 1.55 + 0.030, 0.138], // 2: lower side-lip rim
  ];
  const nextPos = new Float32Array((n + extraVerts.length) * 3);
  nextPos.set(origPos.array as Float32Array, 0);
  const nextIdx = new Uint16Array((n + extraVerts.length) * 4);
  nextIdx.set(origIdx.array as Uint16Array, 0);
  const nextWt = new Float32Array((n + extraVerts.length) * 4);
  nextWt.set(origWt.array as Float32Array, 0);

  for (let k = 0; k < extraVerts.length; k++) {
    const vi = n + k;
    nextPos[vi * 3] = extraVerts[k][0];
    nextPos[vi * 3 + 1] = extraVerts[k][1];
    nextPos[vi * 3 + 2] = extraVerts[k][2];
    nextIdx[vi * 4] = 2; // Head bone
    nextWt[vi * 4] = 1;
  }

  const nextGeo = new THREE.BufferGeometry();
  nextGeo.setAttribute('position', new THREE.BufferAttribute(nextPos, 3));
  nextGeo.setAttribute('skinIndex', new THREE.BufferAttribute(nextIdx, 4));
  nextGeo.setAttribute('skinWeight', new THREE.BufferAttribute(nextWt, 4));
  nextGeo.computeBoundingBox();
  skinnedMesh.geometry.dispose();
  skinnedMesh.geometry = nextGeo;
  skinnedMesh.bind(skinnedMesh.skeleton);

  const upperSideOuterIdx = n;
  const upperSideInnerIdx = n + 1;
  const lowerSideIdx = n + 2;

  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };
  settings.landmarks = deriveLandmarksFromCoreAnchors(settings);
  settings.landmarks.upperLipMid.position = [0, 0.108, 0.155];
  settings.landmarks.lowerLipMid.position = [0, 0.026, 0.145];
  settings.landmarks.upperLipSideL!.position = [0.048, 0.104, 0.145];
  settings.landmarks.upperLipSideR!.position = [-0.048, 0.104, 0.145];
  settings.landmarks.lowerLipSideL!.position = [0.048, 0.030, 0.138];
  settings.landmarks.lowerLipSideR!.position = [-0.048, 0.030, 0.138];
  settings.restMouthClose = 1.0;
  settings.jawCloseMaxDeg = 32;
  settings.jawCloseLift = 1.0;
  settings.mouthCloseSides = 1.8;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const lowerBone = head.getObjectByName('Lower_Jaw') as THREE.Bone;
  const lowerBoneIdx = skinnedMesh.skeleton.bones.indexOf(lowerBone);
  const sIdx = skinnedMesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
  const sWt = skinnedMesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
  const getBoneWeight = (vi: number, boneIdx: number) => {
    let total = 0;
    if (sIdx.getX(vi) === boneIdx) total += sWt.getX(vi);
    if (sIdx.getY(vi) === boneIdx) total += sWt.getY(vi);
    if (sIdx.getZ(vi) === boneIdx) total += sWt.getZ(vi);
    if (sIdx.getW(vi) === boneIdx) total += sWt.getW(vi);
    return total;
  };

  assert.ok(
    getBoneWeight(upperSideOuterIdx, lowerBoneIdx) < 0.02,
    `Upper side-lip outer ridge must not receive Lower_Jaw bleed (got ${getBoneWeight(upperSideOuterIdx, lowerBoneIdx)})`
  );
  assert.ok(
    getBoneWeight(upperSideInnerIdx, lowerBoneIdx) < 0.02,
    `Upper side-lip inner bevel must not receive Lower_Jaw bleed (got ${getBoneWeight(upperSideInnerIdx, lowerBoneIdx)})`
  );
  assert.ok(
    getBoneWeight(lowerSideIdx, lowerBoneIdx) > 0.35,
    `Lower side-lip rim must receive strong Lower_Jaw weight (got ${getBoneWeight(lowerSideIdx, lowerBoneIdx)})`
  );

  // Morph deltas on both outer ridge & inner bevel must never point in opposite Y directions
  const dict = skinnedMesh.morphTargetDictionary!;
  const closeAttr = skinnedMesh.geometry.morphAttributes.position![dict.proc_mouthClose] as THREE.BufferAttribute;
  const sidesAttr = skinnedMesh.geometry.morphAttributes.position![dict.proc_mouthCloseSides] as THREE.BufferAttribute;
  assert.ok(closeAttr.getY(upperSideOuterIdx) <= 0, 'Upper outer close Y must not move upward');
  assert.ok(closeAttr.getY(upperSideInnerIdx) <= 0, 'Upper inner close Y must not move upward');
  assert.ok(sidesAttr.getY(upperSideOuterIdx) <= 0, 'Upper outer side close Y must not move upward');
  assert.ok(sidesAttr.getY(upperSideInnerIdx) <= 0, 'Upper inner side close Y must not move upward');

  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }

  // Evaluate deformed positions in Three.js skeleton + morph space
  skinnedMesh.updateMatrixWorld(true);
  const inf = skinnedMesh.morphTargetInfluences!;
  const posAttr = skinnedMesh.geometry.attributes.position as THREE.BufferAttribute;
  const evalY = (vi: number) => {
    const v = new THREE.Vector3(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi));
    for (const [mName, mIdx] of Object.entries(dict)) {
      if (mName.startsWith('proc_') && mIdx !== undefined && inf[mIdx]) {
        const ma = skinnedMesh.geometry.morphAttributes.position![mIdx] as THREE.BufferAttribute;
        v.x += ma.getX(vi) * inf[mIdx];
        v.y += ma.getY(vi) * inf[mIdx];
        v.z += ma.getZ(vi) * inf[mIdx];
      }
    }
    skinnedMesh.applyBoneTransform(vi, v);
    return v.y;
  };

  const outerFinalY = evalY(upperSideOuterIdx);
  const innerFinalY = evalY(upperSideInnerIdx);
  assert.ok(
    outerFinalY <= extraVerts[0][1] + 1e-4,
    `Upper side-lip outer vertex must never spike upward during jaw close (got ${outerFinalY} vs rest ${extraVerts[0][1]})`
  );
  assert.ok(
    innerFinalY <= extraVerts[1][1] + 1e-4,
    `Upper side-lip inner vertex must never spike upward during jaw close (got ${innerFinalY} vs rest ${extraVerts[1][1]})`
  );
  assert.ok(
    outerFinalY >= innerFinalY - 0.004,
    `Upper side-lip outer edge should not invert far below inner bevel (outer=${outerFinalY}, inner=${innerFinalY})`
  );

  ctrl.dispose();
});

test('ProceduralFaceRigController slides & tucks upper buck teeth upward/inward on mouth close and viseme/expression adjustments', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };
  settings.upperTeethStyle = 'buck';
  settings.upperTeeth = { position: [0, 0.095, 0.14], scale: [0.05, 0.035, 0.08] };
  settings.upperTeethCloseSlide = 0.25;
  settings.upperTeethCloseDepth = 0.15;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const upperTeethGroup = upperBone.getObjectByName('Procedural_Upper_Teeth')!;

  // Settle at neutral open rest
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  const restY = upperTeethGroup.position.y;
  const restZ = upperTeethGroup.position.z;

  // 1. Negative upperTeethSlide in face expression slides buck teeth UP (+Y) and negative upperTeethDepth tucks them IN (-Z)
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, {
      ...DEFAULT_FACE,
      mouthClose: 1,
      upperTeethSlide: -0.6,
      upperTeethDepth: -0.4,
    });
  }
  assert.ok(
    upperTeethGroup.position.y > restY + 0.01,
    `Upper teeth should slide upward (+Y) when upperTeethSlide < 0 and mouth closes (rest=${restY}, closed=${upperTeethGroup.position.y})`
  );
  assert.ok(
    upperTeethGroup.position.z < restZ - 0.004,
    `Upper teeth should tuck inward (-Z) when upperTeethDepth < 0 (rest=${restZ}, closed=${upperTeethGroup.position.z})`
  );

  // 2. Return to neutral and test direct viseme upperTeeth & lowerTeeth sliders
  const lowerBone = head.getObjectByName('Lower_Jaw')!;
  const lowerTeethGroup = lowerBone.getObjectByName('Procedural_Lower_Teeth')!;
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  const neutralLowerY = lowerTeethGroup.position.y;

  const customTeethViseme: SpeechVisemeFrame = {
    openAh: 0.4,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    teeth: 0.8,
    upperTeeth: -0.8,
    lowerTeeth: -0.5,
    smile: 0,
    snarl: 0,
    energy: 0.5,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, customTeethViseme, DEFAULT_FACE);
  }
  assert.ok(upperTeethGroup.position.y > restY + 0.008, 'Viseme upperTeeth < 0 should lift top teeth upward');
  assert.ok(lowerTeethGroup.position.y < neutralLowerY - 0.003, 'Viseme lowerTeeth < 0 should drop lower teeth downward');

  // 3. Automatic tuck via settings.upperTeethCloseSlide alone when mouthClose = 1 (without face.upperTeethSlide override)
  ctrl.applySettings({ ...settings, upperTeethCloseSlide: 0.65, upperTeethCloseDepth: 0.4 });
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, null, { ...DEFAULT_FACE, mouthClose: 1 });
  }
  assert.ok(
    upperTeethGroup.position.y > restY + 0.008,
    `Automatic upperTeethCloseSlide should tuck teeth upward when mouthClose=1 (rest=${restY}, closed=${upperTeethGroup.position.y})`
  );

  ctrl.dispose();
});

test('MOOD_PRESETS includes Mouth Closed and saves/restores per-character default expression tweaks', () => {
  const closedPreset = MOOD_PRESETS.find((p) => p.id === 'closed');
  assert.ok(closedPreset, 'MOOD_PRESETS must include "closed" (Mouth Closed)');
  assert.equal(closedPreset.label, 'Mouth Closed');
  assert.equal(closedPreset.face.mouthClose, 1);
  assert.ok((closedPreset.face.upperTeethSlide ?? 0) < 0, 'Mouth Closed should tuck upper buck teeth slightly up');

  const storeMap = new Map<string, string>();
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => storeMap.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storeMap.set(k, v);
    },
    removeItem: (k: string) => {
      storeMap.delete(k);
    },
  };

  try {
    const initial = loadSavedMoodPresets('asset:nigel-1', 'Nigel');
    const updated = initial.map((p) => {
      if (p.id === 'closed') {
        return {
          ...p,
          face: { ...p.face, upperTeethSlide: -0.78, mouthClose: 1, upperLidOpen: 0.92 },
          head: { ...p.head, tilt: 0.15 },
        };
      }
      if (p.id === 'happy') {
        return {
          ...p,
          face: { ...p.face, smile: 1.15, upperTeethSlide: -0.25 },
        };
      }
      return p;
    });

    saveMoodPresetsForCharacter(updated, 'asset:nigel-1', 'Nigel');

    // Reload by exact character ID
    const reloadedById = loadSavedMoodPresets('asset:nigel-1', 'Nigel');
    const nigelClosed = reloadedById.find((p) => p.id === 'closed')!;
    const nigelHappy = reloadedById.find((p) => p.id === 'happy')!;
    assert.equal(nigelClosed.face.upperTeethSlide, -0.78);
    assert.equal(nigelClosed.face.upperLidOpen, 0.92);
    assert.equal(nigelClosed.head.tilt, 0.15);
    assert.equal(nigelHappy.face.smile, 1.15);
    assert.equal(isMoodPresetCustomized(nigelClosed), true);
    assert.equal(isMoodPresetCustomized(reloadedById.find((p) => p.id === 'sad')!), false);

    // Reload across re-import of same character name ("Nigel") under a new asset ID
    const reloadedByName = loadSavedMoodPresets(undefined, 'Nigel');
    assert.equal(reloadedByName.find((p) => p.id === 'closed')?.face.upperTeethSlide, -0.78);

    // Unrelated character stays clean factory defaults
    const otherChar = loadSavedMoodPresets('asset:horse-2', 'Bella');
    assert.equal(otherChar.find((p) => p.id === 'closed')?.face.upperTeethSlide, closedPreset.face.upperTeethSlide);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
    }
  }
});

test('ProceduralFaceRigController keeps MBP viseme responsive to all lip/jaw/teeth sliders, W-purse, O-funnel, and jaw forward/back', () => {
  const { root, head, skinnedMesh, upperLipVertIndices, lowerJawVertIndices } =
    buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };
  settings.landmarks = deriveLandmarksFromCoreAnchors(settings);
  settings.landmarks.upperLipMid.position = [0, 0.108, 0.155];
  settings.landmarks.lowerLipMid.position = [0, 0.026, 0.145];
  settings.landmarks.upperLipSideL!.position = [0.048, 0.104, 0.145];
  settings.landmarks.upperLipSideR!.position = [-0.048, 0.104, 0.145];
  settings.landmarks.lowerLipSideL!.position = [0.048, 0.03, 0.138];
  settings.landmarks.lowerLipSideR!.position = [-0.048, 0.03, 0.138];

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const dict = skinnedMesh.morphTargetDictionary!;
  const posMorphs = skinnedMesh.geometry.morphAttributes.position!;

  // 1. Verify W-purse and O-funnel baked morph geometry directions
  const uPurseAttr = posMorphs[dict.proc_upperLipPurse] as THREE.BufferAttribute;
  const lPurseAttr = posMorphs[dict.proc_lowerLipPurse] as THREE.BufferAttribute;
  const funnelAttr = posMorphs[dict.proc_mouthFunnelO] as THREE.BufferAttribute;
  const sideUpperIdx = upperLipVertIndices[4]; // +X
  const centerUpperIdx = upperLipVertIndices[2]; // X=0
  const sideLowerIdx = lowerJawVertIndices[4]; // +X
  const centerLowerIdx = lowerJawVertIndices[2]; // X=0

  assert.ok(uPurseAttr.getX(sideUpperIdx) < -0.002, 'proc_upperLipPurse should pinch upper side X inward');
  assert.ok(uPurseAttr.getY(centerUpperIdx) > 0.001, 'proc_upperLipPurse should arch upper lip center upward');
  assert.ok(lPurseAttr.getX(sideLowerIdx) < -0.002, 'proc_lowerLipPurse should pinch lower side X inward');
  assert.ok(lPurseAttr.getY(centerLowerIdx) < -0.001, 'proc_lowerLipPurse should curve lower lip center downward');
  assert.ok(funnelAttr.getX(sideUpperIdx) < -0.001, 'proc_mouthFunnelO should draw mouth sides inward');
  assert.ok(funnelAttr.getY(centerUpperIdx) > 0.001, 'proc_mouthFunnelO should lift upper lip top higher');
  assert.ok(funnelAttr.getY(centerLowerIdx) < -0.001, 'proc_mouthFunnelO should pull lower lip bottom lower');

  // 2. Test MBP with close=1 AND explicit lip/jaw/teeth sliders -> sliders must NOT be muted by close=1!
  const lowerBone = head.getObjectByName('Lower_Jaw') as THREE.Bone;
  const restJawZ = settings.lowerJawPivot.position[2];

  const mbpTuned: SpeechVisemeFrame = {
    openAh: 0,
    roundOo: 0,
    wideEe: 0,
    close: 1,
    teeth: 0,
    smile: 0.4,
    snarl: 0,
    energy: 0.5,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
    lipFlatten: 0.85,
    upperLipRoll: 0.75,
    lowerLipRoll: 0.75,
    jawForward: 0.65,
    upperLipPurse: 0.55,
    lowerLipPurse: 0.5,
    cheekPuff: 0.4,
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, mbpTuned, DEFAULT_FACE);
  }
  const inf = skinnedMesh.morphTargetInfluences!;
  assert.ok(inf[dict.proc_mouthClose] > 0.85, 'MBP should seal lips when openAh=0');
  assert.ok(inf[dict.proc_lipFlatten] > 0.75, 'MBP should drive proc_lipFlatten');
  assert.ok(inf[dict.proc_upperLipRollIn] > 0.65, 'MBP should fold upper lip inward over teeth');
  assert.ok(inf[dict.proc_lowerLipRollIn] > 0.65, 'MBP should fold lower lip inward over teeth');
  assert.ok(inf[dict.proc_upperLipPurse] > 0.45, 'MBP must stay responsive to upperLipPurse slider');
  assert.ok(inf[dict.proc_lowerLipPurse] > 0.4, 'MBP must stay responsive to lowerLipPurse slider');
  assert.ok(inf[dict.proc_cheekPuff] > 0.3, 'MBP must stay responsive to cheekPuff slider');
  assert.ok(
    lowerBone.position.z > restJawZ + 0.01,
    `Positive jawForward should translate Lower_Jaw forward (+Z) (rest=${restJawZ}, cur=${lowerBone.position.z})`
  );

  // 3. Test jawForward < 0 (F/V overbite) + opening mouth on an MBP frame yields closeFade
  const fvOverbite: SpeechVisemeFrame = {
    ...mbpTuned,
    openAh: 0.65,
    mouthFunnelO: 0.5,
    jawForward: -0.7,
    lipFlatten: 0,
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, fvOverbite, DEFAULT_FACE);
  }
  assert.ok(
    lowerBone.position.z < restJawZ - 0.01,
    `Negative jawForward should retract Lower_Jaw (-Z) for F/V overbite (rest=${restJawZ}, cur=${lowerBone.position.z})`
  );
  assert.ok(
    inf[dict.proc_mouthClose] < 0.15,
    `Raising openAh/mouthFunnelO even when close=1 must open mouth cleanly (got proc_mouthClose=${inf[dict.proc_mouthClose]})`
  );
  assert.ok(inf[dict.proc_mouthFunnelO] > 0.4, 'mouthFunnelO should drive proc_mouthFunnelO cleanly');

  ctrl.dispose();
});

test('ProceduralFaceRigController tilts upper/lower teeth pitch cleanly and updates teeth gaps via fast rebuild without re-baking skin', () => {
  const { root, head, skinnedMesh } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };
  settings.upperTeethStyle = 'buck';
  settings.lowerTeethStyle = 'rounded';
  settings.upperTeeth = { position: [0, 0.1, 0.13], scale: [0.05, 0.035, 0.07], rotationDeg: [10, 0, 0] };
  settings.lowerTeeth = { position: [0, 0.05, 0.12], scale: [0.045, 0.03, 0.065], rotationDeg: [-5, 0, 0] };
  settings.upperTeethGap = 0.5;
  settings.lowerTeethGap = 0.5;

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const bakedGeo = skinnedMesh.geometry;
  const upperBone = head.getObjectByName('Upper_Jaw')!;
  const lowerBone = head.getObjectByName('Lower_Jaw')!;
  const getUpperTeeth = () => upperBone.getObjectByName('Procedural_Upper_Teeth')!;
  const getLowerTeeth = () => lowerBone.getObjectByName('Procedural_Lower_Teeth')!;

  // Capture buck incisor X and rounded arch X spread for narrow vs wide gaps
  const maxAbsToothX = (grp: THREE.Object3D) => {
    let best = 0;
    for (const c of grp.children) {
      if (Math.abs(c.position.x) > best) best = Math.abs(c.position.x);
    }
    return best;
  };
  const narrowUpperBuckX = Math.abs(getUpperTeeth().children[1].position.x);
  const narrowLowerX = maxAbsToothX(getLowerTeeth());

  // Apply wider upperTeethGap & lowerTeethGap -> fast path preserves baked SkinnedMesh geometry!
  ctrl.applySettings({
    ...settings,
    upperTeethGap: 2.2,
    lowerTeethGap: 2.2,
    buckTeethTopWidth: 0.65,
    buckTeethBottomWidth: 1.35,
  });
  assert.equal(skinnedMesh.geometry, bakedGeo, 'Fast-path teeth update must NOT re-bake SkinnedMesh geometry');
  const wideUpperBuckX = Math.abs(getUpperTeeth().children[1].position.x);
  const wideLowerX = maxAbsToothX(getLowerTeeth());
  assert.ok(
    wideUpperBuckX > narrowUpperBuckX + 1e-4,
    `Upper buck gap should widen incisor X separation (${narrowUpperBuckX} -> ${wideUpperBuckX})`
  );
  assert.ok(wideLowerX > narrowLowerX + 1e-4, `Lower arch gap should widen X separation (${narrowLowerX} -> ${wideLowerX})`);

  // Test upperTeethPitch & lowerTeethPitch relative to rotationDeg without drift
  const restUpperRotX = THREE.MathUtils.degToRad(10);
  const restLowerRotX = THREE.MathUtils.degToRad(-5);
  const pitchViseme: SpeechVisemeFrame = {
    openAh: 0.4,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    teeth: 0.8,
    smile: 0,
    snarl: 0,
    energy: 0.5,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
    upperTeethPitch: 0.85,
    lowerTeethPitch: -0.75,
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, pitchViseme, DEFAULT_FACE);
  }
  assert.ok(
    Math.abs(getUpperTeeth().rotation.x - restUpperRotX) > 0.15,
    `upperTeethPitch should tilt upper teeth around X (rest=${restUpperRotX}, cur=${getUpperTeeth().rotation.x})`
  );
  assert.ok(
    Math.abs(getLowerTeeth().rotation.x - restLowerRotX) > 0.15,
    `lowerTeethPitch should tilt lower teeth around X (rest=${restLowerRotX}, cur=${getLowerTeeth().rotation.x})`
  );

  // Return to neutral -> must settle back to exact rest rotationDeg without accumulating drift
  for (let i = 0; i < 60; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  assert.ok(
    Math.abs(getUpperTeeth().rotation.x - restUpperRotX) < 1e-3,
    `Upper teeth rotation must return to rest without drift (expected ${restUpperRotX}, got ${getUpperTeeth().rotation.x})`
  );
  assert.ok(
    Math.abs(getLowerTeeth().rotation.x - restLowerRotX) < 1e-3,
    `Lower teeth rotation must return to rest without drift (expected ${restLowerRotX}, got ${getLowerTeeth().rotation.x})`
  );

  ctrl.dispose();
});

test('deriveLandmarksFromCoreAnchors & ensureExpressionLandmarks include 4 mid-back mouth pins and relabeled mouth labels', () => {
  assert.equal(EXPRESSION_LANDMARK_IDS.length, 22);
  assert.ok(EXPRESSION_LANDMARK_IDS.includes('upperLipBackL'));
  assert.ok(EXPRESSION_LANDMARK_IDS.includes('upperLipBackR'));
  assert.ok(EXPRESSION_LANDMARK_IDS.includes('lowerLipBackL'));
  assert.ok(EXPRESSION_LANDMARK_IDS.includes('lowerLipBackR'));

  const byId = new Map(EXPRESSION_LANDMARK_META.map((m) => [m.id, m]));
  assert.equal(byId.get('mouthCornerL')?.shortLabel, 'Corner L');
  assert.equal(byId.get('upperLipBackL')?.shortLabel, 'Top Left');
  assert.equal(byId.get('upperLipSideL')?.shortLabel, 'Top Ctr L');
  assert.equal(byId.get('upperLipMid')?.shortLabel, 'Top Middle');
  assert.equal(byId.get('lowerLipBackL')?.shortLabel, 'Bot Left');
  assert.equal(byId.get('lowerLipSideL')?.shortLabel, 'Bot Ctr L');
  assert.equal(byId.get('lowerLipMid')?.shortLabel, 'Bot Center');

  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.landmarks = deriveLandmarksFromCoreAnchors(settings);

  assert.ok(settings.landmarks.upperLipBackL);
  assert.ok(settings.landmarks.upperLipBackR);
  assert.ok(settings.landmarks.lowerLipBackL);
  assert.ok(settings.landmarks.lowerLipBackR);
  // Mid-back upper L X should lie cleanly between corner X and Top Ctr L X
  assert.ok(
    settings.landmarks.upperLipBackL!.position[0] > settings.landmarks.upperLipSideL!.position[0] &&
      settings.landmarks.upperLipBackL!.position[0] < settings.landmarks.mouthCornerL!.position[0]
  );

  // Backward compatibility: legacy 18-landmark character without mid-back pins auto-fills them cleanly
  const legacy = createDefaultProceduralFaceRigSettings();
  legacy.landmarks = deriveLandmarksFromCoreAnchors(legacy);
  delete legacy.landmarks.upperLipBackL;
  delete legacy.landmarks.upperLipBackR;
  delete legacy.landmarks.lowerLipBackL;
  delete legacy.landmarks.lowerLipBackR;

  const repaired = ensureExpressionLandmarks(legacy);
  assert.ok(repaired.upperLipBackL, 'Missing upperLipBackL should auto-derive from Corner L & Top Ctr L');
  assert.ok(repaired.lowerLipBackR, 'Missing lowerLipBackR should auto-derive from Corner R & Bot Ctr R');
});

test('Live 3D facial pinOffsets deform mesh without SkinnedMesh re-bake, isolate upper/lower lips, and track posed jaw drag', () => {
  const { root, head, skinnedMesh, upperLipVertIndices, lowerJawVertIndices } =
    buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.autoBlink = false;
  settings.eyeL = { position: [0.055, 0.16, 0.13], radius: 0.028 };
  settings.eyeR = { position: [-0.055, 0.16, 0.13], radius: 0.028 };
  settings.upperJawPivot = { position: [0, 0.125, 0.06], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };
  settings.landmarks = deriveLandmarksFromCoreAnchors(settings);
  settings.landmarks.upperLipMid.position = [0, 0.108, 0.155];
  settings.landmarks.upperLipSideL!.position = [0.032, 0.108, 0.155];
  settings.landmarks.upperLipSideR!.position = [-0.032, 0.108, 0.155];
  settings.landmarks.upperLipBackL!.position = [0.052, 0.105, 0.15];
  settings.landmarks.upperLipBackR!.position = [-0.052, 0.105, 0.15];
  settings.landmarks.lowerLipMid.position = [0, 0.026, 0.145];
  settings.landmarks.lowerLipSideL!.position = [0.032, 0.026, 0.145];
  settings.landmarks.lowerLipSideR!.position = [-0.032, 0.026, 0.145];
  settings.landmarks.lowerLipBackL!.position = [0.05, 0.03, 0.142];
  settings.landmarks.lowerLipBackR!.position = [-0.05, 0.03, 0.142];

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  const bakedGeo = skinnedMesh.geometry;
  const posAttr = bakedGeo.attributes.position as THREE.BufferAttribute;
  const restUpperSideY = posAttr.getY(upperLipVertIndices[4]);
  const restLowerPts = lowerJawVertIndices.map((idx) => ({
    x: posAttr.getX(idx),
    y: posAttr.getY(idx),
    z: posAttr.getZ(idx),
  }));

  // 1. Apply upperLipBackL upward pinOffset on an active viseme -> upper lip moves, lower jaw stays isolated, zero geometry rebuild
  const visemeWithPin: SpeechVisemeFrame = {
    openAh: 0.4,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    teeth: 0.2,
    smile: 0,
    snarl: 0,
    energy: 0.5,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
    pinOffsets: {
      upperLipBackL: [0, 0.022, 0.008],
    },
  };
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, visemeWithPin, DEFAULT_FACE);
  }
  assert.equal(skinnedMesh.geometry, bakedGeo, 'Pin offsets must deform live mesh without re-baking geometry');
  assert.ok(
    posAttr.getY(upperLipVertIndices[4]) > restUpperSideY + 0.005,
    `upperLipBackL pinOffset should lift nearby upper lip vertex (rest=${restUpperSideY}, cur=${posAttr.getY(upperLipVertIndices[4])})`
  );
  lowerJawVertIndices.forEach((idx, j) => {
    assert.ok(
      Math.abs(posAttr.getX(idx) - restLowerPts[j].x) < 1e-5 &&
        Math.abs(posAttr.getY(idx) - restLowerPts[j].y) < 1e-5 &&
        Math.abs(posAttr.getZ(idx) - restLowerPts[j].z) < 1e-5,
      'Upper lip pin offset must NEVER drag lower jaw/lip vertices across the mouth seam'
    );
  });

  // 2. While jaw is posed open & Edit Pins is active, drag upperLipBackL handle and verify symmetry mirroring
  const openMouthViseme: SpeechVisemeFrame = {
    openAh: 0.85,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    teeth: 0.4,
    smile: 0,
    snarl: 0,
    energy: 0.6,
    headBob: 0,
    headTilt: 0,
    isSpeaking: true,
    mood: 'whimsical',
  };
  ctrl.setPinSculptConfig({ group: 'mouth', previewLayer: 'viseme' });
  ctrl.setGuidesVisible(true, 'upperLipBackL');
  for (let i = 0; i < 45; i++) {
    ctrl.update(1 / 60, openMouthViseme, DEFAULT_FACE);
  }
  head.updateMatrixWorld(true);
  const baseUpperBackL = ctrl.computePosedLandmarkBaseAnchor('upperLipBackL');
  const pinHandle = ctrl.getGizmoObject('upperLipBackL')!;
  pinHandle.position.set(baseUpperBackL[0] + 0.01, baseUpperBackL[1] + 0.015, baseUpperBackL[2] - 0.006);

  const draggedOffsets = ctrl.readPinOffsetsFromGizmoDrag('upperLipBackL', true, undefined);
  assert.ok(draggedOffsets?.upperLipBackL, 'Should capture offset for dragged upperLipBackL');
  assert.ok(draggedOffsets?.upperLipBackR, 'Symmetry should mirror upperLipBackL -> upperLipBackR');
  assert.ok(Math.abs(draggedOffsets!.upperLipBackL![0] - 0.01) < 1e-3);
  assert.ok(Math.abs(draggedOffsets!.upperLipBackL![1] - 0.015) < 1e-3);
  assert.ok(Math.abs(draggedOffsets!.upperLipBackL![2] + 0.006) < 1e-3);
  assert.ok(Math.abs(draggedOffsets!.upperLipBackR![0] + 0.01) < 1e-3, 'Right mirror X should invert delta X');
  assert.ok(Math.abs(draggedOffsets!.upperLipBackR![1] - 0.015) < 1e-3);

  // Returning to rest clears live pin deformation back to exact restPositions
  ctrl.setPinSculptConfig({ group: null, previewLayer: null });
  for (let i = 0; i < 65; i++) {
    ctrl.update(1 / 60, null, DEFAULT_FACE);
  }
  assert.ok(
    Math.abs(posAttr.getY(upperLipVertIndices[4]) - restUpperSideY) < 1e-4,
    'Vertex positions must return cleanly to rest when pinOffsets clear'
  );

  ctrl.dispose();
});

test('Expression pinOffsets interpolate in sampleKeys and persist with customization detection', () => {
  const basePreset = MOOD_PRESETS.find((m) => m.id === 'neutral')!;
  assert.equal(isMoodPresetCustomized(basePreset), false);

  const sculptedPreset = {
    ...basePreset,
    face: {
      ...basePreset.face,
      pinOffsets: {
        browMidL: [0, 0.012, 0.004] as [number, number, number],
      },
    },
  };
  assert.equal(isMoodPresetCustomized(sculptedPreset), true, 'Adding pinOffsets should mark expression customized');

  const k1 = {
    id: 'k1',
    t: 0,
    face: { ...DEFAULT_FACE, pinOffsets: { upperLipBackL: [0, 0, 0] as [number, number, number] } },
    head: { ...DEFAULT_HEAD },
  };
  const k2 = {
    id: 'k2',
    t: 1,
    face: { ...DEFAULT_FACE, pinOffsets: { upperLipBackL: [0.02, -0.01, 0.008] as [number, number, number] } },
    head: { ...DEFAULT_HEAD },
  };
  const mid = sampleKeys([k1, k2], 0.175);
  assert.ok(mid.face.pinOffsets?.upperLipBackL, 'sampleKeys should interpolate pinOffsets midway across transition window');
  assert.ok(Math.abs(mid.face.pinOffsets!.upperLipBackL![0] - 0.01) < 1e-4);
  assert.ok(Math.abs(mid.face.pinOffsets!.upperLipBackL![1] + 0.005) < 1e-4);
  const settled = sampleKeys([k1, k2], 0.5);
  assert.ok(Math.abs(settled.face.pinOffsets!.upperLipBackL![0] - 0.02) < 1e-4);

  const memStore = new Map<string, string>();
  (globalThis as { localStorage?: Storage }).localStorage = {
    getItem: (k: string) => memStore.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memStore.set(k, v);
    },
    removeItem: (k: string) => {
      memStore.delete(k);
    },
    clear: () => memStore.clear(),
    key: (idx: number) => Array.from(memStore.keys())[idx] ?? null,
    get length() {
      return memStore.size;
    },
  };
  try {
    saveMoodPresetsForCharacter([sculptedPreset], 'actor-pin-test', 'Nigel');
    const reloaded = loadSavedMoodPresets('actor-pin-test', 'Nigel');
    const hit = reloaded.find((m) => m.id === 'neutral');
    assert.deepEqual(hit?.face.pinOffsets?.browMidL, [0, 0.012, 0.004]);
  } finally {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  }
});

test('fitEyeAnchorsFromSocketPicks fits eyeball size, concave depth, outward gaze & symmetry from surface marker dots', () => {
  const { root, head, skinnedMesh } = buildSyntheticTripoCharacter();

  // Carve a concave eye socket ring around (+0.06, y=1.55+0.16=1.71, z=0.125..0.145)
  const origPos = skinnedMesh.geometry.attributes.position as THREE.BufferAttribute;
  const origIdx = skinnedMesh.geometry.attributes.skinIndex as THREE.BufferAttribute;
  const origWt = skinnedMesh.geometry.attributes.skinWeight as THREE.BufferAttribute;
  const baseCount = origPos.count;

  const extraVerts: Array<[number, number, number]> = [];
  // Socket center recessed slightly inward (z = 0.122)
  extraVerts.push([0.06, 1.71, 0.122]);
  // Orbital rim raised outward around radius 0.032 (z = 0.145)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    extraVerts.push([0.06 + Math.cos(a) * 0.032, 1.71 + Math.sin(a) * 0.028, 0.145]);
  }

  const nextPos = new Float32Array((baseCount + extraVerts.length) * 3);
  nextPos.set(origPos.array as Float32Array, 0);
  const nextIdx = new Uint16Array((baseCount + extraVerts.length) * 4);
  nextIdx.set(origIdx.array as Uint16Array, 0);
  const nextWt = new Float32Array((baseCount + extraVerts.length) * 4);
  nextWt.set(origWt.array as Float32Array, 0);
  for (let k = 0; k < extraVerts.length; k++) {
    const vi = baseCount + k;
    nextPos[vi * 3] = extraVerts[k][0];
    nextPos[vi * 3 + 1] = extraVerts[k][1];
    nextPos[vi * 3 + 2] = extraVerts[k][2];
    nextIdx[vi * 4] = 2; // Head bone
    nextWt[vi * 4] = 1;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(nextPos, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(nextIdx, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(nextWt, 4));
  geo.computeVertexNormals();
  skinnedMesh.geometry.dispose();
  skinnedMesh.geometry = geo;
  skinnedMesh.bind(skinnedMesh.skeleton);
  root.updateMatrixWorld(true);

  // 1. Single left-eye pick with symmetryX=true -> seats eyeL & mirrors eyeR
  const fittedSym = fitEyeAnchorsFromSocketPicks(root, root, undefined, {
    eyeLWorld: [0.06, 1.71, 0.122],
    symmetryX: true,
  });
  assert.equal(fittedSym.enabled, true);
  assert.ok(Math.abs(fittedSym.eyeL.position[0] - 0.06) < 0.005, 'Eye_L X should align to clicked socket center');
  assert.ok(Math.abs(fittedSym.eyeL.position[1] - (1.71 - 1.55)) < 0.005, 'Eye_L Y should convert into Head-anchor space');
  assert.ok(
    fittedSym.eyeL.position[2] >= 0.118 && fittedSym.eyeL.position[2] <= 0.148,
    `Eyeball Z should sit cleanly in socket (got ${fittedSym.eyeL.position[2]})`
  );
  assert.ok(
    fittedSym.eyeL.radius >= 0.015 && fittedSym.eyeL.radius <= 0.055,
    `Eyeball radius should fit orbital rim (got ${fittedSym.eyeL.radius})`
  );
  assert.ok(
    Math.abs(fittedSym.eyeL.position[0] + fittedSym.eyeR.position[0]) < 1e-4,
    'Symmetry mode should mirror Eye_R across X'
  );
  assert.ok(fittedSym.landmarks?.browMidL, 'Should preserve/update facial landmarks alongside eyes');

  // 2. Two picks given in opposite X order with symmetryX=false -> auto-assigns +X to Eye_L and -X to Eye_R
  const fittedAsym = fitEyeAnchorsFromSocketPicks(root, root, undefined, {
    eyeLWorld: [-0.058, 1.705, 0.132],
    eyeRWorld: [0.062, 1.712, 0.128],
    symmetryX: false,
  });
  assert.ok(fittedAsym.eyeL.position[0] > 0.05, 'Character-left Eye_L should always receive the +X pick');
  assert.ok(fittedAsym.eyeR.position[0] < -0.05, 'Character-right Eye_R should always receive the -X pick');
});

test('fitMouthAndTeethFromArchPicks places upper/lower teeth arches, seats tongue behind bottom teeth, and snaps lip pins', () => {
  const { root } = buildSyntheticTripoCharacter();

  // User draws top & bottom arch strokes on mouth (world Y around Head=1.55 + 0.10 / +0.025)
  const upperArchWorld: [number, number, number][] = [
    [-0.048, 1.652, 0.135],
    [-0.024, 1.660, 0.150],
    [0.0, 1.662, 0.156],
    [0.024, 1.660, 0.150],
    [0.048, 1.652, 0.135],
  ];
  const lowerArchWorld: [number, number, number][] = [
    [-0.044, 1.582, 0.130],
    [-0.022, 1.576, 0.143],
    [0.0, 1.574, 0.148],
    [0.022, 1.576, 0.143],
    [0.044, 1.582, 0.130],
  ];

  const fitted = fitMouthAndTeethFromArchPicks(root, root, undefined, {
    upperArchWorld,
    lowerArchWorld,
  });

  assert.equal(fitted.enabled, true);
  assert.ok(fitted.upperTeeth && fitted.lowerTeeth && fitted.tongue, 'Should populate upperTeeth, lowerTeeth, and tongue');
  assert.ok(
    fitted.upperTeeth!.position[1] > fitted.lowerTeeth!.position[1],
    'Upper teeth should sit above lower teeth'
  );
  assert.ok(
    fitted.tongue!.position[2] < fitted.lowerTeeth!.position[2],
    `Tongue should be seated behind bottom teeth (tongue z=${fitted.tongue!.position[2]}, lower z=${fitted.lowerTeeth!.position[2]})`
  );
  assert.ok(
    fitted.tongue!.scale[0] <= fitted.lowerTeeth!.scale[0] + 1e-4,
    'Tongue width should fit inside lower teeth arch'
  );
  assert.ok(
    fitted.upperJawPivot.position[1] > fitted.lowerJawPivot.position[1],
    'Upper jaw pivot should sit above lower jaw pivot'
  );
  assert.ok(fitted.landmarks, 'Should snap lip curve landmarks to drawn arches');
  assert.ok(
    fitted.landmarks!.mouthCornerL.position[0] > 0.03 &&
      fitted.landmarks!.mouthCornerR.position[0] < -0.03,
    'Mouth corners should span drawn arch width'
  );
  assert.ok(
    fitted.landmarks!.upperLipMid.position[1] > fitted.landmarks!.lowerLipMid.position[1],
    'Upper lip midline should sit above lower lip midline'
  );
});

test('fitEyeAnchorsFromSocketPicks handles open cutout eye sockets when ray hits mane/back wall or misses', () => {
  const { root, skinnedMesh } = buildSyntheticTripoCharacter();

  // Build synthetic open-cutout horse-style head mesh:
  // - Front face skin around TWO hollow eye cutout holes at (+0.075, 1.71, +0.16) and (-0.075, 1.71, +0.16), holeR = 0.046
  // - ZERO front vertices inside the hollow holes
  // - Mane / inner back-of-head vertices sitting far behind at Z = -0.09 (directly behind the holes!)
  const extraVerts: [number, number, number][] = [];
  const extraNormals: [number, number, number][] = [];

  for (const side of [1, -1]) {
    const cx = side * 0.075;
    const cy = 1.71;
    const cz = 0.16;
    // Dense front orbital rim rings around empty cutout hole (r = 0.046 .. 0.10)
    for (const r of [0.046, 0.062, 0.085]) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        extraVerts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz]);
        extraNormals.push([side * 0.14, Math.sin(a) * 0.08, 0.98]);
      }
    }
    // Inner rear skull / mane wall behind the hollow hole at Z = -0.09
    for (let x = cx - 0.04; x <= cx + 0.04; x += 0.02) {
      for (let y = cy - 0.04; y <= cy + 0.04; y += 0.02) {
        extraVerts.push([x, y, -0.09]);
        extraNormals.push([0, 0, -1]);
      }
    }
  }
  // Snout tip for bounding width/depth realism
  extraVerts.push([0, 1.62, 0.28], [-0.14, 1.72, 0.04], [0.14, 1.72, 0.04]);
  extraNormals.push([0, 0, 1], [-1, 0, 0], [1, 0, 0]);

  const vertCount = extraVerts.length;
  const posArr = new Float32Array(vertCount * 3);
  const normArr = new Float32Array(vertCount * 3);
  const idxArr = new Uint16Array(vertCount * 4);
  const wtArr = new Float32Array(vertCount * 4);
  for (let i = 0; i < vertCount; i++) {
    posArr[i * 3] = extraVerts[i][0];
    posArr[i * 3 + 1] = extraVerts[i][1];
    posArr[i * 3 + 2] = extraVerts[i][2];
    normArr[i * 3] = extraNormals[i][0];
    normArr[i * 3 + 1] = extraNormals[i][1];
    normArr[i * 3 + 2] = extraNormals[i][2];
    idxArr[i * 4] = 2; // Head bone
    wtArr[i * 4] = 1;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  geo.setAttribute('skinIndex', new THREE.BufferAttribute(idxArr, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(wtArr, 4));
  skinnedMesh.geometry.dispose();
  skinnedMesh.geometry = geo;
  skinnedMesh.bind(skinnedMesh.skeleton);
  root.updateMatrixWorld(true);

  // Case 1: Center ray went through open socket holes and hit the mane/back skull at Z = -0.09
  const fittedWithBackHit = fitEyeAnchorsFromSocketPicks(root, root, undefined, {
    eyeLWorld: [0.075, 1.71, -0.09],
    eyeLRay: { origin: [0.075, 1.71, 1.2], dir: [0, 0, -1] },
    eyeRWorld: [-0.075, 1.71, -0.09],
    eyeRRay: { origin: [-0.075, 1.71, 1.2], dir: [0, 0, -1] },
    symmetryX: true,
  });

  assert.ok(
    fittedWithBackHit.eyeL.position[2] > 0.11,
    `Eyeball Z should project forward onto front orbital rim, not stay on back skull (got ${fittedWithBackHit.eyeL.position[2]})`
  );
  assert.ok(
    fittedWithBackHit.eyeL.radius >= 0.044,
    `Eyeball radius should fill the 0.046 open socket cutout (got ${fittedWithBackHit.eyeL.radius})`
  );
  assert.ok(
    Math.abs(fittedWithBackHit.eyeL.position[0] - 0.075) < 0.008 &&
      Math.abs(fittedWithBackHit.eyeL.position[1] - (1.71 - 1.55)) < 0.008,
    'Eyeball center should align with the clicked socket ray X/Y'
  );

  // Case 2: Center ray completely missed geometry (null hit points, rays only)
  const fittedMissOnly = fitEyeAnchorsFromSocketPicks(root, root, undefined, {
    eyeLWorld: null,
    eyeLRay: { origin: [0.075, 1.71, 1.2], dir: [0, 0, -1] },
    eyeRWorld: null,
    eyeRRay: { origin: [-0.075, 1.71, 1.2], dir: [0, 0, -1] },
    symmetryX: true,
  });

  assert.ok(
    fittedMissOnly.eyeL.position[2] > 0.11 && fittedMissOnly.eyeL.radius >= 0.044,
    `Ray-only open socket pick should still seat full eyeball cleanly in front cutout (z=${fittedMissOnly.eyeL.position[2]}, r=${fittedMissOnly.eyeL.radius})`
  );
});

test('Multi-pin group drag, X Mirror symmetry, nearest-neighbour mesh snap & darker lip guide curves', () => {
  const { root } = buildSyntheticTripoCharacter();
  const settings = createDefaultProceduralFaceRigSettings();
  settings.enabled = true;
  settings.symmetryX = true;
  settings.snapToMesh = true;
  settings.eyeL = { position: [0.055, 0.15, 0.12], radius: 0.026 };
  settings.eyeR = { position: [-0.055, 0.15, 0.12], radius: 0.026 };
  settings.upperJawPivot = { position: [0, 0.11, 0.05], radius: 0.14 };
  settings.lowerJawPivot = { position: [0, 0.04, 0.03], radius: 0.16 };
  settings.mouthCavity = { position: [0, 0.065, 0.095], scale: [0.06, 0.04, 0.065] };

  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings(settings);

  // 1. Multi-select eyes + all 6 brow pins and drag the group upward by +0.04m in Y
  const groupIds = [
    'eyeL',
    'eyeR',
    'browInnerL',
    'browMidL',
    'browOuterL',
    'browInnerR',
    'browMidR',
    'browOuterR',
  ] as const;
  ctrl.setGuidesVisible(true, 'eyeL', groupIds);
  const pivot = ctrl.getMultiSelectGizmoObject(groupIds, true)!;
  assert.ok(pivot, 'Multi-select pivot should exist for selected pins');
  const pivotStart = pivot.position.clone();
  const baseCfg = ctrl.getSettings()!;
  const origEyeLY = baseCfg.eyeL.position[1];
  const origBrowMidLY = baseCfg.landmarks!.browMidL.position[1];

  pivot.position.y += 0.04;
  const movedGroup = ctrl.readSettingsFromMultiGizmoDrag(
    groupIds,
    baseCfg,
    pivotStart,
    true,
    false
  )!;
  assert.ok(
    Math.abs(movedGroup.eyeL.position[1] - (origEyeLY + 0.04)) < 0.002,
    'Eye_L should shift up by +0.04m'
  );
  assert.ok(
    Math.abs(movedGroup.eyeR.position[1] - (origEyeLY + 0.04)) < 0.002,
    'Eye_R should shift up symmetrically by +0.04m'
  );
  assert.ok(
    Math.abs(movedGroup.landmarks!.browMidL.position[1] - (origBrowMidLY + 0.04)) < 0.002,
    'Left brow pin should move up with the eyes group'
  );
  assert.ok(
    Math.abs(movedGroup.landmarks!.browMidR.position[0] + movedGroup.landmarks!.browMidL.position[0]) < 0.001,
    'X Mirror should keep brow L/R symmetric across X=0'
  );

  // 2. Single-side right cheek pin drag with X Mirror ON mirrors left cheek pin symmetrically
  const cheekRGizmo = ctrl.getGizmoObject('cheekR')!;
  cheekRGizmo.position.set(-0.11, 0.09, 0.14);
  const mirroredCheek = ctrl.readSettingsFromGizmoDrag('cheekR', true, false)!;
  assert.deepEqual(mirroredCheek.landmarks!.cheekR.position, [-0.11, 0.09, 0.14]);
  assert.deepEqual(mirroredCheek.landmarks!.cheekL.position, [0.11, 0.09, 0.14]);

  // 3. Nearest-neighbour head mesh snap pulls a floating expression pin back onto the head mesh surface
  cheekRGizmo.position.set(-0.08, 0.12, 0.23); // floating in air in front of head sphere (radius ~0.16)
  const snappedCheek = ctrl.readSettingsFromGizmoDrag('cheekR', true, true)!;
  assert.ok(
    snappedCheek.landmarks!.cheekR.position[2] < 0.18,
    `Mesh Snap should pull floating cheek pin onto head surface (got z=${snappedCheek.landmarks!.cheekR.position[2]})`
  );
  assert.ok(
    Math.abs(snappedCheek.landmarks!.cheekL.position[0] + snappedCheek.landmarks!.cheekR.position[0]) < 0.001,
    'Snapped cheek pin should still mirror across X=0 when X Mirror is enabled'
  );

  // Core anchors (like eyeL) must NOT be forced onto the outer skin surface when snapToMesh is true
  const eyeLGizmo = ctrl.getGizmoObject('eyeL')!;
  eyeLGizmo.position.set(0.055, 0.15, 0.21);
  const eyeDrag = ctrl.readSettingsFromGizmoDrag('eyeL', true, true)!;
  assert.equal(eyeDrag.eyeL.position[2], 0.21, 'Core eye anchor should keep its dragged Z depth');

  // 4. Mouth/lip guide curves should be visibly dark high-contrast lines + companion ribbons
  const gizmosGroup = eyeLGizmo.parent!;
  assert.ok(gizmosGroup, 'Face gizmos group should exist');
  const darkLines: THREE.Line[] = [];
  gizmosGroup.traverse((obj) => {
    const line = obj as THREE.Line;
    if (line.isLine) {
      const mat = line.material as THREE.LineBasicMaterial;
      const lum = 0.2126 * mat.color.r + 0.7152 * mat.color.g + 0.0722 * mat.color.b;
      if (lum < 0.12 && mat.opacity >= 0.95) darkLines.push(line);
    }
  });
  assert.equal(darkLines.length, 2, 'Upper and lower mouth guide curves should both use dark high-contrast color');

  // 5. Deselecting all pins (null / []) clears selection cleanly and keeps pins pickable even if Selected Only is on
  ctrl.applySettings({ ...ctrl.getSettings()!, isolateSelectedGuide: true });
  ctrl.setGuidesVisible(true, null, []);
  const pickablesAfterDeselect = ctrl.getPickableGizmoMeshes();
  assert.ok(
    pickablesAfterDeselect.length > 10,
    `Deselecting all pins should keep pins visible & pickable even with isolateSelectedGuide on (got ${pickablesAfterDeselect.length})`
  );
  assert.equal(
    ctrl.getMultiSelectGizmoObject([], true),
    null,
    'Empty selection should return null for multi-select gizmo'
  );

  ctrl.dispose();
});

test('ProceduralFaceRigController builds curved/pointed/forked tongues with vertical tip thickness, horizontal width, and dull-to-sharp fangs', () => {
  const { root } = buildSyntheticTripoCharacter();
  const ctrl = new ProceduralFaceRigController(root, root);
  const baseCfg = {
    ...createDefaultProceduralFaceRigSettings(),
    enabled: true,
    showEyes: false,
    showMouthInternals: true,
  };

  const findTongueMesh = (): THREE.Mesh => {
    let found: THREE.Mesh | null = null;
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.name === 'Procedural_Tongue') {
        found = obj as THREE.Mesh;
      }
    });
    assert.ok(found, 'Procedural_Tongue mesh should exist');
    return found!;
  };

  const measureTongue = (mesh: THREE.Mesh) => {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z), 'Tongue vertices must be finite');
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const zSpan = maxZ - minZ;
    // Measure front tip zone (78%..92% along Z)
    let tipMaxAbsX = 0;
    let tipMinAbsX = Infinity;
    let tipMinY = Infinity;
    let tipMaxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const zNorm = (pos.getZ(i) - minZ) / Math.max(1e-6, zSpan);
      if (zNorm >= 0.78 && zNorm <= 0.92) {
        const ax = Math.abs(pos.getX(i));
        const y = pos.getY(i);
        if (ax > tipMaxAbsX) tipMaxAbsX = ax;
        if (ax < tipMinAbsX) tipMinAbsX = ax;
        if (y < tipMinY) tipMinY = y;
        if (y > tipMaxY) tipMaxY = y;
      }
    }
    return {
      widthX: maxX - minX,
      heightY: maxY - minY,
      tipWidthX: tipMaxAbsX * 2,
      tipCenterGap: tipMinAbsX * 2,
      tipHeightY: tipMaxY - tipMinY,
    };
  };

  // 1. Default tongue style is 'curved' and is much fuller/broader near the tip than 'pointed'
  assert.equal(baseCfg.tongueStyle, 'curved');
  ctrl.applySettings(baseCfg);
  const curvedM = measureTongue(findTongueMesh());

  ctrl.applySettings({ ...baseCfg, tongueStyle: 'pointed' });
  const pointedM = measureTongue(findTongueMesh());
  assert.ok(
    curvedM.tipWidthX > pointedM.tipWidthX * 1.6,
    `Curved default tongue tip should be substantially wider/rounder than pointed (curved=${curvedM.tipWidthX}, pointed=${pointedM.tipWidthX})`
  );

  // 2. Forked tongue opens a clean center V-cleft between twin prongs at the front tip
  ctrl.applySettings({ ...baseCfg, tongueStyle: 'forked' });
  const forkedMesh = findTongueMesh();
  const forkedM = measureTongue(forkedMesh);
  assert.ok(
    forkedM.tipCenterGap > 0.002,
    `Forked tongue should have an open center cleft between prongs (gap=${forkedM.tipCenterGap})`
  );
  // Speech animation on forked tongue runs cleanly with finite vertices
  ctrl.update(
    1 / 60,
    {
      openAh: 0.7,
      wideEe: 0.2,
      roundOo: 0,
      close: 0,
      teeth: 0.5,
      smile: 0.2,
      snarl: 0,
      energy: 0.8,
      isSpeaking: true,
      tongueTip: 0.7,
      tongueOut: 0.3,
      tongueLift: 0.2,
      headBob: 0,
      headTilt: 0,
      mood: 'whimsical',
    },
    null
  );
  measureTongue(forkedMesh);

  // 3. Vertical tip thickness changes tip Y span without changing horizontal X width
  ctrl.applySettings({ ...baseCfg, tongueStyle: 'curved', tongueTipThickness: 0.4, tongueWidth: 1.0 });
  const thinTipM = measureTongue(findTongueMesh());
  ctrl.applySettings({ ...baseCfg, tongueStyle: 'curved', tongueTipThickness: 2.0, tongueWidth: 1.0 });
  const fatTipM = measureTongue(findTongueMesh());
  assert.ok(
    fatTipM.tipHeightY > thinTipM.tipHeightY * 2.5,
    `Increasing tongueTipThickness should make the end vertically fatter (thin=${thinTipM.tipHeightY}, fat=${fatTipM.tipHeightY})`
  );
  assert.ok(
    Math.abs(fatTipM.widthX - thinTipM.widthX) < 1e-5,
    'tongueTipThickness must not change horizontal tongue width'
  );

  // 4. Horizontal tongue width changes X span without changing vertical tip height
  ctrl.applySettings({ ...baseCfg, tongueStyle: 'curved', tongueTipThickness: 1.0, tongueWidth: 0.55 });
  const narrowM = measureTongue(findTongueMesh());
  ctrl.applySettings({ ...baseCfg, tongueStyle: 'curved', tongueTipThickness: 1.0, tongueWidth: 1.65 });
  const wideM = measureTongue(findTongueMesh());
  assert.ok(
    wideM.widthX > narrowM.widthX * 2.5,
    `Increasing tongueWidth should widen the tongue horizontally (narrow=${narrowM.widthX}, wide=${wideM.widthX})`
  );
  assert.ok(
    Math.abs(wideM.tipHeightY - narrowM.tipHeightY) < 1e-5,
    'tongueWidth must not change vertical tongue thickness'
  );

  // 5. Dedicated 'fangs' teeth style + dullness/sharpness morph + fang length
  const measureUpperFang = (): { height: number; tipRadius85: number; count: number } => {
    const fangs: THREE.Mesh[] = [];
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.userData._isProceduralFang && obj.name.startsWith('UpperFang')) {
        fangs.push(obj as THREE.Mesh);
      }
    });
    assert.ok(fangs.length >= 2, 'Should spawn left and right upper fangs');
    const pos = fangs[0].geometry.attributes.position as THREE.BufferAttribute;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const h = maxY - minY;
    // Upper fang points toward minY (tip is at minY, root at maxY). Measure radius near 85% toward tip.
    let tipRadius85 = 0;
    for (let i = 0; i < pos.count; i++) {
      const fracFromRoot = (maxY - pos.getY(i)) / Math.max(1e-6, h);
      if (fracFromRoot >= 0.8 && fracFromRoot <= 0.92) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        if (r > tipRadius85) tipRadius85 = r;
      }
    }
    return { height: h, tipRadius85, count: fangs.length };
  };

  ctrl.applySettings({ ...baseCfg, upperTeethStyle: 'fangs', fangSharpness: 0.0, fangSize: 1.0 });
  const dullFang = measureUpperFang();
  ctrl.applySettings({ ...baseCfg, upperTeethStyle: 'fangs', fangSharpness: 1.0, fangSize: 1.0 });
  const sharpFang = measureUpperFang();
  assert.ok(
    dullFang.tipRadius85 > sharpFang.tipRadius85 * 1.8,
    `Dull fang (sharpness=0) should be measurably blunter/wider near tip than sharp fang (dull=${dullFang.tipRadius85}, sharp=${sharpFang.tipRadius85})`
  );

  ctrl.applySettings({ ...baseCfg, upperTeethStyle: 'fangs', fangSharpness: 0.7, fangSize: 1.8 });
  const longFang = measureUpperFang();
  assert.ok(
    longFang.height > sharpFang.height * 1.5,
    `Increasing fangSize should lengthen fangs (base=${sharpFang.height}, long=${longFang.height})`
  );

  // 6. Save as Default Rest / Closed Mouth pose snapshot round-trip + idle rest closure
  const tunedCfg = {
    ...baseCfg,
    restMouthClose: 0.92,
    jawCloseMaxDeg: 31,
    jawCloseLift: 0.85,
    mouthCloseFront: 1.35,
    mouthCloseSides: 1.75,
    mouthCloseTuck: 0.65,
    mouthCloseReach: 1.7,
    mouthCloseBalance: 0.35,
    upperTeethCloseSlide: 0.55,
    upperTeethCloseDepth: 0.4,
  };
  const snapshot = captureClosedMouthPose(tunedCfg);
  const savedCfg = cloneProceduralFaceRigSettings({
    ...tunedCfg,
    savedClosedMouthPose: snapshot,
  })!;
  assert.deepEqual(savedCfg.savedClosedMouthPose, snapshot);

  const restored = applySavedClosedMouthPose(createDefaultProceduralFaceRigSettings(), savedCfg.savedClosedMouthPose!, true);
  assert.equal(restored.restMouthClose, 0.92);
  assert.equal(restored.jawCloseMaxDeg, 31);
  assert.equal(restored.jawCloseLift, 0.85);
  assert.equal(restored.mouthCloseFront, 1.35);
  assert.equal(restored.mouthCloseSides, 1.75);
  assert.equal(restored.mouthCloseTuck, 0.65);
  assert.equal(restored.mouthCloseReach, 1.7);
  assert.equal(restored.mouthCloseBalance, 0.35);
  assert.equal(restored.upperTeethCloseSlide, 0.55);
  assert.equal(restored.upperTeethCloseDepth, 0.4);

  // Applying saved default rest keeps mouth closed in idle without active testPose
  ctrl.applySettings({ ...restored, enabled: true });
  for (let i = 0; i < 20; i++) ctrl.update(1 / 30, null, null);
  const lowerJaw = root.getObjectByName('Lower_Jaw') as THREE.Bone;
  assert.ok(lowerJaw && lowerJaw.rotation.x < -0.25, `Saved Default Rest should hold Lower_Jaw closed at idle (rotX=${lowerJaw?.rotation.x})`);

  // 7. Eye Socket Fill Move / Scale / Rotate + automatic X-Mirror onto right eye
  ctrl.applySettings({
    ...baseCfg,
    showEyes: true,
    showEyeSocketFill: true,
    eyeSocketSize: 1.0,
    eyeSocketFillL: {
      offset: [0.15, -0.08, -0.35],
      scale: [0.85, 1.15, 0.25],
      rotationDeg: [10, 22, -12],
    },
  });
  const sfL = root.getObjectByName('Eye_L_SocketFill') as THREE.Mesh;
  const sfR = root.getObjectByName('Eye_R_SocketFill') as THREE.Mesh;
  assert.ok(sfL && sfR, 'Both Eye_L_SocketFill and Eye_R_SocketFill should exist');
  assert.ok(Math.abs(sfL.position.x - 0.15) < 1e-4 && Math.abs(sfL.position.z - -0.35) < 1e-4);
  assert.ok(Math.abs(sfR.position.x - -0.15) < 1e-4 && Math.abs(sfR.position.z - -0.35) < 1e-4, 'Right socket fill should mirror X offset');
  assert.ok(Math.abs(sfL.scale.x - 0.85) < 1e-4 && Math.abs(sfL.scale.y - 1.15) < 1e-4 && Math.abs(sfL.scale.z - 0.25) < 1e-4);
  assert.ok(Math.abs(sfL.rotation.y + sfR.rotation.y) < 1e-4 && Math.abs(sfL.rotation.y) > 0.3, 'Right socket fill should mirror Yaw rotation');

  ctrl.dispose();
});

test('Eye Socket Fill uses convex skull curvature and Auto-Tuck Behind Skin handles steep deep nose walls while sealing wide open holes', () => {
  const { root, head } = buildSyntheticTripoCharacter();
  const eyePos: [number, number, number] = [0.055, 0.16, 0.16];
  const eyeR = 0.028;

  // 1. Add a front cheek/nose skin wall on +X at z = -0.14 * eyeR AND a deeper steep nose-bridge
  // wall at z = -0.85 * eyeR (deeper than the old -0.52 cutoff!) while leaving -X completely open.
  const skinPatchGeo = new THREE.PlaneGeometry(eyeR * 0.8, eyeR * 3.0);
  const skinPatch = new THREE.Mesh(skinPatchGeo, new THREE.MeshBasicMaterial());
  skinPatch.name = 'NoseBridgeSkinWall';
  skinPatch.position.set(eyePos[0] + eyeR * 0.85, eyePos[1], eyePos[2] - eyeR * 0.14);
  head.add(skinPatch);

  const deepWallGeo = new THREE.PlaneGeometry(eyeR * 0.7, eyeR * 3.0);
  const deepWall = new THREE.Mesh(deepWallGeo, new THREE.MeshBasicMaterial());
  deepWall.name = 'SteepNoseSlopeWall';
  deepWall.position.set(eyePos[0] + eyeR * 1.60, eyePos[1], eyePos[2] - eyeR * 0.85);
  head.add(deepWall);
  root.updateMatrixWorld(true);

  const ctrl = new ProceduralFaceRigController(root, root);
  const cfg = {
    ...createDefaultProceduralFaceRigSettings(),
    enabled: true,
    showEyes: true,
    showEyeSocketFill: true,
    eyeSocketSize: 1.4,
    eyeSocketClampToSkin: true,
    eyeL: { position: eyePos, radius: eyeR },
    eyeR: { position: [-eyePos[0], eyePos[1], eyePos[2]] as [number, number, number], radius: eyeR },
  };
  ctrl.applySettings(cfg);

  const measureInEyeSpace = (mesh: THREE.Mesh) => {
    mesh.updateMatrix();
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    const p = new THREE.Vector3();
    let centerZ = 0;
    let outerRimZ = 0;
    let outerRimMaxR = 0;
    let maxZRightNear = -Infinity;
    let maxZRightDeep = -Infinity;
    let maxZLeftHole = -Infinity;
    let maxLeftReach = 0;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix);
      const r = Math.hypot(p.x, p.y);
      if (i === 0) centerZ = p.z;
      if (r > outerRimMaxR) {
        outerRimMaxR = r;
        outerRimZ = p.z;
      }
      if (p.x > 0.5 && p.x < 1.35 && Math.abs(p.y) < 0.7) {
        if (p.z > maxZRightNear) maxZRightNear = p.z;
      }
      if (p.x >= 1.35 && Math.abs(p.y) < 0.7) {
        if (p.z > maxZRightDeep) maxZRightDeep = p.z;
      }
      if (p.x < -0.5 && Math.abs(p.y) < 0.7) {
        if (p.z > maxZLeftHole) maxZLeftHole = p.z;
        if (-p.x > maxLeftReach) maxLeftReach = -p.x;
      }
    }
    return { centerZ, outerRimZ, maxZRightNear, maxZRightDeep, maxZLeftHole, maxLeftReach };
  };

  const clampedMesh = root.getObjectByName('Eye_L_SocketFill') as THREE.Mesh;
  assert.ok(clampedMesh, 'Eye_L_SocketFill should exist');
  const clamped = measureInEyeSpace(clampedMesh);

  // Near skin wall sits at z = -0.14 -> Auto-Tuck must push +X vertices well behind z = -0.14
  assert.ok(
    clamped.maxZRightNear < -0.25,
    `Auto-Tuck must clamp skin-covered right rim behind nose wall at z=-0.14 (got maxZ=${clamped.maxZRightNear})`
  );
  // Deep steep nose-slope wall sits at z = -0.85 -> Auto-Tuck must STILL catch and tuck behind z=-0.85!
  assert.ok(
    clamped.maxZRightDeep < -0.95,
    `Auto-Tuck must clamp steep deep nose slope behind z=-0.85 with no crinkle/bounce-back (got maxZ=${clamped.maxZRightDeep})`
  );
  // Open hole side (-X) has NO skin wall, so dome stays right behind eyeball equator and reaches wide (>1.5) to seal corner leaks
  assert.ok(
    clamped.maxZLeftHole > -0.10,
    `Open socket hole on left side should remain forward near eyeball equator (got maxZ=${clamped.maxZLeftHole})`
  );
  assert.ok(
    clamped.maxLeftReach > 1.55,
    `Open socket hole backing should reach wide (>1.55) to seal wide corner gaps (got ${clamped.maxLeftReach})`
  );

  // Turning Auto-Tuck OFF restores the unclamped CONVEX dome (outer rim curves BACKWARD behind center!)
  ctrl.applySettings({ ...cfg, eyeSocketClampToSkin: false });
  const unclampedMesh = root.getObjectByName('Eye_L_SocketFill') as THREE.Mesh;
  const unclamped = measureInEyeSpace(unclampedMesh);
  assert.ok(
    unclamped.outerRimZ < unclamped.centerZ - 0.15,
    `Unclamped socket fill must be CONVEX (outer rim behind center: centerZ=${unclamped.centerZ}, rimZ=${unclamped.outerRimZ})`
  );
  assert.ok(
    unclamped.maxZRightNear > -0.12,
    `With Auto-Tuck OFF, inner plateau remains unclamped (got maxZ=${unclamped.maxZRightNear})`
  );

  // Hiding eyeballs via showEyeballs=false hides Eye_L_Sphere / Eye_R_Sphere while keeping sockets visible
  ctrl.applySettings({ ...cfg, showEyeballs: false });
  assert.equal((root.getObjectByName('Eye_L_Sphere') as THREE.Mesh).visible, false);
  assert.equal((root.getObjectByName('Eye_R_Sphere') as THREE.Mesh).visible, false);
  assert.equal((root.getObjectByName('Eye_L_SocketFill') as THREE.Mesh).visible, true);
  assert.equal((root.getObjectByName('Eye_R_SocketFill') as THREE.Mesh).visible, true);

  ctrl.dispose();
  skinPatchGeo.dispose();
  deepWallGeo.dispose();
});

test('Viseme controls drive upper/lower teeth width & overall size and tongue root/tip width & overall size', () => {
  const { root } = buildSyntheticTripoCharacter();
  const ctrl = new ProceduralFaceRigController(root, root);
  ctrl.applySettings({
    ...createDefaultProceduralFaceRigSettings(),
    enabled: true,
    showMouthInternals: true,
    autoBlink: false,
  });

  const stepViseme = (patch: Partial<ReturnType<typeof createNeutralSpeechVisemeFrameForRig>>) => {
    const frame = { ...createNeutralSpeechVisemeFrameForRig(), ...patch };
    for (let i = 0; i < 18; i++) ctrl.update(1 / 30, frame, null);
  };

  const upperTeeth = root.getObjectByName('Procedural_Upper_Teeth') as THREE.Group;
  const lowerTeeth = root.getObjectByName('Procedural_Lower_Teeth') as THREE.Group;
  const tongue = root.getObjectByName('Procedural_Tongue') as THREE.Mesh;
  assert.ok(upperTeeth && lowerTeeth && tongue, 'Mouth internals must exist');

  // Neutral baseline
  stepViseme({});
  const baseUpperScale = upperTeeth.scale.clone();
  const baseLowerScale = lowerTeeth.scale.clone();
  const baseTongueScale = tongue.scale.clone();

  const measureRootAndTipHalfWidth = (mesh: THREE.Mesh) => {
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const spanZ = Math.max(1e-6, maxZ - minZ);
    let rootMaxX = 0;
    let tipMaxX = 0;
    for (let i = 0; i < pos.count; i++) {
      const u = (pos.getZ(i) - minZ) / spanZ;
      const ax = Math.abs(pos.getX(i));
      if (u <= 0.16 && ax > rootMaxX) rootMaxX = ax;
      if (u >= 0.80 && ax > tipMaxX) tipMaxX = ax;
    }
    return { rootMaxX, tipMaxX };
  };
  const baseTongueDims = measureRootAndTipHalfWidth(tongue);

  // 1. Upper teeth width only changes X, while overall size changes X/Y/Z
  stepViseme({ upperTeethWidth: 0.8 });
  assert.ok(upperTeeth.scale.x > baseUpperScale.x * 1.4, 'upperTeethWidth should widen upper teeth X');
  assert.ok(Math.abs(upperTeeth.scale.y - baseUpperScale.y) < 1e-3, 'upperTeethWidth must not alter Y');
  assert.ok(Math.abs(upperTeeth.scale.z - baseUpperScale.z) < 1e-3, 'upperTeethWidth must not alter Z');

  stepViseme({ upperTeethSize: 0.7 });
  assert.ok(
    upperTeeth.scale.x > baseUpperScale.x * 1.35 &&
      upperTeeth.scale.y > baseUpperScale.y * 1.35 &&
      upperTeeth.scale.z > baseUpperScale.z * 1.35,
    'upperTeethSize should uniformly scale upper teeth X/Y/Z'
  );

  // 2. Lower teeth width & overall size
  stepViseme({ lowerTeethWidth: -0.6 });
  assert.ok(lowerTeeth.scale.x < baseLowerScale.x * 0.7, 'Negative lowerTeethWidth should narrow lower teeth X');
  assert.ok(Math.abs(lowerTeeth.scale.y - baseLowerScale.y) < 1e-3, 'lowerTeethWidth must not alter Y');

  stepViseme({ lowerTeethSize: -0.6 });
  assert.ok(
    lowerTeeth.scale.x < baseLowerScale.x * 0.7 &&
      lowerTeeth.scale.y < baseLowerScale.y * 0.7 &&
      lowerTeeth.scale.z < baseLowerScale.z * 0.7,
    'Negative lowerTeethSize should shrink lower teeth X/Y/Z'
  );

  // 3. Tongue root width vs tip width vs overall size
  stepViseme({ tongueRootWidth: 0.9, tongueTipWidth: 0 });
  const wideRootDims = measureRootAndTipHalfWidth(tongue);
  assert.ok(
    wideRootDims.rootMaxX > baseTongueDims.rootMaxX * 1.45,
    `tongueRootWidth should widen tongue root (base=${baseTongueDims.rootMaxX}, wide=${wideRootDims.rootMaxX})`
  );
  assert.ok(
    Math.abs(wideRootDims.tipMaxX - baseTongueDims.tipMaxX) < baseTongueDims.tipMaxX * 0.08,
    'tongueRootWidth should leave the tip nearly unchanged'
  );

  stepViseme({ tongueRootWidth: 0, tongueTipWidth: 0.9 });
  const wideTipDims = measureRootAndTipHalfWidth(tongue);
  assert.ok(
    wideTipDims.tipMaxX > baseTongueDims.tipMaxX * 1.5,
    `tongueTipWidth should widen tongue tip (base=${baseTongueDims.tipMaxX}, wide=${wideTipDims.tipMaxX})`
  );
  assert.ok(
    Math.abs(wideTipDims.rootMaxX - baseTongueDims.rootMaxX) < baseTongueDims.rootMaxX * 0.08,
    'tongueTipWidth should leave the root nearly unchanged'
  );

  stepViseme({ tongueSize: 0.75 });
  assert.ok(
    tongue.scale.x > baseTongueScale.x * 1.35 &&
      tongue.scale.y > baseTongueScale.y * 1.35 &&
      tongue.scale.z > baseTongueScale.z * 1.35,
    'tongueSize should uniformly scale tongue X/Y/Z'
  );

  ctrl.dispose();
});

function createNeutralSpeechVisemeFrameForRig() {
  return {
    mouthIntensity: 1,
    openAh: 0,
    roundOo: 0,
    wideEe: 0,
    close: 0,
    smile: 0,
    snarl: 0,
    upperMouthCurve: 0,
    upperTeethCurve: 0,
    lowerTeethCurve: 0,
    mouthSize: 0,
    jawForward: 0,
    lipFlatten: 0,
    upperLipPurse: 0,
    lowerLipPurse: 0,
    mouthFunnelO: 0,
    upperLipRoll: 0,
    lowerLipRoll: 0,
    upperLipRaise: 0,
    lowerLipRaise: 0,
    cheekPuff: 0,
    teeth: 0,
    pursed: 0,
    upperTeeth: 0,
    lowerTeeth: 0,
    upperTeethDepth: 0,
    lowerTeethDepth: 0,
    upperTeethPitch: 0,
    lowerTeethPitch: 0,
    upperTeethThickness: 0,
    lowerTeethThickness: 0,
    upperTeethWidth: 0,
    lowerTeethWidth: 0,
    upperTeethSize: 0,
    lowerTeethSize: 0,
    tongueWidth: 0,
    tongueRootWidth: 0,
    tongueTipWidth: 0,
    tongueSize: 0,
    tongueOut: 0,
    tongueLift: 0,
    tongueTip: 0,
    energy: 0,
    isSpeaking: true,
    headBob: 0,
    headTilt: 0,
    mood: 'whimsical' as const,
  };
}

test('viseme library, mouth open strength, and moods persist via ActorVoiceDefaultsBundle even when localStorage is empty or full, and strip studio role suffixes', () => {
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const mem = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => {
      mem.set(k, v);
    },
    removeItem: (k: string) => {
      mem.delete(k);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockLocalStorage,
    configurable: true,
    writable: true,
  });

  try {
    // 1. Canonical suffix stripping: saving while "(Equipped Hero)" matches base label later
    const edited = PHONEME_LIBRARY.map((p) =>
      p.id === 'ai'
        ? {
            ...p,
            shape: {
              ...p.shape,
              upperTeethWidth: 0.44,
              lowerTeethSize: -0.25,
              tongueTipWidth: 0.35,
              tongueSize: 0.2,
            },
          }
        : p
    );
    assert.equal(
      saveLibraryAsDefault(edited, 'customAsset:hero-1', 'Nigel (Equipped Hero)'),
      true
    );
    assert.equal(
      saveCharacterMouthIntensity(1.25, 'customAsset:hero-1', 'Nigel (Equipped Hero)'),
      true
    );

    const reloadedByBaseName = loadSavedLibrary('customAsset:reimported-2', 'Nigel');
    const aiReloaded = reloadedByBaseName.find((p) => p.id === 'ai');
    assert.ok(aiReloaded, 'ai viseme should exist');
    assert.equal(aiReloaded.shape.upperTeethWidth, 0.44);
    assert.equal(aiReloaded.shape.lowerTeethSize, -0.25);
    assert.equal(aiReloaded.shape.tongueTipWidth, 0.35);
    assert.equal(aiReloaded.shape.tongueSize, 0.2);
    assert.equal(
      loadCharacterMouthIntensity('customAsset:reimported-2', 'Nigel', true),
      1.25
    );

    // 2. Round-trip bundle into asset.rigSettings / project.actorVoiceDefaults
    const bundle = {
      visemeLibrary: serializePhonemeLibrary(edited),
      visemeMouthIntensity: 1.25,
      voiceMoodPresets: serializeMoodPresetList(
        MOOD_PRESETS.map((m) =>
          m.id === 'happy' ? { ...m, face: { ...m.face, smile: 0.88 } } : m
        )
      ),
    };

    // Simulate cleared browser storage / quota exceeded on localStorage
    mem.clear();
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: () => null,
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
        removeItem: () => {},
      },
      configurable: true,
      writable: true,
    });
    assert.equal(saveLibraryAsDefault(edited, 'customAsset:hero-1', 'Nigel'), false);

    // Hydrating from persisted ActorVoiceDefaultsBundle still recovers exact values!
    const fromBundleLib = loadSavedLibrary('customAsset:hero-1', 'Nigel', bundle);
    const aiFromBundle = fromBundleLib.find((p) => p.id === 'ai');
    assert.equal(aiFromBundle?.shape.upperTeethWidth, 0.44);
    assert.equal(aiFromBundle?.shape.lowerTeethSize, -0.25);
    assert.equal(aiFromBundle?.shape.tongueTipWidth, 0.35);
    assert.equal(aiFromBundle?.shape.tongueSize, 0.2);
    assert.equal(
      loadCharacterMouthIntensity('customAsset:hero-1', 'Nigel', true, bundle),
      1.25
    );
    const fromBundleMoods = loadSavedMoodPresets('customAsset:hero-1', 'Nigel', bundle);
    assert.equal(fromBundleMoods.find((m) => m.id === 'happy')?.face.smile, 0.88);
    assert.equal(
      hydratePhonemeLibrary(bundle.visemeLibrary).find((p) => p.id === 'ai')?.shape.tongueSize,
      0.2
    );
    assert.equal(
      hydrateMoodPresetList(bundle.voiceMoodPresets).find((m) => m.id === 'happy')?.face.smile,
      0.88
    );
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: prevStorage,
        configurable: true,
        writable: true,
      });
    }
  }
});

test('faceParamsToMouthShape copies expression mouth/teeth tweaks & mouth pins while omitting brow pins', () => {
  const shape = faceParamsToMouthShape({
    ...DEFAULT_FACE,
    mouthCornerY: 0.75,
    mouthWidth: 0.5,
    upperLipLift: 0.3,
    lowerLipDrop: 0.6,
    mouthClose: 0,
    upperTeethSlide: -0.25,
    lowerTeethDepth: 0.4,
    pinOffsets: {
      browMidL: [0, 0.02, 0],
      upperLipBackL: [0.005, 0.01, 0],
    },
  });
  assert.ok(shape.smile >= 0.75);
  assert.equal(shape.wideEe, 0.5);
  assert.equal(shape.openAh, 0.6);
  assert.equal(shape.upperLipRaise, 0.3);
  assert.equal(shape.upperTeeth, -0.25);
  assert.equal(shape.lowerTeethDepth, 0.4);
  assert.ok(shape.pinOffsets?.upperLipBackL, 'mouth pin offset should copy');
  assert.equal(shape.pinOffsets?.browMidL, undefined, 'brow pin offset must not copy into viseme mouth');
});

test('buildTestDialogueSample provides a valid WAV, script, voiced envelope, and aligned phoneme words', () => {
  const sample = buildTestDialogueSample();
  assert.ok(sample.script.length > 10, 'script should be pre-populated');
  assert.equal(
    sample.words.map((w) => w.text).join(' '),
    sample.script,
    'aligned words should match the written script text'
  );
  assert.ok(sample.duration > 3 && sample.env.length > 100);
  const view = new DataView(sample.wavBuffer);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  assert.equal(riff, 'RIFF', 'wavBuffer must start with valid RIFF header');
  let maxEnv = 0;
  for (let i = 0; i < sample.env.length; i++) {
    if (sample.env[i] > maxEnv) maxEnv = sample.env[i];
  }
  assert.ok(maxEnv > 0.1, `waveform envelope must be visibly active (max=${maxEnv})`);
  for (const w of sample.words) {
    assert.ok(w.start >= 0 && w.end <= sample.duration && w.end > w.start);
    assert.ok(w.chips.length > 0, `word "${w.text}" must have assigned phoneme chips`);
    const mid = resolveMouthAt(sample.words, (w.start + w.end) * 0.5);
    assert.equal(mid.speaking, true);
  }
});

test('TTS helpers expose Gemini voices, mood styles, and cleanly decode base64 WAV bytes', () => {
  const voiceIds = TTS_VOICE_OPTIONS.map((v) => v.id);
  assert.deepEqual(voiceIds, ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr']);
  assert.notEqual(moodToSpeechStyle('happy'), moodToSpeechStyle('sad'));
  assert.ok(moodToSpeechStyle('neutral').length > 10);

  const sampleBytes = new Uint8Array([82, 73, 70, 70, 36, 0, 0, 0]);
  const b64 = Buffer.from(sampleBytes).toString('base64');
  const decoded = decodeBase64ToUint8Array(`data:audio/wav;base64,${b64}`);
  assert.deepEqual(Array.from(decoded), Array.from(sampleBytes));
  assert.equal(decodeBase64ToUint8Array('').byteLength, 0);
});


