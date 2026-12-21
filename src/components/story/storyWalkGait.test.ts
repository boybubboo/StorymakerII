import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAutoTravelOffsetAtTime,
  computeFootLockedStepMetrics,
  getWalkGaitPresetById,
  STORY_WALK_GAIT_PRESETS,
} from './storyWalkGait';
import { evaluateLayeredCharacterMotionAndFace } from './storyLayerCurveHelpers';
import { sanitizeAndApplyStoryDirectorResult } from '../../ai/appliers/storyDirector';
import { createDefaultStoryScene, type StorySceneItem } from '../../types/maker';

function makeTestCharacter(overrides: Partial<StorySceneItem> = {}): StorySceneItem {
  return {
    id: 'char_nigel',
    kind: 'character',
    name: 'Nigel',
    visible: true,
    locked: false,
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    animSlot: 'idle',
    animSpeed: 1,
    loop: true,
    volume: 1,
    expressionId: 'neutral',
    clipStart: 0,
    clipDuration: 1,
    keyframes: [],
    motionChain: [],
    ...overrides,
  };
}

test('computeFootLockedStepMetrics scales proportionally with leg length, pace, and step length', () => {
  const baby = getWalkGaitPresetById('babySteps')!;
  const casual = getWalkGaitPresetById('casual')!;
  const strut = getWalkGaitPresetById('strut')!;

  const mBaby = computeFootLockedStepMetrics({
    slot: 'walk',
    speed: 1,
    stepLengthScale: baby.gait.stepLength,
    legLengthMeters: 0.8,
  });
  const mCasual = computeFootLockedStepMetrics({
    slot: 'walk',
    speed: 1,
    stepLengthScale: casual.gait.stepLength,
    legLengthMeters: 0.8,
  });
  const mStrut = computeFootLockedStepMetrics({
    slot: 'walk',
    speed: 1,
    stepLengthScale: strut.gait.stepLength,
    legLengthMeters: 0.8,
  });
  const mRun = computeFootLockedStepMetrics({
    slot: 'run',
    speed: 1,
    stepLengthScale: 1,
    legLengthMeters: 0.8,
  });
  const mTall = computeFootLockedStepMetrics({
    slot: 'walk',
    speed: 1,
    stepLengthScale: 1,
    legLengthMeters: 1.2,
  });

  assert.ok(mBaby.metersPerStep < mCasual.metersPerStep);
  assert.ok(mCasual.metersPerStep < mStrut.metersPerStep);
  assert.ok(mStrut.metersPerSecond < mRun.metersPerSecond);
  assert.ok(Math.abs(mTall.metersPerStep / mCasual.metersPerStep - 1.5) < 0.01);
});

test('computeAutoTravelOffsetAtTime moves forward along facing yaw and holds final position after walk ends', () => {
  const item = makeTestCharacter({
    motionChain: [
      {
        id: 'step_walk',
        presetId: 'mot_walk',
        label: 'Walk Cycle',
        slot: 'walk',
        speed: 1,
        blendIn: 0.25,
        blendOut: 0.25,
        mirror: false,
        loop: true,
        startTime: 0,
        durationNorm: 0.5,
        autoTravel: true,
        walkGait: getWalkGaitPresetById('optimistic')!.gait,
      },
      {
        id: 'step_wave',
        presetId: 'mot_wave',
        label: 'Friendly Wave',
        slot: 'wave',
        speed: 1,
        blendIn: 0.25,
        blendOut: 0.25,
        mirror: false,
        loop: true,
        startTime: 0.5,
        durationNorm: 0.5,
      },
    ],
  });

  // At yaw = 0, forward is +Z
  const [xMid, zMid] = computeAutoTravelOffsetAtTime({
    item,
    timeNorm: 0.25,
    durationSec: 10,
    legLengthMeters: 0.8,
    evaluateYawDegAtTime: () => 0,
  });
  const [xEndWalk, zEndWalk] = computeAutoTravelOffsetAtTime({
    item,
    timeNorm: 0.5,
    durationSec: 10,
    legLengthMeters: 0.8,
    evaluateYawDegAtTime: () => 0,
  });
  const [xDuringWave, zDuringWave] = computeAutoTravelOffsetAtTime({
    item,
    timeNorm: 0.85,
    durationSec: 10,
    legLengthMeters: 0.8,
    evaluateYawDegAtTime: () => 0,
  });

  assert.ok(Math.abs(xMid) < 1e-4);
  assert.ok(zMid > 1.0, `Expected forward +Z travel, got ${zMid}`);
  assert.ok(zEndWalk > zMid * 1.7);
  assert.ok(Math.abs(zDuringWave - zEndWalk) < 1e-4, 'Should stay planted at reached position during follow-up wave');
  assert.ok(Math.abs(xDuringWave - xEndWalk) < 1e-4);

  // At yaw = 90°, forward is +X
  const [xRight, zRight] = computeAutoTravelOffsetAtTime({
    item,
    timeNorm: 0.5,
    durationSec: 10,
    legLengthMeters: 0.8,
    evaluateYawDegAtTime: () => 90,
  });
  assert.ok(xRight > 2.0);
  assert.ok(Math.abs(zRight) < 1e-3);
});

