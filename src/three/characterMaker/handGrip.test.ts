import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
  createFurArchetypePreset,
} from '../characterMakerBuilder';
import {
  attachEquipmentToCustomModel,
} from '../characters/heroEquipmentAttachments';
import {
  ProceduralRigController,
  createDefaultRigSettings,
  inspectModelSkeleton,
  measureArmAngleFromDownDeg,
  sampleMotionHandPosesAtTime,
} from '../animation/proceduralRigAnimator';
import {
  convertClipToMotionPreset,
  type ParsedMotionSource,
} from '../animation/mixamoMotionImporter';
import { resolveRigSettings, type CachedGLTF, type CustomModelInstance } from '../rendering/gltfAssetManager';
import {
  applySculptedHandGripPose,
  cloneHandGesturePresets,
  collectSculptedHandTargets,
  computeForearmWristPull,
  detectHandGesturePreset,
  FOREARM_WRIST_TIP_SCALE,
  getHandGesturePresetPose,
  HAND_BEND_MIN,
  normalizeHandPoseState,
} from './handBuilder';
import type { CustomMotionPreset } from '../../types/motion';
import { computeCharacterMakerRigSettings } from './rigSettings';
import { buildStandardMotionPresetTemplate } from '../../data/motionLibrary';
import { applyStudioHeldObject, updateStudioPropsTick } from '../animation/motionStudioProps';

function getWorldTipOfLocalEnd(node: THREE.Object3D, lengthEstimate: number): THREE.Vector3 {
  node.updateMatrixWorld(true);
  return new THREE.Vector3(lengthEstimate, 0, 0).applyMatrix4(node.matrixWorld);
}

test('sculpted articulated hands build a single continuous watertight SkinnedMesh with skinning and aFurCover attributes across fingers2..fingers5', () => {
  const styles: Array<['fingers2' | 'fingers3' | 'fingers4' | 'fingers5', number]> = [
    ['fingers2', 1],
    ['fingers3', 2],
    ['fingers4', 3],
    ['fingers5', 4],
  ];

  for (const [style, expectedFingers] of styles) {
    const doc = createCharacterPresetDoc('standardHumanoid');
    doc.handStyle = style;
    doc.surfaceCoat = {
      ...createFurArchetypePreset('fluffyFox'),
      intensity: 0.75,
    };

    const built = buildCharacterRigAndMesh(doc, 22, false);
    const targets = collectSculptedHandTargets(built.root);
    assert.ok(targets.right && targets.left, `${style}: missing sculpted hand targets`);
    assert.equal(
      targets.right.fingersDistals.length,
      expectedFingers,
      `${style}: expected ${expectedFingers} right distal fingers`
    );
    assert.equal(
      targets.left.fingersDistals.length,
      expectedFingers,
      `${style}: expected ${expectedFingers} left distal fingers`
    );
    assert.ok(targets.right.thumb && targets.right.thumbDistal, `${style}: expected opposable thumb`);
    assert.ok(targets.right.gripPocket && targets.left.gripPocket, `${style}: expected gripPocket markers`);

    let meshCount = 0;
    built.root.getObjectByName('RightSculptedHand')?.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        assert.ok(obj instanceof THREE.SkinnedMesh && obj.skeleton, `${style} ${obj.name}: expected unified SkinnedMesh`);
        const pos = obj.geometry.getAttribute('position');
        const norm = obj.geometry.getAttribute('normal');
        const col = obj.geometry.getAttribute('color');
        const fur = obj.geometry.getAttribute('aFurCover');
        const skinIdx = obj.geometry.getAttribute('skinIndex');
        const skinWt = obj.geometry.getAttribute('skinWeight');
        assert.ok(pos && norm && col && fur && skinIdx && skinWt, `${style} ${obj.name}: missing geometry attributes`);
        for (let i = 0; i < pos.count; i++) {
          assert.ok(
            Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)),
            `${style} ${obj.name}: non-finite vertex`
          );
          const wSum = skinWt.getX(i) + skinWt.getY(i) + skinWt.getZ(i) + skinWt.getW(i);
          assert.ok(
            Math.abs(wSum - 1) < 0.01,
            `${style} ${obj.name}: skin weights must sum to 1 (got ${wSum.toFixed(4)})`
          );
        }
        // Verify outward-wound watertight signed volume
        const idx = obj.geometry.getIndex();
        assert.ok(idx && idx.count > 300, `${style} ${obj.name}: expected indexed manifold geometry`);
        let signedVol6 = 0;
        const a = new THREE.Vector3();
        const b = new THREE.Vector3();
        const c = new THREE.Vector3();
        const cr = new THREE.Vector3();
        for (let t = 0; t < idx.count; t += 3) {
          a.fromBufferAttribute(pos, idx.getX(t));
          b.fromBufferAttribute(pos, idx.getX(t + 1));
          c.fromBufferAttribute(pos, idx.getX(t + 2));
          cr.crossVectors(b, c);
          signedVol6 += a.dot(cr);
        }
        assert.ok(
          signedVol6 > 0,
          `${style} ${obj.name}: expected outward-wound positive volume, got ${(signedVol6 / 6).toExponential(3)}`
        );
      }
    });
    // Single seamless continuous SDF SkinnedMesh combining lower forearm sleeve, wrist, palm, webs, thumb, and all fingers
    assert.equal(
      meshCount,
      1,
      `${style}: expected 1 unified continuous hand SkinnedMesh, got ${meshCount}`
    );
  }
});

test('hand grip wraps fingers around one side of inner grip pocket and opposable thumb from opposite side', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  doc.handGrip = 0;

  const built = buildCharacterRigAndMesh(doc, 24, false);
  const targets = collectSculptedHandTargets(built.root);
  assert.ok(targets.right && targets.right.gripPocket && targets.right.thumbDistal);

  const pocket = targets.right.gripPocket;
  const indexDistal = targets.right.fingersDistals[0];
  const thumbDistal = targets.right.thumbDistal;

  // Open hand (grip = 0): thumb tip is well separated from index finger tip (clear web space)
  applySculptedHandGripPose(targets, 0, 0);
  built.root.updateMatrixWorld(true);
  const openIndexTip = getWorldTipOfLocalEnd(indexDistal, 0.035);
  const openThumbTip = getWorldTipOfLocalEnd(thumbDistal, 0.032);
  const openPocketPos = pocket.getWorldPosition(new THREE.Vector3());
  const openSpan = openIndexTip.distanceTo(openThumbTip);
  assert.ok(
    openSpan > 0.065,
    `Expected clear thumb-to-index web opening when open, got ${openSpan.toFixed(4)}m`
  );

  // Natural grip (grip = 0.76): fingers and thumb close tightly around opposite sides of GripPocket
  applySculptedHandGripPose(targets, 0.76, 0.76);
  built.root.updateMatrixWorld(true);
  const gripIndexTip = getWorldTipOfLocalEnd(indexDistal, 0.035);
  const gripThumbTip = getWorldTipOfLocalEnd(thumbDistal, 0.032);
  const gripSpan = gripIndexTip.distanceTo(gripThumbTip);
  assert.ok(
    gripSpan < openSpan * 0.78,
    `Expected grip to close thumb and fingers closer (${gripSpan.toFixed(4)}m vs open ${openSpan.toFixed(4)}m)`
  );

  // Measure relative to handRoot basis: palm is -Z, fingers wrap distal (+X) & +Z, thumb opposes proximal (-X) & +Z
  const invHand = targets.right.handRoot.matrixWorld.clone().invert();
  const pocketLocal = openPocketPos.clone().applyMatrix4(invHand);
  const indexTipLocal = gripIndexTip.clone().applyMatrix4(invHand);
  const thumbTipLocal = gripThumbTip.clone().applyMatrix4(invHand);

  assert.ok(
    indexTipLocal.x > pocketLocal.x && thumbTipLocal.x < indexTipLocal.x,
    `Expected fingers on distal side (${indexTipLocal.x.toFixed(4)}) and opposable thumb on opposite proximal side (${thumbTipLocal.x.toFixed(4)}) around pocket (${pocketLocal.x.toFixed(4)})`
  );
  assert.ok(
    indexTipLocal.z > pocketLocal.z * 0.85 && thumbTipLocal.z > pocketLocal.z * 0.85,
    `Expected both tips wrapping across +palmOut (+Z) side of pocket (${pocketLocal.z.toFixed(4)})`
  );
});

test('ProceduralRigController honors defaultHandGrip and automatically engages grip during held objects and hold/attack slots', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  doc.handGrip = 0.05;

  const built = buildCharacterRigAndMesh(doc, 22, false);
  const holder = new THREE.Group();
  holder.add(built.root);

  const info = inspectModelSkeleton(built.root);
  const baseDefaults = createDefaultRigSettings(info, false);
  const rigSettings = computeCharacterMakerRigSettings(doc, baseDefaults, undefined, true);
  assert.equal(rigSettings.defaultHandGrip, 0.05);

  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
  const rightFingers = built.root.getObjectByName('RightHandFingers');
  const leftFingers = built.root.getObjectByName('LeftHandFingers');
  assert.ok(rightFingers && leftFingers);

  // Rest/idle starts open near doc.handGrip (0.05)
  for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'idle', 1);
  const idleOpenCurl = -rightFingers.rotation.y;
  assert.ok(idleOpenCurl < 0.15, `Expected near-open finger curl at idle with grip=0.05, got ${idleOpenCurl}`);

  // Holding an object in right hand closes right hand while leaving left hand at defaultHandGrip
  rigCtrl.setHeldHand('right');
  for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'idle', 1);
  const heldRightCurl = -rightFingers.rotation.y;
  const heldLeftCurl = -leftFingers.rotation.y;
  assert.ok(heldRightCurl > 0.9, `Expected strong right grip curl when holding prop, got ${heldRightCurl}`);
  assert.ok(heldLeftCurl < 0.15, `Expected left hand to remain open (${heldLeftCurl})`);

  // Releasing item and playing 'hold' or 'attack' automatically closes right hand
  rigCtrl.setHeldHand('none');
  for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'hold', 1);
  assert.ok(-rightFingers.rotation.y > 0.85, 'Expected hold slot to close grip');
});

test('attachEquipmentToCustomModel aligns HeroEquip_RightHandAnchor at RightHandGripPocket', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  doc.handGrip = 0.76;

  const built = buildCharacterRigAndMesh(doc, 22, false);
  const root = built.root;
  const info = inspectModelSkeleton(root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true
  );
  const rigCtrl = new ProceduralRigController(root, root, rigSettings);

  const wrapper = new THREE.Group();
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  const heroCustom: CustomModelInstance = {
    group: wrapper,
    modelRoot: root,
    scaledRoot: root,
    mixer: null,
    proceduralRig: rigCtrl,
    rigSettings,
    clips: {},
    clipHasMotion: {},
    fallbackAction: null,
    currentSlot: 'idle',
    activeDriver: 'procedural',
    setAction: () => {},
    update: (dt: number, speed = 1) => rigCtrl.update(dt, 'idle', speed),
    applyRigSettings: () => {},
    setCustomAnimations: () => {},
    setTestOverride: () => {},
    setAnimSpeed: () => {},
    setHeadLookTarget: () => {},
    setSeatedWave: () => {},
    setHeldHand: () => {},
    setWaveOverlay: () => {},
    setDrinkEpisodeDuration: () => {},
    setRuntimeLogicPreset: () => {},
    setSpeechOwnerKey: () => {},
    isDrinkPropVisible: () => false,
  };

  attachEquipmentToCustomModel(heroCustom, 'celToon');
  wrapper.updateMatrixWorld(true);

  const anchor = root.getObjectByName('HeroEquip_RightHandAnchor');
  const pocket = root.getObjectByName('RightHandGripPocket');
  assert.ok(anchor && pocket, 'Expected both HeroEquip_RightHandAnchor and RightHandGripPocket');
  const dist = anchor
    .getWorldPosition(new THREE.Vector3())
    .distanceTo(pocket.getWorldPosition(new THREE.Vector3()));
  assert.ok(dist < 0.005, `Expected equipment anchor to land directly inside palm grip pocket, dist=${dist}`);
});

function measureRingRadialExtent(
  pos: THREE.BufferAttribute,
  minX: number,
  maxX: number
): { maxAbsY: number; maxAbsZ: number; count: number } {
  let maxAbsY = 0;
  let maxAbsZ = 0;
  let count = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    if (x >= minX && x <= maxX) {
      maxAbsY = Math.max(maxAbsY, Math.abs(pos.getY(i)));
      maxAbsZ = Math.max(maxAbsZ, Math.abs(pos.getZ(i)));
      count++;
    }
  }
  return { maxAbsY, maxAbsZ, count };
}

function getVertexBoneWeight(
  skinIdx: THREE.BufferAttribute,
  skinWt: THREE.BufferAttribute,
  vertIdx: number,
  targetBoneIdx: number
): number {
  let sum = 0;
  if (skinIdx.getX(vertIdx) === targetBoneIdx) sum += skinWt.getX(vertIdx);
  if (skinIdx.getY(vertIdx) === targetBoneIdx) sum += skinWt.getY(vertIdx);
  if (skinIdx.getZ(vertIdx) === targetBoneIdx) sum += skinWt.getZ(vertIdx);
  if (skinIdx.getW(vertIdx) === targetBoneIdx) sum += skinWt.getW(vertIdx);
  return sum;
}

function measureHandMeshInBoneBindFrame(
  palmMesh: THREE.SkinnedMesh,
  boneName: string,
  minU: number,
  maxU: number,
  maxPerpR = 0.028
): { spanY: number; spanZ: number; count: number; minY: number; maxY: number; minZ: number; maxZ: number } {
  const boneIdx = palmMesh.skeleton.bones.findIndex((b) => b.name === boneName);
  assert.ok(boneIdx >= 0, `Expected bone ${boneName} in ${palmMesh.name} skeleton`);
  const toBoneBind = palmMesh.skeleton.boneInverses[boneIdx].clone().multiply(palmMesh.bindMatrix);
  const pos = palmMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let count = 0;
  for (let i = 0; i < pos.count; i++) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(toBoneBind);
    if (v.x >= minU && v.x <= maxU && Math.hypot(v.y, v.z) <= maxPerpR) {
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
      minZ = Math.min(minZ, v.z);
      maxZ = Math.max(maxZ, v.z);
      count++;
    }
  }
  return {
    spanY: count > 0 ? maxY - minY : 0,
    spanZ: count > 0 ? maxZ - minZ : 0,
    count,
    minY: count > 0 ? minY : 0,
    maxY: count > 0 ? maxY : 0,
    minZ: count > 0 ? minZ : 0,
    maxZ: count > 0 ? maxZ : 0,
  };
}

