import assert from 'node:assert/strict';
import test from 'node:test';
import { createDefaultStoryScene, type CustomAssetMeta } from '../../types/maker';
import { createDefaultProceduralFaceRigSettings } from '../../three/facialRig/proceduralFaceRig';
import { buildCharacterArchive } from './makerArchive';
import {
  parseBundledCharacterPayload,
  upgradeDefaultStorySceneWithCharacter,
} from './bundledDefaultCharacter';

test('parseBundledCharacterPayload ignores SPA HTML fallback payloads cleanly', async () => {
  const html = new TextEncoder().encode('<!DOCTYPE html><html><body>App</body></html>').buffer;
  const result = await parseBundledCharacterPayload('nigel.character.zip', html);
  assert.equal(result, null);
});

test('parseBundledCharacterPayload loads a bundled .character.zip with full rig and face data intact', async () => {
  const faceRig = createDefaultProceduralFaceRigSettings();
  faceRig.enabled = true;
  faceRig.showEyes = true;
  faceRig.showEyeballs = true;
  faceRig.upperTeethStyle = 'buck';
  faceRig.tongueStyle = 'curved';

  const nigelMeta: CustomAssetMeta = {
    id: 'nigel_asset_01',
    name: 'Nigel',
    fileName: 'nigel.glb',
    category: 'character',
    createdAt: '2026-12-17T00:00:00.000Z',
    byteSize: 16,
    hasSkeleton: true,
    clipMap: {},
    groundOffset: 0,
    defaultScale: 1,
    animSpeed: 1,
    animationClips: [],
    rigSettings: {
      mode: 'procedural',
      boneMap: { hips: 'mixamorigHips', head: 'mixamorigHead' },
      limbSwingAxis: 'auto',
      jawHingeAxis: 'auto',
      armRelaxAngle: 52,
      armSpreadAngle: 14,
      idleArmSpreadAngle: 14,
      mirrorArmRelax: true,
      mirrorLimbSwing: false,
      motionStrength: 1,
      headMotion: 1,
      facingOffsetDeg: 0,
      slotTuning: {
        walk: {
          speedMultiplier: 1,
          strideLength: 1,
          kneeBend: 1,
          feetSpreadDeg: -6,
          armSwing: 1,
          armSideOffsetDeg: 4,
          bounce: 1,
          torsoLean: 0,
        },
      },
      proceduralFaceRig: faceRig,
      visemeLibrary: [{ id: 'AA', label: 'AA', shape: { openAh: 0.9 } }],
      visemeMouthIntensity: 1.15,
    },
  };

  const fakeGlb = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 16, 0, 0, 0, 0, 0, 0, 0]).buffer;
  const archive = await buildCharacterArchive(nigelMeta, fakeGlb, 'Nigel');
  const archiveBuffer = await archive.blob.arrayBuffer();

  const loaded = await parseBundledCharacterPayload('nigel.character.zip', archiveBuffer);
  assert.ok(loaded, 'Expected bundled archive to parse cleanly');
  assert.equal(loaded.meta.name, 'Nigel');
  assert.equal(loaded.meta.rigSettings?.proceduralFaceRig?.enabled, true);
  assert.equal(loaded.meta.rigSettings?.proceduralFaceRig?.upperTeethStyle, 'buck');
  assert.equal(loaded.meta.rigSettings?.proceduralFaceRig?.tongueStyle, 'curved');
  assert.equal(loaded.meta.rigSettings?.visemeLibrary?.length, 1);
  assert.equal(loaded.meta.rigSettings?.slotTuning?.walk?.feetSpreadDeg, -6);
  assert.equal(loaded.buffer.byteLength, 16);
});

test('upgradeDefaultStorySceneWithCharacter replaces untouched Standard Humanoid but leaves custom scenes alone', () => {
  const nigelMeta: CustomAssetMeta = {
    id: 'nigel_asset_01',
    name: 'Nigel',
    fileName: 'nigel.glb',
    category: 'character',
    createdAt: '2026-12-17T00:00:00.000Z',
    byteSize: 16,
    hasSkeleton: true,
    clipMap: {},
    groundOffset: 0,
    defaultScale: 1,
    animSpeed: 1,
    animationClips: [],
  };

  const starter = createDefaultStoryScene();
  const upgraded = upgradeDefaultStorySceneWithCharacter(starter, nigelMeta);
  assert.equal(upgraded.items[0].name, 'Nigel');
  assert.deepEqual(upgraded.items[0].actorTarget, {
    kind: 'customAsset',
    category: 'hero',
    assetId: 'nigel_asset_01',
    label: 'Nigel',
  });

  // User-edited scene with another character name should NOT be overwritten
  const edited = {
    ...starter,
    items: [
      {
        ...starter.items[0],
        name: 'Tiny Magical Dragon',
      },
    ],
  };
  const untouched = upgradeDefaultStorySceneWithCharacter(edited, nigelMeta);
  assert.equal(untouched, edited);
});
