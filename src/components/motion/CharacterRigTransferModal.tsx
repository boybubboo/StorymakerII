import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import type {
  ActorVoiceDefaultsBundle,
  CustomAssetMeta,
  CustomRigSettings,
} from '../../types/maker';
import {
  buildCharacterRigSetupPreset,
  CHARACTER_RIG_PRESET_EXT,
  computeRigBoneCompatibility,
  DEFAULT_RIG_TRANSFER_SECTIONS,
  downloadCharacterRigSetupPreset,
  parseCharacterRigSetupPreset,
  summarizeCharacterRigPreset,
  type CharacterRigSetupPreset,
  type CharacterRigSetupSections,
} from '../../utils/storage/characterRigPreset';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';

export interface CharacterRigTransferModalProps {
  initialMode: 'save' | 'apply';
  targetAsset: CustomAssetMeta;
  targetEffectiveRig: CustomRigSettings;
  targetBoneNames: string[];
  targetClipNames: string[];
  allCharacters: CustomAssetMeta[];
  actorVoiceDefaultsMap?: Record<string, ActorVoiceDefaultsBundle>;
  onApplyPreset: (
    preset: CharacterRigSetupPreset,
    sections: CharacterRigSetupSections
  ) => void;
  onFlashToast: (msg: string) => void;
  onClose: () => void;
}

