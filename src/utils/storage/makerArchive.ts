import JSZip from 'jszip';
import type {
  AudioClipMeta,
  CustomAssetMeta,
  CustomTextureAssetMeta,
  GameProject,
  VoiceClipMeta,
} from '../../types/maker';
import { arrayBufferToBase64 } from '../vaults/assetVault';
import type { StoredMotionVault } from '../vaults/motionVault';

/**
 * Local-storage creative keys bundled into full project archives so voice cards,
 * default character/eye/tongue/viseme presets, hair/tree styles, player builds,
 * live face rig tuning/calibration, and custom FX/mechanism presets survive across devices.
 */
export const STUDIO_EXTRAS_STORAGE_KEYS = [
  'maker.voiceCards.v1',
  'maker.defaultCharacterPresets.v1',
  'maker.defaultTreeStyles.v1',
  'maker.customHairPresets.v1',
  'maker.playerBuilds.v1',
  'maker.playerExtArch.v1',
  'maker.playerSurfaceDetails.v1',
  'maker_live_face_rig_tuning_v1',
  'maker_live_face_calibration_v1',
  'maker_interaction_custom_presets_v1',
  'maker_custom_fx_library_v1',
] as const;

export function collectStudioExtrasLocalStorage(): Record<string, string> {
  const extras: Record<string, string> = {};
  if (typeof localStorage === 'undefined') return extras;
  for (const key of STUDIO_EXTRAS_STORAGE_KEYS) {
    try {
      const value = localStorage.getItem(key);
      if (value !== null && value.length > 0) {
        extras[key] = value;
      }
    } catch {
      // Ignore unavailable storage slots
    }
  }
  return extras;
}

export function restoreStudioExtrasLocalStorage(extras: Record<string, string> | undefined): void {
  if (!extras || typeof localStorage === 'undefined') return;
  const allowed = new Set<string>(STUDIO_EXTRAS_STORAGE_KEYS);
  for (const [key, value] of Object.entries(extras)) {
    if (!allowed.has(key) || typeof value !== 'string') continue;
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore quota errors
    }
  }
}

export interface CompressedMakerResult {
  blob: Blob;
  filename: string;
  rawBytes: number;
  compressedBytes: number;
  compressed: boolean;
}

export interface ZipAssetEntry {
  meta: CustomAssetMeta;
  buffer: ArrayBuffer;
}

export interface ZipTextureEntry {
  meta: CustomTextureAssetMeta;
  mimeType: string;
  buffer: ArrayBuffer;
}

export interface ZipVoiceEntry {
  meta: VoiceClipMeta;
  mimeType: string;
  buffer: ArrayBuffer;
}

export interface ZipAudioEntry {
  meta: AudioClipMeta;
  mimeType: string;
  buffer: ArrayBuffer;
}

export interface ZipProjectExportResult {
  blob: Blob;
  filename: string;
  fileCount: number;
  zipBytes: number;
  assetCount: number;
  textureCount: number;
  voiceCount: number;
  audioCount?: number;
}

interface ZipManifestAssetRef {
  id: string;
  file: string;
  meta: CustomAssetMeta;
}

interface ZipManifestTextureRef {
  id: string;
  file: string;
  mimeType: string;
  meta: CustomTextureAssetMeta;
}

interface ZipManifestVoiceRef {
  id: string;
  file: string;
  mimeType: string;
  meta: VoiceClipMeta;
}

interface ZipManifestAudioRef {
  id: string;
  file: string;
  mimeType: string;
  meta: AudioClipMeta;
}

interface MakerZipManifest {
  format: 'maker.zip.v1';
  app: 'Maker';
  exportedAt: string;
  title: string;
  subtitle: string;
  summary: string;
  sharedBy?: string;
  projectFile: string;
  assets: ZipManifestAssetRef[];
  textures: ZipManifestTextureRef[];
  voiceOvers: ZipManifestVoiceRef[];
  audioClips?: ZipManifestAudioRef[];
  motionVaultFile?: string;
  studioExtrasFile?: string;
}

