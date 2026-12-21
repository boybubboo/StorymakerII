import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  collectMouthAnimTargets,
  inspectCharacterVoiceRig,
  isBrowBoneName,
  isEyeballBoneName,
  isEyelidBoneName,
  isJawBoneName,
} from './mouthAnimator';
import {
  createDefaultRigSettings,
  inspectModelSkeleton,
  ProceduralRigController,
} from '../animation/proceduralRigAnimator';
import { DEFAULT_FACE, NEUTRAL_MOUTH } from '../animation/voiceDirector';

function makeBone(name: string, x: number, y: number, z: number): THREE.Bone {
  const b = new THREE.Bone();
  b.name = name;
  b.position.set(x, y, z);
  return b;
}

function buildMockActorCoreCharacter(opts?: {
  jawName?: string;
  leftEyeName?: string;
  rightEyeName?: string;
  leftUpperLidName?: string;
  rightUpperLidName?: string;
  leftBrowName?: string;
  rightBrowName?: string;
}) {
  const charRoot = new THREE.Group();
  charRoot.name = 'CharRoot';
  const modelRoot = new THREE.Group();
  modelRoot.name = 'ActorCoreModel';
  charRoot.add(modelRoot);

  const hips = makeBone('CC_Base_Hip', 0, 1.0, 0);
  const spine = makeBone('CC_Base_Waist', 0, 0.12, 0);
  const chest = makeBone('CC_Base_Spine02', 0, 0.25, 0);
  const neck = makeBone('CC_Base_NeckTwist01', 0, 0.2, 0);
  const head = makeBone('CC_Base_Head', 0, 0.14, 0);
  const jaw = makeBone(opts?.jawName ?? 'CC_Base_JawRoot', 0, -0.05, 0.06);
  const lowerTeeth = makeBone('CC_Base_Teeth02', 0, -0.01, 0.04);
  const upperTeeth = makeBone('CC_Base_Teeth01', 0, -0.03, 0.08);
  const tongue1 = makeBone('CC_Base_Tongue01', 0, -0.01, 0.02);
  const tongue2 = makeBone('CC_Base_Tongue02', 0, 0, 0.02);
  const leftEye = makeBone(opts?.leftEyeName ?? 'CC_Base_L_Eye', 0.035, 0.05, 0.08);
  const rightEye = makeBone(opts?.rightEyeName ?? 'CC_Base_R_Eye', -0.035, 0.05, 0.08);
  const leftUpperLid = makeBone(opts?.leftUpperLidName ?? 'L_UpperEyelid', 0.035, 0.065, 0.085);
  const rightUpperLid = makeBone(opts?.rightUpperLidName ?? 'R_UpperEyelid', -0.035, 0.065, 0.085);
  const leftBrow = makeBone(opts?.leftBrowName ?? 'L_Brow_Mid', 0.035, 0.09, 0.085);
  const rightBrow = makeBone(opts?.rightBrowName ?? 'R_Brow_Mid', -0.035, 0.09, 0.085);

  const lArm = makeBone('CC_Base_L_Upperarm', 0.18, 0.15, 0);
  const lForearm = makeBone('CC_Base_L_Forearm', 0.25, 0, 0);
  const lHand = makeBone('CC_Base_L_Hand', 0.22, 0, 0);
  const rArm = makeBone('CC_Base_R_Upperarm', -0.18, 0.15, 0);
  const rForearm = makeBone('CC_Base_R_Forearm', -0.25, 0, 0);
  const rHand = makeBone('CC_Base_R_Hand', -0.22, 0, 0);
  const lThigh = makeBone('CC_Base_L_Thigh', 0.1, -0.05, 0);
  const lCalf = makeBone('CC_Base_L_Calf', 0, -0.42, 0);
  const lFoot = makeBone('CC_Base_L_Foot', 0, -0.42, 0.05);
  const rThigh = makeBone('CC_Base_R_Thigh', -0.1, -0.05, 0);
  const rCalf = makeBone('CC_Base_R_Calf', 0, -0.42, 0);
  const rFoot = makeBone('CC_Base_R_Foot', 0, -0.42, 0.05);

  hips.add(spine, lThigh, rThigh);
  spine.add(chest);
  chest.add(neck, lArm, rArm);
  neck.add(head);
  head.add(jaw, upperTeeth, leftEye, rightEye, leftUpperLid, rightUpperLid, leftBrow, rightBrow);
  jaw.add(lowerTeeth, tongue1);
  tongue1.add(tongue2);
  lArm.add(lForearm);
  lForearm.add(lHand);
  rArm.add(rForearm);
  rForearm.add(rHand);
  lThigh.add(lCalf);
  lCalf.add(lFoot);
  rThigh.add(rCalf);
  rCalf.add(rFoot);

  const bones = [
    hips, spine, chest, neck, head,
    jaw, lowerTeeth, upperTeeth, tongue1, tongue2,
    leftEye, rightEye, leftUpperLid, rightUpperLid, leftBrow, rightBrow,
    lArm, lForearm, lHand, rArm, rForearm, rHand,
    lThigh, lCalf, lFoot, rThigh, rCalf, rFoot,
  ];

  // Minimal skinned mesh with 0 shape keys (typical Tripo AI ActorCore GLB)
  const geo = new THREE.BoxGeometry(0.4, 1.8, 0.3);
  const count = geo.attributes.position.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinWeights[i * 4] = 1;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  const skinned = new THREE.SkinnedMesh(geo, new THREE.MeshBasicMaterial());
  skinned.name = 'ActorCoreBody';
  skinned.add(hips);
  const skeleton = new THREE.Skeleton(bones);
  skinned.bind(skeleton);
  modelRoot.add(skinned);
  charRoot.updateMatrixWorld(true);

  return {
    charRoot,
    modelRoot,
    jaw,
    leftEye,
    rightEye,
    leftUpperLid,
    rightUpperLid,
    leftBrow,
    rightBrow,
  };
}

