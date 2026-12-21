import * as THREE from 'three';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export interface CursorMagnifyOptions {
  /**
   * Minimum zoom speed applied to OrbitControls so mouse wheel and trackpad
   * scroll/pinch feel responsive. Defaults to 1.35.
   */
  minZoomSpeed?: number;
  /**
   * Keep OrbitControls.screenSpacePanning enabled so zooming toward a
   * character's head or elevated detail shifts the orbit target smoothly along
   * the view plane rather than snapping to a ground plane. Defaults to true.
   */
  screenSpacePanning?: boolean;
  /**
   * Enable keyboard '+' / '=' and '-' shortcuts to magnify directly toward
   * the hovered cursor position while the pointer is over the canvas.
   * Defaults to true.
   */
  enableKeyboardShortcuts?: boolean;
  /**
   * Optional callback invoked whenever keyboard or programmatic cursor magnify
   * moves the camera (e.g. to cancel scripted camera fly animations).
   */
  onMagnifyStart?: () => void;
}

export interface CursorMagnifyController {
  /**
   * Zoom by a multiplicative distance factor (`< 1` zooms in, `> 1` zooms out).
   * When the cursor is over the canvas, dollies straight along the 3D cursor ray
   * so the point under the cursor stays pinned in screen space.
   */
  zoomByScale: (scale: number, opts?: { ndc?: { x: number; y: number } | null }) => boolean;
  /**
   * Set camera distance to an absolute target distance while dollying along the
   * cursor ray when the cursor is over the canvas.
   */
  zoomToDistance: (
    targetDistance: number,
    opts?: { ndc?: { x: number; y: number } | null }
  ) => boolean;
  /** Returns current cursor NDC if pointer is inside the canvas, otherwise null. */
  getHoveredNdc: () => { x: number; y: number } | null;
  /** Removes DOM listeners (also called automatically on `controls.dispose()`). */
  dispose: () => void;
}

// Reusable scratch vectors (zero per-event GC)
const _offset = new THREE.Vector3();
const _dollyDir = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _unproj = new THREE.Vector3();
const _beforePos = new THREE.Vector3();
const _afterPos = new THREE.Vector3();

function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(el.isContentEditable);
}

/**
 * Computes and applies a single cursor-targeted dolly step on an OrbitControls
 * camera, matching Three.js's built-in `zoomToCursor` ray math so mouse wheel,
 * trackpad scroll/pinch, keyboard `+`/`-`, and magnify buttons all behave
 * identically and keep the hovered point locked under the cursor.
 */
