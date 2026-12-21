import * as THREE from 'three';
import { PMREMGenerator, type WebGPURenderer } from 'three/webgpu';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { StoryCinemaIblPresetId, StoryCinemaRenderSettings } from '../../types/maker';

export interface StoryCinemaIblPresetDef {
  id: StoryCinemaIblPresetId;
  label: string;
  swatchTop: string;
  swatchBottom: string;
}

export const STORY_CINEMA_IBL_PRESETS: StoryCinemaIblPresetDef[] = [
  { id: 'woodlandGlade', label: 'Woodland', swatchTop: '#4A7C4E', swatchBottom: '#E9C46A' },
  { id: 'pixarSoftbox', label: 'Pixar Studio', swatchTop: '#3B82F6', swatchBottom: '#FDE68A' },
  { id: 'goldenDusk', label: 'Golden Dusk', swatchTop: '#4C1D4B', swatchBottom: '#FB923C' },
  { id: 'moonlitGlade', label: 'Moonlit', swatchTop: '#172554', swatchBottom: '#93C5FD' },
  { id: 'studioNeutral', label: 'Neutral', swatchTop: '#64748B', swatchBottom: '#E2E8F0' },
];

interface SoftboxPanelSpec {
  pos: [number, number, number];
  size: [number, number];
  color: string;
  hdrGain: number;
  shape?: 'rect' | 'disc';
}

interface IblDomeRecipe {
  zenith: string;
  horizon: string;
  nadir: string;
  domeGain: number;
  panels: SoftboxPanelSpec[];
}

const IBL_DOME_RECIPES: Record<Exclude<StoryCinemaIblPresetId, 'studioNeutral'>, IblDomeRecipe> = {
  woodlandGlade: {
    zenith: '#2E5B3C',
    horizon: '#6F986B',
    nadir: '#3D4F28',
    domeGain: 0.95,
    panels: [
      // Sunlit canopy break (primary golden catchlight in eyes & fur tips)
      { pos: [6.5, 9.2, 5.2], size: [4.2, 4.2], color: '#FFF0C2', hdrGain: 3.8, shape: 'disc' },
      // Secondary dappled leaf opening
      { pos: [2.2, 10.5, 2.0], size: [3.2, 2.4], color: '#E8F7C5', hdrGain: 2.2, shape: 'disc' },
      // Cool sky bounce peeking through far clearing
      { pos: [-7.5, 5.5, 4.0], size: [6.5, 4.0], color: '#A8D8EA', hdrGain: 1.45, shape: 'rect' },
      // Warm forest rim strip behind subject
      { pos: [-5.5, 6.2, -7.2], size: [5.5, 3.2], color: '#FFD98E', hdrGain: 2.4, shape: 'rect' },
      // Mossy floor bounce card
      { pos: [0, -8.0, 2.5], size: [9.0, 9.0], color: '#6E8F43', hdrGain: 0.95, shape: 'disc' },
    ],
  },
  pixarSoftbox: {
    zenith: '#3A5884',
    horizon: '#7C95B4',
    nadir: '#524943',
    domeGain: 0.85,
    panels: [
      // Large warm three-quarter key softbox (classic Pixar eye catchlight)
      { pos: [7.2, 6.4, 6.8], size: [5.8, 4.4], color: '#FFF4DF', hdrGain: 3.4, shape: 'rect' },
      // Soft cool cerulean fill cyclorama opposite key
      { pos: [-8.4, 3.2, 4.8], size: [7.5, 5.2], color: '#9AC8FF', hdrGain: 1.6, shape: 'rect' },
      // Overhead hair / crown silk diffuser
      { pos: [0.0, 10.8, -1.5], size: [6.4, 3.6], color: '#F2F7FF', hdrGain: 2.1, shape: 'rect' },
      // Warm silhouette rim kicker
      { pos: [-5.4, 5.4, -7.6], size: [4.6, 3.8], color: '#FFE09E', hdrGain: 2.9, shape: 'rect' },
      // Subtle warm eye-fill reflector below chin
      { pos: [1.5, -6.5, 6.5], size: [5.0, 3.2], color: '#FFE8D2', hdrGain: 1.05, shape: 'rect' },
    ],
  },
  goldenDusk: {
    zenith: '#2A1D42',
    horizon: '#C66B4E',
    nadir: '#3D271E',
    domeGain: 0.9,
    panels: [
      // Low blazing amber sunset disk
      { pos: [8.8, 3.4, 4.5], size: [4.8, 4.8], color: '#FFB86B', hdrGain: 4.2, shape: 'disc' },
      // Warm peach horizon band
      { pos: [5.5, 2.2, 8.2], size: [8.0, 2.8], color: '#FF9E70', hdrGain: 2.0, shape: 'rect' },
      // Cool twilight violet sky fill
      { pos: [-8.0, 6.8, 3.5], size: [7.5, 5.5], color: '#6E7FC2', hdrGain: 1.35, shape: 'rect' },
      // Fiery sunset rim kicker
      { pos: [-4.8, 4.2, -8.2], size: [5.2, 3.4], color: '#FFA45B', hdrGain: 2.75, shape: 'rect' },
    ],
  },
  moonlitGlade: {
    zenith: '#0B1733',
    horizon: '#244068',
    nadir: '#132422',
    domeGain: 0.85,
    panels: [
      // Crisp silver-blue moon disk (bright specular eye catchlight)
      { pos: [5.5, 9.0, 5.5], size: [3.2, 3.2], color: '#D8ECFF', hdrGain: 3.6, shape: 'disc' },
      // Cool misty forest canopy fill
      { pos: [-7.5, 5.0, 4.5], size: [7.2, 4.6], color: '#5E92C4', hdrGain: 1.5, shape: 'rect' },
      // Subtle warm firefly / lantern bounce from low side
      { pos: [4.2, -3.5, 5.8], size: [4.2, 3.0], color: '#F6C978', hdrGain: 1.3, shape: 'disc' },
      // Cool rim highlight
      { pos: [-5.0, 5.8, -7.2], size: [5.4, 3.2], color: '#9BD0FF', hdrGain: 2.35, shape: 'rect' },
    ],
  },
};

