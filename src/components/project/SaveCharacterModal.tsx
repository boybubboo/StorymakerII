import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  FileArchive,
  FolderOpen,
  UserCheck,
  X,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import { formatBytes, getAssetBlob } from '../../utils/vaults/assetVault';
import {
  buildCharacterArchive,
  characterToGlbFilename,
  characterToZipFilename,
  saveBlobToDesktop,
} from '../../utils/storage/makerArchive';
import { enrichCustomAssetVoiceMeta } from '../../three/animation/voiceDirector';

interface SaveCharacterModalProps {
  store: MakerStore;
  onClose: () => void;
}

export const SaveCharacterModal: React.FC<SaveCharacterModalProps> = ({ store, onClose }) => {
  const { customAssets, currentProject } = store;
  const [showAllAssets, setShowAllAssets] = useState(false);

  const characterAssets = useMemo(
    () => customAssets.filter((a) => a.category === 'character'),
    [customAssets]
  );

  const visibleAssets = useMemo(() => {
    if (showAllAssets) return customAssets;
    return characterAssets.length > 0 ? characterAssets : customAssets;
  }, [characterAssets, customAssets, showAllAssets]);

  const initialSelectedId = useMemo(() => {
    const heroId = currentProject?.heroCustomAssetId;
    if (heroId && visibleAssets.some((a) => a.id === heroId)) return heroId;
    return visibleAssets[0]?.id ?? '';
  }, [currentProject?.heroCustomAssetId, visibleAssets]);

  const [selectedId, setSelectedId] = useState<string>(initialSelectedId);
  const selectedAsset = useMemo(
    () => visibleAssets.find((a) => a.id === selectedId) ?? visibleAssets[0] ?? null,
    [selectedId, visibleAssets]
  );

  const [filenameBase, setFilenameBase] = useState<string>(selectedAsset?.name ?? '');
  const [busyMode, setBusyMode] = useState<'zip' | 'glb' | 'import' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [lastLoadedId, setLastLoadedId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (selectedAsset) {
      setFilenameBase(selectedAsset.name);
      setError(null);
      setStatusMessage(null);
    }
  }, [selectedAsset?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const zipPreviewName = characterToZipFilename(filenameBase || selectedAsset?.name || 'character');
  const glbPreviewName = characterToGlbFilename(filenameBase || selectedAsset?.name || 'character');

  const handleSavePackageZip = async () => {
    if (!selectedAsset) return;
    setBusyMode('zip');
    setError(null);
    setStatusMessage(null);
    try {
      const buffer = await getAssetBlob(selectedAsset.id);
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('Could not find the 3D model binary for this character in storage.');
      }
      const exportMeta = enrichCustomAssetVoiceMeta(selectedAsset);
      const archive = await buildCharacterArchive(exportMeta, buffer, filenameBase);
      const outcome = await saveBlobToDesktop(archive.blob, archive.filename, {
        description: 'Maker Character Package (.character.zip)',
        accept: { 'application/zip': ['.zip'] },
      });
      if (outcome !== 'cancelled') {
        setStatusMessage(
          `Saved ${archive.filename} (${formatBytes(archive.zipBytes)}) with rig, facial setup & visemes intact.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save character package.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleSaveRawGlb = async () => {
    if (!selectedAsset) return;
    setBusyMode('glb');
    setError(null);
    setStatusMessage(null);
    try {
      const buffer = await getAssetBlob(selectedAsset.id);
      if (!buffer || buffer.byteLength === 0) {
        throw new Error('Could not find the .glb binary for this character in storage.');
      }
      const blob = new Blob([buffer], { type: 'model/gltf-binary' });
      const targetName = characterToGlbFilename(filenameBase || selectedAsset.name);
      const outcome = await saveBlobToDesktop(blob, targetName, {
        description: '3D GLB Model (.glb)',
        accept: { 'model/gltf-binary': ['.glb'] },
      });
      if (outcome !== 'cancelled') {
        setStatusMessage(`Saved raw 3D model ${targetName} (${formatBytes(blob.size)}).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save .glb file.');
    } finally {
      setBusyMode(null);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusyMode('import');
    setError(null);
    setStatusMessage(null);
    try {
      const isRawGlb = /\.(glb|gltf)$/i.test(file.name);
      const imported = await store.importSavedCharacterZip(file, { replaceExisting: true });
      setSelectedId(imported.id);
      setFilenameBase(imported.name);
      setLastLoadedId(imported.id);
      store.setMotionAssetId(imported.id);
      store.setMotionActorTarget({
        kind: 'customAsset',
        category: 'hero',
        assetId: imported.id,
        label: imported.name,
      });
      if (isRawGlb) {
        onClose();
        store.openMotionStudio(imported.id, 'rig');
        return;
      }
      setStatusMessage(
        `Loaded ${imported.name} with ${
          imported.rigSettings?.proceduralFaceRig?.enabled
            ? 'eyes, eyelids, socket fill, teeth, tongue, face pins & visemes restored'
            : 'rig & voice metadata restored'
        }.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load character file.');
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#171A23] border border-slate-200/80 dark:border-white/[0.1] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-4 border-b border-slate-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#20B46A]/15 text-[#20B46A] flex items-center justify-center shrink-0">
              <UserCheck size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold truncate">Save Character to Desktop</h2>
              <p className="text-[11px] text-slate-500 dark:text-[#949BB0] truncate">
                Export your character with facial rig, teeth, eyes &amp; animations or as a raw .glb
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save character modal"
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-500"
          >
            <X size={16} />
          </button>
        </header>

        <div className="p-5 space-y-4 max-h-[82dvh] overflow-y-auto maker-scroll">
          {visibleAssets.length === 0 ? (
            <div className="rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/70 dark:border-white/[0.06] p-5 text-center space-y-3">
              <div className="text-xs font-bold text-slate-700 dark:text-white">
                No saved 3D characters yet
              </div>
              <p className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                Import a Tripo/Mixamo character in the 3D Asset Vault, craft one in Character Maker,
                or load a saved `.character.zip` from your computer.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    store.openCharacterMaker();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[#7C5CFF] text-white text-xs font-bold"
                >
                  Open Character Maker
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    store.setShowingAssetVault(true);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-200 dark:bg-[#272D3C] text-xs font-bold"
                >
                  Open 3D Asset Vault
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Character Picker */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-600 dark:text-[#A3ACBF]">
                    Choose Character
                  </label>
                  {customAssets.length > characterAssets.length && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-[#949BB0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={showAllAssets}
                        onChange={(e) => setShowAllAssets(e.target.checked)}
                        className="accent-[#20B46A] w-3.5 h-3.5"
                      />
                      <span>Show all 3D models ({customAssets.length})</span>
                    </label>
                  )}
                </div>

                <select
                  value={selectedAsset?.id ?? ''}
                  onChange={(e) => setSelectedId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#20B46A]"
                >
                  {visibleAssets.map((asset) => {
                    const isHero = currentProject?.heroCustomAssetId === asset.id;
                    return (
                      <option key={asset.id} value={asset.id}>
                        {asset.name}
                        {isHero ? ' (Active Hero)' : ''} — {asset.boneNames?.length ?? 0} bones
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Selected Character Summary Card */}
              {selectedAsset && (
                <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/70 dark:border-white/[0.06]">
                  {selectedAsset.thumbnailDataUrl ? (
                    <img
                      src={selectedAsset.thumbnailDataUrl}
                      alt={selectedAsset.name}
                      className="size-14 rounded-xl object-cover bg-slate-200 dark:bg-[#12151D] shrink-0"
                    />
                  ) : (
                    <div className="size-14 rounded-xl bg-[#20B46A]/15 text-[#20B46A] flex items-center justify-center shrink-0">
                      <Box size={22} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="text-sm font-extrabold truncate">{selectedAsset.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-[#949BB0] tabular-nums">
                      {selectedAsset.boneNames?.length ?? 0} bones ·{' '}
                      {selectedAsset.animationClips.length} clip
                      {selectedAsset.animationClips.length === 1 ? '' : 's'}
                      {selectedAsset.rigSettings?.proceduralFaceRig?.enabled
                        ? ' · Face Rig Enabled'
                        : ''}
                    </div>
                    <div className="text-[11px] font-mono text-[#20B46A] truncate">
                      {zipPreviewName} · {glbPreviewName}
                    </div>
                  </div>
                </div>
              )}

              {selectedAsset?.rigSettings?.proceduralFaceRig?.enabled && (
                <div className="rounded-xl bg-[#20B46A]/10 border border-[#20B46A]/25 px-3 py-2 text-[11px] text-slate-700 dark:text-[#D9E2F2] space-y-1.5">
                  <div className="font-bold text-[#20B46A]">
                    Included in .character.zip package:
                  </div>
                  <div className="leading-relaxed">
                    3D model + all facial changes: eyeballs, eyelids, eye socket fill transforms,
                    teeth/fangs, tongue shape, expression pins, and saved closed-mouth rest pose.
                  </div>
                  {selectedAsset.rigSettings.proceduralFaceRig.showEyeballs === false && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#20B46A]/20 text-amber-600 dark:text-amber-300 font-semibold">
                      <span>Note: Eyeballs are currently hidden from socket editing.</span>
                      <button
                        type="button"
                        onClick={() => {
                          if (!selectedAsset.rigSettings?.proceduralFaceRig) return;
                          void store.updateCustomAssetMeta({
                            ...selectedAsset,
                            rigSettings: {
                              ...selectedAsset.rigSettings,
                              proceduralFaceRig: {
                                ...selectedAsset.rigSettings.proceduralFaceRig,
                                showEyeballs: true,
                              },
                            },
                          });
                        }}
                        className="px-2 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-bold hover:bg-amber-600"
                      >
                        Unhide Eyeballs
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Filename */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-600 dark:text-[#A3ACBF]">
                  File Name
                </label>
                <input
                  type="text"
                  value={filenameBase}
                  onChange={(e) => setFilenameBase(e.target.value)}
                  placeholder="my-character"
                  className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] border border-slate-200/80 dark:border-white/[0.08] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#20B46A]"
                />
              </div>

              {/* Dual Export Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={!selectedAsset || busyMode !== null}
                  onClick={() => void handleSavePackageZip()}
                  className="flex flex-col items-start gap-1 p-3 rounded-xl bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-left disabled:opacity-50 shadow-sm shadow-[#20B46A]/20"
                >
                  <div className="flex items-center gap-1.5 text-xs font-extrabold">
                    <FileArchive size={14} />
                    <span>{busyMode === 'zip' ? 'Packing ZIP…' : 'Save Character Package'}</span>
                  </div>
                  <span className="text-[11px] text-white/85">
                    .character.zip — keeps GLB + all Face Setup, eyes, teeth &amp; rig data
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!selectedAsset || busyMode !== null}
                  onClick={() => void handleSaveRawGlb()}
                  className="flex flex-col items-start gap-1 p-3 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#272D3C] border border-slate-200/80 dark:border-white/[0.08] text-left disabled:opacity-50"
                >
                  <div className="flex items-center gap-1.5 text-xs font-extrabold">
                    <Download size={14} className="text-[#38BDF8]" />
                    <span>{busyMode === 'glb' ? 'Saving GLB…' : 'Save Raw 3D Model'}</span>
                  </div>
                  <span className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                    .glb — mesh only (does NOT keep Maker eyes, teeth, tongue, pins or visemes)
                  </span>
                </button>
              </div>
            </>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-[#F2545B]/12 border border-[#F2545B]/30 text-xs font-semibold text-[#F2545B]">
              {error}
            </div>
          )}

          {statusMessage && (
            <div className="p-3 rounded-xl bg-[#20B46A]/12 border border-[#20B46A]/25 text-xs font-bold text-[#20B46A] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 size={15} className="shrink-0" />
                <span>{statusMessage}</span>
              </div>
              {lastLoadedId && (
                <button
                  type="button"
                  onClick={() => {
                    const id = lastLoadedId;
                    onClose();
                    store.openMotionStudio(id, 'rig');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#20B46A] hover:bg-[#1A9E5C] text-white text-[11px] font-extrabold shrink-0"
                >
                  Open in Motion Maker
                </button>
              )}
            </div>
          )}

          {/* Footer: Load Back From Desktop + Close */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
            <div>
              <input
                ref={importInputRef}
                type="file"
                accept=".zip,.glb,.gltf"
                onChange={(e) => void handleImportFile(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={busyMode !== null}
                onClick={() => importInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#272D3C] text-xs font-bold disabled:opacity-50"
              >
                <FolderOpen size={14} className="text-[#F59E0B]" />
                <span>{busyMode === 'import' ? 'Loading…' : 'Load Saved Character'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#272D3C] text-xs font-bold"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
