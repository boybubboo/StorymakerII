import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Music, Pause, Play, Plus, RotateCw, Volume2 } from 'lucide-react';
import {
  createMakerRenderer,
  detectSoftwareGl,
  disposeObject3D,
  initMakerRenderer,
  setupSceneEnvironment,
} from '../../three/islandScene';
import {
  getCachedAssetSync,
  instantiateCustomModel,
  loadCustomAssetToCache,
} from '../../three/rendering/gltfAssetManager';
import {
  getRendererMaxTextureArrayLayers,
  isWebGPUFallbackAdapter,
  sanitizeObjectMorphTargets,
} from '../../three/rendering/webglUtils';
import {
  instantiateStudioActor,
  type StudioActorRuntime,
} from '../../three/animation/universalMotionAdapter';
import { buildEntityMesh } from '../../three/proceduralModels';
import { FxEmitterRuntime } from '../../three/rendering/fxEmitterRuntime';
import { AudioEngine } from '../../utils/audio/audio';
import type {
  CustomAssetMeta,
  CustomClipSlot,
  GameLevel,
  GameProject,
  MotionActorTarget,
  StoryWalkGaitSettings,
} from '../../types/maker';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_GREEN,
  EMBOSSED_TAB_YELLOW,
} from '../world/DrawnWorldIcons';
import {
  makeStoryPreviewLevelEntity,
  type StoryAssetPreviewTarget,
} from './storyHelpers';
import { isLocomotionSlot } from './storyWalkGait';

interface StoryAssetSquareViewerProps {
  asset: StoryAssetPreviewTarget | null;
  project: GameProject | null;
  currentLevel: GameLevel | null;
  customAssets: CustomAssetMeta[];
  onAddAssetToScene: (asset: StoryAssetPreviewTarget) => void;
  forcedSlot?: CustomClipSlot;
  forcedSpeed?: number;
  forcedMirror?: boolean;
  forcedWalkGait?: StoryWalkGaitSettings | null;
  hideInlineControls?: boolean;
  hideHeader?: boolean;
}

const PREVIEW_SLOTS: { slot: CustomClipSlot; label: string }[] = [
  { slot: 'idle', label: 'Idle' },
  { slot: 'walk', label: 'Walk' },
  { slot: 'run', label: 'Run' },
  { slot: 'jump', label: 'Jump' },
  { slot: 'wave', label: 'Wave' },
  { slot: 'talk', label: 'Talk' },
  { slot: 'attack', label: 'Action' },
  { slot: 'dance', label: 'Dance' },
];

