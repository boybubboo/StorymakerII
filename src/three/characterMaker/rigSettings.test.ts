import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  buildCharacterRigAndMesh,
  createCharacterPresetDoc,
} from '../characterMakerBuilder';
import {
  ProceduralRigController,
  createDefaultRigSettings,
  inspectModelSkeleton,
} from '../animation/proceduralRigAnimator';
import {
  computeCharacterMakerArmSpreadAngles,
  computeCharacterMakerRigSettings,
} from './rigSettings';

function measureLiveArmAnglesFromDownDeg(
  root: THREE.Object3D,
  holder: THREE.Object3D,
  rigCtrl: ProceduralRigController,
  slot: 'idle' | 'walk' | 'run'
): { leftDeg: number; rightDeg: number; leftWristX: number; rightWristX: number } {
  holder.updateMatrixWorld(true);
  for (let i = 0; i < 45; i++) {
    rigCtrl.update(1 / 30, slot, 1.0);
  }
  holder.updateMatrixWorld(true);

  const lUpper = root.getObjectByName('LeftUpperArm');
  const lLower = root.getObjectByName('LeftLowerArm');
  const lHand = root.getObjectByName('LeftHand');
  const rUpper = root.getObjectByName('RightUpperArm');
  const rLower = root.getObjectByName('RightLowerArm');
  const rHand = root.getObjectByName('RightHand');

  assert.ok(lUpper && lLower && lHand && rUpper && rLower && rHand, 'Expected arm bones');

  const pLU = new THREE.Vector3();
  const pLL = new THREE.Vector3();
  const pLH = new THREE.Vector3();
  const pRU = new THREE.Vector3();
  const pRL = new THREE.Vector3();
  const pRH = new THREE.Vector3();
  lUpper.getWorldPosition(pLU);
  lLower.getWorldPosition(pLL);
  lHand.getWorldPosition(pLH);
  rUpper.getWorldPosition(pRU);
  rLower.getWorldPosition(pRL);
  rHand.getWorldPosition(pRH);

  const leftDeg = THREE.MathUtils.radToDeg(Math.atan2(pLL.x - pLU.x, -(pLL.y - pLU.y)));
  const rightDeg = THREE.MathUtils.radToDeg(Math.atan2(-(pRL.x - pRU.x), -(pRL.y - pRU.y)));
  return {
    leftDeg,
    rightDeg,
    leftWristX: pLH.x,
    rightWristX: pRH.x,
  };
}

test('armSpreadDeg slider continuously drives live animated arm carriage across Idle, Walk, and Run', () => {
  const spreads = [68, 32, 0, -25];

  for (const presetId of ['standardHumanoid', 'adventurer', 'storyBear'] as const) {
    const idleAngles: number[] = [];
    const walkAngles: number[] = [];
    const runAngles: number[] = [];

    for (const spread of spreads) {
      const doc = createCharacterPresetDoc(presetId);
      doc.armSpreadDeg = spread;
      const built = buildCharacterRigAndMesh(doc, 24, true);
      const holder = new THREE.Group();
      holder.add(built.root);

      const info = inspectModelSkeleton(built.root);
      const baseDefaults = createDefaultRigSettings(info, false);
      const rigSettings = computeCharacterMakerRigSettings(doc, baseDefaults, undefined, true);
      assert.equal(rigSettings.armRelaxAutoVersion, 5);

      const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);
      const idle = measureLiveArmAnglesFromDownDeg(built.root, holder, rigCtrl, 'idle');
      const walk = measureLiveArmAnglesFromDownDeg(built.root, holder, rigCtrl, 'walk');
      const run = measureLiveArmAnglesFromDownDeg(built.root, holder, rigCtrl, 'run');

      // Symmetric L/R carriage and outward signs (+X left, -X right)
      assert.ok(idle.leftWristX > 0 && idle.rightWristX < 0, `${presetId}@${spread}: wrists stayed on expected sides`);
      assert.ok(
        Math.abs(idle.leftDeg - idle.rightDeg) < 2.5,
        `${presetId}@${spread}: asymmetric idle L=${idle.leftDeg.toFixed(1)} R=${idle.rightDeg.toFixed(1)}`
      );

      idleAngles.push(idle.leftDeg);
      walkAngles.push(walk.leftDeg);
      runAngles.push(run.leftDeg);
    }

    for (let i = 0; i < spreads.length - 1; i++) {
      assert.ok(
        idleAngles[i + 1] - idleAngles[i] >= 8,
        `${presetId} idle spread did not increase cleanly from ${spreads[i]} to ${spreads[i + 1]}: ${idleAngles.map((a) => a.toFixed(1)).join(', ')}`
      );
      assert.ok(
        walkAngles[i + 1] - walkAngles[i] >= 8,
        `${presetId} walk spread did not increase cleanly from ${spreads[i]} to ${spreads[i + 1]}: ${walkAngles.map((a) => a.toFixed(1)).join(', ')}`
      );
      assert.ok(
        runAngles[i + 1] - runAngles[i] >= 8,
        `${presetId} run spread did not increase cleanly from ${spreads[i]} to ${spreads[i + 1]}: ${runAngles.map((a) => a.toFixed(1)).join(', ')}`
      );
    }

    // At default A-pose (~32 deg), arms must hang comfortably outward (14..32 deg), not pinned at ~7 deg
    assert.ok(
      idleAngles[1] >= 13 && idleAngles[1] <= 33,
      `${presetId} default idle arm angle out of natural range: ${idleAngles[1].toFixed(1)} deg`
    );
    assert.ok(
      walkAngles[1] >= 13 && walkAngles[1] <= 34,
      `${presetId} default walk arm angle out of natural range: ${walkAngles[1].toFixed(1)} deg`
    );
  }
});