test('seamless skinned lower-forearm sleeve flows into slender oval wrist and palm, and thumb tapers anatomically from muscular base to tip', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);

  const palmMesh = built.root.getObjectByName('RightHandPalm') as THREE.SkinnedMesh | undefined;
  assert.ok(palmMesh, 'Expected unified RightHandPalm SkinnedMesh');
  assert.ok(palmMesh.isSkinnedMesh && palmMesh.skeleton, 'Expected RightHandPalm to be a SkinnedMesh bound to the character skeleton');

  const palmPos = palmMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const palmSkinIdx = palmMesh.geometry.getAttribute('skinIndex') as THREE.BufferAttribute;
  const palmSkinWt = palmMesh.geometry.getAttribute('skinWeight') as THREE.BufferAttribute;
  assert.ok(palmSkinIdx && palmSkinWt && palmSkinWt.count === palmPos.count, 'Expected skinIndex/skinWeight attributes on RightHandPalm');

  // Verify lower-forearm sleeve extends proximally up the forearm weighted to LowerArm (bone 0), smoothly blending into Hand (bone 1) across wrist
  let minPalmX = Infinity;
  let forearmLowerWeightSum = 0;
  let forearmCount = 0;
  let midPalmHandWeightSum = 0;
  let midPalmCount = 0;
  for (let i = 0; i < palmPos.count; i++) {
    const x = palmPos.getX(i);
    const y = palmPos.getY(i);
    if (x < minPalmX) minPalmX = x;
    if (x < -0.03) {
      forearmLowerWeightSum += getVertexBoneWeight(palmSkinIdx, palmSkinWt, i, 0);
      forearmCount++;
    } else if (x > 0.02 && x < 0.055 && Math.abs(y) < 0.025) {
      midPalmHandWeightSum += getVertexBoneWeight(palmSkinIdx, palmSkinWt, i, 1);
      midPalmCount++;
    }
  }
  assert.ok(minPalmX < -0.05, `Expected lower-forearm sleeve to extend smoothly up forearm (minX=${minPalmX.toFixed(4)})`);
  assert.ok(
    forearmCount > 0 && forearmLowerWeightSum / forearmCount > 0.95,
    `Expected proximal forearm sleeve weighted to LowerArm (avg=${(forearmLowerWeightSum / Math.max(1, forearmCount)).toFixed(3)})`
  );
  assert.ok(
    midPalmCount > 0 && midPalmHandWeightSum / midPalmCount > 0.88,
    `Expected central palm weighted to Hand (avg=${(midPalmHandWeightSum / Math.max(1, midPalmCount)).toFixed(3)})`
  );

  const wristR = doc.lowerArm.endRadius;
  const wristX = -computeForearmWristPull(wristR);
  const expectedWristTipR = wristR * FOREARM_WRIST_TIP_SCALE;

  // At the anatomical wrist plane (x = wristX), wrist forms a refined slender oval (Z < Y) before flaring into the wider palm
  const wristJoinRing = measureRingRadialExtent(palmPos, wristX - 0.002, wristX + 0.002);
  const midPalm = measureRingRadialExtent(palmPos, 0.032, 0.06);
  assert.ok(wristJoinRing.count > 0 && midPalm.count > 0);
  assert.ok(
    wristJoinRing.maxAbsZ < wristJoinRing.maxAbsY * 0.85 &&
      wristJoinRing.maxAbsZ > expectedWristTipR * 0.62,
    `Expected slender anatomical oval wrist (Y=${wristJoinRing.maxAbsY.toFixed(4)}, Z=${wristJoinRing.maxAbsZ.toFixed(4)})`
  );
  assert.ok(
    midPalm.maxAbsY > wristJoinRing.maxAbsY * 1.15,
    `Expected mid-palm (${midPalm.maxAbsY.toFixed(4)}) to curve smoothly wider than wrist (${wristJoinRing.maxAbsY.toFixed(4)})`
  );

  // Thumb is fuller/muscular at the CMC base and tapers gracefully toward the sculpted tip (measured directly in bind-pose bone space)
  const rootSlice = measureHandMeshInBoneBindFrame(palmMesh, 'RightHandThumb', 0.002, 0.012, 0.03);
  const distalTip = measureHandMeshInBoneBindFrame(palmMesh, 'RightHandThumbDistal', 0.018, 0.034, 0.02);
  assert.ok(rootSlice.count > 0 && distalTip.count > 0, `Expected thumb base (${rootSlice.count}) and tip (${distalTip.count}) vertices`);
  assert.ok(
    rootSlice.spanY > distalTip.spanY * 1.15,
    `Expected anatomical thumb tapering from muscular base (${rootSlice.spanY.toFixed(4)}) to sculpted tip (${distalTip.spanY.toFixed(4)})`
  );
});

test('all 14 hand sculpt and root-hiding controls measurably alter geometry and fuse seamlessly', () => {
  const buildHand = (patch: Partial<ReturnType<typeof createCharacterPresetDoc>>) => {
    const d = createCharacterPresetDoc('standardHumanoid');
    d.handStyle = 'fingers5';
    Object.assign(d, patch);
    return buildCharacterRigAndMesh(d, 20, false).root;
  };

  const baseRoot = buildHand({});
  const basePalmMesh = baseRoot.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  const baseWristX = -computeForearmWristPull(createCharacterPresetDoc('standardHumanoid').lowerArm.endRadius);

  // Palm Base Thickness scales wrist/heel join ring substantially on both axes
  const wideBase = buildHand({ palmBaseThickness: 1.4 });
  const basePalmPos = basePalmMesh.geometry.getAttribute('position') as THREE.BufferAttribute;
  const wideBasePos = (wideBase.getObjectByName('RightHandPalm') as THREE.SkinnedMesh).geometry.getAttribute('position') as THREE.BufferAttribute;
  const baseJoin = measureRingRadialExtent(basePalmPos, baseWristX + 0.001, baseWristX + 0.007);
  const wideJoin = measureRingRadialExtent(wideBasePos, baseWristX + 0.001, baseWristX + 0.007);
  assert.ok(
    wideJoin.maxAbsY > baseJoin.maxAbsY * 1.14 && wideJoin.maxAbsZ > baseJoin.maxAbsZ * 1.25,
    `Expected palmBaseThickness to widen wrist join (Y: ${baseJoin.maxAbsY.toFixed(4)}->${wideJoin.maxAbsY.toFixed(4)}, Z: ${baseJoin.maxAbsZ.toFixed(4)}->${wideJoin.maxAbsZ.toFixed(4)})`
  );

  // Hand Length lengthens palm and moves Fingers socket farther distally
  const longHand = buildHand({ handLength: 1.4 });
  assert.ok(
    longHand.getObjectByName('RightHandFingers')!.position.x >
      baseRoot.getObjectByName('RightHandFingers')!.position.x * 1.25
  );

  // Palm Thickness thickens mid-palm local Z thickness
  const thickPalm = buildHand({ palmThickness: 1.45 });
  const thickPalmPos = (thickPalm.getObjectByName('RightHandPalm') as THREE.SkinnedMesh).geometry.getAttribute('position') as THREE.BufferAttribute;
  assert.ok(
    measureRingRadialExtent(thickPalmPos, 0.032, 0.062).maxAbsZ >
      measureRingRadialExtent(basePalmPos, 0.032, 0.062).maxAbsZ * 1.22
  );

  // Palm Roundness puffs central mid-palm Z fullness cleanly vs flat 0
  const flatPalm = buildHand({ palmRoundness: 0 });
  const roundPalm = buildHand({ palmRoundness: 1 });
  const flatPalmPos = (flatPalm.getObjectByName('RightHandPalm') as THREE.SkinnedMesh).geometry.getAttribute('position') as THREE.BufferAttribute;
  const roundPalmPos = (roundPalm.getObjectByName('RightHandPalm') as THREE.SkinnedMesh).geometry.getAttribute('position') as THREE.BufferAttribute;
  const measureCentralPalmMaxZ = (p: THREE.BufferAttribute) => {
    let maxAbsZ = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      if (x >= 0.032 && x <= 0.062 && Math.abs(y) <= 0.025) {
        maxAbsZ = Math.max(maxAbsZ, Math.abs(p.getZ(i)));
      }
    }
    return maxAbsZ;
  };
  const flatMidZ = measureCentralPalmMaxZ(flatPalmPos);
  const roundMidZ = measureCentralPalmMaxZ(roundPalmPos);
  assert.ok(
    roundMidZ > flatMidZ * 1.2,
    `Expected palmRoundness to puff central mid-palm Z (${flatMidZ.toFixed(4)} -> ${roundMidZ.toFixed(4)})`
  );

  // Finger Length scales distal joint placement
  const longFingers = buildHand({ fingerLength: 1.45 });
  assert.ok(
    longFingers.getObjectByName('RightHandFingerDistal_0')!.position.x >
      baseRoot.getObjectByName('RightHandFingerDistal_0')!.position.x * 1.25
  );

  // Finger Thickness fattens proximal finger shaft width directly on unified RightHandPalm
  const thickFingers = buildHand({ fingerThickness: 1.45 });
  const thickFingerMesh = thickFingers.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  const baseIndexShaft = measureHandMeshInBoneBindFrame(basePalmMesh, 'RightFingerProx_0', 0.012, 0.028, 0.018);
  const thickIndexShaft = measureHandMeshInBoneBindFrame(thickFingerMesh, 'RightFingerProx_0', 0.012, 0.028, 0.024);
  assert.ok(
    thickIndexShaft.spanY > baseIndexShaft.spanY * 1.25,
    `Expected fingerThickness to fatten index shaft (${baseIndexShaft.spanY.toFixed(4)} -> ${thickIndexShaft.spanY.toFixed(4)})`
  );

  // Finger Depth sinks fingers group deeper into palm lengthwise
  const shallowFingers = buildHand({ fingerDepth: 0 });
  const deepFingers = buildHand({ fingerDepth: 1 });
  assert.ok(
    deepFingers.getObjectByName('RightHandFingers')!.position.x <
      shallowFingers.getObjectByName('RightHandFingers')!.position.x * 0.8
  );

  // Finger Root Hide (Thickness) slims finger base Z thickness smoothly into palm
  const proudFingerRoot = buildHand({ fingerThickness: 1.45, palmThickness: 0.75, fingerRootSink: 0 });
  const hiddenFingerRoot = buildHand({ fingerThickness: 1.45, palmThickness: 0.75, fingerRootSink: 1 });
  const proudFMesh = proudFingerRoot.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  const hiddenFMesh = hiddenFingerRoot.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  const proudRootZ = measureHandMeshInBoneBindFrame(proudFMesh, 'RightFingerProx_0', 0.002, 0.014, 0.022).spanZ;
  const hiddenRootZ = measureHandMeshInBoneBindFrame(hiddenFMesh, 'RightFingerProx_0', 0.002, 0.014, 0.022).spanZ;
  assert.ok(
    hiddenRootZ < proudRootZ * 0.96,
    `Expected fingerRootSink to slim finger root Z (${proudRootZ.toFixed(4)} -> ${hiddenRootZ.toFixed(4)})`
  );

  // Thumb Length, Thumb Base Thickness, Thumb Depth, and Thumb Root Hide (Thickness)
  const longThumb = buildHand({ thumbLength: 1.45 });
  assert.ok(
    longThumb.getObjectByName('RightHandThumbDistal')!.position.x >
      baseRoot.getObjectByName('RightHandThumbDistal')!.position.x * 1.25
  );
  const slimThumbBase = buildHand({ thumbBaseThickness: 0.65 });
  const wideThumbBase = buildHand({ thumbBaseThickness: 1.55 });
  const slimTB = measureHandMeshInBoneBindFrame(
    slimThumbBase.getObjectByName('RightHandPalm') as THREE.SkinnedMesh,
    'RightHandThumb',
    0.004,
    0.018,
    0.028
  );
  const wideTB = measureHandMeshInBoneBindFrame(
    wideThumbBase.getObjectByName('RightHandPalm') as THREE.SkinnedMesh,
    'RightHandThumb',
    0.004,
    0.018,
    0.036
  );
  assert.ok(
    wideTB.spanY > slimTB.spanY * 1.18,
    `Expected thumbBaseThickness to widen thumb base (${slimTB.spanY.toFixed(4)} -> ${wideTB.spanY.toFixed(4)})`
  );
  const shallowThumb = buildHand({ thumbDepth: 0 });
  const deepThumb = buildHand({ thumbDepth: 1 });
  assert.ok(
    Math.abs(deepThumb.getObjectByName('RightHandThumb')!.position.y) <
      Math.abs(shallowThumb.getObjectByName('RightHandThumb')!.position.y) * 0.78
  );
  const proudThumbRoot = buildHand({ thumbRootSink: 0 });
  const hiddenThumbRoot = buildHand({ thumbRootSink: 1 });
  assert.ok(
    hiddenThumbRoot.getObjectByName('RightHandThumb')!.position.z <
      proudThumbRoot.getObjectByName('RightHandThumb')!.position.z * 0.25
  );

  // Integrated Sculpted Thumb Ball (ballSize & ballDepth deform palmar radial quadrant with zero dorsal poke)
  const measurePalmarThenarZ = (root: THREE.Object3D) => {
    const p = (root.getObjectByName('RightHandPalm') as THREE.SkinnedMesh).geometry.getAttribute('position') as THREE.BufferAttribute;
    let maxPalmarZ = 0;
    let maxDorsalNegZ = 0;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      if (x > 0.008 && x < 0.048 && y < -0.005) {
        if (z > 0) maxPalmarZ = Math.max(maxPalmarZ, z);
        if (z < 0) maxDorsalNegZ = Math.max(maxDorsalNegZ, -z);
      }
    }
    return { maxPalmarZ, maxDorsalNegZ };
  };
  const smallBall = measurePalmarThenarZ(buildHand({ ballSize: 0.55, ballDepth: 0.1 }));
  const largeBall = measurePalmarThenarZ(buildHand({ ballSize: 1.55, ballDepth: 0.1 }));
  const sunkBall = measurePalmarThenarZ(buildHand({ ballSize: 1.4, ballDepth: 1.0 }));
  assert.ok(
    largeBall.maxPalmarZ > smallBall.maxPalmarZ + 0.0015,
    `Expected ballSize to plump palmar thenar Z (${smallBall.maxPalmarZ.toFixed(4)} -> ${largeBall.maxPalmarZ.toFixed(4)})`
  );
  assert.ok(
    sunkBall.maxPalmarZ < largeBall.maxPalmarZ - 0.0015,
    `Expected ballDepth to recess palmar thenar Z (${largeBall.maxPalmarZ.toFixed(4)} -> ${sunkBall.maxPalmarZ.toFixed(4)})`
  );
  // Back of hand (dorsal -Z) remains untouched by thumb ball prominence
  assert.ok(Math.abs(largeBall.maxDorsalNegZ - smallBall.maxDorsalNegZ) < 0.0015);
});

test('held object mass never penetrates skinned inner palm, fingers, or thumb across extreme hand sculpt settings', () => {
  const configs: Array<{
    label: string;
    patch: Partial<ReturnType<typeof createCharacterPresetDoc>>;
    radiusMult?: number;
  }> = [
    { label: 'default', patch: {} },
    {
      label: 'thick-round-palm-big-ball',
      patch: {
        palmThickness: 1.6,
        palmRoundness: 1.0,
        ballSize: 1.6,
        ballDepth: 0,
        palmBaseThickness: 1.35,
      },
    },
    {
      label: 'thin-palm-fat-deep-fingers',
      patch: {
        palmThickness: 0.6,
        palmRoundness: 0.1,
        fingerThickness: 1.55,
        fingerDepth: 1.0,
        fingerRootSink: 0,
      },
    },
    {
      label: 'long-fingers-and-thumb',
      patch: {
        handLength: 1.35,
        fingerLength: 1.5,
        thumbLength: 1.5,
        thumbBaseThickness: 1.5,
        thumbDepth: 0.1,
        thumbRootSink: 0,
      },
    },
    {
      label: 'short-stubby-hand',
      patch: {
        handLength: 0.72,
        palmThickness: 1.45,
        fingerLength: 0.75,
        thumbLength: 0.78,
        ballSize: 1.45,
      },
    },
    {
      label: 'thick-staff-handle',
      patch: { palmThickness: 1.3, fingerThickness: 1.25 },
      radiusMult: 1.45,
    },
    {
      label: 'slim-handle',
      patch: { palmThickness: 1.2, ballSize: 1.3 },
      radiusMult: 0.7,
    },
  ];

  const v = new THREE.Vector3();
  for (const cfg of configs) {
    const doc = createCharacterPresetDoc('standardHumanoid');
    doc.handStyle = 'fingers5';
    Object.assign(doc, cfg.patch);

    const built = buildCharacterRigAndMesh(doc, 20, false);
    const targets = collectSculptedHandTargets(built.root);
    const right = targets.right;
    assert.ok(
      right && right.fingers && right.gripPocket && right.gripMeta,
      `${cfg.label}: missing right hand grip meta`
    );

    const objRadius = right.gripMeta.defaultHandleRadius * (cfg.radiusMult ?? 1);
    for (const grip of [0.76, 1.0]) {
      applySculptedHandGripPose(targets, grip, grip, objRadius, objRadius);
      built.root.updateMatrixWorld(true);

      const invHand = right.handRoot.matrixWorld.clone().invert();
      const pocketX = right.gripPocket.position.x;
      const pocketZ = right.gripPocket.position.z;

      let worstPenetration = 0;
      let worstMesh = '';
      right.handRoot.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const pos = obj.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
        if (!pos) return;
        const isSkinned = obj instanceof THREE.SkinnedMesh;
        if (isSkinned) obj.skeleton.update();
        const toHand = invHand.clone().multiply(obj.matrixWorld);
        for (let i = 0; i < pos.count; i++) {
          v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
          if (isSkinned) obj.applyBoneTransform(i, v);
          v.applyMatrix4(toHand);
          const distXZ = Math.hypot(v.x - pocketX, v.z - pocketZ);
          const pen = objRadius - distXZ;
          if (pen > worstPenetration) {
            worstPenetration = pen;
            worstMesh = obj.name;
          }
        }
      });

      assert.ok(
        worstPenetration <= 0.0018,
        `${cfg.label} (grip=${grip}): ${worstMesh} penetrated held cylinder (r=${objRadius.toFixed(4)}) by ${(worstPenetration * 1000).toFixed(2)}mm`
      );

      // Verify digits still actively wrap around the handle rather than staying open
      assert.ok(
        -right.fingers.rotation.y > 0.35,
        `${cfg.label} (grip=${grip}): expected proximal fingers to curl around handle, got ${(-right.fingers.rotation.y).toFixed(3)}`
      );
    }
  }
});

