import assert from 'node:assert/strict';
import test from 'node:test';
import type {
  CustomAssetMeta,
  GameLevel,
  GameProject,
  StorySceneItem,
  StorySceneState,
  StorySpringBoneChain,
} from '../types/maker';
import { createDefaultStoryScene } from '../types/maker';
import {
  describeStorySyncAvailability,
  doesStorySceneContainActorTarget,
  doesStorySceneContainCustomAsset,
  resolveStoryItemLinkedAssetId,
  syncStorySceneWithProjectAndWorld,
} from './storySync';

function makeLevel(heightVal = 0): GameLevel {
  const size = 20;
  const radius = 20;
  const width = size + 1;
  return {
    id: 'lvl_story_sync_test',
    name: 'Maplebrook Hollow',
    style: 'topDown',
    biome: 'meadow',
    sky: 'sunny',
    sunAngle: 45,
    fog: 0.1,
    hasStart: true,
    hasPortal: false,
    completeCondition: 'goal',
    requiredCount: 1,
    objectives: [],
    terrain: {
      size,
      worldRadius: radius,
      heights: new Array<number>(width * width).fill(heightVal),
      layers: new Array<number>(width * width).fill(0),
      scatter: [],
      freeformWorld: true,
      revision: 1,
    },
    entities: [],
    audio: { bgm: 'calm' },
    lighting: 'sunny',
    weather: 'clear',
    zones: [],
    heroSpawn: [0, 0],
    goalPosition: [10, 10],
  } as unknown as GameLevel;
}

function makeChain(id: string, visible: boolean, stiffness = 0.5): StorySpringBoneChain {
  return {
    id,
    name: 'Tail',
    visible,
    segments: 2,
    jointsLocal: [
      [0, 1, 0],
      [0, 0.9, -0.2],
      [0, 0.8, -0.4],
    ],
    influenceRadius: 0.15,
    stiffness,
    damping: 0.5,
    gravity: 0.2,
    windDrag: 0.1,
    falloffCurve: 'linear',
  };
}

test('resolveStoryItemLinkedAssetId resolves customAsset, builtInHero, and entity links', () => {
  const project = { heroCustomAssetId: 'asset_hero_1' } as GameProject;
  const level = makeLevel();
  level.entities.push({ id: 'ent_npc_1', name: 'Pip', customAssetId: 'asset_npc_1' } as any);

  assert.equal(
    resolveStoryItemLinkedAssetId(
      {
        kind: 'character',
        actorTarget: { kind: 'customAsset', category: 'hero', assetId: 'asset_custom_x', label: 'X' },
      },
      project,
      level
    ),
    'asset_custom_x'
  );
  assert.equal(
    resolveStoryItemLinkedAssetId(
      { kind: 'character', actorTarget: { kind: 'builtInHero', category: 'hero', label: 'Hero' } },
      project,
      level
    ),
    'asset_hero_1'
  );
  assert.equal(
    resolveStoryItemLinkedAssetId(
      { kind: 'character', actorTarget: { kind: 'proceduralNpc', category: 'npc', entityId: 'ent_npc_1', label: 'Pip' } },
      project,
      level
    ),
    'asset_npc_1'
  );
  assert.equal(
    resolveStoryItemLinkedAssetId({ kind: 'object', customAssetId: 'asset_prop_1' }, project, level),
    'asset_prop_1'
  );
});

test('doesStorySceneContainCustomAsset detects characters, props, and scattered world flora when worldImported', () => {
  const scene = createDefaultStoryScene();
  scene.worldImported = true;
  scene.items = [
    {
      id: 'item_hero',
      kind: 'character',
      name: 'Nigel',
      actorTarget: { kind: 'customAsset', category: 'hero', assetId: 'asset_nigel', label: 'Nigel' },
      position: [0, 0, 0],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      animSlot: 'idle',
      animSpeed: 1,
      clipStart: 0,
      clipDuration: 1,
      loop: true,
      volume: 1,
      keyframes: [],
    },
  ];
  const level = makeLevel();
  level.terrain!.scatter.push({
    id: 'sc_tree_1',
    kind: 'custom',
    customAssetId: 'asset_oak_tree',
    x: 4,
    z: 5,
    size: 1,
    rotation: 0,
  });

  assert.equal(doesStorySceneContainCustomAsset(scene, 'asset_nigel', null, level), true);
  assert.equal(doesStorySceneContainCustomAsset(scene, 'asset_oak_tree', null, level), true);
  assert.equal(
    doesStorySceneContainCustomAsset({ ...scene, worldImported: false }, 'asset_oak_tree', null, level),
    false
  );
  assert.equal(doesStorySceneContainCustomAsset(scene, 'asset_unused', null, level), false);
});