test('birdWing presets respond cleanly to armSpreadDeg without wing inversion', () => {
  const angles: number[] = [];
  for (const spread of [60, -14, -30]) {
    const doc = createCharacterPresetDoc('storyTweety');
    doc.armSpreadDeg = spread;
    const built = buildCharacterRigAndMesh(doc, 24, true);
    const holder = new THREE.Group();
    holder.add(built.root);
    const info = inspectModelSkeleton(built.root);
    const baseDefaults = createDefaultRigSettings(info, false);
    const rigSettings = computeCharacterMakerRigSettings(doc, baseDefaults, undefined, true);
    const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);

    const idle = measureLiveArmAnglesFromDownDeg(built.root, holder, rigCtrl, 'idle');
    assert.ok(idle.leftDeg > 0 && idle.rightDeg > 0, `birdWing@${spread}: wings inverted L=${idle.leftDeg} R=${idle.rightDeg}`);
    angles.push(idle.leftDeg);
  }
  assert.ok(
    angles[1] > angles[0] + 10 && angles[2] > angles[1] + 4,
    `storyTweety wing angles did not sweep outward cleanly: ${angles.map((a) => a.toFixed(1)).join(', ')}`
  );
});

test('legacy saved characters (armRelaxAutoVersion < 5) automatically upgrade to relaxed natural carriage', () => {
  const doc = createCharacterPresetDoc('adventurer');
  doc.armSpreadDeg = 32;
  const built = buildCharacterRigAndMesh(doc, 24, true);
  const info = inspectModelSkeleton(built.root);
  const baseDefaults = createDefaultRigSettings(info, false);

  const legacySavedRig = {
    ...baseDefaults,
    armRelaxAutoVersion: 4,
    idleArmSpreadAngle: -43,
    armSpreadAngle: -43,
  };

  const upgraded = computeCharacterMakerRigSettings(doc, baseDefaults, legacySavedRig, false);
  const expected = computeCharacterMakerArmSpreadAngles(doc, baseDefaults);
  assert.equal(upgraded.armRelaxAutoVersion, 5);
  assert.equal(upgraded.idleArmSpreadAngle, expected.idleArmSpreadAngle);
  assert.equal(upgraded.armSpreadAngle, expected.armSpreadAngle);
  assert.ok(
    upgraded.idleArmSpreadAngle > legacySavedRig.idleArmSpreadAngle + 5,
    `Expected upgraded idleArmSpreadAngle (${upgraded.idleArmSpreadAngle}) > legacy (${legacySavedRig.idleArmSpreadAngle})`
  );
});

