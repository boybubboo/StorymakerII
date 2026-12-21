import type {
  ActorVoiceDefaultsBundle,
  CustomAssetMeta,
  CustomClipSlot,
  CustomMotionPreset,
  CustomRigSettings,
  RigBoneRole,
  SavedPosePreset,
  StorySpringBoneChain,
} from '../../types/maker';
import { cloneProceduralFaceRigSettings } from '../../three/facialRig/proceduralFaceRig';
import { cloneHandRigCalibration } from '../../three/animation/handRigCalibration';
import { cloneSpringBoneChains } from '../../components/story/springBones/SpringBoneManager';
import {
  enrichCustomAssetVoiceMeta,
  hydrateMoodPresetList,
  hydratePhonemeLibrary,
  loadCharacterMouthIntensity,
  loadSavedLibrary,
  loadSavedMoodPresets,
  saveCharacterMouthIntensity,
  saveLibraryAsDefault,
  saveMoodPresetsForCharacter,
  serializeMoodPresetList,
  serializePhonemeLibrary,
} from '../../three/animation/voiceDirector';

export const CHARACTER_RIG_PRESET_KIND = 'maker-character-rig-setup' as const;
export const CHARACTER_RIG_PRESET_VERSION = 1;
export const CHARACTER_RIG_PRESET_EXT = '.makerrig.json';

export interface CharacterRigSetupSections {
  bodyRig: boolean;
  faceRig: boolean;
  visemesAndMoods: boolean;
  springBones: boolean;
  animationsAndPoses: boolean;
  scaleAndGrounding: boolean;
  /** OFF by default so a fresh Tripo/Mixamo hand mesh is never altered by old bone offsets or skin weights */
  handCalibration: boolean;
}

export const DEFAULT_RIG_TRANSFER_SECTIONS: CharacterRigSetupSections = {
  bodyRig: true,
  faceRig: true,
  visemesAndMoods: true,
  springBones: true,
  animationsAndPoses: true,
  scaleAndGrounding: true,
  handCalibration: false,
};

export interface CharacterRigSetupPreset {
  kind: typeof CHARACTER_RIG_PRESET_KIND;
  version: number;
  exportedAt: string;
  sourceCharacterName: string;
  sourceFileName?: string;
  sourceBoneNames: string[];
  rigSettings: CustomRigSettings;
  springBoneChains?: StorySpringBoneChain[];
  customAnimations?: CustomMotionPreset[];
  savedPoses?: SavedPosePreset[];
  defaultSlotPresets?: Partial<Record<CustomClipSlot, string>>;
  clipMap?: Partial<Record<CustomClipSlot, string>>;
  groundOffset?: number;
  defaultScale?: number;
  animSpeed?: number;
  actorVoiceDefaults?: ActorVoiceDefaultsBundle;
  profileDefaults?: {
    defaultRolePreset?: CustomAssetMeta['defaultRolePreset'];
    defaultDialogue?: string;
    defaultAutoHeadFocus?: boolean;
    defaultStrollSkill?: boolean;
  };
  includesHandCalibration: boolean;
}

export interface CharacterRigPresetSummary {
  sourceName: string;
  exportedAt: string;
  mappedBoneCount: number;
  hasFaceRig: boolean;
  hasEyes: boolean;
  hasMouthInternals: boolean;
  hasClosedMouthPose: boolean;
  landmarkPinCount: number;
  visemeCount: number;
  hasMouthIntensity: boolean;
  moodCount: number;
  springChainCount: number;
  customAnimCount: number;
  savedPoseCount: number;
  clipMapCount: number;
  hasHandCalibration: boolean;
}

export interface BoneCompatibilityReport {
  totalMapped: number;
  exactMatches: number;
  autoRemapped: number;
  missingRoles: RigBoneRole[];
  springTotal: number;
  springMatched: number;
  resolvedBoneMap: Partial<Record<RigBoneRole, string>>;
}

export interface ApplyRigPresetResult {
  nextAsset: CustomAssetMeta;
  voiceBundle?: ActorVoiceDefaultsBundle;
  summary: string;
  compat: BoneCompatibilityReport;
  clearedOldHandCalibration: boolean;
}

function deepClone<T>(val: T): T {
  if (val === undefined || val === null) return val;
  return JSON.parse(JSON.stringify(val)) as T;
}

