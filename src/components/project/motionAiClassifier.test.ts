import assert from 'node:assert/strict';
import test from 'node:test';
import { buildCoreMotionPromptCatalog } from '../../data/coreMotionManifest';
import type { CustomMotionPreset } from '../../types/motion';
import {
  classifyMotionPresetDeterministically,
  detectMotionOrigin,
  inferUnifiedCoreCategory,
  mapCoreCategoryToLegacyCategory,
  scoreExtraPresetForBeat,
} from './motionAiClassifier';

function makePreset(id: string, name: string, overrides?: Partial<CustomMotionPreset>): CustomMotionPreset {
  return {
    id,
    name,
    slot: 'idle',
    duration: 1.4,
    loop: true,
    easing: 'linear',
    keyframes: [{ id: `${id}_kf0`, time: 0, bones: {} }],
    updatedAt: '2026-01-01T00:00:00.000Z',
    sourceType: 'mixamo',
    ...overrides,
  };
}

test('classifyMotionPresetDeterministically sorts walks, turns, gestures, and moods into categories', () => {
  const happyWalk = classifyMotionPresetDeterministically(makePreset('p_happy', 'Happy Walk'));
  assert.equal(happyWalk.coreCategory, 'travel_cycles');
  assert.equal(happyWalk.aiActionRole, 'walk');
  assert.equal(happyWalk.aiMood, 'happy');
  assert.equal(happyWalk.slot, 'walk');

  const sadWalk = classifyMotionPresetDeterministically(makePreset('p_sad', 'Sad Walk'));
  assert.equal(sadWalk.coreCategory, 'travel_cycles');
  assert.equal(sadWalk.aiActionRole, 'walk');
  assert.equal(sadWalk.aiMood, 'sad');

  const leftTurn = classifyMotionPresetDeterministically(
    makePreset('p_turn', 'Left Turn 90', { loop: false, duration: 0.9 })
  );
  assert.equal(leftTurn.coreCategory, 'locomotion_transitions');
  assert.equal(leftTurn.aiActionRole, 'turn');

  const wave = classifyMotionPresetDeterministically(
    makePreset('p_wave', 'Friendly Wave', { loop: false, duration: 1.6 })
  );
  assert.equal(wave.coreCategory, 'dialogue_beats');
  assert.equal(wave.aiActionRole, 'gesture');
  assert.equal(wave.upperBodyFriendly, true);
  assert.equal(wave.defaultBodyMask, 'upperBody');
});

test('scoreExtraPresetForBeat matches mood-specific walks accurately over opposite moods', () => {
  const happyWalk = classifyMotionPresetDeterministically(makePreset('p_hw', 'Happy Walk'));
  const sadWalk = classifyMotionPresetDeterministically(makePreset('p_sw', 'Sad Walk'));

  const happyScore = scoreExtraPresetForBeat('Nigel walks cheerfully toward the camera', 'happy', happyWalk);
  const wrongSadScore = scoreExtraPresetForBeat('Nigel walks cheerfully toward the camera', 'happy', sadWalk);
  assert.ok(happyScore > wrongSadScore, `Expected happy walk (${happyScore}) > sad walk (${wrongSadScore})`);

  const sadBeatSadScore = scoreExtraPresetForBeat('Nigel walks away slowly looking defeated', 'sad', sadWalk);
  const sadBeatHappyScore = scoreExtraPresetForBeat('Nigel walks away slowly looking defeated', 'sad', happyWalk);
  assert.ok(sadBeatSadScore > sadBeatHappyScore, `Expected sad walk (${sadBeatSadScore}) > happy walk (${sadBeatHappyScore})`);
});

test('buildCoreMotionPromptCatalog exposes categorized extra clips for the AI director', () => {
  const library = [
    classifyMotionPresetDeterministically(makePreset('p_hw', 'Happy Walk')),
    classifyMotionPresetDeterministically(makePreset('p_turn', 'Sharp Left Turn', { loop: false })),
  ];
  const catalog = buildCoreMotionPromptCatalog({}, library);
  assert.match(catalog, /IMPORTED CUSTOM & EXTRA CLIPS/);
  assert.match(catalog, /p_hw\["Happy Walk" walk\/happy/);
  assert.match(catalog, /p_turn\["Sharp Left Turn" turn/);
});

test('unified category, origin detection, and user mood edits stay synced and preserved', () => {
  const manualWalk = makePreset('p_m04', 'Walk_04', {
    slot: 'walk',
    coreCategory: 'travel_cycles',
    aiMood: 'sad',
  });
  assert.equal(inferUnifiedCoreCategory(manualWalk), 'travel_cycles');
  assert.equal(mapCoreCategoryToLegacyCategory('travel_cycles'), 'travel');
  assert.equal(mapCoreCategoryToLegacyCategory('seated_props'), 'working');
  assert.equal(mapCoreCategoryToLegacyCategory('anchors_idles'), 'custom');
  assert.equal(detectMotionOrigin(manualWalk), 'mixamo');

  const reClassified = classifyMotionPresetDeterministically(manualWalk);
  assert.equal(reClassified.aiMood, 'sad');
  assert.equal(reClassified.coreCategory, 'travel_cycles');

  const actorCoreClip = makePreset('p_ac', 'RL_Casual_Talk', { sourceType: 'custom' });
  assert.equal(detectMotionOrigin(actorCoreClip), 'actorcore');
  const nativeClip = makePreset('builtin_walk', 'Walk', { sourceType: 'builtin' });
  assert.equal(detectMotionOrigin(nativeClip), 'native');
});

test('buildCoreMotionPromptCatalog hides archived clips and puts starred clips first', () => {
  const library = [
    classifyMotionPresetDeterministically(makePreset('p_reg', 'Casual Walk')),
    classifyMotionPresetDeterministically(makePreset('p_hidden', 'Archived Walk Test', { isArchived: true })),
    classifyMotionPresetDeterministically(makePreset('p_star', 'Go-To Happy Walk', { isFavorite: true })),
  ];
  const catalog = buildCoreMotionPromptCatalog({}, library);
  assert.doesNotMatch(catalog, /p_hidden/);
  assert.match(catalog, /p_star/);
  assert.match(catalog, /p_reg/);
  assert.ok(
    catalog.indexOf('p_star') < catalog.indexOf('p_reg'),
    'Starred clip should appear before non-starred clip within category'
  );
});