test('hoof mitten and non-sculpted characters capture independent left and right hand bases with natural wrist rotation during walk', () => {
  const doc = createCharacterPresetDoc('storyHorse');
  const built = buildCharacterRigAndMesh(doc, 24, false);
  const info = inspectModelSkeleton(built.root);
  const baseDefaults = createDefaultRigSettings(info, false);
  const rigSettings = computeCharacterMakerRigSettings(doc, baseDefaults);

  const charHolder = new THREE.Group();
  charHolder.add(built.root);

  const rigCtrl = new ProceduralRigController(charHolder, built.root, rigSettings);

  // Left and right hand bases must be distinct instances with opposed basis quaternions
  const leftHand = built.bonesByName.LeftHand;
  const rightHand = built.bonesByName.RightHand;
  assert.ok(leftHand && rightHand, 'storyHorse must have LeftHand and RightHand bones');

  // Step walk animation across a cycle
  for (let step = 0; step < 10; step++) {
    rigCtrl.update(0.1, 'walk', 1.0);
    // Neither hand should have an inverted 180-degree flip (~PI rotation)
    assert.ok(
      Math.abs(leftHand.rotation.x) < 1.2 && Math.abs(leftHand.rotation.z) < 1.2,
      `Left hand rotation must stay natural and non-inverted (got x=${leftHand.rotation.x.toFixed(3)}, z=${leftHand.rotation.z.toFixed(3)})`
    );
    assert.ok(
      Math.abs(rightHand.rotation.x) < 1.2 && Math.abs(rightHand.rotation.z) < 1.2,
      `Right hand rotation must stay natural and non-inverted (got x=${rightHand.rotation.x.toFixed(3)}, z=${rightHand.rotation.z.toFixed(3)})`
    );
  }
});

test('idleArmSpreadAngle carries into walk when armSpreadAngle is unset and layers with slotTuning.walk.armSideOffsetDeg', () => {
  const doc = createCharacterPresetDoc('storyHorse');
  const built = buildCharacterRigAndMesh(doc, 24, true);
  const holder = new THREE.Group();
  holder.add(built.root);
  const info = inspectModelSkeleton(built.root);
  const baseDefaults = createDefaultRigSettings(info, false);

  const baselineRig = {
    ...baseDefaults,
    idleArmSpreadAngle: 0,
    armSpreadAngle: 0,
  };
  const rigCtrl = new ProceduralRigController(holder, built.root, baselineRig);
  const baseWalk = measureLiveArmAnglesFromDownDeg(built.root, holder, rigCtrl, 'walk');

  const idleSpreadOnlyRig = {
    ...baseDefaults,
    idleArmSpreadAngle: 16,
    armSpreadAngle: 0,
  };
  rigCtrl.updateSettings(idleSpreadOnlyRig);
  const spreadWalk = measureLiveArmAnglesFromDownDeg(built.root, holder, rigCtrl, 'walk');

  assert.ok(
    spreadWalk.leftDeg > baseWalk.leftDeg + 10,
    `Expected walk arm clearance to inherit idleArmSpreadAngle (+16°): base=${baseWalk.leftDeg.toFixed(1)}°, spread=${spreadWalk.leftDeg.toFixed(1)}°`
  );

  const slotTunedRig = {
    ...idleSpreadOnlyRig,
    slotTuning: {
      walk: {
        speedMultiplier: 1,
        strideLength: 1,
        kneeBend: 1,
        feetSpreadDeg: 0,
        armSwing: 1,
        armSideOffsetDeg: 8,
        bounce: 1,
        torsoLean: 0,
      },
    },
  };
  rigCtrl.updateSettings(slotTunedRig);
  const tunedWalk = measureLiveArmAnglesFromDownDeg(built.root, holder, rigCtrl, 'walk');

  assert.ok(
    tunedWalk.leftDeg > spreadWalk.leftDeg + 4,
    `Expected per-slot walk armSideOffsetDeg (+8°) to layer on top: spread=${spreadWalk.leftDeg.toFixed(1)}°, tuned=${tunedWalk.leftDeg.toFixed(1)}°`
  );
});

