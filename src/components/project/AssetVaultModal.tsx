import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Bone,
  Box,
  Camera,
  Check,
  Copy,
  Eye,
  Film,
  Layers,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  User,
  Wand2,
  Wind,
  X,
} from 'lucide-react';
import type { MakerStore } from '../../store/useMakerStore';
import { applyHeroAssetSkillDefaults } from '../../data/heroTraits';
import { setCustomAssetThumbnailCache } from '../../three/rendering/assetThumbnailer';
import {
  getCachedAssetSync,
  loadCustomAssetToCache,
  regenerateCustomAssetThumbnail,
  resolveRigSettings,
  type CachedGLTF,
} from '../../three/rendering/gltfAssetManager';
import type {
  AssetCategory,
  CustomAssetMeta,
  CustomClipSlot,
  CustomRigSettings,
  StorySpringBoneChain,
} from '../../types/maker';
import { formatBytes } from '../../utils/vaults/assetVault';
import {
  RigPreviewStage,
  type GroundCharacterResult,
  type StageCameraPreset,
} from '../motion/RigPreviewStage';
import {
  applySpringBoneChainPatch,
  createSpringBoneChainFromStroke,
  resetSpringBoneChainPose,
  updateSpringBoneChainJoint,
  type AnchorBoneBinding,
} from '../story/springBones/SpringBoneManager';
import { SpringBoneRigPanel } from '../story/springBones/SpringBoneRigPanel';
import { MixamoImportModal } from '../motion/MixamoImportModal';
import { CharacterRigTransferModal } from '../motion/CharacterRigTransferModal';
import {
  applyCharacterRigSetupPresetToAsset,
  type CharacterRigSetupPreset,
  type CharacterRigSetupSections,
} from '../../utils/storage/characterRigPreset';

const CATEGORIES: { id: AssetCategory; label: string; hint: string }[] = [
  { id: 'character', label: 'Character / Rig', hint: 'Hero, NPC, Baddie' },
  { id: 'prop', label: 'Prop', hint: 'Chest, crate, artifact' },
  { id: 'building', label: 'Building', hint: 'Walls, arches, roofs' },
  { id: 'scenery', label: 'Scenery', hint: 'Rocks, ruins, terrain' },
  { id: 'plant', label: 'Plant', hint: 'Foliage, shrubs, flowers' },
  { id: 'tree', label: 'Tree', hint: 'Trees & groves' },
];

type CameraPreset = StageCameraPreset;
type MeshDisplayMode = 'solid' | 'wireframe' | 'xray';

const EMPTY_WORKING_BONES = {};