function slugifySegment(value: string, fallback = 'item'): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || fallback;
}

function extensionFromMime(mimeType: string, fallback: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('svg')) return 'svg';
  if (lower.includes('webm')) return 'webm';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a';
  return fallback;
}

export function projectToMakerFilename(name: string): string {
  const slug = slugifySegment(name, 'maker-game');
  return `${slug}.maker`;
}

export function projectToZipFilename(name: string): string {
  const slug = slugifySegment(name, 'maker-adventure');
  return `${slug}.zip`;
}

/**
 * Compresses a serialized Maker JSON bundle into a compact gzip-compressed `.maker` binary Blob.
 * Uses native Web Streams CompressionStream('gzip') with a safe uncompressed fallback if unavailable.
 */
export async function compressMakerBundle(
  jsonText: string,
  projectName: string
): Promise<CompressedMakerResult> {
  const encoder = new TextEncoder();
  const rawUint8 = encoder.encode(jsonText);
  const rawBytes = rawUint8.byteLength;
  const filename = projectToMakerFilename(projectName);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressedStream = new Blob([rawUint8])
        .stream()
        .pipeThrough(new CompressionStream('gzip'));
      const buffer = await new Response(compressedStream).arrayBuffer();
      return {
        blob: new Blob([buffer], { type: 'application/octet-stream' }),
        filename,
        rawBytes,
        compressedBytes: buffer.byteLength,
        compressed: true,
      };
    } catch {
      // Fall back to plain UTF-8 bytes if gzip stream fails
    }
  }

  return {
    blob: new Blob([rawUint8], { type: 'application/json' }),
    filename,
    rawBytes,
    compressedBytes: rawBytes,
    compressed: false,
  };
}

/**
 * Bundles a Maker project and its referenced binary assets (3D .glb models, custom textures,
 * voiceovers) plus manifest & README into a downloadable ZIP archive.
 */