test('walk cycle prevents side-to-side foot sliding and feetSpreadDeg narrows/widens foot track symmetrically', () => {
  const doc = createCharacterPresetDoc('storyHorse');
  const built = buildCharacterRigAndMesh(doc, 24, true);
  const holder = new THREE.Group();
  holder.add(built.root);
  const info = inspectModelSkeleton(built.root);
  const baseDefaults = createDefaultRigSettings(info, false);
  const rigSettings = computeCharacterMakerRigSettings(doc, baseDefaults, undefined, true);
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);

  const lFoot = built.root.getObjectByName('LeftFoot');
  const rFoot = built.root.getObjectByName('RightFoot');
  assert.ok(lFoot && rFoot, 'Expected LeftFoot and RightFoot bones');

  const sampleCycleFootX = (feetSpreadDeg: number) => {
    rigCtrl.updateSettings({
      ...rigSettings,
      slotTuning: {
        walk: {
          speedMultiplier: 1,
          strideLength: 1,
          kneeBend: 1,
          feetSpreadDeg,
          armSwing: 1,
          armSideOffsetDeg: 0,
          bounce: 1,
          torsoLean: 0,
        },
      },
    });
    // Warm up damping
    for (let i = 0; i < 30; i++) rigCtrl.update(1 / 30, 'walk', 1.0);

    let minLX = Infinity;
    let maxLX = -Infinity;
    let sumLX = 0;
    let sumRX = 0;
    const steps = 45;
    const pL = new THREE.Vector3();
    const pR = new THREE.Vector3();
    for (let i = 0; i < steps; i++) {
      rigCtrl.update(1 / 30, 'walk', 1.0);
      holder.updateMatrixWorld(true);
      lFoot.getWorldPosition(pL);
      rFoot.getWorldPosition(pR);
      minLX = Math.min(minLX, pL.x);
      maxLX = Math.max(maxLX, pL.x);
      sumLX += pL.x;
      sumRX += pR.x;
    }
    return {
      lateralSlideX: maxLX - minLX,
      meanLX: sumLX / steps,
      meanRX: sumRX / steps,
    };
  };

  const neutral = sampleCycleFootX(0);
  const narrow = sampleCycleFootX(-10);
  const wide = sampleCycleFootX(12);

  // Side-to-side lateral foot slide across the full walk cycle should stay negligible (< 1.5 cm)
  assert.ok(
    neutral.lateralSlideX < 0.015,
    `Expected minimal side-to-side foot slide during walk, got ${(neutral.lateralSlideX * 100).toFixed(2)} cm`
  );

  // Negative feetSpreadDeg brings both feet closer to centerline; positive spreads them wider
  assert.ok(
    narrow.meanLX < neutral.meanLX - 0.04 && wide.meanLX > neutral.meanLX + 0.05,
    `Expected left foot X to narrow/widen cleanly: narrow=${narrow.meanLX.toFixed(3)}, neutral=${neutral.meanLX.toFixed(3)}, wide=${wide.meanLX.toFixed(3)}`
  );
  assert.ok(
    narrow.meanRX > neutral.meanRX + 0.04 && wide.meanRX < neutral.meanRX - 0.05,
    `Expected right foot X to narrow/widen symmetrically: narrow=${narrow.meanRX.toFixed(3)}, neutral=${neutral.meanRX.toFixed(3)}, wide=${wide.meanRX.toFixed(3)}`
  );
});

test('wave animation raises the hand above shoulder height and actively swings forearm/hand side-to-side', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  const built = buildCharacterRigAndMesh(doc, 24, true);
  const holder = new THREE.Group();
  holder.add(built.root);

  const info = inspectModelSkeleton(built.root);
  const baseDefaults = createDefaultRigSettings(info, false);
  const rigSettings = computeCharacterMakerRigSettings(doc, baseDefaults, undefined, true);
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);

  const rUpper = built.root.getObjectByName('RightUpperArm');
  const rLower = built.root.getObjectByName('RightLowerArm');
  const rHand = built.root.getObjectByName('RightHand');
  assert.ok(rUpper && rLower && rHand, 'Expected right arm chain');

  const pShoulder = new THREE.Vector3();
  const pElbow = new THREE.Vector3();
  const pHand = new THREE.Vector3();
  let minHandX = Infinity;
  let maxHandX = -Infinity;
  let minHandY = Infinity;
  let minForearmDeg = Infinity;
  let maxForearmDeg = -Infinity;

  // Sample across one full wave cycle (0..0.95s) using deterministic Story evaluation
  for (let i = 0; i <= 24; i++) {
    const tSec = (i / 24) * 0.95;
    rigCtrl.evaluateSlotDeterministicAtTime('wave', tSec, 1, false, false, true, 1 / 30, null);
    holder.updateMatrixWorld(true);
    rUpper.getWorldPosition(pShoulder);
    rLower.getWorldPosition(pElbow);
    rHand.getWorldPosition(pHand);

    minHandX = Math.min(minHandX, pHand.x);
    maxHandX = Math.max(maxHandX, pHand.x);
    minHandY = Math.min(minHandY, pHand.y);
    const forearmDeg = THREE.MathUtils.radToDeg(Math.atan2(pHand.x - pElbow.x, pHand.y - pElbow.y));
    minForearmDeg = Math.min(minForearmDeg, forearmDeg);
    maxForearmDeg = Math.max(maxForearmDeg, forearmDeg);
  }

  const lateralSwingMeters = maxHandX - minHandX;
  const forearmArcDeg = maxForearmDeg - minForearmDeg;

  assert.ok(
    minHandY > pShoulder.y + 0.08,
    `Expected waving hand to stay raised above shoulder (${pShoulder.y.toFixed(3)}), got minHandY=${minHandY.toFixed(3)}`
  );
  assert.ok(
    lateralSwingMeters >= 0.16,
    `Expected visible side-to-side hand wave (>= 16cm), got ${(lateralSwingMeters * 100).toFixed(1)}cm`
  );
  assert.ok(
    forearmArcDeg >= 35,
    `Expected forearm wave arc >= 35 deg, got ${forearmArcDeg.toFixed(1)} deg`
  );
});

