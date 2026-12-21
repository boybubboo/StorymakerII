import * as THREE from 'three';
import type { StoryCinemaRenderSettings } from '../../types/maker';

/** Layer reserved exclusively for shadow-casting canopy gobos (invisible to main camera on Layer 0). */
export const STORY_CANOPY_GOBO_LAYER = 2;

const _upAxis = new THREE.Vector3(0, 1, 0);
const _sunAxis = new THREE.Vector3();
const _goboQuat = new THREE.Quaternion();

function hash01(seed: number): number {
  let x = (seed | 0) * 374761393;
  x = (x ^ (x >> 13)) * 1274126177;
  return ((x ^ (x >> 16)) >>> 0) / 4294967295;
}

/**
 * Generates an organic dappled woodland foliage canopy alpha map on an offscreen 2D canvas.
 * White = foliage blocks sun (casts shadow), Black = sunlit sky gap (light pool shines through).
 */
function createWoodlandCanopyAlphaTexture(): THREE.CanvasTexture | THREE.DataTexture {
  const size = 512;
  if (typeof document === 'undefined') {
    const data = new Uint8Array(size * size * 4);
    data.fill(255);
    const dt = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    dt.needsUpdate = true;
    return dt;
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const dt = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    dt.needsUpdate = true;
    return dt;
  }

  // Start mostly open sunlit sky (black) so clear pools of light reach the hero character
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Draw soft overlapping woodland boughs & leaf clusters around the canopy
  const cx = size * 0.5;
  const cy = size * 0.5;

  // 1. Soft overarching branches framing the glade
  ctx.lineCap = 'round';
  for (let b = 0; b < 14; b++) {
    const angle = (b / 14) * Math.PI * 2 + (hash01(b * 13 + 3) - 0.5) * 0.35;
    const outerR = size * 0.52;
    const innerR = size * (0.14 + hash01(b * 17 + 7) * 0.24);
    const x0 = cx + Math.cos(angle) * outerR;
    const y0 = cy + Math.sin(angle) * outerR;
    const x1 = cx + Math.cos(angle + 0.16) * innerR;
    const y1 = cy + Math.sin(angle + 0.16) * innerR;
    const ctrlX = (x0 + x1) * 0.5 + (hash01(b * 23 + 11) - 0.5) * 52;
    const ctrlY = (y0 + y1) * 0.5 + (hash01(b * 29 + 19) - 0.5) * 52;

    ctx.strokeStyle = 'rgba(210, 210, 210, 0.78)';
    ctx.lineWidth = 10 + hash01(b * 31 + 5) * 14;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(ctrlX, ctrlY, x1, y1);
    ctx.stroke();
  }

  // 2. Layered organic leaf clusters with soft radial alpha falloff so alphaTest dynamically
  // controls canopy density (open sunny glade <-> dense storybook forest)
  for (let i = 0; i < 210; i++) {
    const rNorm = Math.sqrt(hash01(i * 41 + 17));
    const ang = hash01(i * 53 + 29) * Math.PI * 2;
    // Leave a slightly brighter central hero spotlight pool so the subject's face catches sun
    const distFromCenter = rNorm * size * 0.49;
    if (distFromCenter < size * 0.085 && hash01(i * 67 + 3) > 0.22) {
      continue;
    }

    const px = cx + Math.cos(ang) * distFromCenter;
    const py = cy + Math.sin(ang) * distFromCenter;
    const rad = 14 + hash01(i * 71 + 13) * 34;

    const grad = ctx.createRadialGradient(px, py, rad * 0.12, px, py, rad);
    const peak = Math.round(165 + hash01(i * 79 + 7) * 90);
    grad.addColorStop(0, `rgba(${peak}, ${peak}, ${peak}, 0.92)`);
    grad.addColorStop(0.58, `rgba(${Math.round(peak * 0.72)}, ${Math.round(peak * 0.72)}, ${Math.round(peak * 0.72)}, 0.58)`);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(hash01(i * 83 + 5) * Math.PI);
    ctx.scale(1.0, 0.62 + hash01(i * 89 + 11) * 0.48);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Punch out a few crisp dappled sun-holes so shafts and bright grass pools pop
  ctx.globalCompositeOperation = 'destination-out';
  for (let h = 0; h < 26; h++) {
    const rNorm = 0.08 + hash01(h * 97 + 19) * 0.36;
    const ang = hash01(h * 101 + 23) * Math.PI * 2;
    const hx = cx + Math.cos(ang) * size * rNorm;
    const hy = cy + Math.sin(ang) * size * rNorm;
    const hr = 14 + hash01(h * 103 + 7) * 26;
    const hole = ctx.createRadialGradient(hx, hy, hr * 0.1, hx, hy, hr);
    hole.addColorStop(0, 'rgba(0,0,0,0.88)');
    hole.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = hole;
    ctx.beginPath();
    ctx.arc(hx, hy, hr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';

  // Soft outer rim fade to zero so the gobo disc never casts a hard circular border
  const rimGrad = ctx.createRadialGradient(cx, cy, size * 0.36, cx, cy, size * 0.5);
  rimGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  rimGrad.addColorStop(1, 'rgba(0, 0, 0, 1)');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Phase 3 Dappled Woodland Canopy Shadow Gobo.
 * Suspends a dual-layer organic leaf-shadow projector on Layer 2 along the active key sun vector.
 * Layer 2 is completely invisible to the main viewport camera (Layer 0) while enabled on the
 * directional key light's shadow camera so realistic swaying dappled forest shadows fall over
 * characters, fur, and the ground.
 */
export class StoryCanopyGoboRig {
  public readonly group: THREE.Group;
  private readonly alphaTex: THREE.Texture;
  private readonly geo: THREE.PlaneGeometry;
  private readonly matA: THREE.MeshBasicMaterial;
  private readonly matB: THREE.MeshBasicMaterial;
  private readonly meshA: THREE.Mesh;
  private readonly meshB: THREE.Mesh;
  private lastBoundLight: THREE.DirectionalLight | null = null;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'StoryCanopyGoboRig';
    this.group.visible = false;

    this.alphaTex = createWoodlandCanopyAlphaTexture();
    this.geo = new THREE.PlaneGeometry(16, 16);
    this.geo.rotateX(-Math.PI / 2);

    this.matA = new THREE.MeshBasicMaterial({
      color: '#000000',
      alphaMap: this.alphaTex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
    });
    this.matB = new THREE.MeshBasicMaterial({
      color: '#000000',
      alphaMap: this.alphaTex,
      alphaTest: 0.52,
      side: THREE.DoubleSide,
    });

    this.meshA = new THREE.Mesh(this.geo, this.matA);
    this.meshA.castShadow = true;
    this.meshA.receiveShadow = false;
    this.meshA.frustumCulled = false;
    this.meshA.layers.set(STORY_CANOPY_GOBO_LAYER);

    this.meshB = new THREE.Mesh(this.geo, this.matB);
    this.meshB.position.y = 1.4;
    this.meshB.rotation.y = 1.85;
    this.meshB.scale.setScalar(1.22);
    this.meshB.castShadow = true;
    this.meshB.receiveShadow = false;
    this.meshB.frustumCulled = false;
    this.meshB.layers.set(STORY_CANOPY_GOBO_LAYER);

    this.group.add(this.meshA, this.meshB);
  }

  public update(
    cinema: StoryCinemaRenderSettings,
    keyLight: THREE.DirectionalLight | null,
    focusCenter: THREE.Vector3,
    sunDir: THREE.Vector3,
    elapsedSec: number
  ): void {
    const enabled = Boolean(cinema.canopyGoboEnabled && keyLight && keyLight.castShadow);
    this.group.visible = enabled;

    // Keep shadow camera layer mask cleanly synchronized even when light changes or toggles off
    if (this.lastBoundLight && this.lastBoundLight !== keyLight) {
      this.lastBoundLight.shadow.camera.layers.disable(STORY_CANOPY_GOBO_LAYER);
      this.lastBoundLight = null;
    }

    if (!keyLight) return;

    if (!enabled) {
      keyLight.shadow.camera.layers.disable(STORY_CANOPY_GOBO_LAYER);
      this.lastBoundLight = null;
      return;
    }

    keyLight.shadow.camera.layers.enable(STORY_CANOPY_GOBO_LAYER);
    this.lastBoundLight = keyLight;

    // Position canopy gobo along the sun vector above the focal subject (inside shadow frustum)
    _sunAxis.copy(sunDir);
    if (_sunAxis.lengthSq() < 0.001) _sunAxis.set(0.45, 0.75, 0.45);
    if (_sunAxis.y < 0.28) _sunAxis.y = 0.28;
    _sunAxis.normalize();

    this.group.position
      .copy(focusCenter)
      .addScaledVector(_sunAxis, 9.5);
    _goboQuat.setFromUnitVectors(_upAxis, _sunAxis);
    this.group.quaternion.copy(_goboQuat);

    const scale = THREE.MathUtils.clamp(cinema.canopyGoboScale ?? 1.0, 0.5, 2.0);
    this.group.scale.setScalar(scale);

    // Higher density -> lower alphaTest threshold so fuller leaf silhouettes cast richer dappled shadows
    const density = THREE.MathUtils.clamp(cinema.canopyGoboDensity ?? 0.52, 0.2, 0.85);
    const threshA = THREE.MathUtils.clamp(0.84 - density * 0.62, 0.18, 0.78);
    const threshB = THREE.MathUtils.clamp(0.9 - density * 0.58, 0.24, 0.84);
    if (Math.abs(this.matA.alphaTest - threshA) > 0.005) {
      this.matA.alphaTest = threshA;
      this.matA.needsUpdate = true;
    }
    if (Math.abs(this.matB.alphaTest - threshB) > 0.005) {
      this.matB.alphaTest = threshB;
      this.matB.needsUpdate = true;
    }

    // Gentle organic woodland breeze sway (dual parallaxed layers)
    const sway = THREE.MathUtils.clamp(cinema.canopyGoboSway ?? 0.65, 0, 1.5);
    if (sway > 0.005) {
      const t = elapsedSec * 0.65;
      this.meshA.position.x = Math.sin(t) * 0.34 * sway;
      this.meshA.position.z = Math.cos(t * 0.82) * 0.28 * sway;
      this.meshA.rotation.y = Math.sin(t * 0.42) * 0.055 * sway;

      this.meshB.position.x = Math.cos(t * 0.91 + 1.1) * 0.44 * sway;
      this.meshB.position.z = Math.sin(t * 0.74 + 2.3) * 0.38 * sway;
      this.meshB.rotation.y = 1.85 + Math.cos(t * 0.38) * 0.07 * sway;
    } else {
      this.meshA.position.set(0, 0, 0);
      this.meshA.rotation.y = 0;
      this.meshB.position.set(0, 1.4, 0);
      this.meshB.rotation.y = 1.85;
    }
  }

  public dispose(): void {
    if (this.lastBoundLight) {
      this.lastBoundLight.shadow.camera.layers.disable(STORY_CANOPY_GOBO_LAYER);
      this.lastBoundLight = null;
    }
    this.geo.dispose();
    this.matA.dispose();
    this.matB.dispose();
    this.alphaTex.dispose();
  }
}