export const CharacterRigTransferModal: React.FC<CharacterRigTransferModalProps> = ({
  initialMode,
  targetAsset,
  targetEffectiveRig,
  targetBoneNames,
  targetClipNames,
  allCharacters,
  actorVoiceDefaultsMap,
  onApplyPreset,
  onFlashToast,
  onClose,
}) => {
  const [mode, setMode] = useState<'save' | 'apply'>(initialMode);
  const [includeHandOnSave, setIncludeHandOnSave] = useState(false);

  const otherCharacters = useMemo(
    () =>
      allCharacters.filter(
        (a) => a.id !== targetAsset.id && (a.category === 'character' || a.hasSkeleton)
      ),
    [allCharacters, targetAsset.id]
  );

  const [applySourceKind, setApplySourceKind] = useState<'file' | 'vault'>('file');
  const [selectedVaultId, setSelectedVaultId] = useState<string>(
    otherCharacters[0]?.id ?? ''
  );
  const [loadedPreset, setLoadedPreset] = useState<CharacterRigSetupPreset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sections, setSections] = useState<CharacterRigSetupSections>({
    ...DEFAULT_RIG_TRANSFER_SECTIONS,
  });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const savePreviewPreset = useMemo(
    () =>
      buildCharacterRigSetupPreset(
        targetAsset,
        targetEffectiveRig,
        actorVoiceDefaultsMap?.[`customAsset:${targetAsset.id}`],
        {
          includeHandCalibration: includeHandOnSave,
          sourceBoneNames: targetBoneNames,
        }
      ),
    [targetAsset, targetEffectiveRig, actorVoiceDefaultsMap, includeHandOnSave, targetBoneNames]
  );

  const saveSummary = useMemo(
    () => summarizeCharacterRigPreset(savePreviewPreset),
    [savePreviewPreset]
  );

  const activeApplyPreset = useMemo(() => {
    if (applySourceKind === 'file') return loadedPreset;
    const src = otherCharacters.find((c) => c.id === selectedVaultId);
    if (!src) return null;
    const srcRig: CustomRigSettings = src.rigSettings ?? {
      mode: 'procedural',
      boneMap: {},
      limbSwingAxis: 'auto',
      armRelaxAngle: 0,
      armSpreadAngle: 0,
      idleArmSpreadAngle: 0,
      mirrorArmRelax: true,
      mirrorLimbSwing: false,
      motionStrength: 1,
      headMotion: 1,
      facingOffsetDeg: 0,
    };
    return buildCharacterRigSetupPreset(
      src,
      srcRig,
      actorVoiceDefaultsMap?.[`customAsset:${src.id}`],
      {
        includeHandCalibration: Boolean(srcRig.handRigCalibration),
        sourceBoneNames: src.boneNames ?? [],
      }
    );
  }, [applySourceKind, loadedPreset, otherCharacters, selectedVaultId, actorVoiceDefaultsMap]);

  const applySummary = useMemo(
    () => (activeApplyPreset ? summarizeCharacterRigPreset(activeApplyPreset) : null),
    [activeApplyPreset]
  );

  const compat = useMemo(
    () =>
      activeApplyPreset
        ? computeRigBoneCompatibility(activeApplyPreset, targetBoneNames)
        : null,
    [activeApplyPreset, targetBoneNames]
  );

  const handleDownloadSave = () => {
    downloadCharacterRigSetupPreset(savePreviewPreset);
    onFlashToast(
      includeHandOnSave
        ? `Saved "${targetAsset.name}" setup file (includes hand offsets)`
        : `Saved "${targetAsset.name}" setup file (old hand fixes excluded)`
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLoadError(null);
    try {
      const text = await file.text();
      const parsed = parseCharacterRigSetupPreset(text);
      if ('error' in parsed) {
        setLoadedPreset(null);
        setLoadError(parsed.error);
        return;
      }
      setLoadedPreset(parsed.preset);
      // Always keep handCalibration unchecked on load for safety
      setSections((prev) => ({ ...prev, handCalibration: false }));
    } catch {
      setLoadedPreset(null);
      setLoadError('Could not read the selected file.');
    }
  };

  const toggleSection = (key: keyof CharacterRigSetupSections) => {
    setSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleConfirmApply = () => {
    if (!activeApplyPreset) return;
    onApplyPreset(activeApplyPreset, sections);
    onClose();
  };

  const hasAnySaveHandCal = Boolean(
    targetEffectiveRig.handRigCalibration?.left ||
      targetEffectiveRig.handRigCalibration?.right
  );

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border-2 border-[#365B43] bg-[#E6F0E4] dark:bg-[#0F1C14] text-slate-900 dark:text-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b-2 border-[#365B43] bg-[#D1E2CE] dark:bg-[#15251B]">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-[#B87D14] dark:text-[#F3C454]">
              Character Setup Transfer
            </h2>
            <p className="text-[11px] font-semibold text-[#41644D] dark:text-[#9CB8A5]">
              Active character: {targetAsset.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#41644D] dark:text-[#9CB8A5] hover:bg-black/10 dark:hover:bg-white/10"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-3 pb-0">
          <button
            type="button"
            onClick={() => setMode('save')}
            className={`py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
              mode === 'save' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <Download size={13} />
            <span>Save Setup</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('apply')}
            className={`py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
              mode === 'apply' ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
            }`}
          >
            <Upload size={13} />
            <span>Apply Setup</span>
          </button>
        </div>

        <div className="p-4 space-y-3.5 max-h-[72vh] overflow-y-auto">
          {mode === 'save' ? (
            <>
              <div className="p-3 rounded-xl bg-[#D1E2CE] dark:bg-[#15251B] border border-[#365B43] space-y-2">
                <div className="text-[11px] font-black uppercase tracking-wider text-[#B87D14] dark:text-[#F3C454]">
                  What will be saved
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-xs font-semibold text-[#1D3525] dark:text-[#CFE0D5]">
                  <div>• {saveSummary.mappedBoneCount} mapped body bones</div>
                  <div>• {saveSummary.hasFaceRig ? `Face Rig (${saveSummary.landmarkPinCount} pins)` : 'Face Rig (off)'}</div>
                  <div>• {saveSummary.hasEyes ? 'Eyes, eyelids & sockets' : 'Eyes (off)'}</div>
                  <div>• {saveSummary.hasMouthInternals ? 'Mouth, teeth & tongue' : 'Mouth internals (off)'}</div>
                  <div>• {saveSummary.visemeCount} visemes & strength</div>
                  <div>• {saveSummary.moodCount} expression moods</div>
                  <div>• {saveSummary.springChainCount} spring bone chains</div>
                  <div>• {saveSummary.customAnimCount} anims · {saveSummary.savedPoseCount} poses</div>
                </div>
                {saveSummary.hasClosedMouthPose && (
                  <div className="text-[11px] font-bold text-[#2BB673] inline-flex items-center gap-1">
                    <CheckCircle2 size={12} />
                    <span>Includes saved Closed Mouth pose</span>
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#2BB673]/50 bg-[#2BB673]/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHandOnSave}
                  onChange={(e) => setIncludeHandOnSave(e.target.checked)}
                  disabled={!hasAnySaveHandCal}
                  className="mt-0.5 accent-[#F3C454]"
                />
                <div className="text-xs leading-snug">
                  <div className="font-black text-[#1A4D33] dark:text-[#86EFAC] inline-flex items-center gap-1">
                    <ShieldCheck size={13} />
                    <span>Include old hand bone offsets</span>
                  </div>
                  <div className="text-[11px] text-[#355A43] dark:text-[#A7C4B1] mt-0.5">
                    {hasAnySaveHandCal
                      ? 'Leave unchecked when moving to a fresh Tripo model so the old mangled hand fixes are not carried over.'
                      : 'No custom hand bone offsets saved on this character.'}
                  </div>
                </div>
              </label>

              <button
                type="button"
                onClick={handleDownloadSave}
                className={`w-full py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-2 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
              >
                <Download size={14} />
                <span>Download Setup File ({CHARACTER_RIG_PRESET_EXT})</span>
              </button>
            </>
          ) : (
            <>
              {/* Source selector */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setApplySourceKind('file')}
                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
                    applySourceKind === 'file' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  <Upload size={12} />
                  <span>From File</span>
                </button>
                <button
                  type="button"
                  onClick={() => setApplySourceKind('vault')}
                  disabled={otherCharacters.length === 0}
                  className={`py-1.5 px-2.5 rounded-lg text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 disabled:opacity-45 ${EMBOSSED_TAB_BASE} ${
                    applySourceKind === 'vault' ? EMBOSSED_TAB_GREEN : EMBOSSED_TAB_DARK
                  }`}
                >
                  <Copy size={12} />
                  <span>From Vault</span>
                </button>
              </div>

              {applySourceKind === 'file' ? (
                <div className="space-y-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".json,.makerrig.json"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className={`w-full py-2.5 px-3 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                  >
                    <Upload size={14} className="text-[#2BB673]" />
                    <span>
                      {loadedPreset
                        ? `Loaded: ${loadedPreset.sourceCharacterName} (Click to change)`
                        : `Choose ${CHARACTER_RIG_PRESET_EXT} Setup File`}
                    </span>
                  </button>
                  {loadError && (
                    <div className="p-2.5 rounded-xl bg-red-500/15 border border-red-400/50 text-xs font-semibold text-red-700 dark:text-red-300">
                      {loadError}
                    </div>
                  )}
                </div>
              ) : (
                <label className="block space-y-1">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#41644D] dark:text-[#9CB8A5]">
                    Copy setup from character in Asset Vault
                  </span>
                  <select
                    value={selectedVaultId}
                    onChange={(e) => {
                      setSelectedVaultId(e.target.value);
                      setSections((prev) => ({ ...prev, handCalibration: false }));
                    }}
                    className="w-full rounded-xl border-2 border-[#365B43] bg-white dark:bg-[#15251B] px-3 py-2 text-xs font-bold text-slate-900 dark:text-white"
                  >
                    {otherCharacters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.fileName})
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {activeApplyPreset && applySummary && compat && (
                <>
                  {/* Compatibility Check */}
                  <div className="p-3 rounded-xl bg-[#D1E2CE] dark:bg-[#15251B] border border-[#365B43] space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider">
                      <span className="text-[#B87D14] dark:text-[#F3C454]">
                        Skeleton Match
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#1E7A4C] dark:text-[#4ADE80]">
                        <CheckCircle2 size={12} />
                        {compat.exactMatches + compat.autoRemapped}/{compat.totalMapped} bones matched
                      </span>
                    </div>
                    {compat.autoRemapped > 0 && (
                      <div className="text-[11px] text-[#355A43] dark:text-[#A7C4B1]">
                        {compat.autoRemapped} bone name(s) will be auto-remapped to match your new model.
                      </div>
                    )}
                    {compat.missingRoles.length > 0 && (
                      <div className="text-[11px] text-amber-700 dark:text-amber-300 inline-flex items-center gap-1">
                        <AlertTriangle size={12} />
                        <span>
                          Skipped missing roles: {compat.missingRoles.slice(0, 4).join(', ')}
                          {compat.missingRoles.length > 4 ? ` +${compat.missingRoles.length - 4}` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Section checkboxes */}
                  <div className="space-y-1.5">
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white/70 dark:bg-[#15251B] border border-[#365B43]/60 text-xs font-bold cursor-pointer">
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sections.bodyRig}
                          onChange={() => toggleSection('bodyRig')}
                          className="accent-[#2BB673]"
                        />
                        <span>Body Rig, Bone Map & Orientation</span>
                      </span>
                      <span className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
                        {applySummary.mappedBoneCount} bones
                      </span>
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white/70 dark:bg-[#15251B] border border-[#365B43]/60 text-xs font-bold cursor-pointer">
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sections.faceRig}
                          onChange={() => toggleSection('faceRig')}
                          className="accent-[#2BB673]"
                        />
                        <span>Eyes, Mouth, Teeth, Tongue & Face Pins</span>
                      </span>
                      <span className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
                        {applySummary.hasFaceRig ? `${applySummary.landmarkPinCount} pins` : 'None'}
                      </span>
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white/70 dark:bg-[#15251B] border border-[#365B43]/60 text-xs font-bold cursor-pointer">
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sections.visemesAndMoods}
                          onChange={() => toggleSection('visemesAndMoods')}
                          className="accent-[#2BB673]"
                        />
                        <span>Visemes, Mouth Strength & Expressions</span>
                      </span>
                      <span className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
                        {applySummary.visemeCount}v · {applySummary.moodCount}m
                      </span>
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white/70 dark:bg-[#15251B] border border-[#365B43]/60 text-xs font-bold cursor-pointer">
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sections.springBones}
                          onChange={() => toggleSection('springBones')}
                          className="accent-[#2BB673]"
                        />
                        <span>Spring Bones (Tails, Manes, Ears, Capes)</span>
                      </span>
                      <span className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
                        {applySummary.springChainCount} chains
                      </span>
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white/70 dark:bg-[#15251B] border border-[#365B43]/60 text-xs font-bold cursor-pointer">
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sections.animationsAndPoses}
                          onChange={() => toggleSection('animationsAndPoses')}
                          className="accent-[#2BB673]"
                        />
                        <span>Custom Animations, Poses & Slot Links</span>
                      </span>
                      <span className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
                        {applySummary.customAnimCount}a · {applySummary.savedPoseCount}p
                      </span>
                    </label>
                    <label className="flex items-center justify-between p-2 rounded-lg bg-white/70 dark:bg-[#15251B] border border-[#365B43]/60 text-xs font-bold cursor-pointer">
                      <span className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={sections.scaleAndGrounding}
                          onChange={() => toggleSection('scaleAndGrounding')}
                          className="accent-[#2BB673]"
                        />
                        <span>Scale, Ground Offset & Speed</span>
                      </span>
                      <span className="text-[11px] text-[#41644D] dark:text-[#9CB8A5]">
                        {activeApplyPreset.defaultScale?.toFixed(2) ?? '1.00'}x
                      </span>
                    </label>

                    {/* Hand calibration safety toggle — OFF by default! */}
                    <label className="flex items-start justify-between gap-2 p-2.5 rounded-lg border-2 border-[#2BB673]/60 bg-[#2BB673]/10 text-xs cursor-pointer">
                      <span className="inline-flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={sections.handCalibration}
                          onChange={() => toggleSection('handCalibration')}
                          disabled={!applySummary.hasHandCalibration}
                          className="mt-0.5 accent-[#F3C454]"
                        />
                        <span>
                          <span className="font-black text-[#1A4D33] dark:text-[#86EFAC] inline-flex items-center gap-1">
                            <ShieldCheck size={13} />
                            <span>Old Hand Bone Fixes (Keep Off for New Hands)</span>
                          </span>
                          <span className="block text-[11px] text-[#355A43] dark:text-[#A7C4B1] mt-0.5">
                            {sections.handCalibration
                              ? 'Warning: copies old finger bone shifts and skin weights.'
                              : 'Fresh fingers stay completely untouched and unmangled.'}
                          </span>
                        </span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#2BB673] text-white text-[9px] font-black uppercase shrink-0">
                        {sections.handCalibration ? 'Risk' : 'Safe'}
                      </span>
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={handleConfirmApply}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-black uppercase tracking-wide inline-flex items-center justify-center gap-2 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
                  >
                    <CheckCircle2 size={14} />
                    <span>Apply Setup to {targetAsset.name}</span>
                  </button>
                  {targetClipNames.length > 0 && (
                    <p className="text-[10px] text-center text-[#41644D] dark:text-[#9CB8A5]">
                      Existing animations on {targetAsset.name} are preserved if not replaced.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
