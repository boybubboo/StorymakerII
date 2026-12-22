import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  Globe,
  ImagePlus,
  Layers,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  FxBlendMode,
  FxEmitterConfig,
  FxEmitterPresetId,
  FxParticleSpriteShape,
} from '../../types/maker';

interface FxQuickLook {
  label: string;
  patch: Partial<FxEmitterConfig>;
}

const MAX_UPLOAD_TEX_DIM = 512;

export function getFxQuickLooks(preset: FxEmitterPresetId): FxQuickLook[] {
  if (preset === 'butterflies' || preset === 'moths') {
    return [
      {
        label: 'Compact Swarm',
        patch: {
          critterCount: 18,
          roamRadius: 2.0,
          spreadScale: 0.7,
          sizeScale: 0.85,
          moveSpeed: 1.5,
          butterflyPath: 'orbit',
        },
      },
      {
        label: 'Wide Meadow',
        patch: {
          critterCount: 14,
          roamRadius: 7.5,
          spreadScale: 1.6,
          sizeScale: 1.15,
          moveSpeed: 1.1,
          butterflyPath: 'figure8',
        },
      },
      {
        label: 'Slow Monarchs',
        patch: {
          critterCount: 8,
          sizeScale: 1.85,
          scaleVariation: 0.35,
          flutterSpeed: 4.5,
          wingFlapAmplitude: 76,
          moveSpeed: 0.8,
          butterflyPath: 'drift',
          landingEnabled: true,
        },
      },
      {
        label: 'Pixie Flutter',
        patch: {
          critterCount: 24,
          sizeScale: 0.55,
          flutterSpeed: 16,
          erraticness: 1.0,
          glowEnabled: true,
          emissiveIntensity: 1.6,
          butterflyPath: 'wander',
        },
      },
    ];
  }

  if (preset === 'snow') {
    return [
      {
        label: 'Light Flurry',
        patch: {
          particleWeight: 0.16,
          fallSpeed: 0.75,
          turbulence: 1.4,
          startSize: 0.16,
          sizeScale: 0.85,
          density: 85,
          windDrift: 0.75,
          spriteShape: 'snowflake',
          blendMode: 'normal',
        },
      },
      {
        label: 'Fat Wet Snow',
        patch: {
          particleWeight: 1.25,
          fallSpeed: 1.85,
          turbulence: 0.35,
          startSize: 0.32,
          sizeScale: 1.35,
          density: 120,
          windDrift: 0.2,
          spriteShape: 'softDot',
          blendMode: 'normal',
        },
      },
      {
        label: 'Blizzard',
        patch: {
          particleWeight: 0.85,
          fallSpeed: 2.8,
          turbulence: 2.0,
          density: 200,
          maxParticles: 240,
          windDrift: 3.4,
          sizeScale: 1.05,
          spriteShape: 'softDot',
        },
      },
      {
        label: 'Cartoon Puffs',
        patch: {
          particleWeight: 0.48,
          fallSpeed: 1.05,
          startSize: 0.34,
          sizeScale: 1.3,
          spinSpeed: 0.45,
          density: 80,
          opacity: 1.15,
          spriteShape: 'cartoonPuff',
          blendMode: 'normal',
        },
      },
    ];
  }

  if (preset === 'rain') {
    return [
      {
        label: 'Soft Drizzle',
        patch: {
          density: 70,
          fallSpeed: 6.0,
          windDrift: 0.3,
          startSize: 0.18,
          opacity: 0.65,
          rainGroundSplash: true,
          spriteShape: 'default',
        },
      },
      {
        label: 'Downpour',
        patch: {
          density: 190,
          maxParticles: 240,
          fallSpeed: 13.0,
          windDrift: 1.6,
          startSize: 0.32,
          stretchAmount: 0.9,
          opacity: 0.95,
          rainGroundSplash: true,
          spriteShape: 'default',
        },
      },
      {
        label: 'Cartoon Drops',
        patch: {
          density: 95,
          fallSpeed: 5.5,
          startSize: 0.32,
          sizeScale: 1.25,
          opacity: 1.1,
          spriteShape: 'cartoonPuff',
          blendMode: 'normal',
          rainGroundSplash: false,
        },
      },
    ];
  }

  if (preset === 'birds') {
    return [
      {
        label: 'Solo Soarer',
        patch: {
          critterCount: 1,
          sizeScale: 1.45,
          flightPattern: 'circle',
          flutterSpeed: 3.8,
          moveSpeed: 3.2,
          roamRadius: 8.5,
        },
      },
      {
        label: 'V-Formation',
        patch: {
          critterCount: 9,
          flightPattern: 'vFormation',
          flightMode: 'directional',
          moveSpeed: 4.4,
          spreadScale: 1.2,
        },
      },
      {
        label: 'Lively Flock',
        patch: {
          critterCount: 14,
          flightPattern: 'flock',
          flightMode: 'random',
          landingEnabled: true,
          landingFrequency: 0.5,
          erraticness: 0.5,
        },
      },
    ];
  }

  if (preset === 'fireflies') {
    return [
      {
        label: 'Soft Glade',
        patch: {
          critterCount: 18,
          roamRadius: 4.5,
          moveSpeed: 0.7,
          sizeScale: 1.0,
          glowEnabled: true,
          emissiveIntensity: 1.8,
        },
      },
      {
        label: 'Bright Lanterns',
        patch: {
          critterCount: 12,
          sizeScale: 1.9,
          moveSpeed: 0.55,
          glowEnabled: true,
          emissiveIntensity: 2.8,
        },
      },
      {
        label: 'Dense Swarm',
        patch: {
          critterCount: 40,
          roamRadius: 2.8,
          spreadScale: 0.85,
          sizeScale: 0.85,
          moveSpeed: 1.25,
          erraticness: 0.9,
        },
      },
    ];
  }

  if (preset === 'fallingLeaves' || preset === 'cherryBlossoms' || preset === 'dandelionFluff') {
    return [
      {
        label: 'Gentle Drift',
        patch: {
          spawnRate: 6,
          fallSpeed: preset === 'dandelionFluff' ? 0.08 : 0.45,
          particleWeight: 0.25,
          windDrift: 0.4,
          swayAmplitude: 1.05,
          sizeScale: 1.0,
        },
      },
      {
        label: 'Gusty Shower',
        patch: {
          spawnRate: 18,
          maxParticles: 110,
          fallSpeed: 1.0,
          particleWeight: 0.8,
          windDrift: 2.2,
          tumbleSpeed: 2.8,
          spreadScale: 1.4,
        },
      },
      {
        label: 'Big Storybook',
        patch: {
          spawnRate: 8,
          sizeScale: 1.85,
          scaleVariation: 0.45,
          swayAmplitude: 0.8,
        },
      },
    ];
  }

  if (preset === 'fire' || preset === 'dragonFireBreath' || preset === 'sparks') {
    return [
      {
        label: 'Cozy Glow',
        patch: {
          spawnRate: 18,
          sizeScale: 0.85,
          emissiveIntensity: 1.5,
          timeScale: 0.85,
          blendMode: 'auto',
          spriteShape: 'default',
        },
      },
      {
        label: 'Roaring Blaze',
        patch: {
          spawnRate: 52,
          maxParticles: 140,
          sizeScale: 1.45,
          speed: 2.2,
          turbulence: 1.2,
          emissiveIntensity: 2.8,
          spriteShape: 'default',
        },
      },
      {
        label: 'Toon Sparks',
        patch: {
          spriteShape: 'cartoonPuff',
          blendMode: 'normal',
          opacity: 1.1,
          sizeScale: 1.15,
          emissiveIntensity: 0.8,
        },
      },
    ];
  }

  if (preset === 'smoke' || preset === 'coffeeSteam' || preset === 'fog' || preset === 'clouds') {
    return [
      {
        label: 'Soft Wisp',
        patch: {
          opacity: 0.65,
          sizeScale: 0.85,
          turbulence: 0.45,
          spriteShape: 'default',
          blendMode: 'normal',
        },
      },
      {
        label: 'Thick Plume',
        patch: {
          opacity: 1.25,
          sizeScale: 1.45,
          density: Math.max(24, Math.round(preset === 'fog' ? 28 : 48)),
          spriteShape: 'default',
          blendMode: 'normal',
        },
      },
      {
        label: 'Cartoon Clouds',
        patch: {
          opacity: 1.15,
          sizeScale: 1.25,
          spriteShape: 'cartoonPuff',
          blendMode: 'normal',
        },
      },
    ];
  }

  return [
    {
      label: 'Subtle',
      patch: { sizeScale: 0.75, opacity: 0.7, timeScale: 0.8 },
    },
    {
      label: 'Heroic',
      patch: { sizeScale: 1.4, opacity: 1.1, emissiveIntensity: 2.2 },
    },
    {
      label: 'Cartoon',
      patch: { spriteShape: 'cartoonPuff', blendMode: 'normal', opacity: 1.15 },
    },
  ];
}