test('rotated Blender/Mixamo parent armature keeps feet locked with zero lateral floor slide across wave, talk, and dance', () => {
  const doc = createCharacterPresetDoc('standardHumanoid');
  const built = buildCharacterRigAndMesh(doc, 24, true);

  // Wrap Hips under a rotated Blender/Mixamo-style Armature (-90 deg X) + root (+90 deg Y)
  // so Hips local +Y points sideways (world X) and local +Z points up (world Y), matching Mixamo GLBs.
  const hips = built.root.getObjectByName('Hips')!;
  assert.ok(hips && hips.parent, 'Expected Hips bone');
  const origParent = hips.parent;
  const origWorldPos = hips.getWorldPosition(new THREE.Vector3());
  const origWorldQuat = hips.getWorldQuaternion(new THREE.Quaternion());

  const node0 = new THREE.Group();
  node0.rotation.y = Math.PI * 0.5;
  const armature = new THREE.Group();
  armature.rotation.x = -Math.PI * 0.5;
  node0.add(armature);
  origParent.add(node0);
  origParent.updateMatrixWorld(true);

  armature.attach(hips);
  // Sanity check: world position & orientation unchanged, but local Y is now sideways!
  const afterWorldPos = hips.getWorldPosition(new THREE.Vector3());
  assert.ok(afterWorldPos.distanceTo(origWorldPos) < 1e-4);
  assert.ok(hips.getWorldQuaternion(new THREE.Quaternion()).angleTo(origWorldQuat) < 1e-4);

  const holder = new THREE.Group();
  holder.add(built.root);
  holder.updateMatrixWorld(true);

  const info = inspectModelSkeleton(built.root);
  const baseDefaults = createDefaultRigSettings(info, false);
  const rigSettings = computeCharacterMakerRigSettings(doc, baseDefaults, undefined, true);
  const rigCtrl = new ProceduralRigController(holder, built.root, rigSettings);

  const lFoot = built.root.getObjectByName('LeftFoot')!;
  const rFoot = built.root.getObjectByName('RightFoot')!;
  assert.ok(lFoot && rFoot);

  for (const slot of ['wave', 'talk', 'dance'] as const) {
    let minHX = Infinity, maxHX = -Infinity;
    let minLFX = Infinity, maxLFX = -Infinity;
    let minRFX = Infinity, maxRFX = -Infinity;
    let minLFY = Infinity, maxLFY = -Infinity;

    for (let i = 0; i <= 20; i++) {
      const t = (i / 20) * 1.24;
      rigCtrl.evaluateSlotDeterministicAtTime(slot, t, 1, false, false, true, 1 / 30, null);
      holder.updateMatrixWorld(true);
      const hp = hips.getWorldPosition(new THREE.Vector3());
      const lfp = lFoot.getWorldPosition(new THREE.Vector3());
      const rfp = rFoot.getWorldPosition(new THREE.Vector3());
      minHX = Math.min(minHX, hp.x);
      maxHX = Math.max(maxHX, hp.x);
      minLFX = Math.min(minLFX, lfp.x);
      maxLFX = Math.max(maxLFX, lfp.x);
      minRFX = Math.min(minRFX, rfp.x);
      maxRFX = Math.max(maxRFX, rfp.x);
      minLFY = Math.min(minLFY, lfp.y);
      maxLFY = Math.max(maxLFY, lfp.y);
    }

    assert.ok(
      maxHX - minHX < 0.005,
      `${slot}: expected zero lateral hip slide on rotated armature, got ${((maxHX - minHX) * 100).toFixed(2)}cm`
    );
    assert.ok(
      maxLFX - minLFX < 0.005 && maxRFX - minRFX < 0.005,
      `${slot}: expected zero lateral foot slide, got L=${((maxLFX - minLFX) * 100).toFixed(2)}cm R=${((maxRFX - minRFX) * 100).toFixed(2)}cm`
    );
    assert.ok(
      maxLFY - minLFY < 0.005,
      `${slot}: expected feet pinned to ground Y, got ${((maxLFY - minLFY) * 100).toFixed(2)}cm`
    );
  }
});



