import test from 'node:test';
import assert from 'node:assert/strict';
import { createDefaultStoryScene, type StorySceneState } from '../../types/maker';
import {
  applyBatchDeleteTimelineTargets,
  applyBatchMoveTimelineTargets,
  applyPasteTimelineClipboard,
  snapshotTimelineClipboard,
} from './storyTimelineClipboard';

function makeTestScene(): StorySceneState {
  const base = createDefaultStoryScene();
  const hero = base.items[0];
  hero.motionChain = [
    {
      id: 'step_a',
      presetId: 'walk',
      label: 'Walk',
      slot: 'walk',
      speed: 1,
      blendIn: 0.2,
      blendOut: 0.2,
      mirror: false,
      loop: true,
      startTime: 0.1,
      durationNorm: 0.2,
    },
    {
      id: 'step_b',
      presetId: 'wave',
      label: 'Wave',
      slot: 'wave',
      speed: 1,
      blendIn: 0.2,
      blendOut: 0.2,
      mirror: false,
      loop: false,
      startTime: 0.35,
      durationNorm: 0.15,
    },
  ];
  base.items.push({
    ...hero,
    id: 'audio_1',
    kind: 'audio',
    name: 'Music Cue',
    motionChain: [],
    keyframes: [],
    clipStart: 0.2,
    clipDuration: 0.25,
  });
  base.cameraLookCues = [
    { id: 'cue_1', kind: 'camera', time: 0.15, label: 'Cam Cut 1', cameraId: 'studio' },
  ];
  base.beats = [{ id: 'beat_1', time: 0.25, name: 'Beat 1', color: '#2BB673' }];
  return base;
}

test('snapshot and paste preserves multi-clip relative offsets at playhead', () => {
  const scene = makeTestScene();
  const heroId = scene.items[0].id;
  const clip = snapshotTimelineClipboard(scene, [
    { kind: 'motionClip', itemId: heroId, stepId: 'step_a' },
    { kind: 'motionClip', itemId: heroId, stepId: 'step_b' },
    { kind: 'audioClip', itemId: 'audio_1' },
  ]);
  assert.ok(clip);
  assert.equal(clip.anchorNorm, 0.1);
  assert.equal(clip.motionClips.length, 2);
  assert.equal(clip.audioClips.length, 1);

  let idSeq = 1;
  const { nextScene, pastedTargets } = applyPasteTimelineClipboard(
    scene,
    clip,
    0.5, // paste at playhead = 0.5
    heroId,
    () => `new_${idSeq++}`
  );

  assert.equal(pastedTargets.length, 3);
  const nextHero = nextScene.items.find((i) => i.id === heroId)!;
  assert.equal(nextHero.motionChain?.length, 4);

  // step_a was at 0.1 -> pasted at 0.5; step_b was at 0.35 (+0.25) -> pasted at 0.75
  const pastedA = nextHero.motionChain![2];
  const pastedB = nextHero.motionChain![3];
  assert.ok(Math.abs((pastedA.startTime ?? 0) - 0.5) < 0.001);
  assert.ok(Math.abs((pastedB.startTime ?? 0) - 0.75) < 0.001);

  // audio_1 was at 0.2 (+0.1 from anchor) -> pasted at 0.6
  const pastedAudio = nextScene.items.find((i) => i.kind === 'audio' && i.id !== 'audio_1')!;
  assert.ok(pastedAudio);
  assert.ok(Math.abs(pastedAudio.clipStart - 0.6) < 0.001);
});

test('batch delete removes selected motion clips, audio clips, cues, and beats atomically', () => {
  const scene = makeTestScene();
  const heroId = scene.items[0].id;

  const after = applyBatchDeleteTimelineTargets(scene, [
    { kind: 'motionClip', itemId: heroId, stepId: 'step_a' },
    { kind: 'audioClip', itemId: 'audio_1' },
    { kind: 'cameraLookCue', cueId: 'cue_1' },
    { kind: 'beat', beatId: 'beat_1' },
  ]);

  const hero = after.items.find((i) => i.id === heroId)!;
  assert.equal(hero.motionChain?.length, 1);
  assert.equal(hero.motionChain![0].id, 'step_b');
  assert.equal(after.items.filter((i) => i.kind === 'audio').length, 0);
  assert.equal(after.cameraLookCues?.length, 0);
  assert.equal(after.beats?.length, 0);
});

test('batch move shifts all selected clips together while clamping inside timeline bounds', () => {
  const scene = makeTestScene();
  const heroId = scene.items[0].id;

  const moved = applyBatchMoveTimelineTargets(
    scene,
    [
      {
        target: { kind: 'motionClip', itemId: heroId, stepId: 'step_a' },
        origTime: 0.1,
        durationNorm: 0.2,
      },
      {
        target: { kind: 'audioClip', itemId: 'audio_1' },
        origTime: 0.2,
        durationNorm: 0.25,
      },
    ],
    0.2
  );

  const hero = moved.items.find((i) => i.id === heroId)!;
  assert.ok(Math.abs((hero.motionChain![0].startTime ?? 0) - 0.3) < 0.001);
  const audio = moved.items.find((i) => i.id === 'audio_1')!;
  assert.ok(Math.abs(audio.clipStart - 0.4) < 0.001);
});