const SPRITE_SHAPE_OPTIONS: { id: FxParticleSpriteShape; label: string }[] = [
  { id: 'default', label: 'Default' },
  { id: 'softDot', label: 'Soft Dot' },
  { id: 'cartoonPuff', label: 'Cartoon Puff' },
  { id: 'snowflake', label: 'Snowflake' },
  { id: 'star', label: 'Star' },
  { id: 'heart', label: 'Heart' },
  { id: 'ring', label: 'Ring' },
  { id: 'spark', label: 'Spark' },
  { id: 'petal', label: 'Petal' },
];

const BLEND_MODE_OPTIONS: { id: FxBlendMode; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'normal', label: 'Solid / Toon' },
  { id: 'additive', label: 'Glow' },
];

function textureLabelForPreset(preset: FxEmitterPresetId): string {
  if (preset === 'butterflies' || preset === 'moths') return 'Wing Artwork (PNG / JPG)';
  if (preset === 'birds' || preset === 'dragonflies') return 'Wing Artwork (PNG / JPG)';
  if (preset === 'snow') return 'Snowflake Image (PNG / JPG)';
  if (preset === 'rain') return 'Raindrop Image (PNG / JPG)';
  if (preset === 'fallingLeaves' || preset === 'cherryBlossoms') return 'Leaf / Petal Image';
  if (preset === 'dandelionFluff') return 'Seed / Fluff Image';
  return 'Particle Image (PNG / JPG)';
}