function normalizeBoneKey(name: string): string {
  return name
    .replace(/^mixamorig\d*[:_]/i, '')
    .replace(/^cc_base_/i, '')
    .replace(/^def[._-]/i, '')
    .replace(/[^a-zA-Z0-9]+/g, '')
    .toLowerCase();
}

/**
 * Resolves a bone name from a source setup against the target model's actual skeleton bones:
 * 1. Exact match
 * 2. Case-insensitive match
 * 3. Prefix-stripped normalized match (handles mixamorig: vs mixamorig1: vs bare Tripo names)
 */
export function resolveBoneNameForTarget(
  oldName: string,
  targetBoneNames: string[]
): { name: string; kind: 'exact' | 'remapped' } | null {
  if (!oldName || targetBoneNames.length === 0) return null;
  if (targetBoneNames.includes(oldName)) {
    return { name: oldName, kind: 'exact' };
  }
  const lower = oldName.toLowerCase();
  const ciMatch = targetBoneNames.find((b) => b.toLowerCase() === lower);
  if (ciMatch) {
    return { name: ciMatch, kind: 'remapped' };
  }
  const norm = normalizeBoneKey(oldName);
  if (norm) {
    const normMatch = targetBoneNames.find((b) => normalizeBoneKey(b) === norm);
    if (normMatch) {
      return { name: normMatch, kind: 'remapped' };
    }
  }
  return null;
}

export function buildCharacterRigSetupPreset(
  asset: CustomAssetMeta,
  effectiveRig: CustomRigSettings,
  persistedVoiceDefaults?: ActorVoiceDefaultsBundle | null,
  options?: {
    includeHandCalibration?: boolean;
    sourceBoneNames?: string[];
  }
): CharacterRigSetupPreset {
  const enriched = enrichCustomAssetVoiceMeta({
    ...asset,
    rigSettings: deepClone(effectiveRig),
  });
  const actorKey = `customAsset:${asset.id}`;
  const includeHandCalibration = Boolean(options?.includeHandCalibration);

  // Pull complete visemes, mouth open strength, and mood presets from rigSettings / project / localStorage
  const sourceBundle: ActorVoiceDefaultsBundle | null =
    persistedVoiceDefaults ??
    (enriched.rigSettings?.visemeLibrary ||
    typeof enriched.rigSettings?.visemeMouthIntensity === 'number' ||
    enriched.rigSettings?.voiceMoodPresets
      ? {
          visemeLibrary: enriched.rigSettings?.visemeLibrary,
          visemeMouthIntensity: enriched.rigSettings?.visemeMouthIntensity,
          voiceMoodPresets: enriched.rigSettings?.voiceMoodPresets,
        }
      : null);

  const liveVisemes = loadSavedLibrary(actorKey, asset.name, sourceBundle);
  const liveIntensity = loadCharacterMouthIntensity(actorKey, asset.name, true, sourceBundle);
  const liveMoods = loadSavedMoodPresets(actorKey, asset.name, sourceBundle);

  const serializedVisemes =
    enriched.rigSettings?.visemeLibrary?.length
      ? deepClone(enriched.rigSettings.visemeLibrary)
      : sourceBundle?.visemeLibrary?.length
      ? deepClone(sourceBundle.visemeLibrary)
      : serializePhonemeLibrary(liveVisemes);

  const serializedIntensity =
    typeof enriched.rigSettings?.visemeMouthIntensity === 'number'
      ? enriched.rigSettings.visemeMouthIntensity
      : typeof sourceBundle?.visemeMouthIntensity === 'number'
      ? sourceBundle.visemeMouthIntensity
      : liveIntensity;

  const serializedMoods =
    enriched.rigSettings?.voiceMoodPresets?.length
      ? deepClone(enriched.rigSettings.voiceMoodPresets)
      : sourceBundle?.voiceMoodPresets?.length
      ? deepClone(sourceBundle.voiceMoodPresets)
      : serializeMoodPresetList(liveMoods);

  const rigClone: CustomRigSettings = deepClone({
    ...effectiveRig,
    proceduralFaceRig: cloneProceduralFaceRigSettings(effectiveRig.proceduralFaceRig),
    visemeLibrary: serializedVisemes,
    visemeMouthIntensity: serializedIntensity,
    voiceMoodPresets: serializedMoods,
    handRigCalibration: includeHandCalibration
      ? cloneHandRigCalibration(effectiveRig.handRigCalibration)
      : undefined,
  });

  if (!includeHandCalibration) {
    delete rigClone.handRigCalibration;
  }

  const hasHandCal = Boolean(
    includeHandCalibration && (rigClone.handRigCalibration?.left || rigClone.handRigCalibration?.right)
  );

  const sourceBones =
    options?.sourceBoneNames && options.sourceBoneNames.length > 0
      ? [...options.sourceBoneNames]
      : [...(asset.boneNames ?? [])];

  return {
    kind: CHARACTER_RIG_PRESET_KIND,
    version: CHARACTER_RIG_PRESET_VERSION,
    exportedAt: new Date().toISOString(),
    sourceCharacterName: asset.name,
    sourceFileName: asset.fileName,
    sourceBoneNames: sourceBones,
    rigSettings: rigClone,
    springBoneChains: asset.springBoneChains?.length
      ? cloneSpringBoneChains(asset.springBoneChains)
      : undefined,
    customAnimations: asset.customAnimations?.length ? deepClone(asset.customAnimations) : undefined,
    savedPoses: asset.savedPoses?.length ? deepClone(asset.savedPoses) : undefined,
    defaultSlotPresets: asset.defaultSlotPresets ? deepClone(asset.defaultSlotPresets) : undefined,
    clipMap: asset.clipMap ? deepClone(asset.clipMap) : undefined,
    groundOffset: asset.groundOffset,
    defaultScale: asset.defaultScale,
    animSpeed: asset.animSpeed,
    actorVoiceDefaults: {
      visemeLibrary: deepClone(serializedVisemes),
      visemeMouthIntensity: serializedIntensity,
      voiceMoodPresets: deepClone(serializedMoods),
    },
    profileDefaults: {
      ...(asset.defaultRolePreset ? { defaultRolePreset: asset.defaultRolePreset } : {}),
      ...(asset.defaultDialogue !== undefined ? { defaultDialogue: asset.defaultDialogue } : {}),
      ...(typeof asset.defaultAutoHeadFocus === 'boolean'
        ? { defaultAutoHeadFocus: asset.defaultAutoHeadFocus }
        : {}),
      ...(typeof asset.defaultStrollSkill === 'boolean'
        ? { defaultStrollSkill: asset.defaultStrollSkill }
        : {}),
    },
    includesHandCalibration: hasHandCal,
  };
}