function readHandWorldAxes(handRoot: THREE.Object3D, sideSign: 1 | -1) {
  handRoot.updateWorldMatrix(true, false);
  const q = new THREE.Quaternion();
  handRoot.getWorldQuaternion(q);
  const distal = new THREE.Vector3(1, 0, 0).applyQuaternion(q).normalize();
  const palm = new THREE.Vector3(0, 0, 1).applyQuaternion(q).normalize();
  // Thumb/blade-tip side runs along -Y for right (+1) and +Y for left (-1)
  const thumbSide = new THREE.Vector3(0, -sideSign, 0).applyQuaternion(q).normalize();
  return { distal, palm, thumbSide, quat: q };
}

test('wave (interact & wave) raises forearm upward, turns palm forward, opens fingers, wags wrist, and switches to left hand when holding an item', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  doc.handGrip = 0.45;
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const holder = new THREE.Group();
  holder.add(built.root);

  const info = inspectModelSkeleton(built.root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true
  );
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
  const rightHandRoot = built.root.getObjectByName('RightSculptedHand')!;
  const leftHandRoot = built.root.getObjectByName('LeftSculptedHand')!;
  const rightFingers = built.root.getObjectByName('RightHandFingers')!;
  const leftFingers = built.root.getObjectByName('LeftHandFingers')!;

  // 1. Empty-handed interact (Character Maker "Wave"): right palm faces forward (+Z), fingers point upward (+Y), fingers open!
  for (let i = 0; i < 40; i++) rigCtrl.update(1 / 30, 'interact', 1);
  const waveSampleA = readHandWorldAxes(rightHandRoot, 1);
  assert.ok(
    waveSampleA.palm.z > 0.65,
    `Expected waving right palm to face forward (+Z), got (${waveSampleA.palm.x.toFixed(2)}, ${waveSampleA.palm.y.toFixed(2)}, ${waveSampleA.palm.z.toFixed(2)})`
  );
  assert.ok(
    waveSampleA.distal.y > 0.58,
    `Expected waving right fingers to point upward (+Y), got (${waveSampleA.distal.x.toFixed(2)}, ${waveSampleA.distal.y.toFixed(2)}, ${waveSampleA.distal.z.toFixed(2)})`
  );
  assert.ok(
    -rightFingers.rotation.y < 0.22,
    `Expected waving hand fingers to open warmly, got curl=${(-rightFingers.rotation.y).toFixed(3)}`
  );

  // Advance ~0.22s (~half wave cycle) and confirm lively wrist wag
  for (let i = 0; i < 7; i++) rigCtrl.update(1 / 30, 'interact', 1);
  const waveSampleB = readHandWorldAxes(rightHandRoot, 1);
  const wagAngleDeg = THREE.MathUtils.radToDeg(waveSampleA.distal.angleTo(waveSampleB.distal));
  assert.ok(wagAngleDeg > 12, `Expected visible waving wrist/forearm wag (>12 deg), got ${wagAngleDeg.toFixed(1)} deg`);

  // 2. When holding an object in right hand, waving automatically switches to free left hand (palm forward & fingers up)
  rigCtrl.setHeldHand('right');
  for (let i = 0; i < 45; i++) rigCtrl.update(1 / 30, 'interact', 1);
  const leftWave = readHandWorldAxes(leftHandRoot, -1);
  assert.ok(
    leftWave.palm.z > 0.62 && leftWave.distal.y > 0.55,
    `Expected left hand wave palm forward & fingers up when holding right prop, palm=(${leftWave.palm.toArray().map((n) => n.toFixed(2))}), distal=(${leftWave.distal.toArray().map((n) => n.toFixed(2))})`
  );
  assert.ok(
    -leftFingers.rotation.y < 0.22 && -rightFingers.rotation.y > 0.75,
    'Expected left waving hand open while right held hand stays gripped'
  );
});

test('idle with held item adopts ready weapon carriage, while hold, attack, push, lift, and punch orient wrists anatomically', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const holder = new THREE.Group();
  holder.add(built.root);

  const info = inspectModelSkeleton(built.root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true
  );
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
  const rightHandRoot = built.root.getObjectByName('RightSculptedHand')!;
  const leftHandRoot = built.root.getObjectByName('LeftSculptedHand')!;

  // Empty idle vs Held-object idle
  for (let i = 0; i < 35; i++) rigCtrl.update(1 / 30, 'idle', 1);
  const emptyIdle = readHandWorldAxes(rightHandRoot, 1);
  assert.ok(emptyIdle.distal.y < -0.75, `Expected empty idle hand hanging downward, distal.y=${emptyIdle.distal.y.toFixed(2)}`);

  rigCtrl.setHeldHand('right');
  for (let i = 0; i < 45; i++) rigCtrl.update(1 / 30, 'idle', 1);
  const weaponIdle = readHandWorldAxes(rightHandRoot, 1);
  assert.ok(
    weaponIdle.distal.z > emptyIdle.distal.z + 0.35 && weaponIdle.thumbSide.y > 0.25,
    `Expected held-object idle to bend elbow forward & tilt shaft upward, distal.z=${weaponIdle.distal.z.toFixed(2)}, shaft.y=${weaponIdle.thumbSide.y.toFixed(2)}`
  );

  // Dedicated vertical Hold pose angles held shaft cleanly upward/forward
  for (let i = 0; i < 45; i++) rigCtrl.update(1 / 30, 'hold', 1);
  const holdAxes = readHandWorldAxes(rightHandRoot, 1);
  assert.ok(
    holdAxes.thumbSide.y > 0.45,
    `Expected hold slot to orient held object upright, thumbSide.y=${holdAxes.thumbSide.y.toFixed(2)}`
  );

  // Sword/Axe attack executes distinct wind-up cock -> strike wrist whip
  rigCtrl.update(1 / 60, 'idle', 1); // reset attackElapsed cleanly on switch
  for (let i = 0; i < 8; i++) rigCtrl.update(1 / 60, 'attack', 1); // ~0.13s wind-up
  const windupHand = built.root.getObjectByName('RightHand')!.quaternion.clone();
  for (let i = 0; i < 12; i++) rigCtrl.update(1 / 60, 'attack', 1); // ~0.33s strike impact
  const strikeHand = built.root.getObjectByName('RightHand')!.quaternion.clone();
  const whipDeg = THREE.MathUtils.radToDeg(windupHand.angleTo(strikeHand));
  assert.ok(whipDeg > 28, `Expected crisp combat wrist whip (>28 deg) from wind-up to strike, got ${whipDeg.toFixed(1)} deg`);

  // Push presses flat open palms forward (+Z) with fingers pointing upward (+Y)
  rigCtrl.setHeldHand('none');
  for (let i = 0; i < 45; i++) rigCtrl.update(1 / 30, 'push', 1);
  const pushR = readHandWorldAxes(rightHandRoot, 1);
  const pushL = readHandWorldAxes(leftHandRoot, -1);
  assert.ok(
    pushR.palm.z > 0.6 && pushR.distal.y > 0.45 && pushL.palm.z > 0.6 && pushL.distal.y > 0.45,
    `Expected push palms facing forward & fingers pointing up, R palm.z=${pushR.palm.z.toFixed(2)} dist.y=${pushR.distal.y.toFixed(2)}`
  );

  // Lift supinates palms upward under lifted object
  for (let i = 0; i < 45; i++) rigCtrl.update(1 / 30, 'lift', 1);
  const liftR = readHandWorldAxes(rightHandRoot, 1);
  assert.ok(
    liftR.palm.y > 0.25 || liftR.palm.z < 0.75,
    `Expected lift wrist supination/extension under load, palm=(${liftR.palm.toArray().map((n) => n.toFixed(2))})`
  );

  // Punch twists forearm corkscrew from chamber to impact
  rigCtrl.update(1 / 60, 'idle', 1);
  for (let i = 0; i < 6; i++) rigCtrl.update(1 / 60, 'punch', 1);
  const chamberHand = built.root.getObjectByName('RightHand')!.quaternion.clone();
  for (let i = 0; i < 18; i++) rigCtrl.update(1 / 60, 'punch', 1);
  const impactHand = built.root.getObjectByName('RightHand')!.quaternion.clone();
  const corkscrewDeg = THREE.MathUtils.radToDeg(chamberHand.angleTo(impactHand));
  assert.ok(corkscrewDeg > 30, `Expected punch corkscrew wrist rotation (>30 deg), got ${corkscrewDeg.toFixed(1)} deg`);
});

test('Motion Studio held props mount in sculpted grip pockets with instant finger wrap and proper bow orientation', () => {
  const propSpecs = [
    { propId: 'sword', slot: 'attack', side: 'Right' },
    { propId: 'axe', slot: 'attack', side: 'Right' },
    { propId: 'bowAndArrow', slot: 'bowPull', side: 'Left' },
    { propId: 'snowball', slot: 'throw', side: 'Right' },
    { propId: 'fishingPole', slot: 'fishing', side: 'Right' },
  ] as const;

  for (const { propId, slot, side } of propSpecs) {
    const doc = createCharacterPresetDoc('standardHumanoid');
    doc.handStyle = 'fingers5';
    const built = buildCharacterRigAndMesh(doc, 22, false);
    const holder = new THREE.Group();
    holder.add(built.root);
    const info = inspectModelSkeleton(built.root);
    const rigSettings = computeCharacterMakerRigSettings(
      doc,
      createDefaultRigSettings(info, false),
      undefined,
      true
    );
    const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
    const runtime = {
      root: holder,
      instance: {
        group: holder,
        modelRoot: built.root,
        proceduralRig: rigCtrl,
        setHeldHand: (h: 'none' | 'right' | 'left' | 'both') => rigCtrl.setHeldHand(h),
      } as unknown as CustomModelInstance,
      boundsSize: new THREE.Vector3(0.6, 1.65, 0.4),
      studioHeldGroup: null as THREE.Group | null,
      studioHeldSecondaryGroup: null as THREE.Group | null,
      activePropPivot: null as THREE.Object3D | null,
    };

    const preset = buildStandardMotionPresetTemplate(slot, rigSettings.boneMap);
    applyStudioHeldObject({
      runtime: runtime as unknown as Parameters<typeof applyStudioHeldObject>[0]['runtime'],
      heldObjectId: propId,
      project: null,
      customAssets: [],
      visualStyle: 'painterlyPBR',
    });

    // Paused preset preview (dt = 0) must still snap fingers closed around the prop immediately
    rigCtrl.setTestOverride({ kind: 'presetPreview', preset, timeNorm: 0.3, playing: false });
    rigCtrl.update(0, slot, 1);
    built.root.updateMatrixWorld(true);

    const pocket = built.root.getObjectByName(`${side}HandGripPocket`);
    assert.ok(pocket, `${propId}: missing ${side}HandGripPocket`);
    assert.ok(runtime.studioHeldGroup, `${propId}: expected studioHeldGroup to be attached`);

    const pPocket = new THREE.Vector3();
    const pProp = new THREE.Vector3();
    pocket.getWorldPosition(pPocket);
    runtime.studioHeldGroup.getWorldPosition(pProp);
    const distMm = pPocket.distanceTo(pProp) * 1000;
    assert.ok(
      distMm < 2,
      `${propId}: expected prop origin centered in ${side}HandGripPocket (<2mm), got ${distMm.toFixed(1)}mm`
    );

    const fingers = built.root.getObjectByName(`${side}HandFingers`);
    assert.ok(fingers, `${propId}: missing ${side}HandFingers`);
    const curl = Math.abs(fingers.rotation.y);
    assert.ok(
      curl > 0.75,
      `${propId}: expected fingers wrapped tightly around prop (>0.75 rad), got ${curl.toFixed(2)}`
    );

    if (propId === 'bowAndArrow') {
      const qProp = new THREE.Quaternion();
      runtime.studioHeldGroup.getWorldQuaternion(qProp);
      const bowStave = new THREE.Vector3(0, 0, 1).applyQuaternion(qProp).normalize();
      const arrowAim = new THREE.Vector3(1, 0, 0).applyQuaternion(qProp).normalize();
      assert.ok(
        bowStave.y > 0.65,
        `bowAndArrow: expected bow stave upright (+Y), got (${bowStave.toArray().map((n) => n.toFixed(2))})`
      );
      assert.ok(
        arrowAim.z > 0.65,
        `bowAndArrow: expected arrow aiming forward (+Z), got (${arrowAim.toArray().map((n) => n.toFixed(2))})`
      );
    }
  }
});

test('Motion Studio wave preset and poseSnapshot hold arm outward, bend elbow 90 deg upward, face palm forward, and wag side-to-side', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const holder = new THREE.Group();
  holder.add(built.root);
  const info = inspectModelSkeleton(built.root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true
  );
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
  const wavePreset = buildStandardMotionPresetTemplate('wave', rigSettings.boneMap);

  const inspectPose = () => {
    built.root.updateMatrixWorld(true);
    const sh = built.root.getObjectByName('RightUpperArm')!;
    const el = built.root.getObjectByName('RightLowerArm')!;
    const wr = built.root.getObjectByName('RightHand')!;
    const hand = built.root.getObjectByName('RightSculptedHand')!;
    const pSh = new THREE.Vector3();
    const pEl = new THREE.Vector3();
    const pWr = new THREE.Vector3();
    sh.getWorldPosition(pSh);
    el.getWorldPosition(pEl);
    wr.getWorldPosition(pWr);
    const upperDir = pEl.clone().sub(pSh).normalize();
    const foreDir = pWr.clone().sub(pEl).normalize();
    const elbowDeg = THREE.MathUtils.radToDeg(upperDir.angleTo(foreDir));
    const axes = readHandWorldAxes(hand, 1);
    return { upperDir, foreDir, elbowDeg, axes };
  };

  // Check presetPreview across key wave timestamps
  const distalXs: number[] = [];
  for (const t of [0, 0.25, 0.5, 0.75]) {
    rigCtrl.setTestOverride({ kind: 'presetPreview', preset: wavePreset, timeNorm: t, playing: false });
    rigCtrl.update(0, 'wave', 1);
    const s = inspectPose();
    assert.ok(
      s.upperDir.x < -0.9 && Math.abs(s.upperDir.y) < 0.15,
      `wave t=${t}: expected horizontal outward upper arm, got (${s.upperDir.toArray().map((n) => n.toFixed(2))})`
    );
    assert.ok(
      s.foreDir.y > 0.9 && s.elbowDeg >= 80 && s.elbowDeg <= 100,
      `wave t=${t}: expected ~90 deg upward elbow bend, got elbowDeg=${s.elbowDeg.toFixed(1)}, foreDir.y=${s.foreDir.y.toFixed(2)}`
    );
    assert.ok(
      s.axes.palm.z > 0.88 && s.axes.distal.y > 0.82,
      `wave t=${t}: expected open palm facing forward & fingers pointing up, palm.z=${s.axes.palm.z.toFixed(2)}, distal.y=${s.axes.distal.y.toFixed(2)}`
    );
    distalXs.push(s.axes.distal.x);
  }
  const wagSpan = Math.max(...distalXs) - Math.min(...distalXs);
  assert.ok(
    wagSpan > 0.4,
    `wave preset: expected clear side-to-side wrist wag span (>0.40), got ${wagSpan.toFixed(2)}`
  );

  // Check poseSnapshot in Pose Editor retains the exact same clean palm-forward 90 deg wave
  rigCtrl.setTestOverride({
    kind: 'poseSnapshot',
    bones: wavePreset.keyframes[0].bones,
    hipsOffsetY: wavePreset.keyframes[0].hipsOffsetY,
    canonicalArmRestDeg: wavePreset.canonicalArmRestDeg,
  });
  rigCtrl.update(0, 'wave', 1);
  const snap = inspectPose();
  assert.ok(
    snap.upperDir.x < -0.9 && snap.foreDir.y > 0.9 && snap.elbowDeg >= 80 && snap.elbowDeg <= 100,
    `wave poseSnapshot: expected outward arm + 90 deg upward elbow, got elbowDeg=${snap.elbowDeg.toFixed(1)}`
  );
  assert.ok(
    snap.axes.palm.z > 0.88 && snap.axes.distal.y > 0.82,
    `wave poseSnapshot: expected palm forward & fingers up, palm.z=${snap.axes.palm.z.toFixed(2)}, distal.y=${snap.axes.distal.y.toFixed(2)}`
  );
});