test('facial bone matchers recognize ActorCore, Tripo, Mixamo, and Blender conventions', () => {
  for (const name of ['CC_Base_JawRoot', 'CC_Base_Jaw', 'Jaw_01', 'Jaw01', 'Jaw_M', 'RL_Jaw', 'mixamorigJaw', 'DEF-jaw', 'LowerMouth', 'Mandible']) {
    assert.equal(isJawBoneName(name), true, `Expected ${name} to match jaw`);
  }
  for (const name of ['CC_Base_JawRoot_End', 'UpperJaw', 'Jawline_L', 'Jaw_IK_Target']) {
    assert.equal(isJawBoneName(name), false, `Expected ${name} NOT to match jaw`);
  }
  for (const name of ['CC_Base_L_Eye', 'CC_Base_R_Eye', 'L_Eye_01', 'Eyeball_L', 'mixamorigRightEye', 'DEF-eye.L']) {
    assert.equal(isEyeballBoneName(name), true, `Expected ${name} to match eye`);
  }
  for (const name of ['Eye_L_End', 'Eyelid_L', 'Eyebrow_L', 'EyeSocket_L']) {
    assert.equal(isEyeballBoneName(name), false, `Expected ${name} NOT to match eye`);
  }
  for (const name of ['L_UpperEyelid', 'CC_Base_L_EyelidUpper', 'eyelid_top.R', 'Lid_Lower_L']) {
    assert.equal(isEyelidBoneName(name), true, `Expected ${name} to match eyelid`);
  }
  for (const name of ['L_Brow_Mid', 'Eyebrow_R', 'brow_inner.L', 'CC_Base_L_Brow']) {
    assert.equal(isBrowBoneName(name), true, `Expected ${name} to match brow`);
  }
});