export async function buildProjectZipArchive(params: {
  project: GameProject;
  sharedBy?: string;
  assets?: ZipAssetEntry[];
  textures?: ZipTextureEntry[];
  voiceOvers?: ZipVoiceEntry[];
  audioClips?: ZipAudioEntry[];
  motionVault?: StoredMotionVault | null;
  studioExtras?: Record<string, string> | null;
}): Promise<ZipProjectExportResult> {
  const { project, sharedBy } = params;
  const assets = params.assets ?? [];
  const textures = params.textures ?? [];
  const voiceOvers = params.voiceOvers ?? [];
  const audioClips = params.audioClips ?? [];
  const motionVault = params.motionVault ?? null;
  const studioExtras = params.studioExtras ?? null;

  const zip = new JSZip();
  const exportedAt = new Date().toISOString();
  const entityCount = project.levels.reduce((sum, lvl) => sum + lvl.entities.length, 0);
  const targetProject: GameProject = sharedBy?.trim()
    ? { ...project, sharedBy: sharedBy.trim() }
    : project;

  let fileCount = 0;

  zip.file('project.json', JSON.stringify(targetProject, null, 2));
  fileCount += 1;

  const manifestAssets: ZipManifestAssetRef[] = [];
  for (const entry of assets) {
    const safeName = slugifySegment(entry.meta.name, 'model');
    const path = `assets/${entry.meta.id}-${safeName}.glb`;
    zip.file(path, entry.buffer);
    fileCount += 1;
    manifestAssets.push({
      id: entry.meta.id,
      file: path,
      meta: entry.meta,
    });
  }

  const manifestTextures: ZipManifestTextureRef[] = [];
  for (const entry of textures) {
    const safeName = slugifySegment(entry.meta.name, 'texture');
    const ext = extensionFromMime(entry.mimeType, 'png');
    const path = `textures/${entry.meta.id}-${safeName}.${ext}`;
    zip.file(path, entry.buffer);
    fileCount += 1;
    manifestTextures.push({
      id: entry.meta.id,
      file: path,
      mimeType: entry.mimeType,
      meta: entry.meta,
    });
  }

  const manifestVoices: ZipManifestVoiceRef[] = [];
  for (const entry of voiceOvers) {
    const safeName = slugifySegment(entry.meta.name || 'voice', 'voice');
    const ext = extensionFromMime(entry.mimeType, 'webm');
    const path = `voiceovers/${entry.meta.id}-${safeName}.${ext}`;
    zip.file(path, entry.buffer);
    fileCount += 1;
    manifestVoices.push({
      id: entry.meta.id,
      file: path,
      mimeType: entry.mimeType,
      meta: entry.meta,
    });
  }

  const manifestAudio: ZipManifestAudioRef[] = [];
  for (const entry of audioClips) {
    const safeName = slugifySegment(entry.meta.name || 'audio', 'audio');
    const ext = extensionFromMime(entry.mimeType, 'wav');
    const path = `audio/${entry.meta.id}-${safeName}.${ext}`;
    zip.file(path, entry.buffer);
    fileCount += 1;
    manifestAudio.push({
      id: entry.meta.id,
      file: path,
      mimeType: entry.mimeType,
      meta: entry.meta,
    });
  }

  let motionVaultFile: string | undefined;
  if (
    motionVault &&
    (motionVault.presets.length > 0 ||
      motionVault.sequences.length > 0 ||
      (motionVault.contextualObjectMotions?.length ?? 0) > 0 ||
      Object.keys(motionVault.heroMotionSlots).length > 0 ||
      Object.keys(motionVault.npcMotionSlots).length > 0 ||
      Object.keys(motionVault.buddyMotionSlots).length > 0 ||
      Object.keys(motionVault.baddieMotionSlots).length > 0)
  ) {
    motionVaultFile = 'motion-vault.json';
    zip.file(motionVaultFile, JSON.stringify(motionVault, null, 2));
    fileCount += 1;
  }

  let studioExtrasFile: string | undefined;
  const studioExtrasCount = studioExtras ? Object.keys(studioExtras).length : 0;
  if (studioExtras && studioExtrasCount > 0) {
    studioExtrasFile = 'studio-extras.json';
    zip.file(studioExtrasFile, JSON.stringify(studioExtras, null, 2));
    fileCount += 1;
  }

  const manifest: MakerZipManifest = {
    format: 'maker.zip.v1',
    app: 'Maker',
    exportedAt,
    title: targetProject.name,
    subtitle: targetProject.coverTagline || targetProject.tagline,
    summary: `${targetProject.levels.length} levels, ${entityCount} entities`,
    ...(targetProject.sharedBy ? { sharedBy: targetProject.sharedBy } : {}),
    projectFile: 'project.json',
    assets: manifestAssets,
    textures: manifestTextures,
    voiceOvers: manifestVoices,
    ...(manifestAudio.length > 0 ? { audioClips: manifestAudio } : {}),
    ...(motionVaultFile ? { motionVaultFile } : {}),
    ...(studioExtrasFile ? { studioExtrasFile } : {}),
  };

  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  fileCount += 1;

  const levelLines = targetProject.levels
    .map(
      (lvl, idx) =>
        `  ${idx + 1}. ${lvl.name} (${lvl.biome}, ${lvl.entities.length} entities)`
    )
    .join('\n');

  const readmeText = [
    `${targetProject.name}`,
    `${'='.repeat(Math.max(8, targetProject.name.length))}`,
    targetProject.coverTagline || targetProject.tagline,
    '',
    `Exported:   ${exportedAt}`,
    `Difficulty: ${targetProject.difficulty}`,
    `Levels:     ${targetProject.levels.length}`,
    `Entities:   ${entityCount}`,
    `3D Models:  ${assets.length}`,
    `Textures:   ${textures.length}`,
    `Voiceovers: ${voiceOvers.length}`,
    `Audio:      ${audioClips.length}`,
    ...(targetProject.sharedBy ? [`Creator:    ${targetProject.sharedBy}`] : []),
    '',
    'Levels:',
    levelLines || '  (none)',
    '',
    'Contents:',
    '  - project.json     Complete game state (levels, terrain, cast, rules, HUD)',
    '  - manifest.json    Archive metadata and binary asset index',
    ...(assets.length > 0 ? ['  - assets/          Custom 3D .glb models (characters, eyeballs, rigs, flora, props)'] : []),
    ...(textures.length > 0 ? ['  - textures/        Custom surface/foliage textures'] : []),
    ...(voiceOvers.length > 0 ? ['  - voiceovers/      Recorded dialogue & story voiceovers'] : []),
    ...(audioClips.length > 0 ? ['  - audio/           Custom & edited music and sound effects'] : []),
    ...(motionVaultFile ? ['  - motion-vault.json Custom motions, sequences & contextual animation slots'] : []),
    ...(studioExtrasFile ? ['  - studio-extras.json Voice cards, character/eye/tongue/viseme presets, hair/tree styles & face rig tuning'] : []),
    '',
    'To reopen this 3D adventure in Maker, click Open in the Project Browser and select this .zip file.',
    '',
  ].join('\n');

  zip.file('README.txt', readmeText);
  fileCount += 1;

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob,
    filename: projectToZipFilename(targetProject.name),
    fileCount,
    zipBytes: blob.size,
    assetCount: assets.length,
    textureCount: textures.length,
    voiceCount: voiceOvers.length,
    audioCount: audioClips.length,
  };
}