test('hand gesture presets articulate Open, Relaxed, Grip, Fist, Thumbs Up, and single-finger Point plus independent joint bends', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const targets = collectSculptedHandTargets(built.root);
  const right = targets.right!;
  assert.ok(right && right.fingers && right.thumb && right.thumbDistal && right.fingersProximals.length === 4);

  // Verify preset round-trip detection for all 6 presets
  for (const id of ['open', 'relaxed', 'grip', 'fist', 'thumbsUp', 'point'] as const) {
    const p = getHandGesturePresetPose(id);
    assert.equal(detectHandGesturePreset(p), id, `Expected detectHandGesturePreset(${id}) to match`);
  }

  // 1. Point gesture: index finger extends straight distally while middle/ring/pinky curl tight into palm
  const pointPose = getHandGesturePresetPose('point');
  applySculptedHandGripPose(targets, pointPose, pointPose);
  built.root.updateMatrixWorld(true);
  const invHand = right.handRoot.matrixWorld.clone().invert();
  const indexTipPoint = getWorldTipOfLocalEnd(right.fingersDistals[0], 0.036).applyMatrix4(invHand);
  const middleTipPoint = getWorldTipOfLocalEnd(right.fingersDistals[1], 0.036).applyMatrix4(invHand);
  assert.ok(
    indexTipPoint.x > middleTipPoint.x + 0.035,
    `Point: expected index finger tip (${indexTipPoint.x.toFixed(4)}) extended well past curled middle finger (${middleTipPoint.x.toFixed(4)})`
  );
  assert.ok(
    Math.abs(right.fingersDistals[0].rotation.y) < 0.12 && -right.fingersDistals[1].rotation.y > 0.9,
    `Point: expected straight index distal (${right.fingersDistals[0].rotation.y.toFixed(2)}) and curled middle distal (${right.fingersDistals[1].rotation.y.toFixed(2)})`
  );
  assert.ok(
    right.fingersProximals[0].rotation.y > 1.0,
    `Point: expected counter-rotation on index proximal holder to un-curl index, got ${right.fingersProximals[0].rotation.y.toFixed(2)}`
  );

  // Switching back from Point to Open or Grip must reset index proximal Y-delta cleanly to 0
  const openPose = getHandGesturePresetPose('open');
  applySculptedHandGripPose(targets, openPose, openPose);
  assert.equal(
    right.fingersProximals[0].rotation.y,
    0,
    'Expected index proximal Y-rotation to reset to 0 after leaving Point gesture'
  );
  assert.ok(
    -right.fingers.rotation.y <= 0.02 && Math.abs(right.fingers.rotation.y) < 0.12,
    `Expected Open Palm fingers flat/open, got ${right.fingers.rotation.y.toFixed(3)}`
  );

  // 2. Thumbs Up: all fingers curled tight into fist while thumb extends straight radially outward
  const thumbsUpPose = getHandGesturePresetPose('thumbsUp');
  const fistPose = getHandGesturePresetPose('fist');
  applySculptedHandGripPose(targets, fistPose, fistPose);
  built.root.updateMatrixWorld(true);
  const thumbTipFist = getWorldTipOfLocalEnd(right.thumbDistal, 0.032).applyMatrix4(invHand);

  applySculptedHandGripPose(targets, thumbsUpPose, thumbsUpPose);
  built.root.updateMatrixWorld(true);
  const thumbTipUp = getWorldTipOfLocalEnd(right.thumbDistal, 0.032).applyMatrix4(invHand);
  assert.ok(
    -right.fingers.rotation.y > 1.2,
    `Thumbs Up: expected tightly curled fingers (>1.2 rad), got ${(-right.fingers.rotation.y).toFixed(2)}`
  );
  assert.ok(
    Math.abs(right.thumbDistal.rotation.y) < 0.08,
    `Thumbs Up: expected straight distal thumb joint, got ${right.thumbDistal.rotation.y.toFixed(2)}`
  );
  assert.ok(
    thumbTipUp.y < thumbTipFist.y - 0.025,
    `Thumbs Up: expected thumb tip extended radially outward (-Y on right hand: ${thumbTipUp.y.toFixed(4)} vs fist ${thumbTipFist.y.toFixed(4)})`
  );

  // 3. Independent Thumb Bend vs Hand/Finger Bend controls
  applySculptedHandGripPose(targets, { fingerBend: 0.9, thumbBend: 0.05 }, openPose);
  const fingersClosedCurl = -right.fingers.rotation.y;
  const thumbOpenDistal = Math.abs(right.thumbDistal.rotation.y);
  applySculptedHandGripPose(targets, { fingerBend: 0.9, thumbBend: 0.95 }, openPose);
  const fingersStillClosedCurl = -right.fingers.rotation.y;
  const thumbClosedDistal = Math.abs(right.thumbDistal.rotation.y);
  assert.ok(
    Math.abs(fingersClosedCurl - fingersStillClosedCurl) < 0.001,
    'Changing thumbBend must not alter finger curl'
  );
  assert.ok(
    thumbClosedDistal > thumbOpenDistal + 0.5,
    `Changing thumbBend 0.05->0.95 must bend thumb independently (${thumbOpenDistal.toFixed(2)} -> ${thumbClosedDistal.toFixed(2)})`
  );
});

test('Motion Maker Mixamo clip sparse hand keyframes hold grip, smoothly release prop mid-move, and preview instantly in poseSnapshot', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const holder = new THREE.Group();
  holder.add(built.root);
  const info = inspectModelSkeleton(built.root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true
  );
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
  rigCtrl.setHeldHand('right');

  // Simulated 6-keyframe Mixamo sword swing clip where only 1 keyframe (0%) sets right hand = Grip
  const baseMixamoPreset: CustomMotionPreset = {
    id: 'mixamo-sword-hit',
    name: 'Mixamo Sword Hit',
    slot: 'attack',
    duration: 1.0,
    loop: false,
    easing: 'smooth',
    updatedAt: '2026-12-05T00:00:00Z',
    sourceType: 'mixamo',
    keyframes: [
      { id: 'kf0', time: 0.0, bones: {}, handPoses: { right: getHandGesturePresetPose('grip') } },
      { id: 'kf1', time: 0.2, bones: {} },
      { id: 'kf2', time: 0.4, bones: {} },
      { id: 'kf3', time: 0.6, bones: {} },
      { id: 'kf4', time: 0.8, bones: {} },
      { id: 'kf5', time: 1.0, bones: {} },
    ],
  };

  // Single sparse grip key at 0% must hold grip across the entire clip
  for (const t of [0.0, 0.35, 0.65, 1.0]) {
    const sampled = sampleMotionHandPosesAtTime(baseMixamoPreset, t);
    assert.ok(sampled?.right, `t=${t}: expected right hand grip to hold`);
    assert.ok(
      Math.abs(sampled.right.fingerBend - 0.78) < 0.01,
      `t=${t}: expected single keyed grip to hold fingerBend=0.78, got ${sampled.right.fingerBend}`
    );
  }

  // Now key Grip hold at 60% and Release (Open Palm) at 80% on the Mixamo clip
  const releaseMixamoPreset: CustomMotionPreset = {
    ...baseMixamoPreset,
    keyframes: baseMixamoPreset.keyframes.map((kf) => {
      if (kf.id === 'kf3') return { ...kf, handPoses: { right: getHandGesturePresetPose('grip') } };
      if (kf.id === 'kf4') return { ...kf, handPoses: { right: getHandGesturePresetPose('open') } };
      return kf;
    }),
  };

  const rightFingers = built.root.getObjectByName('RightHandFingers')!;
  const rightIndexProx = built.root.getObjectByName('RightFingerProx_0')!;

  // At t=0.5 (holding sword): tight grip
  rigCtrl.setTestOverride({ kind: 'presetPreview', preset: releaseMixamoPreset, timeNorm: 0.5, playing: false });
  rigCtrl.update(0, 'attack', 1);
  const curlHolding = -rightFingers.rotation.y;
  assert.ok(curlHolding > 0.75, `t=0.5: expected gripped fingers while holding prop, got ${curlHolding.toFixed(2)}`);

  // At t=0.7 (halfway between 60% Grip and 80% Open Palm): smoothly releasing mid-way
  rigCtrl.setTestOverride({ kind: 'presetPreview', preset: releaseMixamoPreset, timeNorm: 0.7, playing: false });
  rigCtrl.update(0, 'attack', 1);
  const curlReleasing = -rightFingers.rotation.y;
  assert.ok(
    curlReleasing > 0.15 && curlReleasing < curlHolding - 0.25,
    `t=0.7: expected smooth mid-release curl between open and grip, got ${curlReleasing.toFixed(2)} vs held ${curlHolding.toFixed(2)}`
  );

  // At t=0.85 (after 80% Release key): hand opens completely even while prop is still mounted
  rigCtrl.setTestOverride({ kind: 'presetPreview', preset: releaseMixamoPreset, timeNorm: 0.85, playing: false });
  rigCtrl.update(0, 'attack', 1);
  const curlReleased = -rightFingers.rotation.y;
  assert.ok(curlReleased < 0.05, `t=0.85: expected fully released open palm (<0.05 rad), got ${curlReleased.toFixed(2)}`);

  // Live Pose Editor poseSnapshot with handPoses updates sculpted hand immediately at dt=0 (e.g., Point on right, Thumbs Up on left)
  rigCtrl.setTestOverride({
    kind: 'poseSnapshot',
    bones: {},
    handPoses: {
      right: getHandGesturePresetPose('point'),
      left: getHandGesturePresetPose('thumbsUp'),
    },
  });
  rigCtrl.update(0, 'idle', 1);
  assert.ok(
    rightIndexProx.rotation.y > 1.0,
    `poseSnapshot: expected right hand Point gesture immediately at dt=0, got indexProx.y=${rightIndexProx.rotation.y.toFixed(2)}`
  );
  const leftFingers = built.root.getObjectByName('LeftHandFingers')!;
  assert.ok(
    -leftFingers.rotation.y > 1.2,
    `poseSnapshot: expected left hand Thumbs Up curled fingers immediately at dt=0, got leftFingers.y=${leftFingers.rotation.y.toFixed(2)}`
  );
});

test('Throw preset and procedural rig hold 90-deg outward upper arm & 90-deg upward forearm, recoil back with gripped rock, then snap forward releasing rock and grip', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const holder = new THREE.Group();
  holder.add(built.root);
  const info = inspectModelSkeleton(built.root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true
  );
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
  const runtime = {
    root: holder,
    instance: {
      group: holder,
      modelRoot: built.root,
      proceduralRig: rigCtrl,
      setHeldHand: (h: 'none' | 'right' | 'left' | 'both') => rigCtrl.setHeldHand(h),
    } as unknown as CustomModelInstance,
    boundsSize: new THREE.Vector3(0.6, 1.65, 0.4),
    studioHeldGroup: null as THREE.Group | null,
    studioHeldSecondaryGroup: null as THREE.Group | null,
    activePropPivot: null as THREE.Object3D | null,
  };

  applyStudioHeldObject({
    runtime: runtime as unknown as Parameters<typeof applyStudioHeldObject>[0]['runtime'],
    heldObjectId: 'snowball',
    project: null,
    customAssets: [],
    visualStyle: 'painterlyPBR',
  });

  const throwPreset = buildStandardMotionPresetTemplate('throw', rigSettings.boneMap);
  const rightFingers = built.root.getObjectByName('RightHandFingers')!;
  let rockInner: THREE.Object3D | undefined;
  runtime.studioHeldGroup?.traverse((o) => {
    if (o.userData?.throwableProp) rockInner = o;
  });
  assert.ok(rockInner, 'Expected throwable prop mesh');
  const dummyInteracted = new THREE.Group();

  const inspectThrowAt = (t: number) => {
    rigCtrl.setTestOverride({ kind: 'presetPreview', preset: throwPreset, timeNorm: t, playing: false });
    rigCtrl.update(0, 'throw', 1);
    updateStudioPropsTick(
      dummyInteracted,
      runtime as unknown as Parameters<typeof updateStudioPropsTick>[1],
      t,
      'throw',
      t
    );
    built.root.updateMatrixWorld(true);
    const sh = built.root.getObjectByName('RightUpperArm')!;
    const el = built.root.getObjectByName('RightLowerArm')!;
    const wr = built.root.getObjectByName('RightHand')!;
    const hand = built.root.getObjectByName('RightSculptedHand')!;
    const pSh = sh.getWorldPosition(new THREE.Vector3());
    const pEl = el.getWorldPosition(new THREE.Vector3());
    const pWr = wr.getWorldPosition(new THREE.Vector3());
    const upperDir = pEl.clone().sub(pSh).normalize();
    const foreDir = pWr.clone().sub(pEl).normalize();
    const elbowDeg = THREE.MathUtils.radToDeg(upperDir.angleTo(foreDir));
    const axes = readHandWorldAxes(hand, 1);
    return { upperDir, foreDir, elbowDeg, axes, pSh, pWr, curl: -rightFingers.rotation.y, rockVisible: rockInner!.visible };
  };

  // 1. t=0 (Ready L-shape, just like wave, rock gripped)
  const ready = inspectThrowAt(0);
  assert.ok(
    ready.upperDir.x < -0.88 && Math.abs(ready.upperDir.y) < 0.2,
    `throw t=0: expected upper arm out horizontally ~90 deg, got (${ready.upperDir.toArray().map((n) => n.toFixed(2))})`
  );
  assert.ok(
    ready.foreDir.y > 0.88 && ready.elbowDeg >= 80 && ready.elbowDeg <= 100,
    `throw t=0: expected forearm up ~90 deg, got elbowDeg=${ready.elbowDeg.toFixed(1)}, foreDir=(${ready.foreDir.toArray().map((n) => n.toFixed(2))})`
  );
  assert.ok(
    ready.axes.palm.z > 0.78,
    `throw t=0: expected forward-facing palm like wave, got palm=(${ready.axes.palm.toArray().map((n) => n.toFixed(2))})`
  );
  assert.ok(ready.curl > 0.72 && ready.rockVisible, `throw t=0: expected rock gripped & visible, curl=${ready.curl.toFixed(2)}`);

  // 2. t=0.32 (Peak Recoil: upper arm stays out ~90 deg, elbow stays ~90 deg, upper arm rotates BACK so forearm & gripped rock recoil behind shoulder)
  const recoil = inspectThrowAt(0.32);
  assert.ok(
    recoil.upperDir.x < -0.8 && recoil.elbowDeg >= 80 && recoil.elbowDeg <= 100,
    `throw t=0.32: expected 90-deg L-shape preserved during recoil, upperDir.x=${recoil.upperDir.x.toFixed(2)}, elbowDeg=${recoil.elbowDeg.toFixed(1)}`
  );
  assert.ok(
    recoil.foreDir.z < -0.55 && recoil.pWr.z < recoil.pSh.z - 0.08,
    `throw t=0.32: expected forearm & wrist recoiled back (-Z), foreDir.z=${recoil.foreDir.z.toFixed(2)}, dZ=${(recoil.pWr.z - recoil.pSh.z).toFixed(3)}`
  );
  assert.ok(recoil.curl > 0.72 && recoil.rockVisible, `throw t=0.32: expected rock still gripped during recoil, curl=${recoil.curl.toFixed(2)}`);

  // 3. t=0.58 (Snap forward & Release: forearm whips forward, grip springs open, rock releases)
  const release = inspectThrowAt(0.58);
  assert.ok(
    release.foreDir.z > 0.55 && release.pWr.z > recoil.pWr.z + 0.25,
    `throw t=0.58: expected forearm & hand snapped forward (+Z), foreDir.z=${release.foreDir.z.toFixed(2)}, forwardTravel=${(release.pWr.z - recoil.pWr.z).toFixed(3)}`
  );
  assert.ok(
    release.curl < 0.12 && !release.rockVisible,
    `throw t=0.58: expected grip open (<0.12) and rock released, curl=${release.curl.toFixed(2)}, rockVisible=${release.rockVisible}`
  );
});