test('computeAutoTravelOffsetAtTime respects autoTravel: false and yields to explicit horizontal keyframes', () => {
  const inPlaceItem = makeTestCharacter({
    motionChain: [
      {
        id: 'step_walk_inplace',
        presetId: 'mot_walk',
        label: 'Walk Cycle',
        slot: 'walk',
        speed: 1,
        blendIn: 0.25,
        blendOut: 0.25,
        mirror: false,
        loop: true,
        startTime: 0,
        durationNorm: 0.5,
        autoTravel: false,
      },
    ],
  });
  const [ix, iz] = computeAutoTravelOffsetAtTime({
    item: inPlaceItem,
    timeNorm: 0.5,
    durationSec: 8,
    legLengthMeters: 0.8,
    evaluateYawDegAtTime: () => 0,
  });
  assert.equal(ix, 0);
  assert.equal(iz, 0);

  const keyframedItem = makeTestCharacter({
    motionChain: [
      {
        id: 'step_walk_kf',
        presetId: 'mot_walk',
        label: 'Walk Cycle',
        slot: 'walk',
        speed: 1,
        blendIn: 0.25,
        blendOut: 0.25,
        mirror: false,
        loop: true,
        startTime: 0,
        durationNorm: 0.5,
        autoTravel: true,
      },
    ],
    keyframes: [
      {
        id: 'k0',
        time: 0,
        kind: 'transform',
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
      },
      {
        id: 'k1',
        time: 0.5,
        kind: 'transform',
        position: [0, 0, 4],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
      },
    ],
  });
  const [kx, kz] = computeAutoTravelOffsetAtTime({
    item: keyframedItem,
    timeNorm: 0.5,
    durationSec: 8,
    legLengthMeters: 0.8,
    evaluateYawDegAtTime: () => 0,
  });
  assert.equal(kx, 0);
  assert.equal(kz, 0);
});

test('Story AI Director flips accidental backward -Z walk paths forward while preserving explicit backward prompts', () => {
  const baseScene = {
    ...createDefaultStoryScene(),
    items: [makeTestCharacter({ name: 'Nigel' })],
  };
  const rawForwardAi = {
    summary: 'Nigel walks ten steps forward and waves warmly',
    durationSec: 10,
    characters: [
      {
        characterName: 'Nigel',
        expressionId: 'happy',
        motionSteps: [
          {
            presetId: 'mot_walk',
            startSec: 0,
            durationSec: 6.2,
            bodyMask: 'fullBody',
            walkStyle: 'optimistic',
          },
          {
            presetId: 'mot_wave',
            startSec: 6.4, // tiny 0.2s gap should be closed cleanly
            durationSec: 3.6,
            bodyMask: 'fullBody',
          },
        ],
        pathPoints: [
          { timeSec: 0, position: [0, 0, 0], rotationDeg: [0, 0, 0] },
          { timeSec: 6.2, position: [0, 0, -5.5], rotationDeg: [0, 0, 0] }, // mistaken -Z backward!
          { timeSec: 10, position: [0, 0, -5.5], rotationDeg: [0, 0, 0] },
        ],
      },
    ],
  };

  const { nextScene } = sanitizeAndApplyStoryDirectorResult(baseScene, rawForwardAi, {
    userPrompt: 'walk ten steps forward and wave',
  });
  const nigel = nextScene.items.find((i) => i.kind === 'character')!;
  assert.ok(nigel.keyframes.length === 3);
  // Flipped to +5.5 along +Z and kept continuous through wave!
  assert.ok(nigel.keyframes[1].position[2] > 5.0, `Expected flipped +Z, got ${nigel.keyframes[1].position[2]}`);
  assert.ok(nigel.keyframes[2].position[2] > 5.0, 'Final wave keyframe should stay at walked +Z position');

  // Optimistic gait preset applied and tiny gap between walk & wave closed
  const walkStep = nigel.motionChain![0];
  const waveStep = nigel.motionChain![1];
  assert.equal(walkStep.walkGait?.styleId, 'optimistic');
  assert.equal(walkStep.autoTravel, false, 'autoTravel yields because pathPoints already move the character');
  assert.ok(
    Math.abs((walkStep.startTime ?? 0) + (walkStep.durationNorm ?? 0) - (waveStep.startTime ?? 0)) < 1e-5,
    'Tiny gap between walk and wave should be snapped shut'
  );

  // Explicit backward prompt should NOT be flipped
  const { nextScene: backwardScene } = sanitizeAndApplyStoryDirectorResult(baseScene, rawForwardAi, {
    userPrompt: 'walk ten steps backward away from the camera',
  });
  const nigelBack = backwardScene.items.find((i) => i.kind === 'character')!;
  assert.ok(nigelBack.keyframes[1].position[2] < -5.0);
});