export function summarizeCharacterRigPreset(
  preset: CharacterRigSetupPreset
): CharacterRigPresetSummary {
  const face = preset.rigSettings.proceduralFaceRig;
  const landmarkPinCount = face?.landmarks ? Object.keys(face.landmarks).length : 0;
  const voice = preset.actorVoiceDefaults;
  const visemeCount = voice?.visemeLibrary?.length ?? preset.rigSettings.visemeLibrary?.length ?? 0;
  const moodCount = voice?.voiceMoodPresets?.length ?? preset.rigSettings.voiceMoodPresets?.length ?? 0;
  const hasMouthIntensity =
    typeof (voice?.visemeMouthIntensity ?? preset.rigSettings.visemeMouthIntensity) === 'number';
  const handCal = preset.rigSettings.handRigCalibration;

  return {
    sourceName: preset.sourceCharacterName || 'Saved Character',
    exportedAt: preset.exportedAt,
    mappedBoneCount: Object.values(preset.rigSettings.boneMap ?? {}).filter(Boolean).length,
    hasFaceRig: Boolean(face?.enabled),
    hasEyes: Boolean(face?.enabled && face.showEyes),
    hasMouthInternals: Boolean(face?.enabled && face.showMouthInternals),
    hasClosedMouthPose: Boolean(face?.savedClosedMouthPose),
    landmarkPinCount,
    visemeCount,
    hasMouthIntensity,
    moodCount,
    springChainCount: preset.springBoneChains?.length ?? 0,
    customAnimCount: preset.customAnimations?.length ?? 0,
    savedPoseCount: preset.savedPoses?.length ?? 0,
    clipMapCount: Object.values(preset.clipMap ?? {}).filter(Boolean).length,
    hasHandCalibration: Boolean(handCal?.left || handCal?.right),
  };
}