test('Rake, Sweep, Hoe, and Dig use staggered two-hand grip with shaft passing through both hands down to ground and pulling back toward body', () => {
  const specs = [
    { slot: 'rake', propId: 'rake', pullTime: 0.52, headLocalZ: 1.16 },
    { slot: 'sweep', propId: 'broom', pullTime: 0.5, headLocalZ: 1.3 },
    { slot: 'hoe', propId: 'hoe', pullTime: 0.52, headLocalZ: 1.14 },
    { slot: 'dig', propId: 'shovel', pullTime: 0.5, headLocalZ: 1.22 },
  ] as const;

  for (const spec of specs) {
    const doc = createCharacterPresetDoc('standardHumanoid');
    doc.handStyle = 'fingers5';
    const built = buildCharacterRigAndMesh(doc, 22, false);
    const holder = new THREE.Group();
    holder.add(built.root);
    const info = inspectModelSkeleton(built.root);
    const rigSettings = computeCharacterMakerRigSettings(
      doc,
      createDefaultRigSettings(info, false),
      undefined,
      true
    );
    const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
    const runtime = {
      root: holder,
      instance: {
        group: holder,
        modelRoot: built.root,
        proceduralRig: rigCtrl,
        setHeldHand: (h: 'none' | 'right' | 'left' | 'both') => rigCtrl.setHeldHand(h),
      } as unknown as CustomModelInstance,
      boundsSize: new THREE.Vector3(0.6, 1.65, 0.4),
      studioHeldGroup: null as THREE.Group | null,
      studioHeldSecondaryGroup: null as THREE.Group | null,
      activePropPivot: null as THREE.Object3D | null,
    };

    applyStudioHeldObject({
      runtime: runtime as unknown as Parameters<typeof applyStudioHeldObject>[0]['runtime'],
      heldObjectId: spec.propId,
      project: null,
      customAssets: [],
      visualStyle: 'painterlyPBR',
    });

    const preset = buildStandardMotionPresetTemplate(spec.slot, rigSettings.boneMap);
    const dummyInteracted = new THREE.Group();
    const rightFingers = built.root.getObjectByName('RightHandFingers')!;
    const leftFingers = built.root.getObjectByName('LeftHandFingers')!;
    const rightPocket = built.root.getObjectByName('RightHandGripPocket')!;
    const leftPocket = built.root.getObjectByName('LeftHandGripPocket')!;
    let poleInner: THREE.Object3D | undefined;
    runtime.studioHeldGroup?.traverse((o) => {
      if (o.userData?.twoHandPoleTool) poleInner = o;
    });
    assert.ok(poleInner, `${spec.slot}: expected twoHandPoleTool inner group`);

    const inspectAt = (t: number) => {
      rigCtrl.setTestOverride({ kind: 'presetPreview', preset, timeNorm: t, playing: false });
      rigCtrl.update(0, spec.slot, 1);
      updateStudioPropsTick(
        dummyInteracted,
        runtime as unknown as Parameters<typeof updateStudioPropsTick>[1],
        t,
        spec.slot,
        t
      );
      holder.updateMatrixWorld(true);
      const pRight = rightPocket.getWorldPosition(new THREE.Vector3());
      const pLeft = leftPocket.getWorldPosition(new THREE.Vector3());
      const qPole = poleInner!.getWorldQuaternion(new THREE.Quaternion());
      const shaftDir = new THREE.Vector3(0, 0, 1).applyQuaternion(qPole).normalize();
      const headWorld = new THREE.Vector3(0, 0, spec.headLocalZ).applyMatrix4(poleInner!.matrixWorld);
      // Distance from LeftHandGripPocket to the pole line starting at pRight along shaftDir
      const rel = pLeft.clone().sub(pRight);
      const proj = rel.dot(shaftDir);
      const perpDistMm = rel.clone().addScaledVector(shaftDir, -proj).length() * 1000;
      const sh = built.root.getObjectByName('Chest') ?? built.root.getObjectByName('Spine')!;
      const hips = built.root.getObjectByName('Hips')!;
      const torsoLeanZ = sh.getWorldPosition(new THREE.Vector3()).z - hips.getWorldPosition(new THREE.Vector3()).z;
      return {
        pRight,
        pLeft,
        shaftDir,
        headWorld,
        perpDistMm,
        torsoLeanZ,
        rightCurl: -rightFingers.rotation.y,
        leftCurl: -leftFingers.rotation.y,
      };
    };

    const reach = inspectAt(0);
    const pull = inspectAt(spec.pullTime);

    for (const [label, s] of [
      ['reach', reach],
      ['pull', pull],
    ] as const) {
      assert.ok(
        s.rightCurl > 0.72 && s.leftCurl > 0.72,
        `${spec.slot} ${label}: expected BOTH hands gripped (>0.72 rad), got R=${s.rightCurl.toFixed(2)}, L=${s.leftCurl.toFixed(2)}`
      );
      assert.ok(
        s.pRight.y > s.pLeft.y + 0.14,
        `${spec.slot} ${label}: expected staggered grip with upper right hand above lower left hand, R.y=${s.pRight.y.toFixed(3)} vs L.y=${s.pLeft.y.toFixed(3)}`
      );
      assert.ok(
        s.shaftDir.y < -0.55,
        `${spec.slot} ${label}: expected tool shaft pointing DOWN toward ground (not up like a torch), shaftDir.y=${s.shaftDir.y.toFixed(2)}`
      );
      assert.ok(
        s.perpDistMm < 3,
        `${spec.slot} ${label}: expected shaft to pass cleanly through left hand grip pocket (<3mm), got ${s.perpDistMm.toFixed(1)}mm`
      );
      assert.ok(
        s.headWorld.y > -0.25 && s.headWorld.y < 0.35,
        `${spec.slot} ${label}: expected tool working end near ground level, got headY=${s.headWorld.y.toFixed(3)}`
      );
    }

    // Motion check: reach out & bend forward -> drag tool back toward body while pulling arms in & straightening torso
    assert.ok(
      reach.torsoLeanZ > pull.torsoLeanZ + 0.04,
      `${spec.slot}: expected body bent more forward on reach (${reach.torsoLeanZ.toFixed(3)}) than straightened pull (${pull.torsoLeanZ.toFixed(3)})`
    );
    assert.ok(
      reach.headWorld.z > 0.55 && pull.headWorld.z > 0.15,
      `${spec.slot}: expected tool head out in front of character on reach (${reach.headWorld.z.toFixed(2)}) and near feet on pull (${pull.headWorld.z.toFixed(2)})`
    );
    assert.ok(
      reach.pLeft.z > pull.pLeft.z + 0.14 && reach.headWorld.z > pull.headWorld.z + 0.25,
      `${spec.slot}: expected tool & arms to extend forward on reach and drag back on pull (handZ ${reach.pLeft.z.toFixed(2)}->${pull.pLeft.z.toFixed(2)}, headZ ${reach.headWorld.z.toFixed(2)}->${pull.headWorld.z.toFixed(2)})`
    );
  }
});

test('fingertipPuff creates gentle cartoon spherical bulbs with smooth slope while preserving seamless wrist', () => {
  const buildHand = (patch: Partial<ReturnType<typeof createCharacterPresetDoc>>) => {
    const d = createCharacterPresetDoc('standardHumanoid');
    d.handStyle = 'fingers5';
    Object.assign(d, patch);
    return buildCharacterRigAndMesh(d, 20, false).root;
  };

  const normalHand = buildHand({ fingertipPuff: 0 });
  const puffedHand = buildHand({ fingertipPuff: 1.2 });
  const chubbyHand = buildHand({ fingerThickness: 2.1, fingertipPuff: 1.0 });

  const normalMesh = normalHand.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  const puffedMesh = puffedHand.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  const chubbyMesh = chubbyHand.getObjectByName('RightHandPalm') as THREE.SkinnedMesh;
  assert.ok(normalMesh && puffedMesh && chubbyMesh);

  // Measure distal fingertip in bone bind frame of RightHandFingerDistal_0
  const normalTip = measureHandMeshInBoneBindFrame(normalMesh, 'RightHandFingerDistal_0', 0.024, 0.042, 0.035);
  const puffedTip = measureHandMeshInBoneBindFrame(puffedMesh, 'RightHandFingerDistal_0', 0.024, 0.042, 0.045);
  const chubbyTip = measureHandMeshInBoneBindFrame(chubbyMesh, 'RightHandFingerDistal_0', 0.024, 0.042, 0.055);

  assert.ok(normalTip.count > 0 && puffedTip.count > 0, `Expected tip vertices (normal=${normalTip.count}, puffed=${puffedTip.count})`);
  assert.ok(
    puffedTip.spanY > normalTip.spanY * 1.25,
    `Expected fingertipPuff to expand distal tip Y (${normalTip.spanY.toFixed(4)} -> ${puffedTip.spanY.toFixed(4)})`
  );
  assert.ok(
    puffedTip.spanZ > normalTip.spanZ * 2.0,
    `Expected fingertipPuff to more than double distal tip thickness Z into sphere (${normalTip.spanZ.toFixed(4)} -> ${puffedTip.spanZ.toFixed(4)})`
  );
  // Free lateral radius in Y and palmar/dorsal radius in Z form a balanced spherical bulb
  const puffedRadiusY = Math.abs(puffedTip.minY);
  const puffedRadiusZ = Math.abs(puffedTip.minZ);
  const radialSphereRatio = puffedRadiusZ / Math.max(1e-4, puffedRadiusY);
  assert.ok(
    radialSphereRatio > 0.82 && radialSphereRatio < 1.25,
    `Expected puffed tip radius to be spherical (ratio ${radialSphereRatio.toFixed(3)})`
  );

  // Chubby fingerThickness produces thick sausage fingers
  const normalShaft = measureHandMeshInBoneBindFrame(normalMesh, 'RightFingerProx_0', 0.012, 0.028, 0.025);
  const chubbyShaft = measureHandMeshInBoneBindFrame(chubbyMesh, 'RightFingerProx_0', 0.012, 0.028, 0.045);
  assert.ok(
    chubbyShaft.spanY > normalShaft.spanY * 1.5,
    `Expected fingerThickness 2.1 to make fingers much chubbier (${normalShaft.spanY.toFixed(4)} -> ${chubbyShaft.spanY.toFixed(4)})`
  );

  // Wrist join remains intact and seamless (no cuff or bevel added to wrist)
  const wristX = -computeForearmWristPull(createCharacterPresetDoc('standardHumanoid').lowerArm.endRadius);
  const normalJoin = measureRingRadialExtent(normalMesh.geometry.getAttribute('position') as THREE.BufferAttribute, wristX + 0.001, wristX + 0.006);
  const puffedJoin = measureRingRadialExtent(puffedMesh.geometry.getAttribute('position') as THREE.BufferAttribute, wristX + 0.001, wristX + 0.006);
  assert.ok(
    Math.abs(puffedJoin.maxAbsY - normalJoin.maxAbsY) < 0.002,
    `Expected wrist to remain seamless with zero cuff/bevel (normal=${normalJoin.maxAbsY.toFixed(4)}, puffed=${puffedJoin.maxAbsY.toFixed(4)})`
  );
});

test('Individual 5-finger control curls each finger independently on sculpted hands, interpolates across keyframes, and drives skeletal GLB finger bones in Bind Pose', () => {
  // 1. Sculpted hand: Peace / V sign (index=0, middle=0, ring=1, pinky=1, thumb=0.85)
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const targets = collectSculptedHandTargets(built.root);
  const right = targets.right!;
  assert.ok(right && right.fingersProximals.length === 4 && right.fingersDistals.length === 4);

  applySculptedHandGripPose(
    targets,
    {
      fingerBend: 0.5,
      thumbBend: 0.85,
      indexBend: 0,
      middleBend: 0,
      ringBend: 1,
      pinkyBend: 1,
    },
    getHandGesturePresetPose('open')
  );
  // Index (0) and Middle (1) straight; Ring (2) and Pinky (3) tightly curled
  assert.ok(
    Math.abs(right.fingersDistals[0].rotation.y) < 0.05 &&
      Math.abs(right.fingersDistals[1].rotation.y) < 0.05,
    `Expected index and middle distals straight, got ${right.fingersDistals[0].rotation.y.toFixed(2)}, ${right.fingersDistals[1].rotation.y.toFixed(2)}`
  );
  assert.ok(
    -right.fingersDistals[2].rotation.y > 1.1 && -right.fingersDistals[3].rotation.y > 1.1,
    `Expected ring and pinky distals tightly curled (>1.1 rad), got ${(-right.fingersDistals[2].rotation.y).toFixed(2)}, ${(-right.fingersDistals[3].rotation.y).toFixed(2)}`
  );

  // 2. Keyframe interpolation preserves all 5 individual finger channels
  const fingerPreset: CustomMotionPreset = {
    id: 'individual-finger-test',
    name: 'Individual Fingers',
    slot: 'idle',
    duration: 1,
    loop: false,
    easing: 'linear',
    updatedAt: '2026-12-16T00:00:00Z',
    keyframes: [
      {
        id: 'k0',
        time: 0,
        bones: {},
        handPoses: {
          right: {
            fingerBend: 0,
            thumbBend: 0,
            indexBend: 0,
            middleBend: 0,
            ringBend: 0,
            pinkyBend: 0,
          },
        },
      },
      {
        id: 'k1',
        time: 1,
        bones: {},
        handPoses: {
          right: {
            fingerBend: 0.5,
            thumbBend: 0.2,
            indexBend: 0.4,
            middleBend: 0.6,
            ringBend: 0.8,
            pinkyBend: 1.0,
          },
        },
      },
    ],
  };
  const mid = sampleMotionHandPosesAtTime(fingerPreset, 0.5);
  assert.ok(mid?.right, 'Expected sampled right hand pose at t=0.5');
  assert.ok(Math.abs(mid.right.thumbBend - 0.1) < 0.02);
  assert.ok(Math.abs((mid.right.indexBend ?? 0) - 0.2) < 0.02);
  assert.ok(Math.abs((mid.right.middleBend ?? 0) - 0.3) < 0.02);
  assert.ok(Math.abs((mid.right.ringBend ?? 0) - 0.4) < 0.02);
  assert.ok(Math.abs((mid.right.pinkyBend ?? 0) - 0.5) < 0.02);

  // 3. Imported GLB skeletal finger bones (Mixamo-style right hand in T-pose) curl inward toward palm (-Y)
  const charRoot = new THREE.Group();
  const modelRoot = new THREE.Group();
  charRoot.add(modelRoot);
  const hips = new THREE.Bone();
  hips.name = 'mixamorigHips';
  hips.position.set(0, 1.0, 0);
  modelRoot.add(hips);
  const rightHand = new THREE.Bone();
  rightHand.name = 'mixamorigRightHand';
  rightHand.position.set(-0.6, 0.3, 0);
  hips.add(rightHand);

  const buildChain = (prefix: string, offsetZ: number) => {
    const b1 = new THREE.Bone();
    b1.name = `${prefix}1`;
    b1.position.set(-0.08, 0, offsetZ);
    const b2 = new THREE.Bone();
    b2.name = `${prefix}2`;
    b2.position.set(-0.04, 0, 0);
    const b3 = new THREE.Bone();
    b3.name = `${prefix}3`;
    b3.position.set(-0.03, 0, 0);
    rightHand.add(b1);
    b1.add(b2);
    b2.add(b3);
    return [b1, b2, b3];
  };

  const thumb = buildChain('mixamorigRightHandThumb', 0.04);
  const index = buildChain('mixamorigRightHandIndex', 0.03);
  const middle = buildChain('mixamorigRightHandMiddle', 0.01);
  const ring = buildChain('mixamorigRightHandRing', -0.01);
  const pinky = buildChain('mixamorigRightHandPinky', -0.03);

  const skelInfo = inspectModelSkeleton(modelRoot);
  const skelRig = createDefaultRigSettings(skelInfo, false);
  const skelCtrl = new ProceduralRigController(charRoot, modelRoot, skelRig);

  // Curl ONLY Pinky while keeping Index straight during Bind Pose test
  skelCtrl.resetToRestPose();
  skelCtrl.setHandTestOverride({
    right: {
      fingerBend: 0.25,
      thumbBend: 0,
      indexBend: 0,
      middleBend: 0,
      ringBend: 0,
      pinkyBend: 1,
    },
  });
  skelCtrl.applyBindPoseHandTest();
  charRoot.updateMatrixWorld(true);

  const indexTipPos = new THREE.Vector3();
  const pinkyTipPos = new THREE.Vector3();
  index[2].getWorldPosition(indexTipPos);
  pinky[2].getWorldPosition(pinkyTipPos);
  assert.ok(
    pinkyTipPos.y < indexTipPos.y - 0.025,
    `Expected curled skeletal pinky tip (${pinkyTipPos.y.toFixed(4)}) to curl downward into palm below straight index tip (${indexTipPos.y.toFixed(4)})`
  );
  assert.ok(
    thumb[0].quaternion.angleTo(new THREE.Quaternion()) < 0.2,
    'Expected open thumb to stay near rest pose when only pinky is curled'
  );
});

