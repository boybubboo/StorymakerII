import assert from 'node:assert/strict';
import test from 'node:test';
import type { GameLevel, StoryCameraItem, StorySceneItem } from '../../types/maker';
import {
  regroundStoryItemsForWorldToggle,
  resolvePlantedWorldY,
  resolveReturnedStoryCameraPose,
  resolveStoryStandInY,
  sampleStoryWorldGroundY,
  shiftStoryCamerasForWorldToggle,
} from './storyTerrainGround';

function makeSlopedWorldLevel(heightFn: (x: number, z: number) => number): GameLevel {
  const size = 20;
  const radius = 20;
  const width = size + 1;
  const heights = new Array<number>(width * width).fill(0);
  for (let r = 0; r <= size; r++) {
    for (let c = 0; c <= size; c++) {
      const x = -radius + (c / size) * (2 * radius);
      const z = -radius + (r / size) * (2 * radius);
      heights[r * width + c] = heightFn(x, z);
    }
  }
  return {
    id: 'lvl_terrain_test',
    name: 'Test Terraformed Island',
    theme: 'meadow',
    environmentType: 'openWorld',
    terrain: {
      size,
      worldRadius: radius,
      heights,
      layers: new Array<number>(width * width).fill(0),
      freeformWorld: true,
    },
    entities: [],
    zones: [],
    heroSpawn: [0, 0],
    goalPosition: [10, 10],
    lighting: 'sunny',
    weather: 'clear',
  } as unknown as GameLevel;
}

test('sampleStoryWorldGroundY samples elevated hills and negative valleys accurately', () => {
  const level = makeSlopedWorldLevel((x) => 3.5 + x * 0.25);
  const yOrigin = sampleStoryWorldGroundY(level, 0, 0);
  const yHill = sampleStoryWorldGroundY(level, 8, 0);
  const yValley = sampleStoryWorldGroundY(level, -18, 0);

  assert.ok(Math.abs(yOrigin - 3.5) < 0.05, `expected ~3.5 at origin, got ${yOrigin}`);
  assert.ok(Math.abs(yHill - 5.5) < 0.05, `expected ~5.5 at hill, got ${yHill}`);
  assert.ok(yValley < 0, `expected negative valley height, got ${yValley}`);
});

test('resolvePlantedWorldY lifts buried characters onto terrain and tracks uphill + downhill walking', () => {
  const level = makeSlopedWorldLevel((x) => 4.0 + x * 0.3);

  // Character still at y=0 (buried under 4.0m hill) should immediately stand on top of hill
  const liftedY = resolvePlantedWorldY({
    worldImported: true,
    level,
    baseX: 0,
    baseY: 0,
    baseZ: 0,
    worldX: 0,
    worldZ: 0,
    keepFeetPlanted: true,
  });
  assert.ok(Math.abs(liftedY - 4.0) < 0.05, `expected ~4.0, got ${liftedY}`);

  // Walking uphill from x=0 (y=4.0) to x=10 (y=7.0) via motionChain travel
  const uphillY = resolvePlantedWorldY({
    worldImported: true,
    level,
    baseX: 0,
    baseY: 4.0,
    baseZ: 0,
    worldX: 10,
    worldZ: 0,
    keepFeetPlanted: true,
  });
  assert.ok(Math.abs(uphillY - 7.0) < 0.05, `expected ~7.0 uphill, got ${uphillY}`);

  // Walking downhill from x=0 (y=4.0) to x=-10 (y=1.0) via motionChain travel
  const downhillY = resolvePlantedWorldY({
    worldImported: true,
    level,
    baseX: 0,
    baseY: 4.0,
    baseZ: 0,
    worldX: -10,
    worldZ: 0,
    keepFeetPlanted: true,
  });
  assert.ok(Math.abs(downhillY - 1.0) < 0.05, `expected ~1.0 downhill, got ${downhillY}`);

  // Character intentionally elevated above terrain (e.g. sitting on a bench 1.2m above ground) keeps height
  const elevatedY = resolvePlantedWorldY({
    worldImported: true,
    level,
    baseX: 0,
    baseY: 5.2,
    baseZ: 0,
    worldX: 0,
    worldZ: 0,
    keepFeetPlanted: true,
  });
  assert.ok(Math.abs(elevatedY - 5.2) < 0.01, `expected 5.2 preserved, got ${elevatedY}`);

  // Character with keepFeetPlanted=false is free to fly or go below terrain
  const freeY = resolvePlantedWorldY({
    worldImported: true,
    level,
    baseX: 0,
    baseY: 1.5,
    baseZ: 0,
    worldX: 0,
    worldZ: 0,
    keepFeetPlanted: false,
  });
  assert.equal(freeY, 1.5);
});