test('ActorCore GLB with 0 shape keys auto-maps facial bones and animates jaw, eyes, eyelids, and brows', () => {
  const rig = buildMockActorCoreCharacter();
  const inspection = inspectModelSkeleton(rig.modelRoot);

  assert.equal(inspection.autoBoneMap.jaw, 'CC_Base_JawRoot');
  assert.equal(inspection.autoBoneMap.leftEye, 'CC_Base_L_Eye');
  assert.equal(inspection.autoBoneMap.rightEye, 'CC_Base_R_Eye');
  assert.equal(inspection.autoBoneMap.leftUpperEyelid, 'L_UpperEyelid');
  assert.equal(inspection.autoBoneMap.rightUpperEyelid, 'R_UpperEyelid');
  assert.equal(inspection.autoBoneMap.leftBrow, 'L_Brow_Mid');
  assert.equal(inspection.autoBoneMap.rightBrow, 'R_Brow_Mid');
  assert.equal(inspection.autoBoneMap.upperTeeth, 'CC_Base_Teeth01');
  assert.equal(inspection.autoBoneMap.lowerTeeth, 'CC_Base_Teeth02');
  assert.equal(inspection.autoBoneMap.tongue, 'CC_Base_Tongue01');

  const settings = createDefaultRigSettings(inspection, false);
  const report = inspectCharacterVoiceRig(rig.modelRoot, settings.boneMap);
  assert.equal(report.mode, 'jawBone');
  assert.equal(report.totalMorphTargets, 0);
  assert.equal(report.jawBoneName, 'CC_Base_JawRoot');
  assert.deepEqual(report.eyeBoneNames, ['CC_Base_L_Eye', 'CC_Base_R_Eye']);
  assert.equal(report.eyelidBoneNames.length, 2);
  assert.equal(report.browBoneNames.length, 2);

  const controller = new ProceduralRigController(rig.charRoot, rig.modelRoot, settings);
  const restJawQ = rig.jaw.quaternion.clone();
  const restEyeLQ = rig.leftEye.quaternion.clone();
  const restLidLQ = rig.leftUpperLid.quaternion.clone();
  const restBrowLQ = rig.leftBrow.quaternion.clone();

  // Drive open mouth + eye gaze + blink + raised brow
  controller.setVoiceOverride({
    speaking: true,
    mouth: { ...NEUTRAL_MOUTH, openAh: 1.0 },
    face: {
      ...DEFAULT_FACE,
      eyeOpen: 0.1,
      browRaise: 0.9,
      browAngle: 0.4,
      eyeYaw: 0.8,
      eyePitch: 0.5,
    },
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    autoBlink: false,
    blinkPulse: 0.9,
    jawHingeAxis: 'auto',
    mouthIntensity: 1,
  });

  for (let i = 0; i < 8; i++) {
    controller.updateVoiceOnly(1 / 60);
  }

  const jawAngle = restJawQ.angleTo(rig.jaw.quaternion);
  const eyeAngle = restEyeLQ.angleTo(rig.leftEye.quaternion);
  const lidAngle = restLidLQ.angleTo(rig.leftUpperLid.quaternion);
  const browAngle = restBrowLQ.angleTo(rig.leftBrow.quaternion);

  assert.ok(jawAngle > 0.15, `Expected jaw to rotate open, got ${jawAngle.toFixed(4)} rad`);
  assert.ok(eyeAngle > 0.1, `Expected left eye to rotate on gaze, got ${eyeAngle.toFixed(4)} rad`);
  assert.ok(lidAngle > 0.1, `Expected upper eyelid bone to rotate on blink, got ${lidAngle.toFixed(4)} rad`);
  assert.ok(browAngle > 0.05, `Expected brow bone to rotate on browRaise, got ${browAngle.toFixed(4)} rad`);

  // Verify explicit jawHingeAxis overrides ('x', 'y', 'z') and flipJawAxis produce distinct finite rotations
  const axisQuats: Record<string, THREE.Quaternion> = {};
  for (const ax of ['x', 'y', 'z'] as const) {
    controller.setVoiceOverride({
      speaking: true,
      mouth: { ...NEUTRAL_MOUTH, openAh: 1.0 },
      face: { ...DEFAULT_FACE },
      headPitch: 0,
      headYaw: 0,
      headRoll: 0,
      autoBlink: false,
      jawHingeAxis: ax,
      mouthIntensity: 1,
    });
    for (let i = 0; i < 10; i++) controller.updateVoiceOnly(1 / 60);
    axisQuats[ax] = rig.jaw.quaternion.clone();
    assert.ok(Number.isFinite(axisQuats[ax].x) && Number.isFinite(axisQuats[ax].w));
    assert.ok(restJawQ.angleTo(axisQuats[ax]) > 0.15, `Expected jaw rotation on axis ${ax}`);
  }
  assert.ok(axisQuats.x.angleTo(axisQuats.y) > 0.2, 'X and Y jaw hinge axes must differ');
  assert.ok(axisQuats.x.angleTo(axisQuats.z) > 0.2, 'X and Z jaw hinge axes must differ');

  // Verify clearing override resets eyes/lids/brows/jaw cleanly back to rest
  controller.setVoiceOverride(null);
  for (let i = 0; i < 30; i++) controller.updateVoiceOnly(1 / 60);
  assert.ok(restJawQ.angleTo(rig.jaw.quaternion) < 0.02, 'Jaw should return to rest');
  assert.ok(restEyeLQ.angleTo(rig.leftEye.quaternion) < 0.01, 'Eye should return to rest');
  assert.ok(restLidLQ.angleTo(rig.leftUpperLid.quaternion) < 0.01, 'Eyelid should return to rest');
  assert.ok(restBrowLQ.angleTo(rig.leftBrow.quaternion) < 0.01, 'Brow should return to rest');
});