test('saved hand gesture preset overrides overwrite existing presets, persist through resolveRigSettings, and drive ProceduralRigController slots', () => {
  const customGrip = {
    fingerBend: 0.45,
    thumbBend: 0.15,
    indexBend: 0.05, // Trigger-style extended index even while holding a prop
    middleBend: 0.9,
    ringBend: 0.9,
    pinkyBend: 0.9,
    preset: 'grip' as const,
  };
  const customRelaxed = {
    fingerBend: 0.65,
    thumbBend: 0.4,
    indexBend: 0.2,
    middleBend: 0.8,
    ringBend: 0.85,
    pinkyBend: 0.9,
    preset: 'relaxed' as const,
  };

  const customFist = {
    fingerBend: 0.95,
    thumbBend: 0.1,
    indexBend: 0.95,
    middleBend: 0.95,
    ringBend: 0.95,
    pinkyBend: 0.12,
    preset: 'fist' as const,
  };

  const overrides = cloneHandGesturePresets({
    grip: customGrip,
    relaxed: customRelaxed,
    fist: customFist,
  });
  assert.ok(overrides?.grip && overrides?.relaxed && overrides?.fist);

  // 1. UI helpers honor overwritten presets instead of reverting to hardcoded defaults
  const loadedGrip = getHandGesturePresetPose('grip', overrides);
  assert.ok(Math.abs((loadedGrip.indexBend ?? 1) - 0.05) < 0.001);
  assert.ok(Math.abs((loadedGrip.pinkyBend ?? 0) - 0.9) < 0.001);
  assert.equal(detectHandGesturePreset(loadedGrip, overrides), 'grip');

  // 2. Preserved through computeCharacterMakerRigSettings and resolveRigSettings
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const holder = new THREE.Group();
  holder.add(built.root);
  const info = inspectModelSkeleton(built.root);
  const defaultRig = createDefaultRigSettings(info, false);
  const syncedRig = computeCharacterMakerRigSettings(
    doc,
    defaultRig,
    { ...defaultRig, handGesturePresets: overrides },
    false
  );
  assert.ok(Math.abs((syncedRig.handGesturePresets?.grip?.indexBend ?? 1) - 0.05) < 0.001);

  const mockCached = { defaultRigSettings: defaultRig } as unknown as CachedGLTF;
  const resolved = resolveRigSettings(mockCached, {
    id: 'test-char',
    name: 'Test Char',
    category: 'character',
    fileName: 'test.glb',
    byteSize: 100,
    hasSkeleton: true,
    boneNames: info.boneNames,
    animationClips: [],
    clipMap: {},
    groundOffset: 0,
    defaultScale: 1,
    animSpeed: 1,
    createdAt: new Date().toISOString(),
    customAnimations: [],
    defaultSlotPresets: {},
    rigSettings: syncedRig,
    characterRecipe: doc,
  });
  assert.ok(Math.abs((resolved.handGesturePresets?.grip?.indexBend ?? 1) - 0.05) < 0.001);
  assert.ok(Math.abs((resolved.handGesturePresets?.relaxed?.pinkyBend ?? 0) - 0.9) < 0.001);

  // 3. ProceduralRigController drives real animations using the saved preset overrides
  const rigCtrl = new ProceduralRigController(holder, built.root, resolved);
  const rightIndexProx = built.root.getObjectByName('RightFingerProx_0')!;
  const rightPinkyProx = built.root.getObjectByName('RightFingerProx_3')!;

  // In idle (no held prop), saved 'relaxed' preset keeps index much straighter than pinky
  for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'idle', 1);
  const idleIdxCurl = -rightIndexProx.rotation.y;
  const idlePinkyCurl = -rightPinkyProx.rotation.y;
  assert.ok(
    idlePinkyCurl > idleIdxCurl + 0.55,
    `Expected overwritten relaxed preset in idle (index=${idleIdxCurl.toFixed(2)}, pinky=${idlePinkyCurl.toFixed(2)})`
  );

  // Holding an object or playing 'hold' engages overwritten 'grip' preset (index=0.05, pinky=0.90)
  for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'hold', 1);
  const holdIdxCurl = -rightIndexProx.rotation.y;
  const holdPinkyCurl = -rightPinkyProx.rotation.y;
  assert.ok(
    holdIdxCurl < 0.25 && holdPinkyCurl > holdIdxCurl + 0.65,
    `Expected overwritten grip preset in hold slot (index=${holdIdxCurl.toFixed(2)}, pinky=${holdPinkyCurl.toFixed(2)})`
  );

  // With held prop collision clearance active, pinky still wraps tightly while overwritten index remains uncurled
  rigCtrl.setHeldHand('right');
  for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'hold', 1);
  const propIdxCurl = -rightIndexProx.rotation.y;
  const propPinkyCurl = -rightPinkyProx.rotation.y;
  assert.ok(
    propIdxCurl < 0.25 && propPinkyCurl > propIdxCurl + 0.65,
    `Expected overwritten grip preset when holding prop (index=${propIdxCurl.toFixed(2)}, pinky=${propPinkyCurl.toFixed(2)})`
  );

  // Punch engages overwritten 'fist' preset (index=0.95 curled, pinky=0.12 extended)
  rigCtrl.setHeldHand('none');
  for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'punch', 1);
  const punchIdxCurl = -rightIndexProx.rotation.y;
  const punchPinkyCurl = -rightPinkyProx.rotation.y;
  assert.ok(
    punchIdxCurl > punchPinkyCurl + 0.65,
    `Expected overwritten fist preset in punch slot (index=${punchIdxCurl.toFixed(2)}, pinky=${punchPinkyCurl.toFixed(2)})`
  );
});

test('negative wide-open hand leeway (-0.5) opens palm, splays fingers wider, abducts thumb past bind pose, and drives GLB skeletal hands', () => {
  // 1. normalizeHandPoseState accepts -0.5 and clamps below HAND_BEND_MIN
  const wideNorm = normalizeHandPoseState(-0.5);
  assert.equal(wideNorm.fingerBend, HAND_BEND_MIN);
  assert.equal(wideNorm.thumbBend, HAND_BEND_MIN);
  assert.equal(wideNorm.indexBend, HAND_BEND_MIN);
  assert.equal(wideNorm.pinkyBend, HAND_BEND_MIN);
  const overClamped = normalizeHandPoseState(-2.0);
  assert.equal(overClamped.fingerBend, HAND_BEND_MIN);

  // 2. Sculpted 5-finger hand: compare bind (0) vs wide-open (-0.5)
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 22, false);
  const targets = collectSculptedHandTargets(built.root);
  const right = targets.right!;
  assert.ok(right && right.thumbDistal && right.fingersProximals.length === 4 && right.fingersDistals.length === 4);

  applySculptedHandGripPose(targets, 0, 0);
  built.root.updateMatrixWorld(true);
  const bindIndexTip = getWorldTipOfLocalEnd(right.fingersDistals[0], 0.035);
  const bindPinkyTip = getWorldTipOfLocalEnd(right.fingersDistals[3], 0.035);
  const bindThumbTip = getWorldTipOfLocalEnd(right.thumbDistal, 0.032);
  const bindWebSpan = bindIndexTip.distanceTo(bindThumbTip);
  const bindPalmSpan = bindIndexTip.distanceTo(bindPinkyTip);

  applySculptedHandGripPose(targets, -0.5, -0.5);
  built.root.updateMatrixWorld(true);
  const wideIndexTip = getWorldTipOfLocalEnd(right.fingersDistals[0], 0.035);
  const widePinkyTip = getWorldTipOfLocalEnd(right.fingersDistals[3], 0.035);
  const wideThumbTip = getWorldTipOfLocalEnd(right.thumbDistal, 0.032);
  const wideWebSpan = wideIndexTip.distanceTo(wideThumbTip);
  const widePalmSpan = wideIndexTip.distanceTo(widePinkyTip);

  // Dorsal hyper-extension backward (positive Y rotation, opposite negative curl) on proximals & distals
  const totalIdxProxY = right.fingers!.rotation.y + right.fingersProximals[0].rotation.y;
  assert.ok(
    totalIdxProxY > 0.35 && right.fingersDistals[0].rotation.y > 0.2,
    `Expected dorsal hyper-extension at -0.5, got prox=${totalIdxProxY.toFixed(3)}, dist=${right.fingersDistals[0].rotation.y.toFixed(3)}`
  );
  // Wider palm fan & thumb abduction web space compared to bind pose (0)
  assert.ok(
    widePalmSpan > bindPalmSpan + 0.015,
    `Expected wide-open fingers to fan noticeably wider than bind pose (${bindPalmSpan.toFixed(4)}m -> ${widePalmSpan.toFixed(4)}m)`
  );
  assert.ok(
    wideWebSpan > bindWebSpan + 0.01,
    `Expected wide-open thumb-to-index web span to exceed bind pose (${bindWebSpan.toFixed(4)}m -> ${wideWebSpan.toFixed(4)}m)`
  );

  // 3. Individual finger negative extension alongside curled siblings (index=-0.5, middle=1.0)
  applySculptedHandGripPose(
    targets,
    {
      fingerBend: 0.2,
      thumbBend: -0.5,
      indexBend: -0.5,
      middleBend: 1.0,
      ringBend: 0.5,
      pinkyBend: -0.5,
    },
    0
  );
  const indIdxProxY = right.fingers!.rotation.y + right.fingersProximals[0].rotation.y;
  const indMidProxY = right.fingers!.rotation.y + right.fingersProximals[1].rotation.y;
  const indPinkyProxY = right.fingers!.rotation.y + right.fingersProximals[3].rotation.y;
  assert.ok(indIdxProxY > 0.35, `Expected independent wide-open index proximal, got ${indIdxProxY.toFixed(3)}`);
  assert.ok(-indMidProxY > 0.9, `Expected curled middle proximal, got ${(-indMidProxY).toFixed(3)}`);
  assert.ok(indPinkyProxY > 0.35, `Expected independent wide-open pinky proximal, got ${indPinkyProxY.toFixed(3)}`);

  // 4. Keyframe interpolation preserves negative values smoothly across -0.5 .. +0.5
  const negPreset: CustomMotionPreset = {
    id: 'wide-open-interp',
    name: 'Wide Open',
    slot: 'idle',
    duration: 1,
    loop: false,
    easing: 'linear',
    updatedAt: '2026-12-16T00:00:00Z',
    keyframes: [
      {
        id: 'k0',
        time: 0,
        bones: {},
        handPoses: {
          right: {
            fingerBend: -0.5,
            thumbBend: -0.5,
            indexBend: -0.5,
            middleBend: -0.5,
            ringBend: -0.5,
            pinkyBend: -0.5,
          },
        },
      },
      {
        id: 'k1',
        time: 1,
        bones: {},
        handPoses: {
          right: {
            fingerBend: 0.5,
            thumbBend: 0.5,
            indexBend: 0.5,
            middleBend: 0.5,
            ringBend: 0.5,
            pinkyBend: 0.5,
          },
        },
      },
    ],
  };
  const atQuarter = sampleMotionHandPosesAtTime(negPreset, 0.25);
  assert.ok(atQuarter?.right);
  assert.ok(Math.abs(atQuarter.right.fingerBend - -0.25) < 0.02);
  assert.ok(Math.abs((atQuarter.right.pinkyBend ?? 0) - -0.25) < 0.02);

  // 5. Imported GLB skeletal hand extends dorsally (+Y in T-pose) & widens palm fan at -0.5
  const charRoot = new THREE.Group();
  const modelRoot = new THREE.Group();
  charRoot.add(modelRoot);
  const hips = new THREE.Bone();
  hips.name = 'mixamorigHips';
  modelRoot.add(hips);
  const rightHand = new THREE.Bone();
  rightHand.name = 'mixamorigRightHand';
  rightHand.position.set(-0.6, 1.3, 0);
  hips.add(rightHand);

  const buildChain = (prefix: string, offsetZ: number) => {
    const b1 = new THREE.Bone();
    b1.name = `${prefix}1`;
    b1.position.set(-0.08, 0, offsetZ);
    const b2 = new THREE.Bone();
    b2.name = `${prefix}2`;
    b2.position.set(-0.04, 0, 0);
    const b3 = new THREE.Bone();
    b3.name = `${prefix}3`;
    b3.position.set(-0.03, 0, 0);
    rightHand.add(b1);
    b1.add(b2);
    b2.add(b3);
    return [b1, b2, b3];
  };
  const skThumb = buildChain('mixamorigRightHandThumb', 0.04);
  const skIndex = buildChain('mixamorigRightHandIndex', 0.03);
  buildChain('mixamorigRightHandMiddle', 0.01);
  buildChain('mixamorigRightHandRing', -0.01);
  const skPinky = buildChain('mixamorigRightHandPinky', -0.03);

  const skelCtrl = new ProceduralRigController(
    charRoot,
    modelRoot,
    createDefaultRigSettings(inspectModelSkeleton(modelRoot), false)
  );

  skelCtrl.resetToRestPose();
  skelCtrl.setHandTestOverride({ right: normalizeHandPoseState(0) });
  skelCtrl.applyBindPoseHandTest();
  charRoot.updateMatrixWorld(true);
  const skBindIdxPos = skIndex[2].getWorldPosition(new THREE.Vector3());
  const skBindPinkyPos = skPinky[2].getWorldPosition(new THREE.Vector3());
  const skBindThumbPos = skThumb[2].getWorldPosition(new THREE.Vector3());
  const skBindPalmSpan = skBindIdxPos.distanceTo(skBindPinkyPos);

  skelCtrl.resetToRestPose();
  skelCtrl.setHandTestOverride({ right: normalizeHandPoseState(-0.5) });
  skelCtrl.applyBindPoseHandTest();
  charRoot.updateMatrixWorld(true);
  const skWideIdxPos = skIndex[2].getWorldPosition(new THREE.Vector3());
  const skWidePinkyPos = skPinky[2].getWorldPosition(new THREE.Vector3());
  const skWideThumbPos = skThumb[2].getWorldPosition(new THREE.Vector3());
  const skWidePalmSpan = skWideIdxPos.distanceTo(skWidePinkyPos);

  assert.ok(
    skWideIdxPos.y > skBindIdxPos.y + 0.015,
    `Expected GLB index tip to extend dorsally (+Y) at -0.5 (${skBindIdxPos.y.toFixed(4)} -> ${skWideIdxPos.y.toFixed(4)})`
  );
  assert.ok(
    skWideThumbPos.y > skBindThumbPos.y + 0.012,
    `Expected GLB thumb tip to extend/open upward at -0.5 (${skBindThumbPos.y.toFixed(4)} -> ${skWideThumbPos.y.toFixed(4)})`
  );
  assert.ok(
    skWidePalmSpan > skBindPalmSpan + 0.015,
    `Expected GLB index-to-pinky palm span to widen at -0.5 (${skBindPalmSpan.toFixed(4)} -> ${skWidePalmSpan.toFixed(4)})`
  );
});

