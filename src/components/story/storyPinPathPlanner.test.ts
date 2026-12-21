import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultLivingLife, type StorySceneItem } from '../../types/maker';
import {
  computePinPathPlanPreview,
  createDefaultPinPathPlan,
  DEFAULT_CHARACTER_PIN_METRICS,
  normalizeSignedDeg,
  resolvePinAnchorLocals,
  rotateLocalOffsetByYaw,
  suggestObstacleDetourWaypoint,
  synthesizePinPathAnimation,
  unwrapAngleDeg,
} from './storyPinPathPlanner';

function approx(actual: number, expected: number, eps = 1e-3, label = 'value') {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${label}: expected ${expected} (+/-${eps}), got ${actual}`
  );
}

function makeTestCharacter(overrides: Partial<StorySceneItem> = {}): StorySceneItem {
  return {
    id: 'char_hero',
    name: 'Hero',
    kind: 'character',
    position: [-2, 0, -2],
    rotationDeg: [0, 20, 0],
    scale: [1, 1, 1],
    visible: true,
    locked: false,
    animSlot: 'idle',
    animSpeed: 1,
    clipStart: 0,
    clipDuration: 1,
    loop: true,
    volume: 1,
    keyframes: [
      {
        id: 'kf_0',
        time: 0,
        kind: 'transform',
        position: [-2, 0, -2],
        rotationDeg: [0, 20, 0],
        scale: [1, 1, 1],
      },
    ],
    livingLife: createDefaultLivingLife(),
    ...overrides,
  };
}

test('unwrapAngleDeg always takes shortest angular delta without 360deg wrap jumps', () => {
  approx(unwrapAngleDeg(170, -170), 190, 1e-4, '170 -> -170');
  approx(unwrapAngleDeg(-170, 170), -190, 1e-4, '-170 -> 170');
  approx(unwrapAngleDeg(15, 25), 25, 1e-4, '15 -> 25');
  approx(unwrapAngleDeg(350, 10), 370, 1e-4, '350 -> 10');
});

test('suggestObstacleDetourWaypoint detours around log when starting behind it', () => {
  const detour = suggestObstacleDetourWaypoint({
    startXZ: [0, -2.5],
    approachXZ: [0, 0.56],
    redXZ: [0, 0],
    targetBounds: {
      min: [-1.1, 0, -0.3],
      max: [1.1, 0.45, 0.3],
      center: [0, 0.225, 0],
      size: [2.2, 0.45, 0.6],
    },
  });
  assert.notEqual(detour, null);
  assert.ok(Math.abs(detour![0]) > 0.5, 'detour should step around log side');

  const clear = suggestObstacleDetourWaypoint({
    startXZ: [0, 2.5],
    approachXZ: [0, 0.56],
    redXZ: [0, 0],
    targetBounds: {
      min: [-1.1, 0, -0.3],
      max: [1.1, 0.45, 0.3],
      center: [0, 0.225, 0],
      size: [2.2, 0.45, 0.6],
    },
  });
  assert.equal(clear, null);
});

test('aligns Green Butt Cross flush onto Red Log Cross with exact world contact and F/B/L/R yaw', () => {
  const charItem = makeTestCharacter({ position: [1.5, 0, 2.2] });
  const plan = createDefaultPinPathPlan({
    charItem,
    redTargetPos: [0.25, 0.48, -0.4],
    redTargetYawDeg: 35,
    redTargetItemId: 'prop_log',
    startTimeNorm: 0.05,
  });
  plan.greenYawOffsetDeg = 10;

  const computed = computePinPathPlanPreview({
    plan,
    startPos: charItem.position,
    startYawDeg: charItem.rotationDeg[1],
    sceneDurationSec: 8,
    metrics: DEFAULT_CHARACTER_PIN_METRICS,
  });

  approx(normalizeSignedDeg(computed.finalYawDeg), 25, 1e-3, 'finalYawDeg');

  const { finalPoseContactLocal } = resolvePinAnchorLocals(plan, DEFAULT_CHARACTER_PIN_METRICS);
  const rotated = rotateLocalOffsetByYaw(finalPoseContactLocal, computed.finalYawDeg);
  const worldContact: [number, number, number] = [
    computed.finalRootPos[0] + rotated[0],
    computed.finalRootPos[1] + rotated[1],
    computed.finalRootPos[2] + rotated[2],
  ];

  approx(worldContact[0], plan.redTargetPos[0], 0.005, 'worldContact.x');
  approx(worldContact[1], plan.redTargetPos[1], 0.005, 'worldContact.y');
  approx(worldContact[2], plan.redTargetPos[2], 0.005, 'worldContact.z');

  // Approach spot stands forward of final root along finalYawDeg (+Z rotated)
  const yawRad = (computed.finalYawDeg * Math.PI) / 180;
  const expectedDx = Math.sin(yawRad) * plan.approachDistance;
  const expectedDz = Math.cos(yawRad) * plan.approachDistance;
  approx(computed.approachPos[0] - computed.finalRootPos[0], expectedDx, 0.005, 'approach dx');
  approx(computed.approachPos[2] - computed.finalRootPos[2], expectedDz, 0.005, 'approach dz');
});

test('bakes continuous keyframes and autoTravel:false motionChain ending in sit', () => {
  const charItem = makeTestCharacter({ position: [-2.4, 0, -1.8], rotationDeg: [0, 175, 0] });
  const plan = createDefaultPinPathPlan({
    charItem,
    redTargetPos: [0, 0.44, 0],
    redTargetYawDeg: 0,
    redTargetItemId: null,
    startTimeNorm: 0.04,
  });
  plan.locomotionStyle = 'optimistic';

  const result = synthesizePinPathAnimation({
    item: charItem,
    plan,
    startPos: charItem.position,
    startYawDeg: charItem.rotationDeg[1],
    sceneDurationSec: 6,
    metrics: DEFAULT_CHARACTER_PIN_METRICS,
  });

  assert.ok(result.computed.walkGait, 'optimistic walkGait should be attached');
  assert.ok(result.keyframes.length >= 5, 'should generate multi-point spline keyframes');

  // Monotonic times and no large per-step yaw flips
  for (let i = 1; i < result.keyframes.length; i++) {
    assert.ok(result.keyframes[i].time >= result.keyframes[i - 1].time);
    const yawStep = Math.abs(
      result.keyframes[i].rotationDeg[1] - result.keyframes[i - 1].rotationDeg[1]
    );
    assert.ok(yawStep < 180, `yaw jump ${yawStep} must stay unwrapped`);
  }

  const lastKf = result.keyframes[result.keyframes.length - 1];
  approx(lastKf.position[0], result.computed.finalRootPos[0], 0.002, 'lastKf.x');
  approx(lastKf.position[1], result.computed.finalRootPos[1], 0.002, 'lastKf.y');
  approx(lastKf.position[2], result.computed.finalRootPos[2], 0.002, 'lastKf.z');

  const walkStep = result.motionChain.find((s) => s.slot === 'walk');
  const sitStep = result.motionChain.find((s) => s.slot === 'sit');
  assert.ok(walkStep, 'walkStep should exist');
  assert.equal(walkStep?.autoTravel, false);
  assert.ok(walkStep?.walkGait, 'walkStep should include walkGait');
  assert.ok(sitStep, 'sitStep should exist');
  assert.ok((sitStep?.startTime ?? 0) >= (walkStep?.startTime ?? 0));
});