test('Manual boneMap overrides drive arbitrarily named facial bones live via updateSettings', () => {
  const rig = buildMockActorCoreCharacter({
    jawName: 'Bone_42',
    leftEyeName: 'Bone_43',
    rightEyeName: 'Bone_44',
    leftUpperLidName: 'Bone_45',
    rightUpperLidName: 'Bone_46',
    leftBrowName: 'Bone_47',
    rightBrowName: 'Bone_48',
  });
  const inspection = inspectModelSkeleton(rig.modelRoot);
  assert.equal(inspection.autoBoneMap.jaw, undefined);

  const settings = createDefaultRigSettings(inspection, false);
  const controller = new ProceduralRigController(rig.charRoot, rig.modelRoot, settings);

  // User manually maps Bone_42 -> jaw, Bone_43 -> leftEye, Bone_44 -> rightEye
  const updated = {
    ...settings,
    boneMap: {
      ...settings.boneMap,
      jaw: 'Bone_42',
      leftEye: 'Bone_43',
      rightEye: 'Bone_44',
      leftUpperEyelid: 'Bone_45',
      leftBrow: 'Bone_47',
    },
  };
  controller.updateSettings(updated);

  const report = inspectCharacterVoiceRig(rig.modelRoot, updated.boneMap);
  assert.equal(report.jawBoneName, 'Bone_42');
  assert.deepEqual(report.eyeBoneNames, ['Bone_43', 'Bone_44']);
  assert.ok(report.eyelidBoneNames.includes('Bone_45'));
  assert.ok(report.browBoneNames.includes('Bone_47'));

  const mouthTargets = collectMouthAnimTargets(rig.modelRoot, rig.charRoot, updated.boneMap);
  assert.equal(mouthTargets.jawRig?.bone.name, 'Bone_42');

  const restJawQ = rig.jaw.quaternion.clone();
  const restEyeQ = rig.leftEye.quaternion.clone();
  controller.setVoiceOverride({
    speaking: true,
    mouth: { ...NEUTRAL_MOUTH, openAh: 0.9 },
    face: { ...DEFAULT_FACE, eyeYaw: -0.7 },
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    autoBlink: false,
    mouthIntensity: 1,
  });
  for (let i = 0; i < 8; i++) controller.updateVoiceOnly(1 / 60);

  assert.ok(restJawQ.angleTo(rig.jaw.quaternion) > 0.12, 'Manually mapped jaw bone should rotate');
  assert.ok(restEyeQ.angleTo(rig.leftEye.quaternion) > 0.08, 'Manually mapped eye bone should rotate');

  // Role wiggle test in Rig & Bones should move jaw bone without being wiped by silent speech updates
  controller.setVoiceOverride(null);
  controller.setTestOverride({ kind: 'role', role: 'jaw' });
  let maxWiggle = 0;
  for (let i = 0; i < 20; i++) {
    controller.update(0.05, 'idle', 1);
    maxWiggle = Math.max(maxWiggle, restJawQ.angleTo(rig.jaw.quaternion));
  }
  assert.ok(maxWiggle > 0.1, `Expected Rig & Bones jaw wiggle test to rotate jaw, got ${maxWiggle.toFixed(4)}`);
});