test('Mixamo T-pose clip import and legacy v1 presets play on A-pose and T-pose rigs without inward arm/wrist twist', () => {
  // Build a humanoid rig helper parameterized by arm angle from -Y down (88 deg = T-pose, 28 deg = Nigel A-pose)
  const buildHumanoidRig = (armDegFromDown: number, rotateModel180 = false) => {
    const charRoot = new THREE.Group();
    const modelRoot = new THREE.Group();
    if (rotateModel180) {
      modelRoot.rotation.y = Math.PI;
    }
    charRoot.add(modelRoot);

    const hips = new THREE.Bone();
    hips.name = 'mixamorigHips';
    hips.position.set(0, 0.95, 0);
    modelRoot.add(hips);

    const spine = new THREE.Bone();
    spine.name = 'mixamorigSpine';
    spine.position.set(0, 0.14, 0);
    hips.add(spine);

    const chest = new THREE.Bone();
    chest.name = 'mixamorigSpine2';
    chest.position.set(0, 0.24, 0);
    spine.add(chest);

    const head = new THREE.Bone();
    head.name = 'mixamorigHead';
    head.position.set(0, 0.22, 0);
    chest.add(head);

    const buildArmSide = (side: 'Left' | 'Right', sideSign: 1 | -1) => {
      // Character space: +X Left, -X Right when facing +Z (if modelRoot is rotated 180 deg, local coords flip X/Z so world stays +X Left / -Z? Wait: inspectModelSkeleton normalizes!)
      const theta = THREE.MathUtils.degToRad(armDegFromDown);
      const ax = sideSign * Math.sin(theta);
      const ay = -Math.cos(theta);

      const shoulder = new THREE.Bone();
      shoulder.name = `mixamorig${side}Shoulder`;
      shoulder.position.set(sideSign * 0.08, 0.16, 0);
      chest.add(shoulder);

      const upper = new THREE.Bone();
      upper.name = `mixamorig${side}Arm`;
      upper.position.set(sideSign * 0.1, 0, 0);
      // Orient upper arm so local -Y points down at bindPose, wait: orient local +X along (ax, ay, 0) OR align bind quat with R_Z(sideSign * theta)
      upper.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), sideSign * theta);
      shoulder.add(upper);

      const lower = new THREE.Bone();
      lower.name = `mixamorig${side}ForeArm`;
      lower.position.set(0, -0.28, 0);
      upper.add(lower);

      const hand = new THREE.Bone();
      hand.name = `mixamorig${side}Hand`;
      hand.position.set(0, -0.26, 0);
      lower.add(hand);

      const footProbe = new THREE.Bone();
      footProbe.name = `mixamorig${side}HandEnd`;
      footProbe.position.set(0, -0.1, 0);
      hand.add(footProbe);

      return { upper, lower, hand, footProbe, ax, ay };
    };

    const left = buildArmSide('Left', 1);
    const right = buildArmSide('Right', -1);

    // Legs so inspectModelSkeleton classifies humanoid cleanly
    const lLeg = new THREE.Bone();
    lLeg.name = 'mixamorigLeftUpLeg';
    lLeg.position.set(0.1, -0.06, 0);
    hips.add(lLeg);
    const lFoot = new THREE.Bone();
    lFoot.name = 'mixamorigLeftFoot';
    lFoot.position.set(0, -0.84, 0);
    lLeg.add(lFoot);

    const rLeg = new THREE.Bone();
    rLeg.name = 'mixamorigRightUpLeg';
    rLeg.position.set(-0.1, -0.06, 0);
    hips.add(rLeg);
    const rFoot = new THREE.Bone();
    rFoot.name = 'mixamorigRightFoot';
    rFoot.position.set(0, -0.84, 0);
    rLeg.add(rFoot);

    charRoot.updateMatrixWorld(true);
    return { charRoot, modelRoot, spine, left, right };
  };

  // 1. Create a Mixamo T-pose source clip ("Picking Up"):
  //    At t=0.5s, torso leans forward 35 deg, upper arms hang straight down (-Y: R_Z(-90) on Left, R_Z(+90) on Right),
  //    elbows flex forward (+Z) by 75 deg in T-pose parent frame (R_Y(-75) on Left, R_Y(+75) on Right), wrists remain neutral.
  const mixSourceRig = buildHumanoidRig(90, false);
  const srcInfo = inspectModelSkeleton(mixSourceRig.modelRoot);
  const srcArmAngle =
    measureArmAngleFromDownDeg(
      mixSourceRig.modelRoot,
      [mixSourceRig.left.upper, mixSourceRig.left.lower, mixSourceRig.right.upper, mixSourceRig.right.lower],
      srcInfo.autoBoneMap
    ) ?? 90;
  assert.ok(Math.abs(srcArmAngle - 90) < 2, `Expected 90 deg T-pose source, got ${srcArmAngle}`);

  const qSpineFwd = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    THREE.MathUtils.degToRad(35)
  );
  // Reach arms straight down & slightly forward (R_X(-45) in char space on top of R_Z(∓90) from T-pose)
  const qLeftArmReach = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-45))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2))
    .multiply(mixSourceRig.left.upper.quaternion);
  const qRightArmReach = new THREE.Quaternion()
    .setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-45))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2))
    .multiply(mixSourceRig.right.upper.quaternion);
  // Forearm local axis runs along (0, -1, 0); in T-pose (upper = R_Z(±90)), local R_X(-75) bends the elbow +75 deg forward (+Z)!
  const qForeFwdLocal = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(1, 0, 0),
    THREE.MathUtils.degToRad(-75)
  );

  const qIdent = new THREE.Quaternion();
  const times = [0, 0.5, 1.0];
  const quatTrack = (boneName: string, midQ: THREE.Quaternion) =>
    new THREE.QuaternionKeyframeTrack(
      `${boneName}.quaternion`,
      times,
      [
        qIdent.x, qIdent.y, qIdent.z, qIdent.w,
        midQ.x, midQ.y, midQ.z, midQ.w,
        qIdent.x, qIdent.y, qIdent.z, qIdent.w,
      ]
    );
  const upperQuatTrack = (bone: THREE.Bone, midQ: THREE.Quaternion) =>
    new THREE.QuaternionKeyframeTrack(
      `${bone.name}.quaternion`,
      times,
      [
        bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w,
        midQ.x, midQ.y, midQ.z, midQ.w,
        bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w,
      ]
    );

  const clip = new THREE.AnimationClip('Picking Up', 1.0, [
    quatTrack('mixamorigSpine', qSpineFwd),
    upperQuatTrack(mixSourceRig.left.upper, qLeftArmReach),
    upperQuatTrack(mixSourceRig.right.upper, qRightArmReach),
    quatTrack('mixamorigLeftForeArm', qForeFwdLocal),
    quatTrack('mixamorigRightForeArm', qForeFwdLocal),
  ]);

  const parsedSource: ParsedMotionSource = {
    fileName: 'Picking Up.fbx',
    format: 'fbx',
    root: mixSourceRig.modelRoot,
    clips: [clip],
    diagnostics: [{ name: 'Picking Up', duration: 1.0, trackCount: clip.tracks.length, hasMotion: true }],
    skeletonInfo: srcInfo,
    sourceArmAngleFromDownDeg: srcArmAngle,
  };

  const converted = convertClipToMotionPreset({
    source: parsedSource,
    clipIndex: 0,
    name: 'Picking Up',
    slot: 'interact',
    universalLibrary: true,
    targetKeyframes: 9,
  });
  assert.equal(converted.preset.armFrameVersion, 2);

  // Measure forearm forward reach & inward palm twist on both Nigel-style 28 deg A-pose & 88 deg T-pose rigs
  const assertCleanPickUpPose = (armDeg: number, rotate180: boolean, preset: CustomMotionPreset, label: string) => {
    const rig = buildHumanoidRig(armDeg, rotate180);
    const info = inspectModelSkeleton(rig.modelRoot);
    const settings = createDefaultRigSettings(info, true);
    if (rotate180) {
      // Align modelRoot facing like gltfAssetManager does when suggestedFacingOffsetDeg = 180
      rig.modelRoot.rotation.y = Math.PI + THREE.MathUtils.degToRad(info.suggestedFacingOffsetDeg ?? 0);
      rig.charRoot.updateMatrixWorld(true);
    }
    const ctrl = new ProceduralRigController(rig.charRoot, rig.modelRoot, settings);
    ctrl.evaluatePresetPreviewAtTime(preset, 0.5);
    rig.charRoot.updateMatrixWorld(true);

    // Forearm world direction (elbow -> hand) must point forward (+Z) and downward (-Y), NOT sideways!
    const pElbowL = rig.left.lower.getWorldPosition(new THREE.Vector3());
    const pHandL = rig.left.hand.getWorldPosition(new THREE.Vector3());
    const dirForeL = pHandL.sub(pElbowL).normalize();

    const pElbowR = rig.right.lower.getWorldPosition(new THREE.Vector3());
    const pHandR = rig.right.hand.getWorldPosition(new THREE.Vector3());
    const dirForeR = pHandR.sub(pElbowR).normalize();

    assert.ok(
      dirForeL.z > 0.72 && Math.abs(dirForeL.x) < 0.25,
      `${label}: expected left forearm bent cleanly forward (+Z), got (${dirForeL.toArray().map((n) => n.toFixed(2))})`
    );
    assert.ok(
      dirForeR.z > 0.72 && Math.abs(dirForeR.x) < 0.25,
      `${label}: expected right forearm bent cleanly forward (+Z), got (${dirForeR.toArray().map((n) => n.toFixed(2))})`
    );

    // Check hand axial twist! For upper arm down + elbow bent forward, anatomical palm inward axis (local -X on left, +X on right)
    // must remain pointing strongly inward (|palm.x| > 0.75) rather than twisted backward/sideways!
    const qHandL = rig.left.hand.getWorldQuaternion(new THREE.Quaternion());
    const palmInwardL = new THREE.Vector3(-1, 0, 0).applyQuaternion(qHandL).normalize();
    const qHandR = rig.right.hand.getWorldQuaternion(new THREE.Quaternion());
    const palmInwardR = new THREE.Vector3(1, 0, 0).applyQuaternion(qHandR).normalize();

    assert.ok(
      palmInwardL.x < -0.75 && Math.abs(palmInwardL.y) < 0.35,
      `${label}: left hand/arm twisted! Expected palm facing inward (-X), got (${palmInwardL.toArray().map((n) => n.toFixed(2))})`
    );
    assert.ok(
      palmInwardR.x > 0.75 && Math.abs(palmInwardR.y) < 0.35,
      `${label}: right hand/arm twisted! Expected palm facing inward (+X), got (${palmInwardR.toArray().map((n) => n.toFixed(2))})`
    );
  };

  assertCleanPickUpPose(28, false, converted.preset, 'v2 on 28deg A-pose');
  assertCleanPickUpPose(88, false, converted.preset, 'v2 on 88deg T-pose');

  // 2. Legacy v1 Mixamo preset (no armFrameVersion, raw Mixamo T-pose ry = ±75 in leftLowerArm/rightLowerArm)
  //    Simulates clips already uploaded into user's IndexedDB before this fix!
  const legacyV1PickingUp: CustomMotionPreset = {
    id: 'legacy-v1-pickup',
    name: 'Picking Up',
    slot: 'interact',
    category: 'custom',
    duration: 6.0,
    loop: true,
    easing: 'smooth',
    sourceType: 'mixamo',
    sourceFormat: 'fbx',
    canonicalArmRestDeg: 0,
    updatedAt: '2026-12-19T00:00:00Z',
    keyframes: [
      { id: 'k0', time: 0, bones: {} },
      {
        id: 'k1',
        time: 0.5,
        bones: {
          spine: [35, 0, 0],
          leftUpperArm: [-45, 0, 0],
          rightUpperArm: [-45, 0, 0],
          leftLowerArm: [0, -75, 0],
          rightLowerArm: [0, 75, 0],
        },
      },
      { id: 'k2', time: 1, bones: {} },
    ],
  };

  assertCleanPickUpPose(28, false, legacyV1PickingUp, 'legacy v1 Mixamo on 28deg A-pose');
  assertCleanPickUpPose(88, false, legacyV1PickingUp, 'legacy v1 Mixamo on 88deg T-pose');
});