test('evaluateLayeredCharacterMotionAndFace crossfades walk into wave with walkGait preserved', () => {
  const optimistic = STORY_WALK_GAIT_PRESETS.find((p) => p.id === 'optimistic')!.gait;
  const item = makeTestCharacter({
    motionChain: [
      {
        id: 'm1',
        presetId: 'mot_walk',
        label: 'Walk Cycle',
        slot: 'walk',
        speed: 1.06,
        blendIn: 0.3,
        blendOut: 0.3,
        mirror: false,
        loop: true,
        startTime: 0,
        durationNorm: 0.6,
        walkGait: optimistic,
      },
      {
        id: 'm2',
        presetId: 'mot_wave',
        label: 'Friendly Wave',
        slot: 'wave',
        speed: 1,
        blendIn: 0.4,
        blendOut: 0.3,
        mirror: false,
        loop: true,
        startTime: 0.6,
        durationNorm: 0.4,
      },
    ],
  });

  // 0.15s into wave (out of 0.4s blendIn on a 10s timeline => t = 0.615)
  const evalAtTransition = evaluateLayeredCharacterMotionAndFace(item, 0.615, 10);
  assert.equal(evalAtTransition.slot, 'wave');
  assert.ok(evalAtTransition.outgoingBase, 'Expected outgoingBase crossfade from walk to wave');
  assert.equal(evalAtTransition.outgoingBase?.slot, 'walk');
  assert.equal(evalAtTransition.outgoingBase?.walkGait?.styleId, 'optimistic');
  assert.ok(evalAtTransition.outgoingBase!.blendAlpha > 0 && evalAtTransition.outgoingBase!.blendAlpha < 1);
});

test('Story AI camera cuts always place wide follow & close-up cameras IN FRONT of character face across autoTravel and any yaw', () => {
  const baseScene = {
    ...createDefaultStoryScene(),
    items: [makeTestCharacter({ name: 'Nigel', rotationDeg: [0, 0, 0] })],
  };

  const aiScript = {
    summary: 'Nigel walks forward for 3 seconds in a wide follow shot, then waves in a close-up',
    durationSec: 6,
    characters: [
      {
        characterName: 'Nigel',
        expressionId: 'happy',
        motionSteps: [
          { presetId: 'mot_walk', startSec: 0, durationSec: 3, bodyMask: 'fullBody' },
          { presetId: 'mot_wave', startSec: 3, durationSec: 3, bodyMask: 'fullBody' },
        ],
      },
    ],
    cameraCuts: [
      { timeSec: 0, label: 'Wide Follow', targetCharacterName: 'Nigel', framing: 'wide', follow: true },
      { timeSec: 3, label: 'Head Close-Up', targetCharacterName: 'Nigel', framing: 'closeup', side: 'front' },
    ],
  };

  const { nextScene } = sanitizeAndApplyStoryDirectorResult(baseScene, aiScript, {
    userPrompt: 'walk forward for 3 seconds wide follow then cut to close up of head and shoulders waving',
  });

  const nigel = nextScene.items.find((i) => i.kind === 'character')!;
  const wideCam = nextScene.cameras.find((c) => c.name === 'Wide Follow')!;
  const closeCam = nextScene.cameras.find((c) => c.name === 'Head Close-Up')!;
  assert.ok(wideCam && closeCam);

  // Both cameras must follow Nigel from IN FRONT (+forward > 0)
  assert.equal(wideCam.followItemId, nigel.id);
  assert.ok((wideCam.followOffset?.[2] ?? 0) > 4.0, 'Wide follow camera must stay in front of Nigel');
  assert.equal(closeCam.followItemId, nigel.id);
  assert.equal(closeCam.lookAtBone, 'head');
  assert.ok((closeCam.fov ?? 0) >= 38, `Close-up FOV (${closeCam.fov}) should be >= 38 for head-and-shoulders headroom`);
  assert.ok((closeCam.followOffset?.[2] ?? 0) >= 2.0, `Close-up camera must sit >= 2.0m in front of Nigel, got ${closeCam.followOffset?.[2]}`);

  // At t=3s, Nigel has walked forward via autoTravel (~2.6m), so closeCam's static Z must ALSO be ahead of Nigel's walked Z!
  const [, nigelWalkedZ] = computeAutoTravelOffsetAtTime({
    item: nigel,
    timeNorm: 0.5,
    durationSec: 6,
    legLengthMeters: 0.78,
    evaluateYawDegAtTime: () => 0,
  });
  assert.ok(
    closeCam.position[2] > nigelWalkedZ + 1.0,
    `Close-up Z (${closeCam.position[2]}) must be in front of walked Nigel Z (${nigelWalkedZ})`
  );

  // If Nigel faces 180 deg (-Z), camera must STILL be in front of his face (-Z side, NOT behind at +Z)!
  const rotatedScene = {
    ...createDefaultStoryScene(),
    items: [makeTestCharacter({ name: 'Nigel', rotationDeg: [0, 180, 0] })],
  };
  const { nextScene: rotatedRes } = sanitizeAndApplyStoryDirectorResult(rotatedScene, aiScript, {
    userPrompt: 'walk forward and wave in close up',
  });
  const rotCloseCam = rotatedRes.cameras.find((c) => c.name === 'Head Close-Up')!;
  assert.ok(
    rotCloseCam.position[2] < 0,
    `When Nigel faces 180 deg (-Z), close-up camera must be on -Z side, got Z=${rotCloseCam.position[2]}`
  );
});