export const StoryAssetSquareViewer: React.FC<StoryAssetSquareViewerProps> = ({
  asset,
  project,
  currentLevel,
  customAssets,
  onAddAssetToScene,
  forcedSlot,
  forcedSpeed,
  forcedMirror = false,
  forcedWalkGait = null,
  hideInlineControls = false,
  hideHeader = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(true);
  const [spin, setSpin] = useState(false);
  const [slot, setSlot] = useState<CustomClipSlot>(forcedSlot ?? 'idle');
  const [speed, setSpeed] = useState(forcedSpeed ?? 1);
  const [scrub, setScrub] = useState(0);
  const [audioVolume, setAudioVolume] = useState(0.85);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);

  const effectiveSlot = forcedSlot ?? slot;
  const effectiveSpeed = forcedSpeed ?? speed;

  const stageStateRef = useRef<{
    playing: boolean;
    spin: boolean;
    slot: CustomClipSlot;
    speed: number;
    mirror: boolean;
    walkGait: StoryWalkGaitSettings | null;
    scrub: number;
    manualScrub: boolean;
    runtime: StudioActorRuntime | null;
    objectRoot: THREE.Object3D | null;
    fxRuntimes: FxEmitterRuntime[];
  }>({
    playing: true,
    spin: false,
    slot: effectiveSlot,
    speed: effectiveSpeed,
    mirror: forcedMirror,
    walkGait: forcedWalkGait,
    scrub: 0,
    manualScrub: false,
    runtime: null,
    objectRoot: null,
    fxRuntimes: [],
  });

  stageStateRef.current.playing = playing;
  stageStateRef.current.spin = spin;
  stageStateRef.current.slot = effectiveSlot;
  stageStateRef.current.speed = effectiveSpeed;
  stageStateRef.current.mirror = forcedMirror;
  stageStateRef.current.walkGait = forcedWalkGait;

  // Stop any previewed audio clip on asset change / unmount
  useEffect(() => {
    setAudioPlaying(false);
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch {
        // ignore
      }
      audioSourceRef.current = null;
    }
    return () => {
      if (audioSourceRef.current) {
        try {
          audioSourceRef.current.stop();
        } catch {
          // ignore
        }
        audioSourceRef.current = null;
      }
    };
  }, [asset?.id]);

  // Persistent WebGPU -> WebGL2 fallback 3D square preview viewport
  useEffect(() => {
    if (asset?.kind === 'audio' || asset?.kind === 'backdrop') return;
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: WebGPURenderer = createMakerRenderer(isSoftwareGl);
    renderer.setSize(container.clientWidth || 260, container.clientHeight || 260);
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0A1F13');
    let envTex: THREE.Texture | null = null;

    const camera = new THREE.PerspectiveCamera(
      38,
      (container.clientWidth || 260) / Math.max(1, container.clientHeight || 260),
      0.08,
      60
    );
    camera.position.set(1.85, 1.45, 2.75);

    const hemi = new THREE.HemisphereLight('#DFF5E6', '#102418', 1.0);
    const key = new THREE.DirectionalLight('#FFF5E0', 1.85);
    key.position.set(3.2, 5.2, 3.8);
    const rim = new THREE.DirectionalLight('#F3C454', 0.75);
    rim.position.set(-3.5, 3.0, -3.2);
    scene.add(hemi, key, rim);

    const floor = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.55, 0.06, 36),
      new THREE.MeshStandardMaterial({ color: '#0E2819', roughness: 0.88, metalness: 0.06 })
    );
    floor.position.y = -0.03;
    scene.add(floor);

    const grid = new THREE.GridHelper(3.0, 10, '#E7D26A', '#2A4D38');
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.22;
    grid.position.y = 0.004;
    scene.add(grid);

    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    let controls: OrbitControls | null = null;
    const bindControls = (domEl: HTMLElement) => {
      controls?.dispose();
      controls = new OrbitControls(camera, domEl);
      controls.target.set(0, 0.85, 0);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.08;
      controls.minDistance = 0.9;
      controls.maxDistance = 12;
      controls.update();
    };
    bindControls(renderer.domElement);

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, Math.round(entry.contentRect.width));
        const h = Math.max(100, Math.round(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    ro.observe(container);

    let active = true;
    let rendererReady = false;
    let frameId = 0;
    let lastTime = performance.now();
    let lastSlotApplied: CustomClipSlot = stageStateRef.current.slot;
    let lastScrubEmit = 0;
    let phase = 0;

    const afterDraw = (cb: () => void) => {
      frameId = window.setTimeout(cb, 28);
    };

    const disposePreviewFx = () => {
      for (const fx of stageStateRef.current.fxRuntimes) {
        modelGroup.remove(fx.group);
        fx.dispose();
      }
      stageStateRef.current.fxRuntimes = [];
    };

    const loadCurrentAsset = async () => {
      disposePreviewFx();
      disposeObject3D(modelGroup);
      modelGroup.clear();
      stageStateRef.current.runtime = null;
      stageStateRef.current.objectRoot = null;

      const targetAsset = asset ?? {
        kind: 'character' as const,
        id: 'default_char',
        name: 'Standard Humanoid',
        subtitle: 'Default studio actor',
        actorTarget: {
          kind: 'standardHumanoid',
          category: 'hero',
          label: 'Standard Humanoid',
        } as MotionActorTarget,
      };

      if (targetAsset.kind === 'character') {
        if (targetAsset.actorTarget.kind === 'customAsset') {
          const assetId = targetAsset.actorTarget.assetId;
          const meta = customAssets.find((a) => a.id === assetId);
          if (meta && !getCachedAssetSync(meta.id)) {
            await loadCustomAssetToCache(meta.id, meta.category).catch(() => null);
          }
        }
        if (!active) return;
        const runtime = instantiateStudioActor(
          {
            id: targetAsset.id,
            label: targetAsset.name,
            subtitle: targetAsset.subtitle,
            category: targetAsset.actorTarget.category,
            archetype: 'humanoid',
            target: targetAsset.actorTarget,
          },
          project,
          currentLevel,
          customAssets
        );
        if (runtime) {
          runtime.instance.setAction(stageStateRef.current.slot, 0);
          modelGroup.add(runtime.instance.group);
          stageStateRef.current.runtime = runtime;
          lastSlotApplied = stageStateRef.current.slot;
          const centerY = THREE.MathUtils.clamp(runtime.boundsCenter.y, 0.45, 1.45);
          const dist = Math.max(2.1, runtime.radius * 2.7);
          controls?.target.set(0, centerY, 0);
          camera.position.set(dist * 0.52, centerY + dist * 0.25, dist * 0.88);
          controls?.update();
        }
      } else if (targetAsset.kind === 'object') {
        let obj: THREE.Object3D | null = null;
        if (targetAsset.customAssetId) {
          const meta = customAssets.find((a) => a.id === targetAsset.customAssetId);
          if (meta && !getCachedAssetSync(meta.id)) {
            await loadCustomAssetToCache(meta.id, meta.category).catch(() => null);
          }
          if (!active) return;
          const inst = instantiateCustomModel(targetAsset.customAssetId, meta);
          if (inst) obj = inst.group;
        }
        if (!obj) {
          obj = buildEntityMesh(
            makeStoryPreviewLevelEntity(
              `preview_${targetAsset.id}`,
              targetAsset.name,
              targetAsset.entityKind ?? 'treasure',
              targetAsset.styleTint
            )
          );
        }
        if (obj) {
          modelGroup.add(obj);
          stageStateRef.current.objectRoot = obj;
          const box = new THREE.Box3().setFromObject(obj);
          const center = new THREE.Vector3(0, 0.5, 0);
          const size = new THREE.Vector3(1, 1, 1);
          if (!box.isEmpty()) {
            box.getCenter(center);
            box.getSize(size);
          }
          const maxDim = Math.max(size.x, size.y, size.z, 1);
          controls?.target.copy(center);
          camera.position.set(center.x + maxDim * 1.45, center.y + maxDim * 0.75, center.z + maxDim * 1.75);
          controls?.update();
        }
      } else if (targetAsset.kind === 'fx') {
        const fxGroup = new THREE.Group();
        const runtimes: FxEmitterRuntime[] = [];
        for (const layer of targetAsset.fxItem.layers) {
          if (!layer.enabled) continue;
          const previewCfg = {
            ...layer.config,
            enabled: true,
            // Normalize very high elevations so sky/leaf presets stay framed nicely in the square preview
            elevationY: Math.min(2.2, Math.max(0.05, layer.config.elevationY ?? 0.3)),
            areaRadius: Math.min(3.2, layer.config.areaRadius ?? 2.4),
            areaHeight: Math.min(3.2, layer.config.areaHeight ?? 2.6),
            roamRadius: Math.min(2.8, layer.config.roamRadius ?? 2.4),
          };
          const rt = new FxEmitterRuntime(previewCfg, `preview_${targetAsset.id}_${layer.id}`, false);
          if (layer.offset) {
            rt.group.position.set(layer.offset[0], layer.offset[1], layer.offset[2]);
          }
          fxGroup.add(rt.group);
          runtimes.push(rt);
        }
        modelGroup.add(fxGroup);
        stageStateRef.current.fxRuntimes = runtimes;
        // Pre-warm particles a bit so the preview looks alive immediately
        for (let w = 0; w < 18; w++) {
          for (const rt of runtimes) rt.update(0.04, camera);
        }
        const isWide =
          targetAsset.fxItem.category === 'wildlife' ||
          targetAsset.fxItem.category === 'skyWhimsy' ||
          targetAsset.fxItem.category === 'forestWater';
        const dist = isWide ? 4.4 : 2.5;
        const targetY = isWide ? 1.15 : 0.75;
        controls?.target.set(0, targetY, 0);
        camera.position.set(dist * 0.55, targetY + dist * 0.35, dist * 0.9);
        controls?.update();
      }
      if (rendererReady) {
        sanitizeObjectMorphTargets(scene, {
          maxLayers: getRendererMaxTextureArrayLayers(renderer),
          cloneSharedGeometries: true,
        });
      }
    };

    void loadCurrentAsset();

    const tick = () => {
      if (!active) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      try {
        const cur = stageStateRef.current;
        if (cur.runtime) {
          cur.runtime.instance.group.scale.x = cur.mirror ? -1 : 1;
          cur.runtime.instance.setWalkGaitOverride?.(
            isLocomotionSlot(cur.slot) ? cur.walkGait : null
          );
          if (cur.slot !== lastSlotApplied) {
            lastSlotApplied = cur.slot;
            cur.runtime.instance.setAction(cur.slot, 0.14);
          }
          if (cur.playing) {
            cur.runtime.instance.setTestOverride(null);
            cur.runtime.instance.update(dt, cur.speed);
            if (now - lastScrubEmit > 60 && cur.runtime.instance.proceduralRig) {
              lastScrubEmit = now;
              setScrub(cur.runtime.instance.proceduralRig.getPreviewTimeNorm());
            }
          } else {
            const preset = cur.runtime.instance.proceduralRig?.getDefaultPresetForSlot(cur.slot);
            if (preset) {
              cur.runtime.instance.setTestOverride({
                kind: 'presetPreview',
                preset,
                timeNorm: cur.scrub,
                playing: false,
              });
            }
            cur.runtime.instance.update(0, cur.speed);
          }
        } else if (cur.fxRuntimes.length > 0) {
          if (cur.playing) {
            const stepDt = Math.min(0.05, dt * Math.max(0.1, cur.speed));
            for (const rt of cur.fxRuntimes) {
              rt.update(stepDt, camera);
            }
          }
        } else if (cur.objectRoot && cur.playing) {
          phase += dt * cur.speed;
          cur.objectRoot.rotation.y = Math.sin(phase * 0.8) * 0.35;
        }

        if (controls) {
          controls.autoRotate = Boolean(cur.spin);
          controls.autoRotateSpeed = 2.4;
          controls.update();
        }
        renderer.render(scene, camera);
      } catch {
        // Keep preview alive across transient frame errors
      } finally {
        if (active) {
          if (isSoftwareGl) afterDraw(tick);
          else frameId = requestAnimationFrame(tick);
        }
      }
    };

    const switchToWebGLFallback = async (): Promise<boolean> => {
      if (!active) return false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      envTex?.dispose();
      envTex = null;
      scene.environment = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      renderer = createMakerRenderer(isSoftwareGl, true);
      renderer.setSize(container.clientWidth || 260, container.clientHeight || 260);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      bindControls(renderer.domElement);
      try {
        await initMakerRenderer(renderer);
        if (!active) return false;
        rendererReady = true;
        sanitizeObjectMorphTargets(scene, {
          maxLayers: getRendererMaxTextureArrayLayers(renderer),
          cloneSharedGeometries: true,
        });
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // ignore
        }
        return true;
      } catch {
        return false;
      }
    };

    void (async () => {
      let ok = false;
      try {
        await initMakerRenderer(renderer);
        if (!active) return;
        if (!isSoftwareGl && isWebGPUFallbackAdapter(renderer)) {
          ok = await switchToWebGLFallback();
        } else {
          ok = true;
        }
      } catch {
        ok = await switchToWebGLFallback();
      }
      if (!active || !ok) return;
      rendererReady = true;
      sanitizeObjectMorphTargets(scene, {
        maxLayers: getRendererMaxTextureArrayLayers(renderer),
        cloneSharedGeometries: true,
      });
      if (!envTex) {
        try {
          envTex = setupSceneEnvironment(scene, renderer);
        } catch {
          // ignore
        }
      }
      tick();
    })();

    return () => {
      active = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls?.dispose();
      disposePreviewFx();
      disposeObject3D(modelGroup);
      disposeObject3D(floor);
      disposeObject3D(grid);
      envTex?.dispose();
      scene.environment = null;
      try {
        renderer.dispose();
      } catch {
        // ignore
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [asset?.id, project?.id, currentLevel?.id, customAssets]);

  const handleToggleAudioPreview = async () => {
    if (asset?.kind !== 'audio') return;
    if (audioPlaying && audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch {
        // ignore
      }
      audioSourceRef.current = null;
      setAudioPlaying(false);
      return;
    }
    const res = await AudioEngine.getClipBuffer(asset.audioClip.id);
    if (!res.buffer) return;
    const ctx = AudioEngine.getContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    gain.gain.value = audioVolume;
    src.buffer = res.buffer;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.onended = () => {
      setAudioPlaying(false);
      audioSourceRef.current = null;
    };
    src.start(0);
    audioSourceRef.current = src;
    setAudioPlaying(true);
  };

  return (
    <div className="space-y-2">
      {!hideHeader && (
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
              Asset Preview
            </div>
            <div className="text-xs font-extrabold truncate text-slate-900 dark:text-[#F4EFE4]">
              {asset?.name ?? 'Standard Humanoid'}
            </div>
          </div>

          {asset && (
            <button
              type="button"
              onClick={() => onAddAssetToScene(asset)}
              className={`px-2.5 py-1 rounded-xl text-[10px] font-black inline-flex items-center gap-1 shrink-0 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
            >
              <Plus size={11} />
              <span>{asset.kind === 'backdrop' ? 'Apply Backdrop' : 'Add to Scene'}</span>
            </button>
          )}
        </div>
      )}

      {asset?.kind === 'backdrop' ? (
        <div
          className="w-full aspect-square rounded-2xl border-[3px] border-[#365B43] flex flex-col items-center justify-center p-4 gap-2 text-center"
          style={{
            background: `linear-gradient(180deg, ${asset.swatchTop}, ${asset.swatchBottom})`,
          }}
        >
          <div className="text-sm font-black text-[#F4EFE4]">{asset.name}</div>
          <div className="text-xs font-semibold text-[#DCE8DC]/85">{asset.subtitle}</div>
          <button
            type="button"
            onClick={() => onAddAssetToScene(asset)}
            className={`mt-2 px-4 py-1.5 rounded-xl text-xs font-black ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_GREEN}`}
          >
            Apply to Viewport
          </button>
        </div>
      ) : asset?.kind === 'audio' ? (
        <div className="w-full aspect-square rounded-2xl bg-[#0A1F13] border-[3px] border-[#365B43] flex flex-col items-center justify-center p-4 gap-3 text-center">
          <div className="w-16 h-16 rounded-2xl bg-[#15251B] border-2 border-[#F3C454] flex items-center justify-center text-[#F3C454]">
            <Music size={28} />
          </div>
          <div className="space-y-0.5 max-w-full">
            <div className="text-sm font-black text-[#F4EFE4] truncate">{asset.name}</div>
            <div className="text-xs font-semibold text-[#A4BFA9]">{asset.subtitle}</div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleAudioPreview()}
              className={`px-4 py-1.5 rounded-xl text-xs font-black inline-flex items-center gap-1.5 ${EMBOSSED_TAB_BASE} ${
                audioPlaying ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
              }`}
            >
              {audioPlaying ? <Pause size={13} /> : <Play size={13} />}
              <span>{audioPlaying ? 'Stop' : 'Preview Clip'}</span>
            </button>
          </div>
          <label className="w-full max-w-[200px] flex items-center gap-2 text-xs text-[#DCE8DC]">
            <Volume2 size={14} className="text-[#F3C454] shrink-0" />
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={audioVolume}
              onChange={(e) => setAudioVolume(Number(e.target.value))}
              className="w-full accent-[#F3C454]"
            />
          </label>
        </div>
      ) : (
        <>
          <div className="relative">
            <div
              ref={mountRef}
              className="w-full aspect-square rounded-2xl bg-[#0A1F13] border-[3px] border-[#365B43] overflow-hidden cursor-grab active:cursor-grabbing"
            />
            {hideInlineControls && (
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className={`absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
                  playing ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
                }`}
              >
                {playing ? <Pause size={11} /> : <Play size={11} />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
            )}
          </div>

          {!hideInlineControls && (
            <div className="p-2.5 rounded-xl bg-[#D1E2CE] dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2">
              <div className="flex items-center justify-between gap-1.5">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-black inline-flex items-center gap-1 ${EMBOSSED_TAB_BASE} ${
                    playing ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_GREEN
                  }`}
                >
                  {playing ? <Pause size={11} /> : <Play size={11} />}
                  <span>{playing ? 'Pause' : 'Play'}</span>
                </button>

                {(!asset || asset.kind === 'character') && (
                  <select
                    aria-label="Preview motion slot"
                    value={effectiveSlot}
                    onChange={(e) => setSlot(e.target.value as CustomClipSlot)}
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#E6F0E4] dark:bg-[#15251B] border border-[#365B43] text-[11px] font-bold focus:outline-none focus:border-[#F3C454]"
                  >
                    {PREVIEW_SLOTS.map((s) => (
                      <option key={s.slot} value={s.slot}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                )}

                <button
                  type="button"
                  onClick={() => setSpin((s) => !s)}
                  title="Toggle turntable spin"
                  className={`p-1.5 rounded-lg ${EMBOSSED_TAB_BASE} ${
                    spin ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARK
                  }`}
                >
                  <RotateCw size={12} />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[10px] font-bold">
                <label className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span>Speed</span>
                    <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
                      {effectiveSpeed.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={2.5}
                    step={0.05}
                    value={effectiveSpeed}
                    onChange={(e) => setSpeed(Number(e.target.value))}
                    className="w-full accent-[#F3C454]"
                  />
                </label>

                <label className="space-y-0.5">
                  <div className="flex items-center justify-between">
                    <span>Phase</span>
                    <span className="font-mono text-[#D99B26] dark:text-[#F3C454]">
                      {Math.round(scrub * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={scrub}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setPlaying(false);
                      setScrub(v);
                      stageStateRef.current.scrub = v;
                    }}
                    className="w-full accent-[#2BB673]"
                  />
                </label>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