test('Hand/Grip Modify controller bends wrist forward/backward, rotates wrist, opens/closes grip, and poses individual fingers during animation preview', () => {
  // 1. Sculpted hand rig
  const doc = createCharacterPresetDoc('standardHumanoid');
  doc.handStyle = 'fingers5';
  const built = buildCharacterRigAndMesh(doc, 41, false);
  const holder = new THREE.Group();
  holder.add(built.root);
  const info = inspectModelSkeleton(built.root);
  const rigSettings = computeCharacterMakerRigSettings(
    doc,
    createDefaultRigSettings(info, false),
    undefined,
    true
  );
  const ctrl = new ProceduralRigController(holder, built.root, rigSettings);
  const rightHandRoot = built.root.getObjectByName('RightSculptedHand')!;
  const rightFingers = built.root.getObjectByName('RightHandFingers')!;

  const idlePreset: CustomMotionPreset = {
    id: 'test-hand-cal-preset',
    name: 'Test Idle',
    slot: 'idle',
    category: 'custom',
    duration: 1.0,
    loop: true,
    easing: 'smooth',
    sourceType: 'custom',
    updatedAt: '2026-12-19T00:00:00Z',
    keyframes: [
      { id: 'k0', time: 0, bones: {} },
      { id: 'k1', time: 1, bones: {} },
    ],
  };

  // Baseline uncalibrated pose
  ctrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {});
  const baseAxes = readHandWorldAxes(rightHandRoot, 1);

  // Bend Forward (+45 deg): distal fingers tilt toward inner palm (+baseAxes.palm)
  ctrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    rightWristBendDeg: 45,
  });
  const fwdAxes = readHandWorldAxes(rightHandRoot, 1);
  assert.ok(
    fwdAxes.distal.dot(baseAxes.palm) > 0.5,
    `Expected +45deg wrist bend to flex fingers toward palm, dot=${fwdAxes.distal.dot(baseAxes.palm).toFixed(3)}`
  );

  // Bend Backward (-45 deg): distal fingers tilt away from palm (-baseAxes.palm)
  ctrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    rightWristBendDeg: -45,
  });
  const backAxes = readHandWorldAxes(rightHandRoot, 1);
  assert.ok(
    backAxes.distal.dot(baseAxes.palm) < -0.5,
    `Expected -45deg wrist bend to extend fingers toward back of hand, dot=${backAxes.distal.dot(baseAxes.palm).toFixed(3)}`
  );

  // Pure wrist rotation (+90 deg): turns palm ~90 deg around forearm axis
  ctrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    rightWristRotateDeg: 90,
  });
  const pureRotAxes = readHandWorldAxes(rightHandRoot, 1);
  const pureRotDeg = THREE.MathUtils.radToDeg(baseAxes.palm.angleTo(pureRotAxes.palm));
  assert.ok(
    pureRotDeg > 85 && pureRotDeg < 95,
    `Expected +90deg pure wrist rotation to turn palm ~90deg, got ${pureRotDeg.toFixed(1)} deg`
  );

  // Bend Forward (45 deg) + Rotate 90 deg around forearm: acos(cos^2 45) = 60.0 deg 3D palm arc
  ctrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    rightWristBendDeg: 45,
    rightWristRotateDeg: 90,
  });
  const rotAxes = readHandWorldAxes(rightHandRoot, 1);
  const rotPalmAngleDeg = THREE.MathUtils.radToDeg(fwdAxes.palm.angleTo(rotAxes.palm));
  assert.ok(
    rotPalmAngleDeg > 55 && rotPalmAngleDeg < 65,
    `Expected 45deg bend + 90deg forearm rotation to turn palm ~60deg in 3D, got ${rotPalmAngleDeg.toFixed(1)} deg`
  );

  // Sculpted Grip Open (-0.5) vs Grip Closed (1.0) in preview
  ctrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: { right: normalizeHandPoseState(-0.5) },
  });
  const openCurl = -rightFingers.rotation.y;
  ctrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: { right: normalizeHandPoseState(1.0) },
  });
  const closedCurl = -rightFingers.rotation.y;
  assert.ok(
    openCurl < -0.15 && closedCurl > 0.9,
    `Expected preview grip open (${openCurl.toFixed(3)}) < -0.15 and closed (${closedCurl.toFixed(3)}) > 0.9`
  );

  // 2. Custom GLB skeletal hand rig (Mixamo-named finger chains + T-pose downward palm)
  const charRoot = new THREE.Group();
  const modelRoot = new THREE.Group();
  charRoot.add(modelRoot);
  const hips = new THREE.Bone();
  hips.name = 'mixamorigHips';
  modelRoot.add(hips);
  const rightHand = new THREE.Bone();
  rightHand.name = 'mixamorigRightHand';
  rightHand.position.set(-0.6, 1.3, 0);
  hips.add(rightHand);

  const buildChain = (prefix: string, offsetZ: number) => {
    const b1 = new THREE.Bone();
    b1.name = `${prefix}1`;
    b1.position.set(-0.08, 0, offsetZ);
    const b2 = new THREE.Bone();
    b2.name = `${prefix}2`;
    b2.position.set(-0.04, 0, 0);
    const b3 = new THREE.Bone();
    b3.name = `${prefix}3`;
    b3.position.set(-0.03, 0, 0);
    rightHand.add(b1);
    b1.add(b2);
    b2.add(b3);
    return [b1, b2, b3];
  };
  const skThumb = buildChain('mixamorigRightHandThumb', 0.04);
  const skIndex = buildChain('mixamorigRightHandIndex', 0.03);
  const skMiddle = buildChain('mixamorigRightHandMiddle', 0.01);
  buildChain('mixamorigRightHandRing', -0.01);
  buildChain('mixamorigRightHandPinky', -0.03);

  const skelCtrl = new ProceduralRigController(
    charRoot,
    modelRoot,
    createDefaultRigSettings(inspectModelSkeleton(modelRoot), false)
  );

  // Baseline GLB finger tip position
  skelCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {});
  charRoot.updateMatrixWorld(true);
  const skBaseMid = skMiddle[2].getWorldPosition(new THREE.Vector3());

  // Wrist Bend Forward (+45 deg): in T-pose (palm downward -Y), index/middle tip drops downward (-Y)
  skelCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, { rightWristBendDeg: 45 });
  charRoot.updateMatrixWorld(true);
  const skFwdMid = skMiddle[2].getWorldPosition(new THREE.Vector3());
  assert.ok(
    skFwdMid.y < skBaseMid.y - 0.05,
    `Expected GLB +45deg wrist bend to flex toward palm (-Y), ${skBaseMid.y.toFixed(3)} -> ${skFwdMid.y.toFixed(3)}`
  );

  // Wrist Bend Backward (-45 deg): tip lifts upward (+Y)
  skelCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, { rightWristBendDeg: -45 });
  charRoot.updateMatrixWorld(true);
  const skBackMid = skMiddle[2].getWorldPosition(new THREE.Vector3());
  assert.ok(
    skBackMid.y > skBaseMid.y + 0.05,
    `Expected GLB -45deg wrist bend to extend dorsally (+Y), ${skBaseMid.y.toFixed(3)} -> ${skBackMid.y.toFixed(3)}`
  );

  // Mixed per-finger calibration: index curled (+1.0), middle extended (-0.5), thumb extended (-0.5)
  skelCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: {
      right: {
        fingerBend: 0.2,
        thumbBend: -0.5,
        indexBend: 1.0,
        middleBend: -0.5,
        ringBend: 0.5,
        pinkyBend: 0.8,
      },
    },
  });
  charRoot.updateMatrixWorld(true);
  const mixedIdxTip = skIndex[2].getWorldPosition(new THREE.Vector3());
  const mixedMidTip = skMiddle[2].getWorldPosition(new THREE.Vector3());
  const mixedThumbTip = skThumb[2].getWorldPosition(new THREE.Vector3());
  assert.ok(
    mixedIdxTip.y < skBaseMid.y - 0.04 && mixedMidTip.y > skBaseMid.y + 0.015,
    `Expected independent index curl (${mixedIdxTip.y.toFixed(3)}) below rest & middle extend (${mixedMidTip.y.toFixed(3)}) above rest (${skBaseMid.y.toFixed(3)})`
  );
  assert.ok(
    mixedThumbTip.y > skBaseMid.y + 0.01,
    `Expected extended thumb tip (${mixedThumbTip.y.toFixed(3)}) above rest (${skBaseMid.y.toFixed(3)})`
  );
});

test('CC4/CC5 5-finger rig with InHand metacarpals, Mid/Ring bones, arched rest pose, generic Finger_1..5, and mirrored bones curls all fingers cohesively', () => {
  const idlePreset: CustomMotionPreset = {
    id: 'test-cc5-fingers',
    name: 'Test Idle',
    slot: 'idle',
    category: 'custom',
    duration: 1.0,
    loop: true,
    easing: 'smooth',
    sourceType: 'custom',
    updatedAt: '2026-12-19T00:00:00Z',
    keyframes: [
      { id: 'k0', time: 0, bones: {} },
      { id: 'k1', time: 1, bones: {} },
    ],
  };

  // 1. CC_Base right hand hanging -Y with palm facing forward (+Z), thumb on outer -X side,
  //    InHand metacarpal bridge bones, arched rest-pose phalanges, and one mirrored (-X scale) bone.
  const charRoot = new THREE.Group();
  const modelRoot = new THREE.Group();
  charRoot.add(modelRoot);

  const hips = new THREE.Bone();
  hips.name = 'CC_Base_Hip';
  modelRoot.add(hips);

  const forearm = new THREE.Bone();
  forearm.name = 'CC_Base_R_Forearm';
  forearm.position.set(-0.22, 1.0, 0);
  hips.add(forearm);

  const rHand = new THREE.Bone();
  rHand.name = 'CC_Base_R_Hand';
  rHand.position.set(-0.02, -0.25, 0);
  forearm.add(rHand);

  // Thumb positioned on outer -X side, angled slightly forward (+Z) and down (-Y)
  const makeDigit = (
    parent: THREE.Bone,
    prefix: string,
    startOffset: THREE.Vector3,
    segVecs: THREE.Vector3[],
    mirrorX = false
  ) => {
    const b1 = new THREE.Bone();
    b1.name = `${prefix}1`;
    b1.position.copy(startOffset);
    if (mirrorX) b1.scale.set(-1, 1, 1);
    const b2 = new THREE.Bone();
    b2.name = `${prefix}2`;
    b2.position.copy(segVecs[0]).multiplyScalar(mirrorX ? -1 : 1);
    b2.position.set(
      mirrorX ? -segVecs[0].x : segVecs[0].x,
      segVecs[0].y,
      segVecs[0].z
    );
    const b3 = new THREE.Bone();
    b3.name = `${prefix}3`;
    b3.position.set(
      mirrorX ? -segVecs[1].x : segVecs[1].x,
      segVecs[1].y,
      segVecs[1].z
    );
    parent.add(b1);
    b1.add(b2);
    b2.add(b3);
    return [b1, b2, b3];
  };

  const thumb = makeDigit(
    rHand,
    'CC_Base_R_Thumb',
    new THREE.Vector3(-0.035, -0.02, 0.015),
    [new THREE.Vector3(-0.015, -0.025, 0.01), new THREE.Vector3(-0.01, -0.022, 0.008)]
  );

  // Metacarpal InHand bridges -> outer 3 phalanges (some pre-arched toward +Z in rest pose)
  const inHandIndex = new THREE.Bone();
  inHandIndex.name = 'CC_Base_R_InHandIndex';
  inHandIndex.position.set(-0.025, -0.04, 0.005);
  rHand.add(inHandIndex);
  const ccIndex = makeDigit(
    inHandIndex,
    'CC_Base_R_Index',
    new THREE.Vector3(-0.004, -0.045, 0.0),
    [new THREE.Vector3(0, -0.035, 0.005), new THREE.Vector3(0, -0.025, 0.012)]
  );

  const inHandMid = new THREE.Bone();
  inHandMid.name = 'CC_Base_R_InHandMid';
  inHandMid.position.set(-0.008, -0.04, 0.002);
  rHand.add(inHandMid);
  const ccMid = makeDigit(
    inHandMid,
    'CC_Base_R_Mid',
    new THREE.Vector3(0, -0.048, 0.0),
    [new THREE.Vector3(0, -0.03, 0.022), new THREE.Vector3(0, -0.018, 0.022)] // deeply arched rest pose
  );

  const inHandRing = new THREE.Bone();
  inHandRing.name = 'CC_Base_R_InHandRing';
  inHandRing.position.set(0.009, -0.04, 0.0);
  rHand.add(inHandRing);
  const ccRing = makeDigit(
    inHandRing,
    'CC_Base_R_Ring',
    new THREE.Vector3(0.002, -0.046, 0.0),
    [new THREE.Vector3(0, -0.036, 0.004), new THREE.Vector3(0, -0.026, 0.008)],
    true // reflected local X scale (det < 0)
  );

  const inHandPinky = new THREE.Bone();
  inHandPinky.name = 'CC_Base_R_InHandPinky';
  inHandPinky.position.set(0.025, -0.04, -0.002);
  rHand.add(inHandPinky);
  const ccPinky = makeDigit(
    inHandPinky,
    'CC_Base_R_Pinky',
    new THREE.Vector3(0.003, -0.042, 0.0),
    [new THREE.Vector3(0, -0.03, 0.005), new THREE.Vector3(0, -0.022, 0.01)]
  );

  const ccInfo = inspectModelSkeleton(modelRoot);
  const ccSettings = createDefaultRigSettings(ccInfo, false);
  assert.equal(
    ccSettings.boneMap.rightHand,
    'CC_Base_R_Hand',
    `Expected CC_Base_R_Hand as rightHand (not InHand*), got ${ccSettings.boneMap.rightHand}`
  );

  const ccCtrl = new ProceduralRigController(
    charRoot,
    modelRoot,
    ccSettings
  );

  ccCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {});
  charRoot.updateMatrixWorld(true);
  const restTips = [ccIndex[2], ccMid[2], ccRing[2], ccPinky[2]].map((b) =>
    b.getWorldPosition(new THREE.Vector3())
  );

  // Soft curl (0.35): all 4 fingers project cleanly forward (+Z) into palm with zero sideways split
  ccCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: { right: normalizeHandPoseState(0.35) },
  });
  charRoot.updateMatrixWorld(true);
  const midCurledTips = [ccIndex[2], ccMid[2], ccRing[2], ccPinky[2]].map((b) =>
    b.getWorldPosition(new THREE.Vector3())
  );
  for (let i = 0; i < 4; i++) {
    const dx = Math.abs(midCurledTips[i].x - restTips[i].x);
    const dz = midCurledTips[i].z - restTips[i].z;
    assert.ok(
      dz > 0.012 && dx < 0.005,
      `Finger #${i} at soft curl expected forward into palm (+Z) with minimal lateral split, dx=${dx.toFixed(4)}, dz=${dz.toFixed(4)}`
    );
  }

  // Tight fist (1.0): all 4 fingers tuck tightly up (+Y) into the palm without diverging sideways
  ccCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: { right: normalizeHandPoseState(1.0) },
  });
  charRoot.updateMatrixWorld(true);
  const curledTips = [ccIndex[2], ccMid[2], ccRing[2], ccPinky[2]].map((b) =>
    b.getWorldPosition(new THREE.Vector3())
  );
  for (let i = 0; i < 4; i++) {
    const dx = Math.abs(curledTips[i].x - restTips[i].x);
    const dy = curledTips[i].y - restTips[i].y;
    assert.ok(
      dy > 0.03 && dx < 0.012,
      `Finger #${i} at full fist expected tucked up (+Y) cleanly in palm plane, dx=${dx.toFixed(4)}, dy=${dy.toFixed(4)}`
    );
  }
  // InHand metacarpals must stay unrotated
  for (const bridge of [inHandIndex, inHandMid, inHandRing, inHandPinky]) {
    assert.ok(
      bridge.quaternion.angleTo(new THREE.Quaternion()) < 1e-4,
      `Expected metacarpal ${bridge.name} to remain stationary, angle=${bridge.quaternion.angleTo(new THREE.Quaternion()).toFixed(4)}`
    );
  }

  // Thumb must also respond to independent thumbBend
  ccCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: {
      right: {
        fingerBend: 0,
        thumbBend: 0,
        indexBend: 0,
        middleBend: 0,
        ringBend: 0,
        pinkyBend: 0,
      },
    },
  });
  charRoot.updateMatrixWorld(true);
  const thumbRest = thumb[2].getWorldPosition(new THREE.Vector3());
  ccCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: {
      right: {
        fingerBend: 0,
        thumbBend: 1.0,
        indexBend: 0,
        middleBend: 0,
        ringBend: 0,
        pinkyBend: 0,
      },
    },
  });
  charRoot.updateMatrixWorld(true);
  const thumbCurled = thumb[2].getWorldPosition(new THREE.Vector3());
  assert.ok(
    thumbCurled.x > thumbRest.x + 0.015,
    `Expected CC_Base thumb to curl inward (+X toward palm), ${thumbRest.x.toFixed(4)} -> ${thumbCurled.x.toFixed(4)}`
  );

  // 2. Generic numbered 5-finger rig (Finger_1..5 under rightHand, no thumb/index/mid/ring/pinky words)
  const gChar = new THREE.Group();
  const gModel = new THREE.Group();
  gChar.add(gModel);
  const gHips = new THREE.Bone();
  gHips.name = 'Hips';
  gModel.add(gHips);
  const gHand = new THREE.Bone();
  gHand.name = 'Hand_R';
  gHand.position.set(-0.25, 0.9, 0);
  gHips.add(gHand);

  const gDigits = [
    // Proximal/angled thumb
    makeDigit(gHand, 'Finger_1_', new THREE.Vector3(-0.03, -0.02, 0.01), [
      new THREE.Vector3(-0.015, -0.022, 0.008),
      new THREE.Vector3(-0.01, -0.02, 0.006),
    ]),
    makeDigit(gHand, 'Finger_2_', new THREE.Vector3(-0.025, -0.06, 0), [
      new THREE.Vector3(0, -0.03, 0),
      new THREE.Vector3(0, -0.025, 0),
    ]),
    makeDigit(gHand, 'Finger_3_', new THREE.Vector3(-0.008, -0.06, 0), [
      new THREE.Vector3(0, -0.035, 0),
      new THREE.Vector3(0, -0.025, 0),
    ]),
    makeDigit(gHand, 'Finger_4_', new THREE.Vector3(0.009, -0.06, 0), [
      new THREE.Vector3(0, -0.032, 0),
      new THREE.Vector3(0, -0.024, 0),
    ]),
    makeDigit(gHand, 'Finger_5_', new THREE.Vector3(0.025, -0.06, 0), [
      new THREE.Vector3(0, -0.028, 0),
      new THREE.Vector3(0, -0.02, 0),
    ]),
  ];

  const gCtrl = new ProceduralRigController(
    gChar,
    gModel,
    createDefaultRigSettings(inspectModelSkeleton(gModel), false)
  );
  gCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {});
  gChar.updateMatrixWorld(true);
  const gRestTips = gDigits.slice(1).map((d) => d[2].getWorldPosition(new THREE.Vector3()));

  // Pose index=+1.0, middle=1.0, ring=1.0, pinky=-0.5 -> radial-to-ulnar geometric order verified
  gCtrl.evaluatePresetPreviewAtTime(idlePreset, 0.5, {
    handPoses: {
      right: {
        fingerBend: 0.5,
        thumbBend: 0.8,
        indexBend: 1.0,
        middleBend: 1.0,
        ringBend: 1.0,
        pinkyBend: -0.5,
      },
    },
  });
  gChar.updateMatrixWorld(true);
  const gIdxTip = gDigits[1][2].getWorldPosition(new THREE.Vector3());
  const gPinkyTip = gDigits[4][2].getWorldPosition(new THREE.Vector3());
  assert.ok(
    gIdxTip.z > gRestTips[0].z + 0.02 && gPinkyTip.z < gRestTips[3].z - 0.008,
    `Expected generic Finger_2 (index) to curl +Z (${gIdxTip.z.toFixed(4)} vs ${gRestTips[0].z.toFixed(4)}) and Finger_5 (pinky) to extend -Z (${gPinkyTip.z.toFixed(4)} vs ${gRestTips[3].z.toFixed(4)})`
  );
});