/**
 * Triggers a browser download for a Blob using the given filename.
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Reads either a gzip-compressed binary `.maker` file or a plain UTF-8 `.maker` / `.json` file
 * and returns the decoded JSON string.
 */
export async function readMakerFileAsText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  // Detect gzip magic bytes (0x1F, 0x8B)
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;
  if (isGzip) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('This browser does not support decompressing compressed .maker files.');
    }
    const decompressedStream = new Blob([bytes])
      .stream()
      .pipeThrough(new DecompressionStream('gzip'));
    return await new Response(decompressedStream).text();
  }

  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Checks whether a file is a ZIP archive (PK\x03\x04 magic bytes or `.zip` extension).
 */
export async function isZipArchiveFile(file: File): Promise<boolean> {
  if (file.name.toLowerCase().endsWith('.zip')) return true;
  const header = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  return (
    header.length >= 4 &&
    header[0] === 0x50 &&
    header[1] === 0x4b &&
    header[2] === 0x03 &&
    header[3] === 0x04
  );
}

/**
 * Reads an exported Maker `.zip` archive and returns a JSON bundle string compatible with `importProjectJSON`.
 */
export async function readMakerZipAsBundleText(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const manifestEntry = zip.file('manifest.json');
  let manifest: Partial<MakerZipManifest> | null = null;
  if (manifestEntry) {
    try {
      manifest = JSON.parse(await manifestEntry.async('text')) as Partial<MakerZipManifest>;
    } catch {
      manifest = null;
    }
  }

  const projectPath = manifest?.projectFile || 'project.json';
  const projectEntry =
    zip.file(projectPath) ??
    zip.file('project.json') ??
    Object.values(zip.files).find((f) => !f.dir && f.name.endsWith('.json') && f.name !== 'manifest.json');

  if (!projectEntry) {
    throw new Error('No project.json found inside that ZIP archive.');
  }

  const parsedProject = JSON.parse(await projectEntry.async('text'));
  if (parsedProject && parsedProject.project && Array.isArray(parsedProject.project.levels)) {
    return JSON.stringify(parsedProject);
  }

  const assets = [];
  for (const ref of manifest?.assets ?? []) {
    const entry = zip.file(ref.file);
    if (!entry) continue;
    const ab = await entry.async('arraybuffer');
    assets.push({
      meta: ref.meta,
      base64Glb: arrayBufferToBase64(ab),
    });
  }

  const textures = [];
  for (const ref of manifest?.textures ?? []) {
    const entry = zip.file(ref.file);
    if (!entry) continue;
    const ab = await entry.async('arraybuffer');
    textures.push({
      meta: ref.meta,
      mimeType: ref.mimeType,
      base64Image: arrayBufferToBase64(ab),
    });
  }

  const voiceOvers = [];
  for (const ref of manifest?.voiceOvers ?? []) {
    const entry = zip.file(ref.file);
    if (!entry) continue;
    const ab = await entry.async('arraybuffer');
    voiceOvers.push({
      meta: ref.meta,
      mimeType: ref.mimeType,
      base64Audio: arrayBufferToBase64(ab),
    });
  }

  const audioClips = [];
  for (const ref of manifest?.audioClips ?? []) {
    const entry = zip.file(ref.file);
    if (!entry) continue;
    const ab = await entry.async('arraybuffer');
    audioClips.push({
      meta: ref.meta,
      mimeType: ref.mimeType,
      base64Audio: arrayBufferToBase64(ab),
    });
  }

  let motionVault: StoredMotionVault | undefined;
  const motionEntry = zip.file(manifest?.motionVaultFile || 'motion-vault.json');
  if (motionEntry) {
    try {
      motionVault = JSON.parse(await motionEntry.async('text')) as StoredMotionVault;
    } catch {
      motionVault = undefined;
    }
  }

  let studioExtras: Record<string, string> | undefined;
  const extrasEntry = zip.file(manifest?.studioExtrasFile || 'studio-extras.json');
  if (extrasEntry) {
    try {
      studioExtras = JSON.parse(await extrasEntry.async('text')) as Record<string, string>;
    } catch {
      studioExtras = undefined;
    }
  }

  return JSON.stringify({
    format: 'maker.game.v2',
    sharedBy: manifest?.sharedBy,
    project: parsedProject,
    ...(assets.length > 0 ? { assets } : {}),
    ...(textures.length > 0 ? { textures } : {}),
    ...(voiceOvers.length > 0 ? { voiceOvers } : {}),
    ...(audioClips.length > 0 ? { audioClips } : {}),
    ...(motionVault ? { motionVault } : {}),
    ...(studioExtras ? { studioExtras } : {}),
  });
}

