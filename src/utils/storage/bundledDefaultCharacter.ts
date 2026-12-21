import type { CustomAssetMeta, StorySceneState } from '../../types/maker';
import { parseUploadedGlbFile } from '../../three/rendering/gltfAssetManager';
import { cloneProceduralFaceRigSettings } from '../../three/facialRig/proceduralFaceRig';
import { cloneSpringBoneChains } from '../../components/story/springBones/SpringBoneManager';
import { parseCharacterArchiveZip } from './makerArchive';

export const BUNDLED_DEFAULT_CHARACTER_ID_KEY = 'maker.bundledDefaultCharacterId.v1';
export const BUNDLED_DEFAULT_CHARACTER_SIG_KEY = 'maker.bundledDefaultCharacterSig.v1';

export interface BundledDefaultManifest {
  defaultCharacterFile?: string;
  candidates?: string[];
}

export interface LoadedBundledDefaultCharacter {
  meta: CustomAssetMeta;
  buffer: ArrayBuffer;
  filename: string;
  signature: string;
}

const DEFAULT_CANDIDATES = [
  'nigel.character.zip',
  'default.character.zip',
  'nigel.glb',
  'default.glb',
];

function isZipMagic(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

function isGlbMagic(bytes: Uint8Array): boolean {
  // Binary glTF magic header: ASCII "glTF" (0x67, 0x6C, 0x54, 0x46)
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x67 &&
    bytes[1] === 0x6c &&
    bytes[2] === 0x54 &&
    bytes[3] === 0x46
  );
}

/**
 * Parses a raw binary buffer fetched from `/defaults/<filename>` into a normalized
 * `CustomAssetMeta` + `.glb` buffer. Returns `null` if the payload is not a valid
 * `.character.zip` or `.glb` binary (for example, an SPA HTML 200 fallback page).
 */
export async function parseBundledCharacterPayload(
  filename: string,
  rawBuffer: ArrayBuffer
): Promise<LoadedBundledDefaultCharacter | null> {
  const bytes = new Uint8Array(rawBuffer);
  if (bytes.byteLength < 16) return null;

  const signature = `${filename}:${bytes.byteLength}`;

  if (isZipMagic(bytes)) {
    const { meta, buffer } = await parseCharacterArchiveZip(rawBuffer);
    const normalizedRigSettings = meta.rigSettings
      ? {
          ...meta.rigSettings,
          ...(meta.rigSettings.proceduralFaceRig
            ? {
                proceduralFaceRig: cloneProceduralFaceRigSettings(
                  meta.rigSettings.proceduralFaceRig
                ),
              }
            : {}),
        }
      : undefined;
    const finalMeta: CustomAssetMeta = {
      ...meta,
      id: meta.id || 'bundled_default_character',
      category: 'character',
      ...(normalizedRigSettings ? { rigSettings: normalizedRigSettings } : {}),
    };
    return {
      meta: finalMeta,
      buffer,
      filename,
      signature,
    };
  }

  if (isGlbMagic(bytes)) {
    if (typeof File === 'undefined') return null;
    const file = new File([rawBuffer], filename, { type: 'model/gltf-binary' });
    const { meta, buffer } = await parseUploadedGlbFile(file, 'character');
    return {
      meta: {
        ...meta,
        id: 'bundled_default_character',
      },
      buffer,
      filename,
      signature,
    };
  }

  return null;
}

/**
 * Checks `/defaults/manifest.json` (served from `public/defaults/`) for a bundled default
 * character archive (`.character.zip` or `.glb`) and parses it if present.
 * Returns `null` cleanly when no bundled file has been placed in `public/defaults/` yet.
 */
export async function fetchBundledDefaultCharacter(
  existingSig?: string | null
): Promise<
  | { status: 'none' }
  | { status: 'unchanged'; signature: string }
  | { status: 'loaded'; data: LoadedBundledDefaultCharacter }
> {
  if (typeof fetch !== 'function') return { status: 'none' };

  const candidates: string[] = [];
  try {
    const manifestRes = await fetch('/defaults/manifest.json', { cache: 'no-cache' });
    if (manifestRes.ok) {
      const contentType = manifestRes.headers.get('content-type') || '';
      if (contentType.includes('json') || contentType === '') {
        const text = await manifestRes.text();
        if (text.trim().startsWith('{')) {
          const parsed = JSON.parse(text) as BundledDefaultManifest;
          if (parsed.defaultCharacterFile && typeof parsed.defaultCharacterFile === 'string') {
            candidates.push(parsed.defaultCharacterFile.trim());
          }
          if (Array.isArray(parsed.candidates)) {
            for (const c of parsed.candidates) {
              if (typeof c === 'string' && c.trim() && !candidates.includes(c.trim())) {
                candidates.push(c.trim());
              }
            }
          }
        }
      }
    }
  } catch {
    // Fall back to default candidate list
  }

  for (const fallback of DEFAULT_CANDIDATES) {
    if (!candidates.includes(fallback)) candidates.push(fallback);
  }

  for (const rawName of candidates) {
    const cleanName = rawName.replace(/^\/+/, '');
    if (!cleanName || cleanName.includes('..')) continue;
    try {
      const res = await fetch(`/defaults/${encodeURIComponent(cleanName)}`, { cache: 'no-cache' });
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (!isZipMagic(bytes) && !isGlbMagic(bytes)) {
        // Ignore SPA index.html fallbacks
        continue;
      }
      const sig = `${cleanName}:${bytes.byteLength}`;
      if (existingSig && existingSig === sig) {
        return { status: 'unchanged', signature: sig };
      }
      const parsed = await parseBundledCharacterPayload(cleanName, buf);
      if (parsed) {
        return { status: 'loaded', data: parsed };
      }
    } catch {
      // Try next candidate
    }
  }

  return { status: 'none' };
}

/**
 * Replaces the untouched default `Standard Humanoid` placeholder (`story_hero_1`) in a
 * Story scene with the bundled default character, while leaving any user-edited scenes untouched.
 */
export function upgradeDefaultStorySceneWithCharacter(
  scene: StorySceneState,
  characterMeta: CustomAssetMeta
): StorySceneState {
  let changed = false;
  const nextItems = scene.items.map((item) => {
    if (
      item.id === 'story_hero_1' &&
      item.kind === 'character' &&
      item.actorTarget?.kind === 'standardHumanoid' &&
      item.name === 'Standard Humanoid'
    ) {
      changed = true;
      const clonedSpringChains = cloneSpringBoneChains(characterMeta.springBoneChains);
      return {
        ...item,
        name: characterMeta.name,
        subtitle: 'Default studio character',
        actorTarget: {
          kind: 'customAsset' as const,
          category: 'hero' as const,
          assetId: characterMeta.id,
          label: characterMeta.name,
        },
        ...(clonedSpringChains.length > 0 ? { springBoneChains: clonedSpringChains } : {}),
      };
    }
    return item;
  });

  if (!changed) return scene;
  return {
    ...scene,
    items: nextItems,
  };
}
