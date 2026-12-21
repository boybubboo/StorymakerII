import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSmartSortPlan, cleanMotionDisplayName } from './motionBulkSort';
import type { CustomMotionPreset } from '../../types/motion';

function mockFile(name: string, relativePath?: string) {
  const file = new File(['dummy'], name, { type: 'application/octet-stream' });
  return { file, relativePath: relativePath ?? name };
}

test('cleanMotionDisplayName strips noisy Mixamo/file tokens cleanly', () => {
  assert.equal(cleanMotionDisplayName('Breathing_Idle_Mixamo.fbx'), 'Breathing Idle');
  assert.equal(cleanMotionDisplayName('Walking_InPlace.glb'), 'Walking');
});

test('buildSmartSortPlan sorts realistic Mixamo folder pack into Core, Alternates, and Extras', () => {
  const existingLib: CustomMotionPreset[] = [
    {
      id: 'existing_1',
      name: 'Waving',
      slot: 'wave',
      duration: 2.0,
      loop: false,
      keyframes: [],
      sourceType: 'mixamo',
      easing: 'easeOut',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const items = buildSmartSortPlan(
    [
      mockFile('Breathing Idle.fbx', 'Mixamo/PackA/Breathing Idle.fbx'),
      mockFile('Walking.fbx', 'Mixamo/Locomotion/Walking.fbx'),
      mockFile('Sad Walk With Bag.fbx', 'Mixamo/Locomotion/Sad Walk With Bag.fbx'),
      mockFile('Waving.fbx', 'Mixamo/Gestures/Waving.fbx'),
      mockFile('Stand To Sit.fbx', 'Mixamo/Seated/Stand To Sit.fbx'),
      mockFile('Capoeira Kick Combo.fbx', 'Mixamo/Dance/Capoeira Kick Combo.fbx'),
    ],
    {},
    existingLib
  );

  const byName = Object.fromEntries(items.map((i) => [i.cleanName, i]));

  assert.equal(byName['Breathing Idle'].disposition, 'core');
  assert.equal(byName['Breathing Idle'].assignedSlotId, 'idle_neutral_breathing');
  assert.equal(byName['Breathing Idle'].detectedSource, 'mixamo');

  assert.equal(byName['Walking'].disposition, 'core');
  assert.equal(byName['Stand To Sit'].disposition, 'core');

  // Duplicate already in library should be flagged as alternate and unchecked by default
  assert.equal(byName['Waving'].disposition, 'alternate');
  assert.equal(byName['Waving'].isExistingDuplicate, true);
  assert.equal(byName['Waving'].included, false);

  // Unmatched dance/combat move goes cleanly into Extras
  assert.equal(byName['Capoeira Kick Combo'].disposition, 'extra');
  assert.equal(byName['Capoeira Kick Combo'].assignedSlotId, null);
});