export function applyCursorMagnifyDistance(
  controls: OrbitControls,
  camera: THREE.Camera,
  nextDistance: number,
  cursorNdc: { x: number; y: number } | null
): boolean {
  if (!controls.enabled || !controls.enableZoom) return false;

  const persp = camera as THREE.PerspectiveCamera;
  const ortho = camera as THREE.OrthographicCamera;

  if (persp.isPerspectiveCamera) {
    _offset.copy(camera.position).sub(controls.target);
    const prevDist = _offset.length();
    if (prevDist < 1e-6) return false;

    const minDist = Number.isFinite(controls.minDistance) ? Math.max(0.05, controls.minDistance) : 0.05;
    const maxDist = Number.isFinite(controls.maxDistance) ? controls.maxDistance : Infinity;
    const clampedNext = THREE.MathUtils.clamp(nextDistance, minDist, maxDist);
    const radiusDelta = prevDist - clampedNext;
    if (Math.abs(radiusDelta) < 1e-6) return false;

    camera.updateMatrixWorld();

    if (cursorNdc) {
      _unproj.set(cursorNdc.x, cursorNdc.y, 1).unproject(camera);
      _dollyDir.copy(_unproj).sub(camera.position).normalize();
      camera.position.addScaledVector(_dollyDir, radiusDelta);
      camera.updateMatrixWorld();

      _forward.set(0, 0, -1).transformDirection(camera.matrixWorld).normalize();
      controls.target.copy(camera.position).addScaledVector(_forward, clampedNext);
    } else {
      _dollyDir.copy(_offset).normalize();
      camera.position.copy(controls.target).addScaledVector(_dollyDir, clampedNext);
      camera.updateMatrixWorld();
    }

    controls.update();
    return true;
  }

  if (ortho.isOrthographicCamera) {
    const prevZoom = ortho.zoom;
    const prevDist = Math.max(1e-4, camera.position.distanceTo(controls.target));
    const scale = Math.max(0.05, nextDistance / prevDist);
    const nextZoom = THREE.MathUtils.clamp(
      prevZoom / scale,
      controls.minZoom ?? 0.1,
      controls.maxZoom ?? Infinity
    );
    if (Math.abs(nextZoom - prevZoom) < 1e-6) return false;

    if (cursorNdc) {
      _beforePos.set(cursorNdc.x, cursorNdc.y, 0).unproject(camera);
      ortho.zoom = nextZoom;
      ortho.updateProjectionMatrix();
      _afterPos.set(cursorNdc.x, cursorNdc.y, 0).unproject(camera);
      camera.position.sub(_afterPos).add(_beforePos);
      controls.target.sub(_afterPos).add(_beforePos);
    } else {
      ortho.zoom = nextZoom;
      ortho.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
    controls.update();
    return true;
  }

  return false;
}

/**
 * Enables app-standard magnify-to-cursor on an OrbitControls instance:
 * - Native Three.js `zoomToCursor = true` for smooth mouse wheel & trackpad scroll/pinch zoom
 * - Safari trackpad gesture `preventDefault()` so pinch-to-zoom never zooms the browser page
 * - Keyboard `+` / `=` (zoom in to cursor) and `-` / `_` (zoom out from cursor) while hovering the canvas
 * - Programmatic `zoomByScale` / `zoomToDistance` helpers for UI Magnify buttons & sliders
 * - Automatic listener cleanup hooked into `controls.dispose()`
 */
export function attachCursorMagnify(
  controls: OrbitControls,
  camera: THREE.Camera,
  domElement: HTMLElement,
  options: CursorMagnifyOptions = {}
): CursorMagnifyController {
  const {
    minZoomSpeed = 1.35,
    screenSpacePanning = true,
    enableKeyboardShortcuts = true,
    onMagnifyStart,
  } = options;

  controls.zoomToCursor = true;
  if (screenSpacePanning) {
    controls.screenSpacePanning = true;
  }
  if (controls.zoomSpeed < minZoomSpeed) {
    controls.zoomSpeed = minZoomSpeed;
  }

  let pointerInside = false;
  let lastNdcX = 0;
  let lastNdcY = 0;

  const updateCursorFromClient = (clientX: number, clientY: number) => {
    const rect = domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    lastNdcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    lastNdcY = -((clientY - rect.top) / rect.height) * 2 + 1;
  };

  const onPointerEnter = (ev: PointerEvent) => {
    pointerInside = true;
    updateCursorFromClient(ev.clientX, ev.clientY);
  };

  const onPointerMove = (ev: PointerEvent) => {
    pointerInside = true;
    updateCursorFromClient(ev.clientX, ev.clientY);
  };

  const onPointerLeave = () => {
    pointerInside = false;
  };

  const onWheelCapture = (ev: WheelEvent) => {
    pointerInside = true;
    updateCursorFromClient(ev.clientX, ev.clientY);
    // Cancel any scripted camera transition immediately when scrolling/pinching
    if (controls.enabled && controls.enableZoom) {
      onMagnifyStart?.();
    }
  };

  // Prevent Safari macOS trackpad pinch gestures from zooming the entire browser page over a 3D canvas
  const onSafariGesture = (ev: Event) => {
    if (controls.enabled && controls.enableZoom) {
      ev.preventDefault();
    }
  };

  const getHoveredNdc = () => (pointerInside ? { x: lastNdcX, y: lastNdcY } : null);

  const zoomToDistance = (
    targetDistance: number,
    opts?: { ndc?: { x: number; y: number } | null }
  ): boolean => {
    if (!controls.enabled || !controls.enableZoom) return false;
    onMagnifyStart?.();
    const ndc = opts && 'ndc' in opts ? opts.ndc ?? null : getHoveredNdc();
    return applyCursorMagnifyDistance(controls, camera, targetDistance, ndc);
  };

  const zoomByScale = (
    scale: number,
    opts?: { ndc?: { x: number; y: number } | null }
  ): boolean => {
    if (!controls.enabled || !controls.enableZoom) return false;
    const prevDist = camera.position.distanceTo(controls.target);
    if (prevDist < 1e-6) return false;
    return zoomToDistance(prevDist * scale, opts);
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (!enableKeyboardShortcuts || !pointerInside) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (isEditableTarget(ev.target)) return;
    if (!controls.enabled || !controls.enableZoom) return;

    const isZoomIn = ev.key === '+' || ev.key === '=' || ev.code === 'NumpadAdd';
    const isZoomOut = ev.key === '-' || ev.key === '_' || ev.code === 'NumpadSubtract';
    if (!isZoomIn && !isZoomOut) return;

    ev.preventDefault();
    zoomByScale(isZoomIn ? 0.8 : 1.25);
  };

  domElement.addEventListener('pointerenter', onPointerEnter, { passive: true });
  domElement.addEventListener('pointermove', onPointerMove, { passive: true });
  domElement.addEventListener('pointerleave', onPointerLeave, { passive: true });
  domElement.addEventListener('wheel', onWheelCapture, { capture: true, passive: true });
  domElement.addEventListener('gesturestart', onSafariGesture, { passive: false });
  domElement.addEventListener('gesturechange', onSafariGesture, { passive: false });
  if (enableKeyboardShortcuts && typeof window !== 'undefined') {
    window.addEventListener('keydown', onKeyDown);
  }

  let disposed = false;
  const cleanupListeners = () => {
    if (disposed) return;
    disposed = true;
    domElement.removeEventListener('pointerenter', onPointerEnter);
    domElement.removeEventListener('pointermove', onPointerMove);
    domElement.removeEventListener('pointerleave', onPointerLeave);
    domElement.removeEventListener('wheel', onWheelCapture, true);
    domElement.removeEventListener('gesturestart', onSafariGesture);
    domElement.removeEventListener('gesturechange', onSafariGesture);
    if (enableKeyboardShortcuts && typeof window !== 'undefined') {
      window.removeEventListener('keydown', onKeyDown);
    }
  };

  // Hook into controls.dispose() so every viewport cleans up automatically on unmount or WebGL fallback
  const origDispose = controls.dispose.bind(controls);
  controls.dispose = () => {
    cleanupListeners();
    origDispose();
  };

  return {
    zoomByScale,
    zoomToDistance,
    getHoveredNdc,
    dispose: cleanupListeners,
  };
}