export const AssetVaultModal: React.FC<{
  store: MakerStore;
  onClose: () => void;
}> = ({ store, onClose }) => {
  const [filterCat, setFilterCat] = useState<'all' | AssetCategory>('all');
  const [uploadCat, setUploadCat] = useState<AssetCategory>('character');
  const [selectedId, setSelectedId] = useState<string | null>(
    store.customAssets[0]?.id ?? null
  );
  const [uploading, setUploading] = useState(false);
  const [uploadErr, setUploadErr] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  // Clean 3D visualizer state
  const [paused, setPaused] = useState(false);
  const [previewSlot, setPreviewSlot] = useState<CustomClipSlot>('idle');
  const [turntableSpin, setTurntableSpin] = useState(true);
  const [displayMode, setDisplayMode] = useState<MeshDisplayMode>('solid');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('threeQuarter');
  const [cameraResetNonce, setCameraResetNonce] = useState(0);
  const [cachedInfo, setCachedInfo] = useState<CachedGLTF | null>(null);
  const [assignedToast, setAssignedToast] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'setup' | 'spring'>('setup');
  const [springDrawMode, setSpringDrawMode] = useState(false);
  const [springDrawSegments, setSpringDrawSegments] = useState(4);
  const [selectedSpringChainId, setSelectedSpringChainId] = useState<string | null>(null);
  const [selectedSpringJointIndex, setSelectedSpringJointIndex] = useState<number | null>(null);
  const [springResetNonce, setSpringResetNonce] = useState(0);
  const [mixamoModalOpen, setMixamoModalOpen] = useState(false);
  const [rigTransferMode, setRigTransferMode] = useState<'save' | 'apply' | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const noopCaptureLivePoseRef = useRef(null);

  const filteredAssets = useMemo(() => {
    if (filterCat === 'all') return store.customAssets;
    return store.customAssets.filter((a) => a.category === filterCat);
  }, [store.customAssets, filterCat]);

  const selectedAsset = useMemo(
    () => store.customAssets.find((a) => a.id === selectedId) ?? filteredAssets[0] ?? null,
    [store.customAssets, filteredAssets, selectedId]
  );

  useEffect(() => {
    if (!selectedAsset) {
      setCachedInfo(null);
      return;
    }
    let cancelled = false;
    const sync = getCachedAssetSync(selectedAsset.id);
    if (sync) {
      setCachedInfo(sync);
    } else {
      setCachedInfo(null);
      void loadCustomAssetToCache(selectedAsset.id, selectedAsset.category).then((loaded) => {
        if (!cancelled) setCachedInfo(loaded);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [selectedAsset?.id, selectedAsset?.category]);

  useEffect(() => {
    setSpringDrawMode(false);
    setSelectedSpringChainId(selectedAsset?.springBoneChains?.[0]?.id ?? null);
    setSelectedSpringJointIndex(null);
  }, [selectedAsset?.id]);

  const springChains = selectedAsset?.springBoneChains ?? [];

  const handleCreateSpringChain = (
    jointsLocal: [number, number, number][],
    anchorBinding?: AnchorBoneBinding
  ) => {
    if (!selectedAsset) return;
    const nextChain = createSpringBoneChainFromStroke(
      selectedAsset.springBoneChains ?? [],
      jointsLocal,
      anchorBinding
    );
    void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
      ...cur,
      springBoneChains: [...(cur.springBoneChains ?? []), nextChain],
    }));
    setSpringDrawMode(false);
    setSelectedSpringChainId(nextChain.id);
    flashAssigned(`Added spring chain "${nextChain.name}"`);
  };

  const handleUpdateSpringChain = (
    chainId: string,
    patch: Partial<StorySpringBoneChain>
  ) => {
    if (!selectedAsset) return;
    void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
      ...cur,
      springBoneChains: (cur.springBoneChains ?? []).map((c) =>
        c.id === chainId ? applySpringBoneChainPatch(c, patch) : c
      ),
    }));
  };

  const handleUpdateSpringJoint = (
    chainId: string,
    jointIndex: number,
    nextLocalPos: [number, number, number],
    anchorBinding?: AnchorBoneBinding
  ) => {
    if (!selectedAsset) return;
    void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
      ...cur,
      springBoneChains: (cur.springBoneChains ?? []).map((c) =>
        c.id === chainId
          ? updateSpringBoneChainJoint(c, jointIndex, nextLocalPos, anchorBinding)
          : c
      ),
    }));
  };

  const handleResetSpringChainPose = (chainId: string) => {
    if (!selectedAsset) return;
    void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
      ...cur,
      springBoneChains: (cur.springBoneChains ?? []).map((c) =>
        c.id === chainId ? resetSpringBoneChainPose(c) : c
      ),
    }));
    setSpringResetNonce((n) => n + 1);
  };

  const handleDeleteSpringChain = (chainId: string) => {
    if (!selectedAsset) return;
    const remaining = (selectedAsset.springBoneChains ?? []).filter((c) => c.id !== chainId);
    void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
      ...cur,
      springBoneChains: (cur.springBoneChains ?? []).filter((c) => c.id !== chainId),
    }));
    if (selectedSpringChainId === chainId) {
      setSelectedSpringChainId(remaining[0]?.id ?? null);
    }
  };

  const boneNames = useMemo(() => {
    if (cachedInfo?.skeletonInfo.boneNames.length) return cachedInfo.skeletonInfo.boneNames;
    return selectedAsset?.boneNames ?? [];
  }, [cachedInfo, selectedAsset]);

  const groundCharacterToFloorRef = useRef<(() => GroundCharacterResult | null) | null>(null);

  const handleGroundAsset = () => {
    setSpringDrawMode(false);
    if (previewSlot === 'jump' || previewSlot === 'swim') {
      setPreviewSlot('idle');
    }
    setPaused(false);
    setSpringResetNonce((n) => n + 1);
    const res = groundCharacterToFloorRef.current?.();
    if (selectedAsset && typeof res?.nextGroundOffset === 'number') {
      void store.patchCustomAssetMeta(selectedAsset.id, (cur) => ({
        ...cur,
        groundOffset: res.nextGroundOffset!,
      }));
    }
    flashAssigned('Grounded character to floor (Y = 0)');
  };

  const selectedAssetId = selectedAsset?.id ?? null;
  const selectedAssetRigSettings = selectedAsset?.rigSettings;

  const effectiveRig: CustomRigSettings | null = useMemo(() => {
    if (!selectedAssetId) return null;
    if (cachedInfo) {
      return resolveRigSettings(cachedInfo, { rigSettings: selectedAssetRigSettings } as CustomAssetMeta);
    }
    if (selectedAssetRigSettings) return selectedAssetRigSettings;
    return {
      mode: 'auto',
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
  }, [selectedAssetId, selectedAssetRigSettings, cachedInfo]);

  // Backfill missing thumbnails silently in background
  const backfilledThumbIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    let cancelled = false;
    const missing = store.customAssets.filter(
      (a) => !a.thumbnailDataUrl && !backfilledThumbIdsRef.current.has(a.id)
    );
    if (missing.length === 0) return;

    void (async () => {
      for (const asset of missing) {
        if (cancelled) return;
        backfilledThumbIdsRef.current.add(asset.id);
        await new Promise<void>((resolve) => {
          if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => resolve());
          } else {
            window.setTimeout(resolve, 16);
          }
        });
        if (cancelled) return;
        const fresh = await regenerateCustomAssetThumbnail(asset.id, asset.category);
        if (fresh && !cancelled) {
          setCustomAssetThumbnailCache(asset.id, fresh);
          await store.updateCustomAssetMeta({
            ...asset,
            thumbnailDataUrl: fresh,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [store.customAssets, store.updateCustomAssetMeta]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadErr(null);
    setUploading(true);
    try {
      let lastAsset: CustomAssetMeta | null = null;
      let lastCharacterAsset: CustomAssetMeta | null = null;
      for (const file of Array.from(files)) {
        const isZip = /\.zip$/i.test(file.name);
        if (!isZip && !/\.(glb|gltf)$/i.test(file.name)) {
          throw new Error(`"${file.name}" is not a .glb, .gltf, or .character.zip file.`);
        }
        const meta = isZip
          ? await store.importSavedCharacterZip(file)
          : await store.uploadCustomGlb(file, uploadCat);
        lastAsset = meta;
        if (meta.category === 'character') {
          lastCharacterAsset = meta;
        }
      }
      if (lastCharacterAsset) {
        // Immediate import routing: character GLBs and .character.zip packages jump directly into Motion Maker -> Rig Setup
        onClose();
        store.openMotionStudio(lastCharacterAsset.id, 'rig');
        return;
      }
      if (lastAsset) {
        setSelectedId(lastAsset.id);
      }
    } catch (err) {
      setUploadErr(err instanceof Error ? err.message : 'Could not load that 3D model.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteAsset = (assetId: string) => {
    setConfirmDeleteId(null);
    if (selectedId === assetId) {
      const remaining = filteredAssets.filter((a) => a.id !== assetId);
      setSelectedId(remaining[0]?.id ?? null);
    }
    void store.removeCustomAsset(assetId);
  };

  const flashAssigned = (msg: string) => {
    setAssignedToast(msg);
    window.setTimeout(() => setAssignedToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  const triggerCamera = (preset: CameraPreset) => {
    setCameraPreset(preset);
    setCameraResetNonce((n) => n + 1);
  };

  const handlePrepareInMotion = (asset: CustomAssetMeta) => {
    onClose();
    store.openMotionStudio(asset.id, 'rig');
  };

  const scaleOffsetDelta = selectedAsset
    ? Number(
        (
          selectedAsset.groundOffset -
          (cachedInfo?.baseGroundOffset ?? selectedAsset.groundOffset)
        ).toFixed(2)
      )
    : 0;

  return (
    <div className="fixed inset-0 z-50 w-screen h-[100dvh] flex flex-col bg-slate-50 dark:bg-[#12151E] text-slate-900 dark:text-[#F3F5FA] overflow-hidden">
      {/* Header */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5 bg-white dark:bg-[#171A23] border-b border-slate-200/80 dark:border-white/[0.08]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#7C5CFF]/15 text-[#7C5CFF] flex items-center justify-center shrink-0">
            <Box size={18} />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black tracking-tight leading-tight">
              3D Asset Vault
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-[#949BB0]">
              Import GLB / GLTF models, organize your library, tune scale &amp; ground contact, and hand off characters to Motion Maker.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Asset Vault"
          className="px-3 h-8 rounded-xl bg-slate-100 dark:bg-[#1F2430] inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-[#A5AEC4] hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <X size={15} />
          <span>Close</span>
        </button>
      </header>

      {/* Body: Left Library + Center/Right Visualizer & Placement */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden maker-scroll">
        {/* Left Column: Drag-and-Drop GLB Uploader + Category Filter + Asset Grid */}
        <div className="w-full lg:w-[320px] xl:w-[350px] shrink-0 lg:h-full lg:overflow-y-auto maker-scroll p-3.5 sm:p-4 pb-8 space-y-3.5 border-b lg:border-b-0 lg:border-r border-slate-200/80 dark:border-white/[0.08]">
          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              void handleFiles(e.dataTransfer.files);
            }}
            className={`rounded-2xl border-2 border-dashed p-3.5 transition-colors space-y-3 ${
              dragActive
                ? 'border-[#7C5CFF] bg-[#7C5CFF]/10'
                : 'border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#171A23]'
            }`}
          >
            <div className="space-y-1">
              <div className="text-xs font-bold flex items-center gap-1.5">
                <Upload size={14} className="text-[#7C5CFF]" />
                <span>{uploading ? 'Processing 3D model…' : 'Drop .glb / .gltf / .character.zip files here'}</span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-[#949BB0]">
                Character GLBs and saved .character.zip packages restore eyes, teeth &amp; facial rig in Motion Maker.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={uploadCat}
                onChange={(e) => setUploadCat(e.target.value as AssetCategory)}
                aria-label="Import category"
                className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] text-xs font-semibold border border-slate-200 dark:border-white/[0.08]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>

              <input
                ref={fileInputRef}
                type="file"
                accept=".glb,.gltf,.zip"
                multiple
                className="hidden"
                onChange={(e) => {
                  void handleFiles(e.target.files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                Choose File
              </button>
            </div>

            {uploadErr && (
              <div className="px-3 py-2 rounded-xl bg-[#F2545B]/15 text-[#F2545B] text-xs font-semibold">
                {uploadErr}
              </div>
            )}
          </div>

          {/* Category Filter */}
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#171A23] border border-slate-200 dark:border-white/[0.08]">
            {(['all', 'character', 'prop', 'building', 'scenery', 'plant', 'tree'] as const).map(
              (cat) => {
                const active = filterCat === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setFilterCat(cat)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold capitalize transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#7C5CFF] text-white'
                        : 'text-slate-600 dark:text-[#949BB0] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {cat === 'all' ? `All (${store.customAssets.length})` : cat}
                  </button>
                );
              }
            )}
          </div>

          {/* Asset Grid */}
          {filteredAssets.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#171A23] border border-slate-200/80 dark:border-white/[0.08] p-7 text-center space-y-2">
              <div className="mx-auto w-11 h-11 rounded-2xl bg-[#7C5CFF]/15 text-[#7C5CFF] flex items-center justify-center">
                <Layers size={20} />
              </div>
              <div className="text-sm font-bold">No 3D models in this filter</div>
              <p className="text-xs text-slate-500 dark:text-[#949BB0]">
                Drop a `.glb` character, prop, building, or scenery asset above to add it to your library.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {filteredAssets.map((asset) => {
                const active = selectedAsset?.id === asset.id;
                const isConfirming = confirmDeleteId === asset.id;
                return (
                  <div
                    key={asset.id}
                    onMouseLeave={() => {
                      if (isConfirming) setConfirmDeleteId(null);
                    }}
                    className={`relative group rounded-2xl bg-white dark:bg-[#171A23] border p-2 text-left transition-all ${
                      active
                        ? 'border-[#7C5CFF] ring-2 ring-[#7C5CFF]/25'
                        : 'border-slate-200/80 dark:border-white/[0.08] hover:border-[#7C5CFF]/50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        setSelectedId(asset.id);
                      }}
                      className="w-full text-left"
                    >
                      <div className="aspect-square rounded-xl border border-slate-200/70 dark:border-white/[0.07] bg-gradient-to-b from-slate-100 to-slate-200/80 dark:from-[#242A3B] dark:to-[#131621] overflow-hidden flex items-center justify-center mb-2">
                        {asset.thumbnailDataUrl ? (
                          <img
                            src={asset.thumbnailDataUrl}
                            alt={asset.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          <Box size={24} className="text-slate-400 dark:text-[#6B7285]" />
                        )}
                      </div>
                      <div className="text-xs font-extrabold truncate">{asset.name}</div>
                      <div className="text-[11px] text-slate-500 dark:text-[#949BB0] mt-0.5 truncate tabular-nums">
                        {asset.category} · {asset.hasSkeleton ? 'Rigged' : 'Static'}
                        {asset.springBoneChains && asset.springBoneChains.length > 0
                          ? ` · ${asset.springBoneChains.length} spring`
                          : ''}
                      </div>
                    </button>

                    {/* Card-level Delete */}
                    <div className="absolute top-3 right-3 z-10">
                      {isConfirming ? (
                        <div className="flex items-center gap-1 rounded-lg bg-white/95 dark:bg-[#12151E]/95 p-0.5 shadow-lg border border-[#F2545B]/40">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteAsset(asset.id);
                            }}
                            className="px-1.5 py-0.5 rounded-md bg-[#F2545B] hover:bg-[#DC2626] text-white text-[10px] font-extrabold whitespace-nowrap"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(null);
                            }}
                            aria-label="Cancel delete"
                            className="p-0.5 rounded-md text-slate-500 hover:text-slate-900 dark:text-[#949BB0] dark:hover:text-white"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          title={`Delete "${asset.name}" from Vault`}
                          aria-label={`Delete ${asset.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteId(asset.id);
                          }}
                          className={`p-1.5 rounded-lg bg-white/90 dark:bg-[#12151E]/90 border border-slate-200/80 dark:border-white/[0.1] text-slate-500 hover:text-[#F2545B] hover:border-[#F2545B]/50 shadow-sm transition-opacity ${
                            active
                              ? 'opacity-100'
                              : 'opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100'
                          }`}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Center / Right Column: Crisp 3D Model Visualizer + Scale/Ground & 1-Click Actions */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col lg:h-full overflow-y-auto maker-scroll bg-white dark:bg-[#171A23] p-4 sm:p-5 space-y-4">
          {selectedAsset && effectiveRig ? (
            <>
              {/* Identity + Primary CTA Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <input
                    type="text"
                    value={selectedAsset.name}
                    onChange={(e) =>
                      void store.updateCustomAssetMeta({
                        ...selectedAsset,
                        name: e.target.value,
                      })
                    }
                    aria-label="Model name"
                    className="w-full text-base sm:text-lg font-black bg-transparent border-b border-transparent focus:border-[#7C5CFF] focus:outline-none"
                  />
                  <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-[#949BB0] mt-0.5 tabular-nums">
                    <span className="truncate max-w-[220px]">{selectedAsset.fileName}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatBytes(selectedAsset.byteSize)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {boneNames.length > 0 ? `${boneNames.length} bones` : 'Static mesh'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedAsset.animationClips.length} clips</span>
                    {springChains.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#7C5CFF] font-bold">
                          {springChains.length} spring {springChains.length === 1 ? 'chain' : 'chains'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePrepareInMotion(selectedAsset)}
                    className="px-3.5 py-2 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 shadow-sm"
                  >
                    <Wand2 size={14} />
                    <span>Prepare in Motion Maker</span>
                  </button>

                  <button
                    type="button"
                    title="Re-render 3D studio thumbnail for this model"
                    onClick={async () => {
                      const fresh = await regenerateCustomAssetThumbnail(
                        selectedAsset.id,
                        selectedAsset.category,
                        selectedAsset.vertexPaintStrokes
                      );
                      if (fresh) {
                        setCustomAssetThumbnailCache(selectedAsset.id, fresh);
                        void store.updateCustomAssetMeta({
                          ...selectedAsset,
                          thumbnailDataUrl: fresh,
                        });
                        flashAssigned('Updated library thumbnail');
                      }
                    }}
                    className="px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#272D3C] text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Camera size={13} className="text-[#7C5CFF]" />
                    <span>Refresh Thumbnail</span>
                  </button>

                  {confirmDeleteId === selectedAsset.id ? (
                    <div className="inline-flex items-center gap-1 rounded-xl bg-[#F2545B]/12 border border-[#F2545B]/35 p-0.5">
                      <button
                        type="button"
                        onClick={() => handleDeleteAsset(selectedAsset.id)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#F2545B] hover:bg-[#DC2626] text-white text-xs font-bold whitespace-nowrap transition-colors"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-600 dark:text-[#A5AEC4] hover:text-slate-900 dark:hover:text-white whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      title="Delete imported model from 3D Asset Vault"
                      onClick={() => setConfirmDeleteId(selectedAsset.id)}
                      className="px-2.5 py-2 rounded-xl border border-[#F2545B]/25 bg-[#F2545B]/8 text-[#F2545B] hover:bg-[#F2545B]/18 text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Trash2 size={14} />
                      <span>Delete Model</span>
                    </button>
                  )}
                </div>
              </div>

              {/* 3D Visualizer Stage */}
              <div className="flex-1 min-h-[280px] flex flex-col gap-2.5">
                <RigPreviewStage
                  asset={selectedAsset}
                  rigSettings={effectiveRig}
                  boneNames={boneNames}
                  previewSlot={previewSlot}
                  paused={paused}
                  showSkeleton={false}
                  xrayMesh={displayMode === 'xray'}
                  wireframeMesh={displayMode === 'wireframe'}
                  turntableSpin={turntableSpin}
                  cameraPreset={cameraPreset}
                  cameraResetNonce={cameraResetNonce}
                  testOverride={null}
                  highlightBoneName={null}
                  poseMode={false}
                  allowJointPick={false}
                  motionPlaying={false}
                  workingBones={EMPTY_WORKING_BONES}
                  ghostStartPose={null}
                  onSelectPoseBone={() => {}}
                  onGizmoRotateBone={() => {}}
                  onPlayheadTick={() => {}}
                  captureLivePoseRef={noopCaptureLivePoseRef}
                  groundCharacterToFloorRef={groundCharacterToFloorRef}
                  springBoneChains={springChains}
                  showSpringBoneHandles={inspectorTab === 'spring'}
                  springBoneDrawMode={inspectorTab === 'spring' && springDrawMode}
                  springBoneDrawSegments={springDrawSegments}
                  selectedSpringChainId={selectedSpringChainId}
                  selectedSpringJointIndex={selectedSpringJointIndex}
                  springResetNonce={springResetNonce}
                  onCreateSpringBoneChain={handleCreateSpringChain}
                  onSelectSpringBoneChain={setSelectedSpringChainId}
                  onSelectSpringBoneJoint={setSelectedSpringJointIndex}
                  onUpdateSpringBoneJoint={handleUpdateSpringJoint}
                  onCancelSpringBoneDrawMode={() => setSpringDrawMode(false)}
                  containerClassName="w-full flex-1 min-h-[280px] rounded-2xl border border-slate-200 dark:border-white/[0.1]"
                />

                {/* Visualizer Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTurntableSpin((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                        turntableSpin
                          ? 'bg-[#7C5CFF] text-white'
                          : 'bg-slate-100 dark:bg-[#1F2430] text-slate-700 dark:text-[#C8D0E4] hover:bg-slate-200 dark:hover:bg-[#2A3142]'
                      }`}
                    >
                      <RefreshCw size={13} />
                      <span>{turntableSpin ? 'Turntable On' : 'Turntable Off'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setPaused((p) => !p)}
                      className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142] font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {paused ? <Play size={13} /> : <Pause size={13} />}
                      <span>{paused ? 'Play Idle' : 'Pause Idle'}</span>
                    </button>

                    <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 dark:bg-[#1F2430] border border-slate-200/70 dark:border-white/[0.08]">
                      {(
                        [
                          ['solid', 'Solid'],
                          ['wireframe', 'Wireframe'],
                          ['xray', 'X-Ray'],
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setDisplayMode(mode)}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                            displayMode === mode
                              ? 'bg-[#7C5CFF] text-white'
                              : 'text-slate-600 dark:text-[#A5AEC4] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {mode === 'xray' && <Eye size={11} />}
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['threeQuarter', '3D'],
                        ['front', 'Front'],
                        ['side', 'Side'],
                        ['back', 'Back'],
                      ] as const
                    ).map(([preset, label]) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => triggerCamera(preset)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1F2430] hover:bg-slate-200 dark:hover:bg-[#2A3142] text-[11px] font-semibold text-slate-600 dark:text-[#A5AEC4] whitespace-nowrap shrink-0"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Inspector Switcher: Setup & Scale vs Spring Bones */}
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#141722] border border-slate-200/80 dark:border-white/[0.08] w-fit">
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab('setup');
                    setSpringDrawMode(false);
                    setSelectedSpringJointIndex(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    inspectorTab === 'setup'
                      ? 'bg-[#7C5CFF] text-white'
                      : 'text-slate-600 dark:text-[#A5AEC4] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Scale &amp; Placement
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectorTab('spring');
                    setTurntableSpin(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
                    inspectorTab === 'spring'
                      ? 'bg-[#7C5CFF] text-white'
                      : 'text-slate-600 dark:text-[#A5AEC4] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Wind size={13} />
                  <span>
                    Spring Bones{springChains.length > 0 ? ` (${springChains.length})` : ''}
                  </span>
                </button>
              </div>

              {(selectedAsset.category === 'character' || boneNames.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePrepareInMotion(selectedAsset)}
                    className="px-3 py-1.5 rounded-xl bg-[#F3C454] hover:bg-[#F7D174] border border-[#2F503B] text-[#171C18] text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Bone size={13} />
                    <span>Rig &amp; Face Studio</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMixamoModalOpen(true)}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] hover:border-[#7C5CFF]/60 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Film size={13} className="text-[#7C5CFF]" />
                    <span>Import Mixamo Clips</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRigTransferMode('save')}
                    className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.1] hover:border-[#20B46A]/60 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Copy size={13} className="text-[#20B46A]" />
                    <span>Save / Apply Rig</span>
                  </button>
                </div>
              )}

              {inspectorTab === 'spring' ? (
                <SpringBoneRigPanel
                  variant="vault"
                  characterName={selectedAsset.name}
                  chains={springChains}
                  selectedChainId={selectedSpringChainId}
                  selectedJointIndex={selectedSpringJointIndex}
                  drawMode={springDrawMode}
                  drawSegments={springDrawSegments}
                  onChangeDrawSegments={setSpringDrawSegments}
                  onToggleDrawMode={() => {
                    setSpringDrawMode((prev) => {
                      const next = !prev;
                      if (next) {
                        if (previewSlot === 'jump' || previewSlot === 'swim') {
                          setPreviewSlot('idle');
                        }
                        setTurntableSpin(false);
                        setPaused(true);
                      }
                      return next;
                    });
                  }}
                  onSelectChain={(cid) => {
                    setSelectedSpringChainId(cid);
                    setSelectedSpringJointIndex(null);
                  }}
                  onSelectJointIndex={setSelectedSpringJointIndex}
                  onUpdateChain={handleUpdateSpringChain}
                  onResetChainRestPose={handleResetSpringChainPose}
                  onDeleteChain={handleDeleteSpringChain}
                  previewSlot={previewSlot}
                  paused={paused}
                  onChangePreviewSlot={(slot) => {
                    setSpringDrawMode(false);
                    setPreviewSlot(slot);
                    setPaused(false);
                  }}
                  onTogglePaused={() => setPaused((p) => !p)}
                  onGroundCharacter={handleGroundAsset}
                />
              ) : (
              /* Scale, Ground Offset, Category & World Placement */
              <div className="rounded-2xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#141722] p-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span>Default Scale</span>
                      <span className="tabular-nums text-slate-500 dark:text-[#949BB0]">
                        {selectedAsset.defaultScale.toFixed(2)}×
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.05}
                      max={6}
                      step={0.05}
                      value={selectedAsset.defaultScale}
                      onChange={(e) =>
                        void store.updateCustomAssetMeta({
                          ...selectedAsset,
                          defaultScale: Number(e.target.value),
                        })
                      }
                      className="w-full accent-[#7C5CFF]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                      <span>Ground Height Offset</span>
                      <div className="flex items-center gap-1.5">
                        <span className="tabular-nums text-slate-500 dark:text-[#949BB0]">
                          {scaleOffsetDelta > 0 ? '+' : ''}
                          {scaleOffsetDelta.toFixed(2)}m
                        </span>
                        <button
                          type="button"
                          onClick={handleGroundAsset}
                          title="Measure feet/base mesh and snap character flush onto the floor (Y = 0)"
                          className="px-2 py-0.5 rounded-md bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <ArrowDownToLine size={10} />
                          <span>Ground</span>
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={-1.2}
                      max={1.2}
                      step={0.02}
                      value={scaleOffsetDelta}
                      onChange={(e) => {
                        const delta = Number(e.target.value);
                        const base = cachedInfo?.baseGroundOffset ?? 0;
                        void store.updateCustomAssetMeta({
                          ...selectedAsset,
                          groundOffset: Number((base + delta).toFixed(3)),
                        });
                      }}
                      className="w-full accent-[#7C5CFF]"
                    />
                  </div>
                </div>

                {/* Category Organizer */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                  <span className="text-xs font-semibold text-slate-600 dark:text-[#A5AEC4] mr-1">
                    Category:
                  </span>
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        void store.updateCustomAssetMeta({
                          ...selectedAsset,
                          category: c.id,
                        })
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                        selectedAsset.category === c.id
                          ? 'bg-[#7C5CFF] text-white'
                          : 'bg-slate-200/70 dark:bg-[#1F2430] text-slate-600 dark:text-[#A5AEC4] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                {/* One-Click World & Hero Placement */}
                {store.currentProject && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.08] space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          store.updateProject('set hero 3D model', (p) =>
                            applyHeroAssetSkillDefaults(p, selectedAsset)
                          );
                          flashAssigned(`Hero set to ${selectedAsset.name}`);
                        }}
                        className="py-2 px-3.5 rounded-xl bg-[#7C5CFF] hover:bg-[#6A48F5] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <User size={14} />
                        <span>Use as Hero Model</span>
                      </button>

                      {store.currentEntity && (
                        <button
                          type="button"
                          onClick={() => {
                            store.updateEntity(
                              store.currentEntity!.id,
                              'assign 3D model',
                              (ent) => ({ ...ent, customAssetId: selectedAsset.id })
                            );
                            flashAssigned(`Assigned to ${store.currentEntity!.name}`);
                          }}
                          className="py-2 px-3.5 rounded-xl bg-white dark:bg-[#1F2430] border border-slate-200 dark:border-white/[0.08] hover:border-[#7C5CFF]/50 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Sparkles size={14} className="text-[#F59E0B]" />
                          <span className="truncate max-w-[180px]">
                            Assign to &ldquo;{store.currentEntity.name}&rdquo;
                          </span>
                        </button>
                      )}

                      {store.currentLevel && (
                        <button
                          type="button"
                          onClick={() => {
                            const kind =
                              selectedAsset.category === 'character'
                                ? 'npc'
                                : selectedAsset.category === 'scenery'
                                ? 'scenery'
                                : 'prop';
                            store.addEntity(
                              kind,
                              selectedAsset.name,
                              {
                                x: 0.45 + Math.random() * 0.15,
                                y: 0.45 + Math.random() * 0.15,
                              },
                              selectedAsset.id
                            );
                            flashAssigned(`Dropped ${selectedAsset.name} onto active level`);
                          }}
                          className="py-2 px-3.5 rounded-xl bg-[#20B46A]/15 text-[#16A34A] dark:text-[#34D399] hover:bg-[#20B46A]/25 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <Box size={14} />
                          <span>Drop onto Active Level</span>
                        </button>
                      )}
                    </div>

                    {assignedToast && (
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#20B46A]">
                        <Check size={14} />
                        <span>{assignedToast}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
              )}
            </>
          ) : (
            <div className="flex-1 h-full min-h-[320px] flex flex-col items-center justify-center text-center px-6 py-12 space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#7C5CFF]/15 text-[#7C5CFF] flex items-center justify-center">
                <Box size={22} />
              </div>
              <div className="text-sm font-bold">Select or drop a 3D model</div>
              <p className="text-xs text-slate-500 dark:text-[#949BB0] max-w-sm">
                Import `.glb` / `.gltf` models to preview geometry, adjust scale and ground height, import Mixamo clips, transfer rig presets, or open Rig &amp; Face Studio.
              </p>
            </div>
          )}
        </div>
      </div>

      {mixamoModalOpen && selectedAsset && (
        <MixamoImportModal
          actorLabel={selectedAsset.name}
          targetCategory="hero"
          targetArchetype="humanoid"
          targetRig={effectiveRig}
          targetBoneNames={boneNames}
          targetHipsHeightRef={0.82}
          selectedAsset={selectedAsset}
          cachedInfo={cachedInfo}
          initialMode="bulk"
          initialSlot={null}
          onImportPreset={(preset, summary) => {
            store.importMotionPresetsBulk([preset], undefined, {
              scope: 'customAsset',
              customAssetMeta: selectedAsset,
            });
            flashAssigned(summary || `Imported "${preset.name}"`);
            setMixamoModalOpen(false);
          }}
          onImportBulkLibrary={(presets, sequences, summary, assignScope) => {
            store.importMotionPresetsBulk(
              presets,
              sequences,
              assignScope && assignScope !== 'none'
                ? { scope: assignScope, customAssetMeta: selectedAsset }
                : undefined
            );
            flashAssigned(summary ?? `Imported ${presets.length} clips into library`);
            setMixamoModalOpen(false);
          }}
          onClose={() => setMixamoModalOpen(false)}
        />
      )}

      {rigTransferMode && selectedAsset && effectiveRig && (
        <CharacterRigTransferModal
          initialMode={rigTransferMode}
          targetAsset={selectedAsset}
          targetEffectiveRig={effectiveRig}
          targetBoneNames={boneNames}
          targetClipNames={selectedAsset.animationClips ?? []}
          allCharacters={store.customAssets}
          actorVoiceDefaultsMap={store.currentProject?.actorVoiceDefaults}
          onApplyPreset={(preset: CharacterRigSetupPreset, sections: CharacterRigSetupSections) => {
            const result = applyCharacterRigSetupPresetToAsset(
              selectedAsset,
              effectiveRig,
              preset,
              sections,
              boneNames,
              selectedAsset.animationClips ?? []
            );
            void store.updateCustomAssetMeta(result.nextAsset);
            if (result.voiceBundle) {
              const actorKey = `customAsset:${selectedAsset.id}`;
              store.updateProject('apply character voice defaults', (p) => ({
                ...p,
                actorVoiceDefaults: {
                  ...(p.actorVoiceDefaults ?? {}),
                  [actorKey]: result.voiceBundle!,
                },
              }));
            }
            flashAssigned(result.summary);
          }}
          onFlashToast={flashAssigned}
          onClose={() => setRigTransferMode(null)}
        />
      )}
    </div>
  );
};
