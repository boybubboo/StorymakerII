import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { applyCursorMagnifyDistance } from './cursorMagnify';

function createMockOrbitControls(camera: THREE.PerspectiveCamera, target: THREE.Vector3): OrbitControls {
  let updated = 0;
  const clonedTarget = target.clone();
  return {
    enabled: true,
    enableZoom: true,
    zoomToCursor: true,
    screenSpacePanning: true,
    minDistance: 0.25,
    maxDistance: 20,
    target: clonedTarget,
    update() {
      updated++;
      camera.lookAt(clonedTarget);
      camera.updateMatrixWorld();
    },
    get _updates() {
      return updated;
    },
  } as unknown as OrbitControls;
}

test('applyCursorMagnifyDistance zooms directly toward an off-center character head while keeping it pinned under the cursor', () => {
  const camera = new THREE.PerspectiveCamera(45, 16 / 9, 0.05, 100);
  camera.position.set(0, 1.0, 4.0);
  const target = new THREE.Vector3(0, 1.0, 0);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const controls = createMockOrbitControls(camera, target);

  // Character head sits well above torso center at (0.15, 1.85, 0)
  const headWorld = new THREE.Vector3(0.15, 1.85, 0);
  const headNdcBefore = headWorld.clone().project(camera);

  // Magnify in from 4.0m to 0.8m toward the cursor resting on the character's head
  const changed = applyCursorMagnifyDistance(controls, camera, 0.8, {
    x: headNdcBefore.x,
    y: headNdcBefore.y,
  });
  assert.equal(changed, true);

  // Camera and orbit target should both rise toward the character's head (y ≈ 1.68)
  assert.ok(camera.position.y > 1.6, `Camera should rise toward head (got y=${camera.position.y})`);
  assert.ok(controls.target.y > 1.6, `Orbit target should shift up toward head (got y=${controls.target.y})`);
  assert.ok(camera.position.x > 0.1, `Camera should shift horizontally toward head (got x=${camera.position.x})`);

  // And the head point should remain pinned at the exact same screen pixel under the cursor!
  const headNdcAfter = headWorld.clone().project(camera);
  assert.ok(
    Math.abs(headNdcAfter.x - headNdcBefore.x) < 0.015,
    `Head X NDC should remain locked under cursor (before=${headNdcBefore.x}, after=${headNdcAfter.x})`
  );
  assert.ok(
    Math.abs(headNdcAfter.y - headNdcBefore.y) < 0.015,
    `Head Y NDC should remain locked under cursor (before=${headNdcBefore.y}, after=${headNdcAfter.y})`
  );
});

test('applyCursorMagnifyDistance falls back cleanly to current target when cursorNdc is null and respects minDistance', () => {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
  camera.position.set(0, 1.0, 4.0);
  const target = new THREE.Vector3(0, 1.0, 0);
  camera.lookAt(target);
  camera.updateMatrixWorld();
  camera.updateProjectionMatrix();

  const controls = createMockOrbitControls(camera, target);
  const changed = applyCursorMagnifyDistance(controls, camera, 0.05, null);
  assert.equal(changed, true);
  assert.ok(Math.abs(camera.position.distanceTo(controls.target) - 0.25) < 1e-4);
  assert.ok(Math.abs(controls.target.y - 1.0) < 1e-4);
});