test('Story AI Director strips accidental holdPose=true and loop=false from cyclic actions like idle and wave', () => {
  const baseScene = {
    ...createDefaultStoryScene(),
    items: [makeTestCharacter({ name: 'Nigel' })],
  };
  const aiScript = {
    summary: 'Nigel walks, pauses, then waves',
    durationSec: 6,
    characters: [
      {
        characterName: 'Nigel',
        motionSteps: [
          { presetId: 'mot_walk', startSec: 0, durationSec: 2, bodyMask: 'fullBody' },
          { presetId: 'mot_idle', startSec: 2, durationSec: 1, bodyMask: 'fullBody', holdPose: true },
          { presetId: 'mot_wave', startSec: 3, durationSec: 3, bodyMask: 'fullBody', holdPose: true, loop: false },
        ],
      },
    ],
  };

  const { nextScene } = sanitizeAndApplyStoryDirectorResult(baseScene, aiScript, {
    userPrompt: 'walk forward for 2 seconds then wave to the camera',
  });
  const nigel = nextScene.items.find((i) => i.kind === 'character')!;
  const idleStep = nigel.motionChain!.find((s) => s.slot === 'idle')!;
  const waveStep = nigel.motionChain!.find((s) => s.slot === 'wave')!;
  assert.equal(idleStep.holdPose, false, 'AI should not freeze idle into a snapped holdPose');
  assert.equal(waveStep.holdPose, false, 'AI must not freeze wave into a static holdPose');
  assert.equal(waveStep.loop, true, 'AI wave must stay looped across its clip duration');
});

test('overlapping and reordered motionChain clips crossfade chronologically up to 2.5s and integrate autoTravel smoothly', () => {
  const item = makeTestCharacter({
    motionChain: [
      {
        id: 'm_wave_later',
        presetId: 'mot_wave',
        label: 'Wave',
        slot: 'wave',
        speed: 1,
        blendIn: 1.5,
        blendOut: 0.3,
        mirror: false,
        loop: true,
        startTime: 0.45,
        durationNorm: 0.45,
      },
      {
        id: 'm_walk_earlier',
        presetId: 'mot_walk',
        label: 'Walk Cycle',
        slot: 'walk',
        speed: 1,
        blendIn: 0.2,
        blendOut: 0.3,
        mirror: false,
        loop: true,
        startTime: 0,
        durationNorm: 0.6,
      },
    ],
  });

  // At t=0.525 (0.75s into 1.5s overlap on 10s timeline), wave blends in from walk cleanly
  const atMid = evaluateLayeredCharacterMotionAndFace(item, 0.525, 10);
  assert.equal(atMid.slot, 'wave');
  assert.ok(atMid.outgoingBase, 'Expected crossfade from earlier walk clip even when listed later in array');
  assert.equal(atMid.outgoingBase?.slot, 'walk');
  assert.ok(Math.abs(atMid.outgoingBase!.blendAlpha - 0.5) < 0.05);

  const [, walkedZ] = computeAutoTravelOffsetAtTime({
    item,
    timeNorm: 0.6,
    durationSec: 10,
    legLengthMeters: 0.78,
    evaluateYawDegAtTime: () => 0,
  });
  assert.ok(walkedZ > 2.0, `Expected forward walk travel even when walk clip sits second in array, got ${walkedZ}`);
});