export interface CharacterZipManifest {
  format: 'maker.character.v1';
  app: 'Maker';
  exportedAt: string;
  name: string;
  glbFile: string;
  meta: CustomAssetMeta;
}

export interface CharacterArchiveResult {
  blob: Blob;
  filename: string;
  glbFilename: string;
  zipBytes: number;
}

export function characterToZipFilename(name: string): string {
  const slug = slugifySegment(name, 'character');
  return `${slug}.character.zip`;
}

export function characterToGlbFilename(name: string): string {
  const slug = slugifySegment(name, 'character');
  return `${slug}.glb`;
}

/**
 * Prompts native OS Save dialog (allowing the user to pick Desktop directly) when running
 * outside cross-origin iframes, or triggers a standard browser download inside iframes.
 */
export async function saveBlobToDesktop(
  blob: Blob,
  filename: string,
  pickerAccept?: { description: string; accept: Record<string, string[]> }
): Promise<'saved-picker' | 'downloaded' | 'cancelled'> {
  if (typeof window !== 'undefined') {
    const win = window as unknown as {
      showSaveFilePicker?: (opts: {
        suggestedName: string;
        types?: Array<{ description: string; accept: Record<string, string[]> }>;
      }) => Promise<{
        createWritable: () => Promise<{
          write: (data: Blob) => Promise<void>;
          close: () => Promise<void>;
        }>;
      }>;
    };
    const inIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    if (!inIframe && typeof win.showSaveFilePicker === 'function') {
      try {
        const handle = await win.showSaveFilePicker({
          suggestedName: filename,
          ...(pickerAccept ? { types: [pickerAccept] } : {}),
        });
        const writable = await handle.createWritable();
        await writable.write(blob);
        await writable.close();
        return 'saved-picker';
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return 'cancelled';
        }
        // Fall through to standard browser download
      }
    }
  }

  triggerBlobDownload(blob, filename);
  return 'downloaded';
}

/**
 * Packages a character asset's binary `.glb` mesh together with its full `CustomAssetMeta`
 * (rig bone maps, procedural face rig anchors/teeth/eyes/expressions, animations, skills, and recipe)
 * into a portable `.character.zip` archive.
 */