test('regroundStoryItemsForWorldToggle lifts grounded characters & props on import and restores on disable', () => {
  const level = makeSlopedWorldLevel((x) => 3.0 + x * 0.2);
  const nigel: StorySceneItem = {
    id: 'char_nigel',
    kind: 'character',
    name: 'Nigel',
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    visible: true,
    locked: false,
    keepFeetPlanted: true,
    keyframes: [
      { id: 'kf0', time: 0, kind: 'transform', position: [0, 0, 0] },
      { id: 'kf1', time: 1, kind: 'transform', position: [5, 0, 0] },
    ],
  } as StorySceneItem;
  const mug: StorySceneItem = {
    id: 'prop_mug',
    kind: 'object',
    name: 'Mug on Table',
    position: [0, 0.85, 0],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    visible: true,
    locked: false,
    keyframes: [{ id: 'kf_m', time: 0, kind: 'transform', position: [0, 0.85, 0] }],
  } as StorySceneItem;

  const imported = regroundStoryItemsForWorldToggle([nigel, mug], false, true, level);
  assert.ok(Math.abs(imported[0].position[1] - 3.0) < 0.05);
  assert.ok(Math.abs(imported[0].keyframes[0].position![1] - 3.0) < 0.05);
  assert.ok(Math.abs(imported[0].keyframes[1].position![1] - 4.0) < 0.05);
  // Prop elevated 0.85m above floor stays 0.85m above terrain (3.85m)
  assert.ok(Math.abs(imported[1].position[1] - 3.85) < 0.05);

  const cameras: StoryCameraItem[] = [
    {
      id: 'cam_main',
      name: 'Main Camera',
      position: [0, 2.0, 6],
      target: [0, 1.0, 0],
      fov: 45,
      visible: true,
      locked: false,
    },
  ];
  const shiftedCams = shiftStoryCamerasForWorldToggle(cameras, false, true, level);
  assert.ok(Math.abs(shiftedCams[0].position[1] - 5.0) < 0.05);
  assert.ok(Math.abs(shiftedCams[0].target[1] - 4.0) < 0.05);

  // Turning world import back off returns everything cleanly to the flat studio floor
  const restored = regroundStoryItemsForWorldToggle(imported, true, false, level);
  assert.ok(Math.abs(restored[0].position[1] - 0) < 0.05);
  assert.ok(Math.abs(restored[0].keyframes[1].position![1] - 0) < 0.05);
  assert.ok(Math.abs(restored[1].position[1] - 0.85) < 0.05);
});

test('resolveStoryStandInY rides live terrain raising and lowering during World Mode terraforming', () => {
  const beforeSculpt = makeSlopedWorldLevel(() => 2.0);
  const afterRaise = makeSlopedWorldLevel(() => 6.5);
  const afterLower = makeSlopedWorldLevel(() => 0.4);

  // Grounded Nigel (elevationAboveTerrain = 0) follows terrain both up and down
  assert.ok(Math.abs(resolveStoryStandInY(beforeSculpt, 0, 0, true, 0, 2.0) - 2.0) < 0.05);
  assert.ok(Math.abs(resolveStoryStandInY(afterRaise, 0, 0, true, 0, 2.0) - 6.5) < 0.05);
  assert.ok(Math.abs(resolveStoryStandInY(afterLower, 0, 0, true, 0, 6.5) - 0.4) < 0.05);

  // Elevated prop (0.9m above terrain) maintains its offset as terrain rises
  assert.ok(Math.abs(resolveStoryStandInY(afterRaise, 0, 0, true, 0.9, 2.9) - 7.4) < 0.05);

  // Unplanted flying object stays at its exact fallback Y
  assert.equal(resolveStoryStandInY(afterRaise, 0, 0, false, 3.0, 5.0), 5.0);
});

test('resolveReturnedStoryCameraPose lifts saved Story camera vertically when terrain is sculpted beneath target', () => {
  const sculptedLevel = makeSlopedWorldLevel(() => 5.5);
  const adjusted = resolveReturnedStoryCameraPose(
    {
      position: [4, 4.5, 6],
      target: [0, 3.0, 0],
      fov: 45,
      refTerrainY: 2.0,
    },
    sculptedLevel
  );
  // Terrain rose by +3.5m -> camera position and target both lift by +3.5m
  assert.ok(Math.abs(adjusted.position[1] - 8.0) < 0.05);
  assert.ok(Math.abs(adjusted.target[1] - 6.5) < 0.05);
  assert.equal(adjusted.fov, 45);
});
