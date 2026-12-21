import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMotionClipLoopMarkers,
  computeStretchedMotionStepPatch,
} from './storyHelpers';

test('speed mode scales playback speed inversely when shortening or lengthening', () => {
  const shortened = computeStretchedMotionStepPatch({
    mode: 'speed',
    edge: 'right',
    dxNorm: -0.125, // 0.25 -> 0.125 (half duration => 2x speed)
    origStart: 0,
    origDuration: 0.25,
    origSpeed: 1,
    origLoop: false,
    sceneDurationSec: 8,
  });
  assert.equal(shortened.durationNorm, 0.125);
  assert.equal(shortened.speed, 2);

  const lengthened = computeStretchedMotionStepPatch({
    mode: 'speed',
    edge: 'right',
    dxNorm: 0.25, // 0.25 -> 0.5 (double duration => 0.5x speed)
    origStart: 0,
    origDuration: 0.25,
    origSpeed: 1,
    origLoop: false,
    sceneDurationSec: 8,
  });
  assert.equal(lengthened.durationNorm, 0.5);
  assert.equal(lengthened.speed, 0.5);
});

test('loop mode stretches clip without changing speed and enables looping with cycle markers', () => {
  const stretched = computeStretchedMotionStepPatch({
    mode: 'loop',
    edge: 'right',
    dxNorm: 0.5, // 0.25 (2s) -> 0.75 (6s = 3 loops)
    origStart: 0,
    origDuration: 0.25,
    origSpeed: 1,
    origLoop: false,
    sceneDurationSec: 8,
  });
  assert.equal(stretched.durationNorm, 0.75);
  assert.equal(stretched.loop, true);
  assert.equal(stretched.speed, undefined);
  assert.equal(stretched.sourceDurationSec, 2);

  const markers = computeMotionClipLoopMarkers(
    {
      loop: true,
      speed: 1,
      sourceDurationSec: stretched.sourceDurationSec,
    },
    0.75,
    8
  );
  assert.equal(markers.length, 2);
  assert.ok(Math.abs(markers[0] - 1 / 3) < 0.001);
  assert.ok(Math.abs(markers[1] - 2 / 3) < 0.001);
});

test('size mode trims a clip shorter and reveals back up to full source length without changing speed or looping', () => {
  // Start with a 4s clip (0.5 of an 8s timeline) and shorten it to 2s (0.25)
  const trimmed = computeStretchedMotionStepPatch({
    mode: 'size',
    edge: 'right',
    dxNorm: -0.25,
    origStart: 0,
    origDuration: 0.5,
    origSpeed: 1,
    origLoop: true,
    sceneDurationSec: 8,
  });
  assert.equal(trimmed.durationNorm, 0.25);
  assert.equal(trimmed.loop, false);
  assert.equal(trimmed.speed, undefined);
  assert.equal(trimmed.sourceDurationSec, 4);

  // Now stretch it back out past the full 4s — it should reveal up to 0.5 (4s) and cap cleanly
  const revealed = computeStretchedMotionStepPatch({
    mode: 'size',
    edge: 'right',
    dxNorm: 0.4,
    origStart: 0,
    origDuration: 0.25,
    origSpeed: 1,
    origLoop: false,
    origSourceDurationSec: trimmed.sourceDurationSec,
    origTrimStartSec: trimmed.trimStartSec,
    sceneDurationSec: 8,
  });
  assert.equal(revealed.durationNorm, 0.5);
  assert.equal(revealed.loop, false);
  assert.equal(revealed.speed, undefined);

  // Left-edge trim shifts trimStartSec forward and can reveal back to 0
  const leftTrimmed = computeStretchedMotionStepPatch({
    mode: 'size',
    edge: 'left',
    dxNorm: 0.125, // +1s into clip
    origStart: 0.1,
    origDuration: 0.5,
    origSpeed: 1,
    origLoop: false,
    origSourceDurationSec: 4,
    origTrimStartSec: 0,
    sceneDurationSec: 8,
  });
  assert.ok(Math.abs((leftTrimmed.startTime ?? 0) - 0.225) < 0.001);
  assert.ok(Math.abs((leftTrimmed.durationNorm ?? 0) - 0.375) < 0.001);
  assert.equal(leftTrimmed.trimStartSec, 1);
});
