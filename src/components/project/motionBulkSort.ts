import { CORE_MOTION_BY_ID, CORE_MOTION_MANIFEST } from '../../data/coreMotionManifest';
import type {
  CoreMotionManifestEntry,
  CoreMotionSlotBinding,
  CoreMotionSourceKind,
  CustomMotionPreset,
} from '../../types/motion';

export type SortDisposition = 'core' | 'alternate' | 'extra';

export interface CollectedMotionFile {
  file: File;
  relativePath: string;
}

export interface SmartSortItem {
  id: string;
  file: File;
  fileName: string;
  relativePath: string;
  folderHint: string;
  cleanName: string;
  detectedSource: Exclude<CoreMotionSourceKind, 'empty' | 'native'>;
  suggestedSlotId: string | null;
  assignedSlotId: string | null; // null => Extra Motions
  confidence: 'high' | 'medium' | 'low';
  score: number;
  reason: string;
  disposition: SortDisposition;
  included: boolean;
  isExistingDuplicate: boolean;
  isReplacingBoundSlot: boolean;
}

const VALID_MOTION_EXT = /\.(fbx|glb|gltf)$/i;

export function detectMotionSourceKind(
  fileName: string,
  relativePath = ''
): Exclude<CoreMotionSourceKind, 'empty' | 'native'> {
  const hay = `${fileName} ${relativePath}`.toLowerCase();
  if (/actorcore|reallusion|iclone|\brl_|\bcc_/.test(hay)) return 'actorcore';
  if (/mixamo|\.fbx$/i.test(fileName) || /mixamo/.test(hay)) return 'mixamo';
  return 'custom';
}