export async function buildCharacterArchive(
  meta: CustomAssetMeta,
  buffer: ArrayBuffer,
  customBaseName?: string
): Promise<CharacterArchiveResult> {
  const zip = new JSZip();
  const exportedAt = new Date().toISOString();
  const displayName = (customBaseName ?? meta.name).trim() || meta.name || 'Character';
  const glbFilename = characterToGlbFilename(displayName);
  const filename = characterToZipFilename(displayName);

  zip.file(glbFilename, buffer);

  const manifest: CharacterZipManifest = {
    format: 'maker.character.v1',
    app: 'Maker',
    exportedAt,
    name: meta.name,
    glbFile: glbFilename,
    meta,
  };
  zip.file('character.json', JSON.stringify(manifest, null, 2));

  const faceRigOn = Boolean(meta.rigSettings?.proceduralFaceRig?.enabled);
  const visemeCount = meta.rigSettings?.visemeLibrary?.length ?? 0;
  const moodCount = meta.rigSettings?.voiceMoodPresets?.length ?? 0;
  const springCount = meta.springBoneChains?.length ?? 0;
  const readmeLines = [
    `${meta.name}`,
    `${'='.repeat(Math.max(8, meta.name.length))}`,
    `Exported:   ${exportedAt}`,
    `Category:   ${meta.category}`,
    `Bones:      ${meta.boneNames?.length ?? 0}`,
    `Animations: ${meta.animationClips.length} clip(s), ${meta.customAnimations?.length ?? 0} custom slot(s)`,
    `Face Rig:   ${faceRigOn ? 'Active (eyes, eyelids, socket fill, jaw bones, teeth, tongue & pins saved)' : 'Not enabled'}`,
    `Spring Rig: ${springCount > 0 ? `${springCount} spring bone chain(s) saved` : 'None'}`,
    `Voice:      ${visemeCount} viseme preset(s), ${moodCount} expression preset(s)`,
    '',
    'Contents:',
    `  - ${glbFilename}       Standalone 3D GLB model`,
    '  - character.json   Complete character rig, spring bones, facial setup, pins, visemes & metadata',
    '',
    'How to reload:',
    '  Open Load / Save -> Character -> Load from Desktop, and select this .character.zip file.',
    '  You can also extract the .glb file directly for Blender, Tripo, or other 3D tools.',
    '',
  ];
  zip.file('README.txt', readmeLines.join('\n'));

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob,
    filename,
    glbFilename,
    zipBytes: blob.size,
  };
}

/**
 * Extracts a saved `.character.zip` package back into its `CustomAssetMeta` and `.glb` binary buffer.
 */
export async function parseCharacterArchiveZip(
  source: File | ArrayBuffer | Uint8Array
): Promise<{ meta: CustomAssetMeta; buffer: ArrayBuffer }> {
  const raw =
    source instanceof Uint8Array
      ? source
      : source instanceof ArrayBuffer
      ? source
      : await source.arrayBuffer();
  const zip = await JSZip.loadAsync(raw);

  const manifestEntry = zip.file('character.json');
  if (!manifestEntry) {
    throw new Error('Invalid character package: missing character.json.');
  }

  let parsed: Partial<CharacterZipManifest>;
  try {
    parsed = JSON.parse(await manifestEntry.async('text')) as Partial<CharacterZipManifest>;
  } catch {
    throw new Error('Could not read character.json inside that character archive.');
  }

  if (!parsed?.meta || typeof parsed.meta.name !== 'string') {
    throw new Error('Invalid character metadata inside character.json.');
  }

  const glbEntry =
    (parsed.glbFile ? zip.file(parsed.glbFile) : null) ??
    Object.values(zip.files).find((f) => !f.dir && f.name.toLowerCase().endsWith('.glb'));

  if (!glbEntry) {
    throw new Error('No .glb model found inside that character archive.');
  }

  const buffer = await glbEntry.async('arraybuffer');
  return {
    meta: parsed.meta,
    buffer,
  };
}