export function parseCharacterRigSetupPreset(
  rawJson: string
): { preset: CharacterRigSetupPreset; summary: CharacterRigPresetSummary } | { error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { error: 'This file is not a valid JSON setup file.' };
    }
    if (parsed.kind !== CHARACTER_RIG_PRESET_KIND) {
      return {
        error: 'This file is not a Character Setup (.makerrig.json) file.',
      };
    }
    if (!parsed.rigSettings || typeof parsed.rigSettings !== 'object') {
      return { error: 'This setup file is missing rig settings.' };
    }
    const preset = parsed as unknown as CharacterRigSetupPreset;
    return {
      preset,
      summary: summarizeCharacterRigPreset(preset),
    };
  } catch {
    return { error: 'Could not read this file. Make sure it is a valid .makerrig.json file.' };
  }
}

export function computeRigBoneCompatibility(
  preset: CharacterRigSetupPreset,
  targetBoneNames: string[]
): BoneCompatibilityReport {
  const srcMap = preset.rigSettings.boneMap ?? {};
  const resolvedBoneMap: Partial<Record<RigBoneRole, string>> = {};
  const missingRoles: RigBoneRole[] = [];
  let totalMapped = 0;
  let exactMatches = 0;
  let autoRemapped = 0;

  for (const [roleKey, oldName] of Object.entries(srcMap) as [RigBoneRole, string | undefined][]) {
    if (!oldName) continue;
    totalMapped++;
    if (targetBoneNames.length === 0) {
      resolvedBoneMap[roleKey] = oldName;
      exactMatches++;
      continue;
    }
    const hit = resolveBoneNameForTarget(oldName, targetBoneNames);
    if (hit) {
      resolvedBoneMap[roleKey] = hit.name;
      if (hit.kind === 'exact') exactMatches++;
      else autoRemapped++;
    } else {
      missingRoles.push(roleKey);
    }
  }

  let springTotal = 0;
  let springMatched = 0;
  for (const ch of preset.springBoneChains ?? []) {
    springTotal++;
    if (!ch.anchorBoneName || targetBoneNames.length === 0) {
      springMatched++;
      continue;
    }
    if (resolveBoneNameForTarget(ch.anchorBoneName, targetBoneNames)) {
      springMatched++;
    }
  }

  return {
    totalMapped,
    exactMatches,
    autoRemapped,
    missingRoles,
    springTotal,
    springMatched,
    resolvedBoneMap,
  };
}