function textureHintForPreset(preset: FxEmitterPresetId): string {
  if (preset === 'butterflies' || preset === 'moths') {
    return 'Wraps right onto both wings! Transparent PNGs give crisp custom wing silhouettes.';
  }
  if (preset === 'snow') {
    return 'Upload a cartoon snowflake, star, or fluffy puff — or pick a built-in shape below.';
  }
  if (preset === 'rain') {
    return 'Swap default rain streaks for stylized cartoon drops or custom sprites.';
  }
  return 'Replace the default sprite with any PNG artwork (transparent backgrounds work best).';
}

async function processUploadedFxImage(file: File): Promise<{ dataUrl: string; name: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });
    const natW = img.naturalWidth || img.width || 128;
    const natH = img.naturalHeight || img.height || 128;
    const scale = Math.min(1, MAX_UPLOAD_TEX_DIM / Math.max(natW, natH));
    const w = Math.max(16, Math.round(natW * scale));
    const h = Math.max(16, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not process image canvas.');
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      name: file.name,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

interface CompactSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  decimals?: number;
  onChange: (v: number) => void;
}

const CompactSlider: React.FC<CompactSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  decimals = 2,
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px] font-semibold">
      <span className="text-slate-700 dark:text-[#DCE8DC]">{label}</span>
      <span className="font-mono tabular-nums text-slate-500 dark:text-[#9CB0A3]">
        {decimals === 0 ? Math.round(value) : value.toFixed(decimals)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="w-full accent-[#F3C454]"
    />
  </div>
);

export const FxQuickLooksBar: React.FC<{
  preset: FxEmitterPresetId;
  onApply: (patch: Partial<FxEmitterConfig>) => void;
}> = ({ preset, onApply }) => {
  const looks = getFxQuickLooks(preset);
  if (looks.length === 0) return null;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
        <Sparkles size={11} aria-hidden="true" />
        <span>Quick Looks</span>
      </div>
      <div className="grid grid-cols-2 gap-1">
        {looks.map((look) => (
          <button
            key={look.label}
            type="button"
            onClick={() => onApply(look.patch)}
            className="px-2 py-1.5 rounded-lg bg-[#E6F0E4] dark:bg-[#15281C] hover:bg-[#F3C454]/25 border border-[#365B43] hover:border-[#F3C454] text-[10px] font-extrabold text-slate-800 dark:text-[#DCE8DC] hover:text-slate-900 dark:hover:text-[#F3C454] transition-colors truncate"
          >
            {look.label}
          </button>
        ))}
      </div>
    </div>
  );
};