test('Stale useDirectMorphs=true on 0-morph bone-only GLB still rotates jaw bone', () => {
  const rig = buildMockActorCoreCharacter();
  const inspection = inspectModelSkeleton(rig.modelRoot);
  const settings = createDefaultRigSettings(inspection, false);
  const controller = new ProceduralRigController(rig.charRoot, rig.modelRoot, settings);
  const restJawQ = rig.jaw.quaternion.clone();

  // Simulates a saved localStorage phoneme where useDirectMorphs was left true without morph targets
  controller.setVoiceOverride({
    speaking: true,
    mouth: { ...NEUTRAL_MOUTH, openAh: 1.0, useDirectMorphs: true },
    face: { ...DEFAULT_FACE },
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    autoBlink: false,
    mouthIntensity: 1,
  });
  for (let i = 0; i < 10; i++) controller.updateVoiceOnly(1 / 60);

  const angle = restJawQ.angleTo(rig.jaw.quaternion);
  assert.ok(angle > 0.15, `Expected jaw to still open even with stale useDirectMorphs=true, got ${angle.toFixed(4)} rad`);
});

test('Unweighted Tripo ActorCore head mesh automatically activates Procedural Mesh-Jaw GPU morphs and reports exact vertex weights', () => {
  const charRoot = new THREE.Group();
  const modelRoot = new THREE.Group();
  charRoot.add(modelRoot);

  const hips = makeBone('CC_Base_Hip', 0, 1.0, 0);
  const head = makeBone('CC_Base_Head', 0, 0.55, 0);
  const jaw = makeBone('CC_Base_JawRoot', 0, -0.05, 0.08);
  const leftEye = makeBone('CC_Base_L_Eye', 0.04, 0.06, 0.08);
  hips.add(head);
  head.add(jaw, leftEye);

  // Build a subdivided head+snout sphere weighted 100% to CC_Base_Head (0 verts on CC_Base_JawRoot / CC_Base_L_Eye!)
  const baseGeo = new THREE.SphereGeometry(0.18, 16, 12);
  baseGeo.translate(0, 1.6, 0.05);
  const vCount = baseGeo.attributes.position.count;
  const sIdx = new Uint16Array(vCount * 4);
  const sWgt = new Float32Array(vCount * 4);
  for (let i = 0; i < vCount; i++) {
    sIdx[i * 4] = 1; // index 1 = CC_Base_Head (0 vertices weighted to jaw=2 or eye=3)
    sWgt[i * 4] = 1;
  }
  baseGeo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  baseGeo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWgt, 4));

  const skinned = new THREE.SkinnedMesh(baseGeo, new THREE.MeshStandardMaterial());
  skinned.name = 'TripoDonkeyHead';
  skinned.add(hips);
  skinned.bind(new THREE.Skeleton([hips, head, jaw, leftEye]));
  modelRoot.add(skinned);
  charRoot.updateMatrixWorld(true);

  const inspection = inspectModelSkeleton(modelRoot);
  const settings = createDefaultRigSettings(inspection, false);
  const controller = new ProceduralRigController(charRoot, modelRoot, settings);

  // Original shared baseGeo must remain untouched (cloned before adding synthetic morphs)
  assert.equal(baseGeo.morphAttributes.position, undefined, 'Shared base geometry must not be mutated');

  const report = inspectCharacterVoiceRig(modelRoot, settings.boneMap);
  assert.equal(report.mode, 'meshJaw', 'Expected automatic meshJaw mode when jaw bone has 0 mesh weights');
  assert.equal(report.jawBoneName, 'CC_Base_JawRoot');
  assert.equal(report.jawBoneVertexCount, 0);
  assert.equal(report.eyeBoneVertexCounts['CC_Base_L_Eye'], 0);
  assert.equal(report.boneVertexCounts['CC_Base_Head'], vCount);
  assert.equal(report.meshJawActive, true);
  assert.ok(report.meshJawVertexCount > 10, `Expected >10 lower-jaw vertices affected, got ${report.meshJawVertexCount}`);
  assert.equal(report.totalMorphTargets, 0, 'Synthetic _synth* morphs must not pollute native GLB shape key count');
  assert.equal(report.allMorphNames.length, 0);

  // Verify openAh drives _synthJawOpen influence and drops front lower-jaw vertices cleanly downward
  const openIdx = skinned.morphTargetDictionary?._synthJawOpen ?? -1;
  assert.ok(openIdx >= 0, 'Expected _synthJawOpen morph target on cloned geometry');
  const morphPositions = skinned.geometry.morphAttributes.position;
  assert.ok(morphPositions && morphPositions[openIdx], 'Expected position morph attribute for _synthJawOpen');
  const openAttr = morphPositions[openIdx];
  const posAttr = skinned.geometry.attributes.position;
  let minFrontLowerDy = 0;
  let maxUpperBackDisp = 0;
  for (let i = 0; i < vCount; i++) {
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const dy = openAttr.getY(i);
    const disp = Math.hypot(openAttr.getX(i), dy, openAttr.getZ(i));
    assert.ok(Number.isFinite(disp), 'All synthetic morph deltas must be finite');
    if (y < 1.56 && z > 0.1) minFrontLowerDy = Math.min(minFrontLowerDy, dy);
    if (y > 1.7 || z < -0.05) maxUpperBackDisp = Math.max(maxUpperBackDisp, disp);
  }
  assert.ok(minFrontLowerDy < -0.015, `Expected lower front jaw vertices to drop downward, got dy=${minFrontLowerDy.toFixed(4)}`);
  assert.ok(maxUpperBackDisp < 0.005, `Expected upper/back head vertices to stay anchored, got disp=${maxUpperBackDisp.toFixed(4)}`);

  controller.setVoiceOverride({
    speaking: true,
    mouth: { ...NEUTRAL_MOUTH, openAh: 1.0 },
    face: { ...DEFAULT_FACE },
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    autoBlink: false,
    mouthIntensity: 1,
  });
  for (let i = 0; i < 10; i++) controller.updateVoiceOnly(1 / 60);
  const liveInfluence = skinned.morphTargetInfluences?.[openIdx] ?? 0;
  assert.ok(liveInfluence > 0.7, `Expected _synthJawOpen influence > 0.7 when openAh=1, got ${liveInfluence.toFixed(3)}`);

  // Turning meshJawRig.mode='off' cleanly restores base geometry
  controller.updateSettings({ ...settings, meshJawRig: { mode: 'off' } });
  const offReport = inspectCharacterVoiceRig(modelRoot, settings.boneMap);
  assert.equal(offReport.meshJawActive, false);
  assert.equal(skinned.geometry, baseGeo, 'Turning Mesh-Jaw off should restore original geometry');
});

