import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CORE_MOTION_BY_ID,
  CORE_MOTION_CATEGORIES,
  CORE_MOTION_MANIFEST,
  buildCoreMotionPromptCatalog,
  getCoreMotionCoverageStats,
} from '../../data/coreMotionManifest';
import type { CoreMotionSlotBinding } from '../../types/motion';
import type { StorySceneState } from '../../types/story';
import {
  buildCoreMotionChain,
  convertCoreChainToStorySteps,
  matchCoreMotionSlot,
} from './storyMotionChainPlanner';
import { compileStoryboardStateMachine } from './storyStoryboardCompiler';
import {
  buildHeuristicStoryboard,
  buildSceneManifestForAi,
} from './storyStoryboarder';

function makeMinimalScene(): StorySceneState {
  return {
    duration: 12,
    activeCameraId: 'cam_1',
    items: [
      {
        id: 'char_hero',
        kind: 'character',
        name: 'Nigel',
        visible: true,
        position: [0, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        animSlot: 'idle',
        animSpeed: 1,
        clipStart: 0,
        clipDuration: 1,
        loop: true,
        volume: 1,
        expressionId: 'neutral',
        keyframes: [],
        motionChain: [],
      },
      {
        id: 'prop_log',
        kind: 'object',
        name: 'Campfire Log',
        visible: true,
        position: [2.5, 0, 0],
        rotationDeg: [0, 0, 0],
        scale: [1, 1, 1],
        animSlot: 'idle',
        animSpeed: 1,
        clipStart: 0,
        clipDuration: 1,
        loop: true,
        volume: 1,
        keyframes: [],
      },
    ],
    cameras: [
      {
        id: 'cam_1',
        name: 'Main Camera',
        position: [0, 2.2, 6],
        target: [0, 1, 0],
        fov: 45,
      },
    ],
    cameraLookCues: [],
  } as unknown as StorySceneState;
}

test('CORE_MOTION_MANIFEST integrity across all 9 categories', () => {
  assert.equal(CORE_MOTION_CATEGORIES.length, 9);
  const ids = new Set<string>();
  const validCategories = new Set(CORE_MOTION_CATEGORIES.map((c) => c.id));

  for (const entry of CORE_MOTION_MANIFEST) {
    assert.ok(!ids.has(entry.id), `Duplicate manifest id: ${entry.id}`);
    ids.add(entry.id);
    assert.ok(validCategories.has(entry.category), `Invalid category on ${entry.id}`);
    assert.ok(entry.durationSec > 0, `Non-positive duration on ${entry.id}`);
    assert.ok(entry.energyBand >= 0 && entry.energyBand <= 1, `Invalid energyBand on ${entry.id}`);
    assert.ok(entry.scriptTags.length > 0, `Empty scriptTags on ${entry.id}`);
  }

  for (const cat of CORE_MOTION_CATEGORIES) {
    const count = CORE_MOTION_MANIFEST.filter((e) => e.category === cat.id).length;
    assert.ok(count > 0, `Category ${cat.id} should not be empty`);
  }
});

test('getCoreMotionCoverageStats tracks native vs bound Mixamo/ActorCore clips', () => {
  const baseline = getCoreMotionCoverageStats();
  assert.equal(baseline.total, CORE_MOTION_MANIFEST.length);
  assert.equal(baseline.customFilled, 0);
  assert.ok(baseline.nativeCovered > 0);
  assert.ok(baseline.emptyCount > 0); // optional bridges without native fallback

  const bindings: Record<string, CoreMotionSlotBinding> = {
    walk_start_fwd: {
      sourceKind: 'mixamo',
      sourceLabel: 'Start Walking (Mixamo)',
      durationSec: 0.9,
      isLoop: false,
      rootMode: 'in_place',
      trimFrames: { in: 0, out: 0 },
      updatedAt: '2026-12-20T00:00:00Z',
    },
    walk_casual: {
      sourceKind: 'actorcore',
      sourceLabel: 'Walk_Casual (ActorCore)',
      durationSec: 1.1,
      isLoop: true,
      rootMode: 'in_place',
      trimFrames: { in: 0, out: 0 },
      updatedAt: '2026-12-20T00:00:00Z',
    },
  };

  const withBindings = getCoreMotionCoverageStats(bindings);
  assert.equal(withBindings.customFilled, 2);
  assert.equal(withBindings.emptyCount, baseline.emptyCount - 1);
  assert.equal(withBindings.nativeCovered, baseline.nativeCovered - 1);
});

test('buildCoreMotionChain bridges filled transitions and layers upper/additive beats', () => {
  const plan = buildCoreMotionChain([
    { action: 'walk_casual', durationSec: 2.5 },
    { action: 'idle_seated_neutral', durationSec: 3.0 },
    { action: 'explain', emotion: 'urgent', durationSec: 2.0 },
    { action: 'nod', durationSec: 1.2 },
  ]);

  // walk_start_fwd is empty by default so it MUST be skipped
  assert.ok(!plan.clips.some((c) => c.slotId === 'walk_start_fwd'));
  // stand_to_sit has a native fallback so it IS inserted as a bridge
  assert.ok(
    plan.clips.some((c) => c.slotId === 'stand_to_sit' && c.isTransitionBridge),
    'Expected stand_to_sit bridge clip before seated idle'
  );

  const talkClip = plan.clips.find((c) => c.slotId === 'talk_open_palm' || c.slotId === 'talk_emphasize_chop');
  assert.ok(talkClip, 'Expected dialogue beat clip');
  assert.equal(talkClip.layer, 'upper');
  assert.equal(talkClip.stanceOut, 'sit_chair');

  const nodClip = plan.clips.find((c) => c.slotId === 'beat_nod_agree');
  assert.ok(nodClip, 'Expected nod additive clip');
  assert.equal(nodClip.layer, 'additive');

  const sitBase = plan.clips.find((c) => c.slotId === 'idle_seated_neutral');
  assert.ok(sitBase, 'Expected seated base loop');
  assert.ok(
    sitBase.startTimeSec + sitBase.durationSec >= nodClip.startTimeSec + nodClip.durationSec - 0.01,
    'Base loop should extend under layered upper/additive dialogue beats'
  );

  assert.equal(plan.finalStance, 'sit_chair');

  const storySteps = convertCoreChainToStorySteps(plan.clips, plan.totalDurationSec);
  assert.equal(storySteps.length, plan.clips.length);
  const walkStep = storySteps.find((s) => s.slot === 'walk');
  assert.ok(walkStep);
  assert.equal(walkStep.autoTravel, false);
  const upperStep = storySteps.find((s) => s.bodyMask === 'upperBody');
  assert.ok(upperStep, 'Expected upperBody StoryMotionChainStep for dialogue overlay');
});

test('buildCoreMotionChain inserts walk_start_fwd once bound to Mixamo', () => {
  const bindings: Record<string, CoreMotionSlotBinding> = {
    walk_start_fwd: {
      sourceKind: 'mixamo',
      sourceLabel: 'Start Walking',
      durationSec: 0.85,
      isLoop: false,
      rootMode: 'in_place',
      trimFrames: { in: 0, out: 0 },
      updatedAt: '2026-12-20T00:00:00Z',
    },
  };

  const plan = buildCoreMotionChain([{ action: 'walk_casual', durationSec: 2.0 }], { bindings });
  assert.equal(plan.clips[0].slotId, 'walk_start_fwd');
  assert.equal(plan.clips[0].isTransitionBridge, true);
  assert.equal(plan.clips[1].slotId, 'walk_casual');
});

test('matchCoreMotionSlot resolves natural language and emotion energy', () => {
  assert.equal(matchCoreMotionSlot('sleep on grass').id, 'sleep_lying_back');
  assert.equal(matchCoreMotionSlot('fall asleep sitting').id, 'fall_asleep_seated');
  assert.ok(CORE_MOTION_BY_ID[matchCoreMotionSlot('yawn tired').id]);
});

test('AI Board Builder manifest, heuristic overlays, and compiler upperBody emission', () => {
  const scene = makeMinimalScene();
  const bindings: Record<string, CoreMotionSlotBinding> = {
    beat_wave: {
      sourceKind: 'mixamo',
      sourceLabel: 'Friendly Wave',
      durationSec: 2.4,
      isLoop: true,
      rootMode: 'in_place',
      trimFrames: { in: 0, out: 0 },
      updatedAt: '2026-12-20T00:00:00Z',
    },
  };

  const catalog = buildCoreMotionPromptCatalog(bindings);
  assert.ok(catalog.includes('beat_wave(upper:mixamo)'));

  const manifest = buildSceneManifestForAi(scene, bindings);
  assert.ok(manifest.includes('CORE MOTION LIBRARY'));
  assert.ok(manifest.includes('beat_wave(upper:mixamo)'));

  const shots = buildHeuristicStoryboard(
    'Nigel sits down on the log and waves hello to the camera.',
    scene,
    bindings
  );
  assert.equal(shots.length, 1);
  assert.equal(shots[0].motionPresetId, 'mot_sit');
  assert.equal(shots[0].overlayMotionSlotId, 'beat_wave');

  const compiled = compileStoryboardStateMachine(shots, scene, {
    coreMotionBindings: bindings,
  });
  const hero = compiled.nextScene.items.find((i) => i.id === 'char_hero');
  assert.ok(hero?.motionChain?.some((st) => st.bodyMask === 'fullBody' && st.slot === 'sit'));
  const waveStep = hero?.motionChain?.find((st) => st.bodyMask === 'upperBody');
  assert.ok(waveStep, 'Expected upperBody overlay step emitted by compiler');
  assert.equal(waveStep.label, 'Friendly Wave');
});