interface InteractiveFxTexturePreviewProps {
  dataUrl?: string;
  isCritter: boolean;
  opacity?: number;
  onDropFile: (file: File) => void;
}

export const InteractiveFxTexturePreview: React.FC<InteractiveFxTexturePreviewProps> = ({
  dataUrl,
  isCritter,
  opacity = 1,
  onDropFile,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [modelMode, setModelMode] = useState<'sphere' | 'mesh'>('sphere');
  const [isDragOver, setIsDragOver] = useState(false);
  const [autoSpin, setAutoSpin] = useState(true);

  const isPointerDownRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });
  const rotRef = useRef({ x: 0.18, y: 0.25 });
  const autoSpinTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = container.clientWidth || 280;
    const height = container.clientHeight || 140;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'low-power',
      });
      renderer.setSize(width, height, false);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
    } catch {
      return;
    }

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 20);
    camera.position.set(0, 0, 2.7);

    // Three-point Studio Lighting for rich specular highlights
    const keyLight = new THREE.DirectionalLight('#FFF7EB', 2.8);
    keyLight.position.set(2.4, 2.6, 2.4);

    const rimLight = new THREE.DirectionalLight('#60A5FA', 1.9);
    rimLight.position.set(-2.5, 1.4, -2.2);

    const hemiLight = new THREE.HemisphereLight('#CBD5E1', '#0F172A', 0.95);
    scene.add(keyLight, rimLight, hemiLight);

    const material = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.32,
      metalness: 0.08,
      transparent: true,
      opacity: Math.max(0.12, Math.min(1.0, opacity)),
      alphaTest: dataUrl ? 0.04 : 0,
      side: THREE.DoubleSide,
    });

    const buildTextureFromImg = (img: HTMLImageElement): THREE.CanvasTexture => {
      const nw = Math.max(1, img.naturalWidth || img.width || 128);
      const nh = Math.max(1, img.naturalHeight || img.height || 128);
      const c = document.createElement('canvas');
      c.width = nw;
      c.height = nh;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0, nw, nh);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    };

    let activeTex: THREE.CanvasTexture | null = null;

    if (dataUrl) {
      const img = new Image();
      img.onload = () => {
        if (!running) return;
        activeTex?.dispose();
        activeTex = buildTextureFromImg(img);
        material.map = activeTex;
        material.needsUpdate = true;
      };
      img.src = dataUrl;
      if (img.complete && (img.naturalWidth || img.width)) {
        activeTex = buildTextureFromImg(img);
        material.map = activeTex;
        material.needsUpdate = true;
      }
    } else {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 256;
      const tCtx = c.getContext('2d');
      if (tCtx) {
        const grad = tCtx.createRadialGradient(128, 128, 10, 128, 128, 120);
        grad.addColorStop(0, '#FDE047');
        grad.addColorStop(0.45, '#F97316');
        grad.addColorStop(0.8, '#EC4899');
        grad.addColorStop(1, '#8B5CF6');
        tCtx.fillStyle = grad;
        tCtx.fillRect(0, 0, 256, 256);
      }
      activeTex = new THREE.CanvasTexture(c);
      activeTex.colorSpace = THREE.SRGBColorSpace;
      activeTex.needsUpdate = true;
      material.map = activeTex;
      material.needsUpdate = true;
    }

    const meshGroup = new THREE.Group();
    scene.add(meshGroup);

    let meshGeo: THREE.BufferGeometry;
    if (modelMode === 'sphere') {
      meshGeo = new THREE.SphereGeometry(0.84, 36, 24);
    } else if (isCritter) {
      // Contoured double-wing aerodynamic shape
      meshGeo = new THREE.PlaneGeometry(1.65, 1.15, 12, 10);
      const pos = meshGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        pos.setZ(i, -Math.abs(x) * 0.16 + Math.sin(y * 2.4) * 0.035);
      }
      meshGeo.computeVertexNormals();
    } else {
      meshGeo = new THREE.PlaneGeometry(1.3, 1.3);
    }

    const mesh = new THREE.Mesh(meshGeo, material);
    meshGroup.add(mesh);

    let running = true;
    let animId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (autoSpin) {
        rotRef.current.y += dt * 0.55;
      }

      meshGroup.rotation.x = rotRef.current.x;
      meshGroup.rotation.y = rotRef.current.y;

      renderer?.render(scene, camera);
      animId = requestAnimationFrame(loop);
    };

    animId = requestAnimationFrame(loop);

    const handleResize = () => {
      if (!container || !renderer) return;
      const nw = container.clientWidth || 280;
      const nh = container.clientHeight || 140;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh, false);
    };

    window.addEventListener('resize', handleResize);

    return () => {
      running = false;
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
      meshGeo.dispose();
      material.dispose();
      activeTex?.dispose();
      renderer?.dispose();
    };
  }, [dataUrl, modelMode, isCritter, opacity, autoSpin]);

  const handlePointerDown = (e: React.PointerEvent) => {
    isPointerDownRef.current = true;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    if (autoSpinTimerRef.current) window.clearTimeout(autoSpinTimerRef.current);
    try {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
    } catch {}
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isPointerDownRef.current) return;
    const dx = e.clientX - lastPointerRef.current.x;
    const dy = e.clientY - lastPointerRef.current.y;
    lastPointerRef.current = { x: e.clientX, y: e.clientY };
    rotRef.current.y += dx * 0.018;
    rotRef.current.x = Math.max(-1.15, Math.min(1.15, rotRef.current.x + dy * 0.018));
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    isPointerDownRef.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {}
  };

  const resetAngle = () => {
    rotRef.current = { x: 0.18, y: 0.25 };
  };

  return (
    <div
      ref={containerRef}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file && file.type.startsWith('image/')) {
          onDropFile(file);
        }
      }}
      className={`relative w-full h-36 rounded-xl overflow-hidden border-2 transition-all ${
        isDragOver
          ? 'border-[#F3C454] bg-[#F3C454]/10 shadow-[0_0_14px_rgba(243,196,84,0.45)]'
          : 'border-[#365B43] bg-[#07130B]'
      }`}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="w-full h-full block cursor-grab active:cursor-grabbing select-none touch-none"
      />

      {/* Top Overlay Controls: Mode Switcher & Auto-Spin */}
      <div className="absolute top-1.5 left-1.5 right-1.5 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-1 pointer-events-auto bg-black/60 backdrop-blur-sm p-0.5 rounded-lg border border-white/10 shadow-sm">
          <button
            type="button"
            onClick={() => setModelMode('sphere')}
            title="Inspect on 3D Material Sphere"
            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-colors ${
              modelMode === 'sphere'
                ? 'bg-[#F3C454] text-slate-950 font-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Globe size={10} />
            <span>Sphere</span>
          </button>
          <button
            type="button"
            onClick={() => setModelMode('mesh')}
            title={isCritter ? 'Inspect on Wing Mesh' : 'Inspect on Particle Card'}
            className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider flex items-center gap-1 transition-colors ${
              modelMode === 'mesh'
                ? 'bg-[#F3C454] text-slate-950 font-black'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Layers size={10} />
            <span>{isCritter ? 'Wing' : 'Card'}</span>
          </button>
        </div>

        <div className="flex items-center gap-1 pointer-events-auto bg-black/60 backdrop-blur-sm p-0.5 rounded-lg border border-white/10 shadow-sm">
          <button
            type="button"
            onClick={() => setAutoSpin((v) => !v)}
            title={autoSpin ? 'Pause Rotation' : 'Auto Rotate'}
            className={`p-1 rounded text-[9px] font-bold transition-colors ${
              autoSpin ? 'text-[#F3C454]' : 'text-slate-400 hover:text-white'
            }`}
          >
            <RotateCw size={11} className={autoSpin ? 'animate-spin' : ''} style={{ animationDuration: '6s' }} />
          </button>
          <button
            type="button"
            onClick={resetAngle}
            title="Reset Angle"
            className="p-1 rounded text-[9px] font-bold text-slate-400 hover:text-white transition-colors"
          >
            <RotateCcw size={11} />
          </button>
        </div>
      </div>

      {/* Drag Over Visual Overlay */}
      {isDragOver && (
        <div className="absolute inset-0 bg-[#07130B]/90 border-2 border-dashed border-[#F3C454] rounded-xl flex flex-col items-center justify-center gap-1.5 pointer-events-none z-10">
          <UploadCloud size={24} className="text-[#F3C454] animate-bounce" />
          <span className="text-[11px] font-black uppercase tracking-wider text-[#F3C454]">
            Drop PNG or JPG to Wrap on Wings
          </span>
        </div>
      )}

      {/* Bottom Hint */}
      <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between text-[8px] font-bold tracking-tight text-slate-400 dark:text-[#9CB0A3] pointer-events-none">
        <span>Drag to rotate in 3D</span>
        <span>Studio Specular &amp; Sheen</span>
      </div>
    </div>
  );
};

export const FxTextureAndShapeCard: React.FC<{
  cfg: FxEmitterConfig;
  isCritter: boolean;
  onPatch: (patch: Partial<FxEmitterConfig>) => void;
}> = ({ cfg, isCritter, onPatch }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleUploadFile = async (file: File) => {
    setUploadError(null);
    setUploading(true);
    try {
      const processed = await processUploadedFxImage(file);
      onPatch({
        customTextureDataUrl: processed.dataUrl,
        customTextureName: processed.name,
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Failed to load image.');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void handleUploadFile(file);
  };

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <ImagePlus size={12} aria-hidden="true" />
          <span>{textureLabelForPreset(cfg.preset)}</span>
        </span>
        {cfg.customTextureDataUrl && (
          <button
            type="button"
            onClick={() =>
              onPatch({
                customTextureDataUrl: undefined,
                customTextureName: undefined,
              })
            }
            className="text-[10px] font-extrabold text-rose-600 dark:text-[#FCA5A5] hover:underline inline-flex items-center gap-0.5"
          >
            <X size={10} />
            <span>Use Default</span>
          </button>
        )}
      </div>

      {/* Interactive 3D Turntable Preview Sphere & Wing */}
      <InteractiveFxTexturePreview
        dataUrl={cfg.customTextureDataUrl}
        isCritter={isCritter}
        opacity={cfg.opacity}
        onDropFile={(file) => void handleUploadFile(file)}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
        className="hidden"
        onChange={handleFileChange}
      />

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="flex-1 h-8 px-2.5 rounded-lg bg-[#2BB673] hover:bg-[#249E62] disabled:opacity-60 text-white text-[11px] font-black uppercase tracking-wide inline-flex items-center justify-center gap-1.5 transition-colors"
        >
          <ImagePlus size={13} aria-hidden="true" />
          <span>
            {uploading
              ? 'Loading…'
              : cfg.customTextureDataUrl
              ? 'Replace Image'
              : 'Upload Image'}
          </span>
        </button>

        {cfg.customTextureDataUrl && (
          <div
            title={cfg.customTextureName || 'Custom texture'}
            className="w-8 h-8 rounded-lg border-2 border-[#365B43] bg-[repeating-conic-gradient(#1f2f25_0_25%,#121d16_0_50%)] bg-[length:8px_8px] overflow-hidden shrink-0 flex items-center justify-center"
          >
            <img
              src={cfg.customTextureDataUrl}
              alt={cfg.customTextureName || 'Custom particle texture'}
              className="w-full h-full object-contain"
            />
          </div>
        )}
      </div>

      {cfg.customTextureName && (
        <div className="text-[10px] font-bold text-emerald-900 dark:text-[#6EE7B7] truncate">
          Active: {cfg.customTextureName}
        </div>
      )}

      {uploadError && (
        <div className="text-[10px] font-bold text-rose-600 dark:text-rose-400">
          {uploadError}
        </div>
      )}

      <p className="text-[10px] text-slate-600 dark:text-[#9CB0A3] leading-snug">
        {textureHintForPreset(cfg.preset)}
      </p>

      {!isCritter && (
        <div className="space-y-1.5 pt-1 border-t border-[#365B43]/50">
          <div className="text-[10px] font-extrabold text-slate-700 dark:text-[#DCE8DC]">
            Built-in Particle Shape
          </div>
          <div className="grid grid-cols-3 gap-1">
            {SPRITE_SHAPE_OPTIONS.map((opt) => {
              const active = (cfg.spriteShape ?? 'default') === opt.id && !cfg.customTextureDataUrl;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onPatch({
                      spriteShape: opt.id,
                      customTextureDataUrl: undefined,
                      customTextureName: undefined,
                    })
                  }
                  className={`py-1 px-1.5 rounded-md text-[10px] font-bold border transition-colors truncate ${
                    active
                      ? 'bg-[#F3C454] text-[#171C18] border-[#171C18] font-black'
                      : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-700 dark:text-[#DCE8DC] hover:border-[#F3C454]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const FxUniversalControlsCard: React.FC<{
  cfg: FxEmitterConfig;
  isCritter: boolean;
  onPatch: (patch: Partial<FxEmitterConfig>) => void;
}> = ({ cfg, isCritter, onPatch }) => {
  const handleResetUniversal = () => {
    onPatch({
      sizeScale: 1,
      spreadScale: 1,
      opacity: 1,
      timeScale: 1,
      spinSpeed: 1,
      stretchAmount: undefined,
      blendMode: 'auto',
      scaleVariation: isCritter ? 0.35 : 0.35,
    });
  };

  return (
    <div className="p-2.5 rounded-xl bg-[#D1E2CE]/75 dark:bg-[#0F1C14] border-2 border-[#365B43] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-900 dark:text-[#F3C454]">
          <SlidersHorizontal size={12} aria-hidden="true" />
          <span>Universal Particle FX</span>
        </span>
        <button
          type="button"
          onClick={handleResetUniversal}
          title="Reset universal multipliers back to 1.0x"
          className="text-[10px] font-extrabold text-slate-600 dark:text-[#9CB0A3] hover:text-[#F3C454] inline-flex items-center gap-1"
        >
          <RotateCcw size={10} />
          <span>Reset</span>
        </button>
      </div>

      <CompactSlider
        label="Size (Small ↔ Large)"
        value={cfg.sizeScale ?? 1}
        min={0.25}
        max={3.5}
        step={0.05}
        unit="x"
        onChange={(v) => onPatch({ sizeScale: v })}
      />
      <CompactSlider
        label="Size Variety (Random Mix)"
        value={cfg.scaleVariation ?? 0.35}
        min={0}
        max={1.0}
        step={0.05}
        onChange={(v) => onPatch({ scaleVariation: v })}
      />
      <CompactSlider
        label="Spread (Compact ↔ Wide)"
        value={cfg.spreadScale ?? 1}
        min={0.25}
        max={3.0}
        step={0.05}
        unit="x"
        onChange={(v) => onPatch({ spreadScale: v })}
      />
      <CompactSlider
        label="Opacity / Boldness"
        value={cfg.opacity ?? 1}
        min={0.1}
        max={1.5}
        step={0.05}
        unit="x"
        onChange={(v) => onPatch({ opacity: v })}
      />
      <CompactSlider
        label="Speed (Slow-Mo ↔ Brisk)"
        value={cfg.timeScale ?? 1}
        min={0.15}
        max={2.6}
        step={0.05}
        unit="x"
        onChange={(v) => onPatch({ timeScale: v })}
      />

      {!isCritter && (
        <>
          <CompactSlider
            label="Spin / Roll Speed"
            value={cfg.spinSpeed ?? 1}
            min={0}
            max={3.5}
            step={0.05}
            unit="x"
            onChange={(v) => onPatch({ spinSpeed: v })}
          />
          <CompactSlider
            label="Motion Stretch"
            value={cfg.stretchAmount ?? 0}
            min={0}
            max={2.0}
            step={0.05}
            onChange={(v) => onPatch({ stretchAmount: v > 0.01 ? v : undefined })}
          />
          <div className="space-y-1 pt-0.5">
            <div className="text-[10px] font-extrabold text-slate-700 dark:text-[#DCE8DC]">
              Blend Style
            </div>
            <div className="grid grid-cols-3 gap-1">
              {BLEND_MODE_OPTIONS.map((opt) => {
                const active = (cfg.blendMode ?? 'auto') === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onPatch({ blendMode: opt.id })}
                    className={`py-1 px-1.5 rounded-md text-[10px] font-bold border transition-colors ${
                      active
                        ? 'bg-[#2BB673] text-[#07150D] border-[#07150D] font-black'
                        : 'bg-[#E6F0E4] dark:bg-[#15251B] border-[#365B43] text-slate-700 dark:text-[#DCE8DC] hover:border-[#F3C454]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