function buildProceduralIblScene(preset: Exclude<StoryCinemaIblPresetId, 'studioNeutral'>): {
  envScene: THREE.Scene;
  disposables: { dispose: () => void }[];
} {
  const recipe = IBL_DOME_RECIPES[preset];
  const envScene = new THREE.Scene();
  const disposables: { dispose: () => void }[] = [];

  // Gradient sky-to-ground dome sphere
  const domeGeo = new THREE.SphereGeometry(14, 24, 16);
  const posAttr = domeGeo.attributes.position;
  const colors = new Float32Array(posAttr.count * 3);
  const cZenith = new THREE.Color(recipe.zenith);
  const cHorizon = new THREE.Color(recipe.horizon);
  const cNadir = new THREE.Color(recipe.nadir);
  const tmp = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const ny = THREE.MathUtils.clamp(posAttr.getY(i) / 14, -1, 1);
    if (ny >= 0) {
      tmp.copy(cHorizon).lerp(cZenith, Math.pow(ny, 0.72));
    } else {
      tmp.copy(cHorizon).lerp(cNadir, Math.pow(-ny, 0.65));
    }
    tmp.multiplyScalar(recipe.domeGain);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const domeMat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    toneMapped: false,
  });
  const domeMesh = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(domeMesh);
  disposables.push(domeGeo, domeMat);

  // HDR emissive studio softboxes & sky breaks for crisp eye catchlights and rim reflections
  const origin = new THREE.Vector3(0, 0, 0);
  for (const panel of recipe.panels) {
    const geo =
      panel.shape === 'disc'
        ? new THREE.CircleGeometry(panel.size[0] * 0.5, 24)
        : new THREE.PlaneGeometry(panel.size[0], panel.size[1]);
    const hdrCol = new THREE.Color(panel.color).multiplyScalar(panel.hdrGain);
    const mat = new THREE.MeshBasicMaterial({
      color: hdrCol,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(panel.pos[0], panel.pos[1], panel.pos[2]);
    mesh.lookAt(origin);
    envScene.add(mesh);
    disposables.push(geo, mat);
  }

  return { envScene, disposables };
}

/**
 * Phase 3 Procedural Cinema Studio IBL Rig.
 * Bakes and caches HDR PMREM environment textures per preset so characters receive authentic
 * studio softbox reflections, forest canopy ambient light, and living eye catchlights with zero external files.
 */
export class StoryCinemaEnvironmentRig {
  private cache = new Map<StoryCinemaIblPresetId, THREE.Texture>();
  private activePreset: StoryCinemaIblPresetId | null = null;
  private boundRenderer: WebGPURenderer | null = null;

  public applyToScene(
    scene: THREE.Scene,
    renderer: WebGPURenderer,
    cinema: StoryCinemaRenderSettings,
    fallbackEnvTex?: THREE.Texture | null
  ): void {
    // If renderer was recreated (e.g. WebGPU -> WebGL fallback), invalidate baked cache
    if (this.boundRenderer && this.boundRenderer !== renderer) {
      this.dispose();
    }
    this.boundRenderer = renderer;

    const preset: StoryCinemaIblPresetId = cinema.iblPreset || 'studioNeutral';
    if (this.activePreset !== preset || !scene.environment) {
      let tex = this.cache.get(preset);
      if (!tex) {
        if (preset === 'studioNeutral' && fallbackEnvTex) {
          tex = fallbackEnvTex;
        } else {
          try {
            const pmrem = new PMREMGenerator(renderer);
            if (preset === 'studioNeutral') {
              const room = new RoomEnvironment();
              tex = pmrem.fromScene(room, 0.04).texture;
              room.dispose();
            } else {
              const { envScene, disposables } = buildProceduralIblScene(preset);
              tex = pmrem.fromScene(envScene, 0.035).texture;
              for (const d of disposables) d.dispose();
            }
            pmrem.dispose();
            this.cache.set(preset, tex);
          } catch {
            tex = fallbackEnvTex ?? undefined;
          }
        }
      }
      if (tex) {
        scene.environment = tex;
        this.activePreset = preset;
      }
    }

    const intensity = THREE.MathUtils.clamp(cinema.iblIntensity ?? 1.0, 0, 2.5);
    const rotRad = THREE.MathUtils.degToRad(cinema.iblRotationDeg ?? 0);
    if (typeof scene.environmentIntensity === 'number') {
      scene.environmentIntensity = intensity;
    }
    if (scene.environmentRotation) {
      scene.environmentRotation.y = rotRad;
    }
  }

  public dispose(): void {
    for (const tex of this.cache.values()) {
      try {
        tex.dispose();
      } catch {
        // ignore
      }
    }
    this.cache.clear();
    this.activePreset = null;
    this.boundRenderer = null;
  }
}