export function applyCharacterRigSetupPresetToAsset(
  targetAsset: CustomAssetMeta,
  targetEffectiveRig: CustomRigSettings,
  preset: CharacterRigSetupPreset,
  sections: CharacterRigSetupSections,
  targetBoneNames: string[] = targetAsset.boneNames ?? [],
  targetClipNames: string[] = targetAsset.animationClips ?? []
): ApplyRigPresetResult {
  const compat = computeRigBoneCompatibility(preset, targetBoneNames);
  const srcRig = preset.rigSettings;
  const nextRig: CustomRigSettings = deepClone(targetEffectiveRig);
  const appliedParts: string[] = [];

  if (sections.bodyRig) {
    nextRig.mode = srcRig.mode ?? nextRig.mode;
    nextRig.boneMap =
      Object.keys(compat.resolvedBoneMap).length > 0
        ? { ...compat.resolvedBoneMap }
        : { ...nextRig.boneMap };
    nextRig.invertedRoles = srcRig.invertedRoles ? deepClone(srcRig.invertedRoles) : undefined;
    nextRig.limbSwingAxis = srcRig.limbSwingAxis;
    nextRig.armRelaxAngle = srcRig.armRelaxAngle;
    nextRig.armSpreadAngle = srcRig.armSpreadAngle;
    nextRig.idleArmSpreadAngle = srcRig.idleArmSpreadAngle;
    nextRig.mirrorArmRelax = srcRig.mirrorArmRelax;
    nextRig.mirrorLimbSwing = srcRig.mirrorLimbSwing;
    nextRig.motionStrength = srcRig.motionStrength;
    nextRig.headMotion = srcRig.headMotion;
    nextRig.facingOffsetDeg = srcRig.facingOffsetDeg;
    nextRig.armRelaxAutoVersion = srcRig.armRelaxAutoVersion;
    nextRig.facialAutoMapVersion = srcRig.facialAutoMapVersion;
    nextRig.slotTuning = srcRig.slotTuning ? deepClone(srcRig.slotTuning) : undefined;
    if (typeof srcRig.defaultHandGrip === 'number') {
      nextRig.defaultHandGrip = srcRig.defaultHandGrip;
    }
    if (srcRig.handGesturePresets) {
      nextRig.handGesturePresets = deepClone(srcRig.handGesturePresets);
    }
    appliedParts.push(`${Object.keys(nextRig.boneMap).length} bones`);
  }

  if (sections.faceRig) {
    nextRig.jawHingeAxis = srcRig.jawHingeAxis;
    nextRig.meshJawRig = srcRig.meshJawRig ? deepClone(srcRig.meshJawRig) : undefined;
    nextRig.proceduralFaceRig = cloneProceduralFaceRigSettings(srcRig.proceduralFaceRig);
    if (srcRig.proceduralFaceRig?.enabled) {
      appliedParts.push('Face Rig');
    }
  }

  let voiceBundle: ActorVoiceDefaultsBundle | undefined;
  if (sections.visemesAndMoods) {
    const srcVisemes = preset.actorVoiceDefaults?.visemeLibrary ?? srcRig.visemeLibrary;
    const srcIntensity =
      preset.actorVoiceDefaults?.visemeMouthIntensity ?? srcRig.visemeMouthIntensity;
    const srcMoods = preset.actorVoiceDefaults?.voiceMoodPresets ?? srcRig.voiceMoodPresets;

    if (srcVisemes?.length) nextRig.visemeLibrary = deepClone(srcVisemes);
    if (typeof srcIntensity === 'number' && Number.isFinite(srcIntensity)) {
      nextRig.visemeMouthIntensity = srcIntensity;
    }
    if (srcMoods?.length) nextRig.voiceMoodPresets = deepClone(srcMoods);

    voiceBundle = {
      ...(nextRig.visemeLibrary ? { visemeLibrary: deepClone(nextRig.visemeLibrary) } : {}),
      ...(typeof nextRig.visemeMouthIntensity === 'number'
        ? { visemeMouthIntensity: nextRig.visemeMouthIntensity }
        : {}),
      ...(nextRig.voiceMoodPresets ? { voiceMoodPresets: deepClone(nextRig.voiceMoodPresets) } : {}),
    };

    // Sync immediately into localStorage so Facial Motions / Dialogue / Story Mode pick them up right away
    const targetActorKey = `customAsset:${targetAsset.id}`;
    if (nextRig.visemeLibrary?.length) {
      saveLibraryAsDefault(hydratePhonemeLibrary(nextRig.visemeLibrary), targetActorKey, targetAsset.name);
      appliedParts.push(`${nextRig.visemeLibrary.length} visemes`);
    }
    if (typeof nextRig.visemeMouthIntensity === 'number') {
      saveCharacterMouthIntensity(nextRig.visemeMouthIntensity, targetActorKey, targetAsset.name);
    }
    if (nextRig.voiceMoodPresets?.length) {
      saveMoodPresetsForCharacter(
        hydrateMoodPresetList(nextRig.voiceMoodPresets),
        targetActorKey,
        targetAsset.name
      );
      appliedParts.push(`${nextRig.voiceMoodPresets.length} moods`);
    }
  }

  // Always protect fresh Tripo/Mixamo hands unless the user explicitly opts in
  let clearedOldHandCalibration = false;
  if (sections.handCalibration && (srcRig.handRigCalibration?.left || srcRig.handRigCalibration?.right)) {
    nextRig.handRigCalibration = cloneHandRigCalibration(srcRig.handRigCalibration);
    appliedParts.push('hand offsets');
  } else {
    if (nextRig.handRigCalibration) {
      clearedOldHandCalibration = true;
    }
    delete nextRig.handRigCalibration;
  }

  let nextSpringChains = targetAsset.springBoneChains;
  if (sections.springBones && preset.springBoneChains?.length) {
    nextSpringChains = cloneSpringBoneChains(preset.springBoneChains).map((ch) => {
      if (!ch.anchorBoneName || targetBoneNames.length === 0) return ch;
      const hit = resolveBoneNameForTarget(ch.anchorBoneName, targetBoneNames);
      return hit ? { ...ch, anchorBoneName: hit.name } : { ...ch, anchorBoneName: null };
    });
    appliedParts.push(`${nextSpringChains.length} spring chain${nextSpringChains.length === 1 ? '' : 's'}`);
  }

  let nextCustomAnims = targetAsset.customAnimations;
  let nextSavedPoses = targetAsset.savedPoses;
  let nextDefaultSlots = targetAsset.defaultSlotPresets;
  let nextClipMap = targetAsset.clipMap;

  if (sections.animationsAndPoses) {
    if (preset.customAnimations?.length) {
      nextCustomAnims = deepClone(preset.customAnimations);
      appliedParts.push(`${nextCustomAnims.length} anim${nextCustomAnims.length === 1 ? '' : 's'}`);
    }
    if (preset.savedPoses?.length) {
      nextSavedPoses = deepClone(preset.savedPoses);
    }
    if (preset.defaultSlotPresets) {
      nextDefaultSlots = deepClone(preset.defaultSlotPresets);
    }
    if (preset.clipMap && Object.keys(preset.clipMap).length > 0) {
      const filtered: Partial<Record<CustomClipSlot, string>> = {};
      for (const [slot, clipName] of Object.entries(preset.clipMap) as [CustomClipSlot, string | undefined][]) {
        if (!clipName) continue;
        if (targetClipNames.length === 0 || targetClipNames.includes(clipName)) {
          filtered[slot] = clipName;
        } else {
          const ci = targetClipNames.find((c) => c.toLowerCase() === clipName.toLowerCase());
          if (ci) filtered[slot] = ci;
        }
      }
      if (Object.keys(filtered).length > 0) {
        nextClipMap = { ...targetAsset.clipMap, ...filtered };
      }
    }
  }

  const nextAsset: CustomAssetMeta = {
    ...targetAsset,
    rigSettings: nextRig,
    ...(sections.springBones && nextSpringChains ? { springBoneChains: nextSpringChains } : {}),
    ...(sections.animationsAndPoses && nextCustomAnims ? { customAnimations: nextCustomAnims } : {}),
    ...(sections.animationsAndPoses && nextSavedPoses ? { savedPoses: nextSavedPoses } : {}),
    ...(sections.animationsAndPoses && nextDefaultSlots ? { defaultSlotPresets: nextDefaultSlots } : {}),
    ...(sections.animationsAndPoses && nextClipMap ? { clipMap: nextClipMap } : {}),
    ...(sections.scaleAndGrounding && typeof preset.groundOffset === 'number'
      ? { groundOffset: preset.groundOffset }
      : {}),
    ...(sections.scaleAndGrounding && typeof preset.defaultScale === 'number'
      ? { defaultScale: preset.defaultScale }
      : {}),
    ...(sections.scaleAndGrounding && typeof preset.animSpeed === 'number'
      ? { animSpeed: preset.animSpeed }
      : {}),
    ...(preset.profileDefaults?.defaultRolePreset
      ? { defaultRolePreset: targetAsset.defaultRolePreset ?? preset.profileDefaults.defaultRolePreset }
      : {}),
    ...(preset.profileDefaults?.defaultDialogue !== undefined && targetAsset.defaultDialogue === undefined
      ? { defaultDialogue: preset.profileDefaults.defaultDialogue }
      : {}),
    ...(typeof preset.profileDefaults?.defaultAutoHeadFocus === 'boolean'
      ? { defaultAutoHeadFocus: preset.profileDefaults.defaultAutoHeadFocus }
      : {}),
    ...(typeof preset.profileDefaults?.defaultStrollSkill === 'boolean'
      ? { defaultStrollSkill: preset.profileDefaults.defaultStrollSkill }
      : {}),
  };

  const handNote = sections.handCalibration ? '' : ' · fresh hands kept untouched';
  const remapNote = compat.autoRemapped > 0 ? ` · ${compat.autoRemapped} auto-remapped` : '';
  const summary =
    appliedParts.length > 0
      ? `Applied ${appliedParts.join(', ')}${remapNote}${handNote}`
      : 'No selected sections had saved data to apply.';

  return {
    nextAsset,
    voiceBundle,
    summary,
    compat,
    clearedOldHandCalibration,
  };
}

export function downloadCharacterRigSetupPreset(preset: CharacterRigSetupPreset) {
  const safeBase = (preset.sourceCharacterName || 'character')
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48) || 'character';
  const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeBase}${CHARACTER_RIG_PRESET_EXT}`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