export function cleanMotionDisplayName(fileName: string): string {
  return fileName
    .replace(VALID_MOTION_EXT, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b(mixamo|reallusion|actorcore|in\s*place|inplace|ip|with\s*skin|no\s*skin)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim() || fileName.replace(VALID_MOTION_EXT, '');
}

export function normalizeMatchKey(text: string): string {
  return text
    .toLowerCase()
    .replace(VALID_MOTION_EXT, '')
    .replace(/\(\d+\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getFolderHint(relativePath: string, fileName: string): string {
  const normalized = relativePath.replace(/\\/g, '/');
  if (!normalized || normalized === fileName) return '';
  const parts = normalized.split('/').filter(Boolean);
  parts.pop(); // remove filename
  return parts.slice(-2).join(' / ');
}

function tokenize(text: string): string[] {
  const stop = new Set([
    'the', 'and', 'for', 'with', 'from', 'into', 'onto', 'out', 'off', 'in', 'on', 'to', 'of',
    'a', 'an', 'mixamo', 'fbx', 'glb', 'gltf', 'copy', 'final', 'new', 'test', 'clip', 'anim',
    'animation', 'motion', 'pack', 'file', 'ip', 'inplace', 'skin', 'noskin', 'male', 'female',
  ]);
  return normalizeMatchKey(text)
    .split(' ')
    .filter((t) => t.length >= 2 && !stop.has(t));
}

function stemToken(tok: string): string {
  if (tok.length > 5 && tok.endsWith('ing')) return tok.slice(0, -3);
  if (tok.length > 4 && tok.endsWith('ed')) return tok.slice(0, -2);
  if (tok.length > 4 && tok.endsWith('es')) return tok.slice(0, -2);
  if (tok.length > 3 && tok.endsWith('s') && !tok.endsWith('ss')) return tok.slice(0, -1);
  return tok;
}

interface ScoreResult {
  entry: CoreMotionManifestEntry;
  score: number;
  reason: string;
}

function scoreEntryForFile(
  cleanName: string,
  folderHint: string,
  entry: CoreMotionManifestEntry
): ScoreResult | null {
  const nameKey = normalizeMatchKey(cleanName);
  const nameTokens = tokenize(cleanName);
  const nameStems = new Set(nameTokens.map(stemToken));
  const folderStems = new Set(tokenize(folderHint).map(stemToken));

  const labelKey = normalizeMatchKey(entry.label);
  const idKey = entry.id.replace(/_/g, ' ');
  const hintKey = normalizeMatchKey(entry.sourceHint);

  let score = 0;
  let bestReason = '';

  // Exact match on label or id
  if (nameKey === labelKey || nameKey === idKey) {
    score += 100;
    bestReason = `Exact match: "${entry.label}"`;
  } else if (nameKey.includes(labelKey) && labelKey.length >= 5) {
    score += 72;
    bestReason = `Matches "${entry.label}"`;
  } else if (nameKey.includes(idKey) && idKey.length >= 5) {
    score += 68;
    bestReason = `Matches "${idKey}"`;
  }

  // Exact match against sourceHint archetype segment (e.g. "Breathing Idle", "Stand To Sit")
  const hintParts = entry.sourceHint
    .split('/')
    .map((p) => p.replace(/^[a-zA-Z]+:\s*/, '').trim())
    .filter(Boolean);
  for (const hp of hintParts) {
    const hKey = normalizeMatchKey(hp);
    if (!hKey) continue;
    if (nameKey === hKey) {
      score += 95;
      bestReason = `Matches archetype "${hp}"`;
      break;
    }
    if (hKey.length >= 5 && nameKey.includes(hKey)) {
      score += 58;
      if (!bestReason) bestReason = `Similar to "${hp}"`;
    } else if (nameKey.length >= 5 && hKey.includes(nameKey)) {
      score += 48;
      if (!bestReason) bestReason = `Similar to "${hp}"`;
    }
  }

  // Script tags matching (exact phrase or stemmed overlap)
  let tagHits = 0;
  let bestTag = '';
  for (const tag of entry.scriptTags) {
    const tKey = normalizeMatchKey(tag);
    if (!tKey) continue;
    if (tKey.includes(' ')) {
      if (nameKey.includes(tKey)) {
        score += 36;
        tagHits += 2;
        if (!bestTag) bestTag = tag;
      }
    } else {
      const ts = stemToken(tKey);
      if (nameStems.has(ts)) {
        score += 22;
        tagHits += 1;
        if (!bestTag) bestTag = tag;
      } else if (folderStems.has(ts)) {
        score += 5;
      }
    }
  }
  if (bestTag && !bestReason) {
    bestReason = `Keyword "${bestTag}"`;
  }

  // Token overlap with label/hint words
  const entryStems = new Set([...tokenize(entry.label), ...tokenize(hintKey)].map(stemToken));
  let overlap = 0;
  for (const ns of nameStems) {
    if (entryStems.has(ns)) overlap += 1;
  }
  if (overlap > 0 && nameStems.size > 0) {
    score += overlap * 16;
    const ratio = overlap / Math.max(entryStems.size, nameStems.size);
    score += Math.round(ratio * 24);
    if (!bestReason && overlap >= 1) {
      bestReason = `Matches "${entry.label}"`;
    }
  }

  // Mild penalty if filename adds many unrelated modifier words (prefers canonical "Walking" over "Zombie Walking Injury")
  const extraTokens = Math.max(0, nameStems.size - Math.max(1, overlap + tagHits));
  score -= extraTokens * 5;

  if (score < 24) return null;

  return {
    entry,
    score,
    reason: bestReason || `Matches "${entry.label}"`,
  };
}

export function buildSmartSortPlan(
  collected: CollectedMotionFile[],
  bindings: Record<string, CoreMotionSlotBinding>,
  customLibrary: CustomMotionPreset[]
): SmartSortItem[] {
  const valid = collected.filter((c) => VALID_MOTION_EXT.test(c.file.name));
  const existingNameKeys = new Set(customLibrary.map((p) => normalizeMatchKey(p.name)));
  const seenInBatch = new Set<string>();

  const draft: SmartSortItem[] = valid.map((c, idx) => {
    const cleanName = cleanMotionDisplayName(c.file.name);
    const folderHint = getFolderHint(c.relativePath, c.file.name);
    const detectedSource = detectMotionSourceKind(c.file.name, c.relativePath);
    const nameKey = normalizeMatchKey(cleanName);
    const isExistingDuplicate =
      existingNameKeys.has(nameKey) || seenInBatch.has(`${nameKey}|${detectedSource}`);
    seenInBatch.add(`${nameKey}|${detectedSource}`);

    let best: ScoreResult | null = null;
    for (const entry of CORE_MOTION_MANIFEST) {
      const candidate = scoreEntryForFile(cleanName, folderHint, entry);
      if (candidate && (!best || candidate.score > best.score)) {
        best = candidate;
      }
    }

    const confidence: SmartSortItem['confidence'] = !best
      ? 'low'
      : best.score >= 65
      ? 'high'
      : best.score >= 38
      ? 'medium'
      : 'low';

    const suggestedSlotId = best && best.score >= 32 ? best.entry.id : null;
    const isReplacingBoundSlot = Boolean(suggestedSlotId && bindings[suggestedSlotId]?.presetId);

    return {
      id: `sort_${idx}_${c.file.name}_${c.file.size}`,
      file: c.file,
      fileName: c.file.name,
      relativePath: c.relativePath || c.file.name,
      folderHint,
      cleanName,
      detectedSource,
      suggestedSlotId,
      assignedSlotId: suggestedSlotId,
      confidence,
      score: best?.score ?? 0,
      reason: best ? best.reason : 'No strong Core Chart match',
      disposition: suggestedSlotId ? 'core' : 'extra',
      included: !isExistingDuplicate,
      isExistingDuplicate,
      isReplacingBoundSlot,
    };
  });

  // Resolve competition when multiple files match the same Core Chart slot:
  // highest-scoring (and shortest/cleanest) clip wins 'core', runners-up become 'alternate'.
  const bySlot = new Map<string, SmartSortItem[]>();
  for (const item of draft) {
    if (!item.suggestedSlotId) continue;
    const list = bySlot.get(item.suggestedSlotId) ?? [];
    list.push(item);
    bySlot.set(item.suggestedSlotId, list);
  }

  for (const [, candidates] of bySlot.entries()) {
    candidates.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.cleanName.length - b.cleanName.length;
    });
    const winner = candidates[0];
    if (winner.isExistingDuplicate) {
      winner.disposition = 'alternate';
      winner.assignedSlotId = null;
      winner.reason = `Duplicate of loaded clip (${CORE_MOTION_BY_ID[winner.suggestedSlotId!]?.label ?? 'slot'})`;
    }
    for (let i = 1; i < candidates.length; i++) {
      const alt = candidates[i];
      alt.disposition = 'alternate';
      alt.assignedSlotId = null; // keep safely in Extra Motions unless user promotes it
      alt.reason = `Alternate for ${CORE_MOTION_BY_ID[alt.suggestedSlotId!]?.label ?? 'slot'}`;
    }
  }

  // Flag duplicates that didn't hit a Core slot into the Alternates & Duplicates tab
  for (const item of draft) {
    if (item.disposition === 'extra' && item.isExistingDuplicate) {
      item.disposition = 'alternate';
      item.reason = 'Duplicate filename already in library';
    }
  }

  return draft;
}

/**
 * Recursively collects .fbx / .glb / .gltf files from a drag-and-drop DataTransfer,
 * supporting nested folders in Chromium/Safari/Firefox via webkitGetAsEntry().
 */
export async function extractMotionFilesFromDataTransfer(
  dataTransfer: DataTransfer
): Promise<CollectedMotionFile[]> {
  const results: CollectedMotionFile[] = [];

  const readEntry = async (entry: FileSystemEntry, prefix = ''): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      await new Promise<void>((resolve) => {
        fileEntry.file(
          (file) => {
            if (VALID_MOTION_EXT.test(file.name)) {
              const rel = prefix ? `${prefix}/${file.name}` : file.name;
              results.push({ file, relativePath: rel });
            }
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
      // readEntries returns batches of ~100 items in Chromium — loop until empty!
      while (true) {
        const batch = await new Promise<FileSystemEntry[]>((resolve) => {
          reader.readEntries(
            (entries) => resolve(entries),
            () => resolve([])
          );
        });
        if (batch.length === 0) break;
        for (const child of batch) {
          await readEntry(child, nextPrefix);
        }
      }
    }
  };

  const items = Array.from(dataTransfer.items ?? []);
  const entries = items
    .map((item) => (item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }).webkitGetAsEntry?.() ?? null)
    .filter((e): e is FileSystemEntry => e !== null);

  if (entries.length > 0) {
    for (const entry of entries) {
      await readEntry(entry);
    }
    if (results.length > 0) return results;
  }

  // Fallback for browsers without webkitGetAsEntry
  const files = Array.from(dataTransfer.files ?? []);
  return files
    .filter((f) => VALID_MOTION_EXT.test(f.name))
    .map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
}

export function collectMotionFilesFromInput(fileList: FileList | File[]): CollectedMotionFile[] {
  return Array.from(fileList)
    .filter((f) => VALID_MOTION_EXT.test(f.name))
    .map((file) => ({
      file,
      relativePath:
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
}