test('syncStorySceneWithProjectAndWorld syncs spring bone chains while preserving Story visibility toggle', () => {
  const scene = createDefaultStoryScene();
  const nigelItem: StorySceneItem = {
    id: 'item_nigel',
    kind: 'character',
    name: 'Nigel',
    actorTarget: { kind: 'customAsset', category: 'hero', assetId: 'asset_nigel', label: 'Nigel' },
    position: [0, 0, 0],
    rotationDeg: [0, 0, 0],
    scale: [1, 1, 1],
    visible: true,
    animSlot: 'idle',
    animSpeed: 1,
    clipStart: 0,
    clipDuration: 1,
    loop: true,
    volume: 1,
    springBoneChains: [makeChain('chain_ear', false, 0.3)],
    keyframes: [],
  };
  scene.items = [nigelItem];

  const assets = [
    {
      id: 'asset_nigel',
      name: 'Nigel',
      springBoneChains: [makeChain('chain_ear', true, 0.85), makeChain('chain_tail', true, 0.6)],
    } as CustomAssetMeta,
  ];

  const res = syncStorySceneWithProjectAndWorld({
    scene,
    project: null,
    level: makeLevel(0),
    customAssets: assets,
  });

  assert.equal(res.changed, true);
  assert.equal(res.updatedCharacterCount, 1);
  const syncedChains = res.nextScene.items[0].springBoneChains!;
  assert.equal(syncedChains.length, 2);
  assert.equal(syncedChains[0].stiffness, 0.85);
  assert.equal(syncedChains[0].visible, false); // preserved Story toggle
  assert.equal(syncedChains[1].id, 'chain_tail');
});

test('syncStorySceneWithProjectAndWorld re-grounds characters across both raised and lowered World terrain', () => {
  const scene = createDefaultStoryScene();
  scene.worldImported = true;
  scene.items = [
    {
      id: 'item_char',
      kind: 'character',
      name: 'Hero',
      actorTarget: { kind: 'builtInHero', category: 'hero', label: 'Hero' },
      position: [0, 2.0, 0],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      keepFeetPlanted: true,
      lastWorldTerrainY: 2.0,
      animSlot: 'idle',
      animSpeed: 1,
      clipStart: 0,
      clipDuration: 1,
      loop: true,
      volume: 1,
      keyframes: [
        {
          id: 'kf1',
          time: 0,
          kind: 'transform',
          position: [0, 2.0, 0],
          rotationDeg: [0, 0, 0],
          scale: [1, 1, 1],
        },
      ],
    },
  ];

  const loweredLevel = makeLevel(0.5);
  const lowered = syncStorySceneWithProjectAndWorld({
    scene,
    project: null,
    level: loweredLevel,
    customAssets: [],
    syncWorldTerrain: true,
  });

  assert.equal(lowered.changed, true);
  assert.equal(lowered.syncedWorldTerrain, true);
  assert.equal(lowered.nextScene.items[0].position[1], 0.5);
  assert.equal(lowered.nextScene.items[0].keyframes[0].position?.[1], 0.5);
  assert.equal(lowered.nextScene.items[0].lastWorldTerrainY, 0.5);
});

test('describeStorySyncAvailability marks character and world availability accurately', () => {
  const scene = createDefaultStoryScene();
  scene.worldImported = false;
  scene.items = [
    {
      id: 'item_1',
      kind: 'character',
      name: 'Horse',
      actorTarget: { kind: 'customAsset', category: 'hero', assetId: 'asset_horse', label: 'Horse' },
      position: [0, 0, 0],
      rotationDeg: [0, 0, 0],
      scale: [1, 1, 1],
      visible: true,
      animSlot: 'idle',
      animSpeed: 1,
      clipStart: 0,
      clipDuration: 1,
      loop: true,
      volume: 1,
      keyframes: [],
    },
  ];
  const level = makeLevel(0);
  const customAssets = [{ id: 'asset_horse', name: 'Horse' } as CustomAssetMeta];

  assert.equal(
    doesStorySceneContainActorTarget(
      scene,
      { kind: 'customAsset', category: 'hero', assetId: 'asset_horse', label: 'Horse' },
      null,
      level
    ),
    true
  );

  const worldInactive = describeStorySyncAvailability({
    selectedTab: 'world',
    project: null,
    level,
    scene,
    customAssets,
    motionActorTarget: null,
    motionAssetId: null,
    selectedEntityID: null,
    storyWorldBridge: null,
  });
  assert.equal(worldInactive.isActiveInStory, false);

  const makerActive = describeStorySyncAvailability({
    selectedTab: 'world',
    project: null,
    level,
    scene,
    customAssets,
    motionActorTarget: null,
    motionAssetId: null,
    selectedEntityID: null,
    storyWorldBridge: null,
    activeMaker: { kind: 'character', assetId: 'asset_horse', entityId: null },
  });
  assert.equal(makerActive.isActiveInStory, true);
  assert.equal(makerActive.kind, 'character');
  assert.equal(makerActive.targetLabel, 'Horse');
});
