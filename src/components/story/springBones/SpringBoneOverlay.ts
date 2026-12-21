import * as THREE from 'three';
import type { StorySpringBoneChain } from '../../../types/maker';

export interface SpringJointHandleMeta {
  isSpringJointHandle: true;
  charId: string;
  chainId: string;
  jointIndex: number;
}

export interface SpringOverlayChainEntry {
  charId: string;
  chain: StorySpringBoneChain;
  worldPositions: THREE.Vector3[];
  isSelectedChain: boolean;
  selectedJointIndex: number | null;
  hoveredJointIndex?: number | null;
  worldScale?: number;
}

const _segDir = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _ringQuat = new THREE.Quaternion();

/**
 * Lightweight, always-on-top (X-ray) debug overlay for Spring Bone chains + live drawing stroke.
 * - Root joint = distinct larger orange cube anchored to parent bone/mesh.
 * - Intermediate & tip joints = clickable/draggable cyan spheres connected by X-ray bone lines.
 * - Selected chain shows subtle translucent influence-radius rings so radius tweaks read immediately in 3D.
 * - Live drawing mode displays both the stroke curve and live subdivided root-to-tip joint beads.
 */
export class SpringBoneOverlayManager {
  public readonly rootGroup = new THREE.Group();
  private readonly chainsGroup = new THREE.Group();
  private readonly drawPreviewGroup = new THREE.Group();
  private readonly drawPreviewLine: THREE.Line;
  private readonly drawPreviewJoints: THREE.Mesh[] = [];

  private readonly rootGeom = new THREE.BoxGeometry(0.068, 0.068, 0.068);
  private readonly jointGeom = new THREE.SphereGeometry(0.036, 12, 10);
  private readonly tipGeom = new THREE.SphereGeometry(0.042, 12, 10);
  private readonly radiusRingGeom: THREE.BufferGeometry;

  private readonly rootMat = new THREE.MeshBasicMaterial({
    color: 0xf97316,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.96,
  });
  private readonly jointMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.92,
  });
  private readonly tipMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.95,
  });
  private readonly hoveredJointMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 1.0,
  });
  private readonly selectedJointMat = new THREE.MeshBasicMaterial({
    color: 0xf3c454,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 1.0,
  });
  private readonly lineMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.9,
  });
  private readonly selectedLineMat = new THREE.LineBasicMaterial({
    color: 0xf3c454,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 1.0,
  });
  private readonly radiusRingMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 0.34,
  });
  private readonly drawPreviewMat = new THREE.LineBasicMaterial({
    color: 0xf3c454,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    opacity: 1.0,
  });

  private chainMeshes = new Map<
    string,
    {
      group: THREE.Group;
      handles: THREE.Mesh[];
      line: THREE.Line;
      radiusRings: THREE.Line[];
      jointCount: number;
    }
  >();

  constructor() {
    this.rootGroup.name = 'SpringBoneOverlayRoot';
    this.rootGroup.visible = false;
    this.chainsGroup.visible = false;
    this.drawPreviewGroup.visible = false;
    this.rootGroup.userData.isSpringOverlay = true;
    this.chainsGroup.userData.isSpringOverlay = true;
    this.drawPreviewGroup.userData.isSpringOverlay = true;
    this.rootGroup.add(this.chainsGroup);
    this.rootGroup.add(this.drawPreviewGroup);

    // Unit-radius closed XZ circle for influence radius visualizers (THREE.Line for WebGPU compatibility)
    const ringPts: THREE.Vector3[] = [];
    const ringSteps = 28;
    for (let i = 0; i <= ringSteps; i++) {
      const a = (i / ringSteps) * Math.PI * 2;
      ringPts.push(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)));
    }
    this.radiusRingGeom = new THREE.BufferGeometry().setFromPoints(ringPts);

    const previewGeom = new THREE.BufferGeometry();
    this.drawPreviewLine = new THREE.Line(previewGeom, this.drawPreviewMat);
    this.drawPreviewLine.visible = false;
    this.drawPreviewLine.renderOrder = 995;
    this.drawPreviewLine.userData.isSpringOverlay = true;
    this.drawPreviewGroup.add(this.drawPreviewLine);
  }

  /**
   * Updates the live draw preview line AND live subdivided joint beads while dragging Root -> Tip.
   */
  public setDrawPreviewPoints(
    strokeWorldPoints: THREE.Vector3[],
    previewJointsWorld?: THREE.Vector3[]
  ): void {
    if (strokeWorldPoints.length < 2) {
      this.drawPreviewLine.visible = false;
      this.drawPreviewGroup.visible = false;
      for (const m of this.drawPreviewJoints) m.visible = false;
      this.rootGroup.visible = this.chainsGroup.visible;
      return;
    }
    this.drawPreviewGroup.visible = true;
    this.rootGroup.visible = true;
    this.drawPreviewLine.geometry.dispose();
    this.drawPreviewLine.geometry = new THREE.BufferGeometry().setFromPoints(strokeWorldPoints);
    this.drawPreviewLine.visible = true;

    const joints = previewJointsWorld && previewJointsWorld.length >= 2 ? previewJointsWorld : [];
    while (this.drawPreviewJoints.length < joints.length) {
      const idx = this.drawPreviewJoints.length;
      const bead = new THREE.Mesh(
        idx === 0 ? this.rootGeom : this.jointGeom,
        idx === 0 ? this.rootMat : this.selectedJointMat
      );
      bead.renderOrder = 998;
      bead.userData.isSpringOverlay = true;
      this.drawPreviewGroup.add(bead);
      this.drawPreviewJoints.push(bead);
    }

    for (let i = 0; i < this.drawPreviewJoints.length; i++) {
      const bead = this.drawPreviewJoints[i];
      if (i < joints.length) {
        bead.visible = true;
        bead.position.copy(joints[i]);
        bead.geometry = i === 0 ? this.rootGeom : i === joints.length - 1 ? this.tipGeom : this.jointGeom;
        bead.material = i === 0 ? this.rootMat : this.selectedJointMat;
      } else {
        bead.visible = false;
      }
    }
  }

  public getAllHandleMeshes(): THREE.Mesh[] {
    if (!this.rootGroup.visible || !this.chainsGroup.visible) {
      return [];
    }
    const out: THREE.Mesh[] = [];
    this.chainMeshes.forEach((entry) => {
      if (entry.group.visible) {
        out.push(...entry.handles);
      }
    });
    return out;
  }

  public getHandleWorldPosition(
    charId: string,
    chainId: string,
    jointIndex: number,
    out: THREE.Vector3
  ): boolean {
    const entry = this.chainMeshes.get(`${charId}:${chainId}`);
    if (!entry || jointIndex < 0 || jointIndex >= entry.handles.length) return false;
    out.copy(entry.handles[jointIndex].position);
    return true;
  }

  public syncChains(
    entries: SpringOverlayChainEntry[],
    showOverlays: boolean,
    showInfluenceRings = true
  ): void {
    const visibleNow = Boolean(showOverlays) && entries.length > 0;
    this.chainsGroup.visible = visibleNow;
    this.rootGroup.visible = visibleNow || this.drawPreviewGroup.visible;
    if (!visibleNow) return;

    const activeKeys = new Set<string>();

    for (const item of entries) {
      const {
        charId,
        chain,
        worldPositions,
        isSelectedChain,
        selectedJointIndex,
        hoveredJointIndex = null,
        worldScale = 1,
      } = item;
      const key = `${charId}:${chain.id}`;
      activeKeys.add(key);

      if (!chain.visible || worldPositions.length < 2) {
        const existing = this.chainMeshes.get(key);
        if (existing) existing.group.visible = false;
        continue;
      }

      let built = this.chainMeshes.get(key);
      if (!built || built.jointCount !== worldPositions.length) {
        if (built) {
          this.chainsGroup.remove(built.group);
          built.line.geometry.dispose();
        }
        const grp = new THREE.Group();
        grp.userData.isSpringOverlay = true;
        const handles: THREE.Mesh[] = [];
        for (let i = 0; i < worldPositions.length; i++) {
          const isRoot = i === 0;
          const isTip = i === worldPositions.length - 1;
          const mesh = new THREE.Mesh(
            isRoot ? this.rootGeom : isTip ? this.tipGeom : this.jointGeom,
            isRoot ? this.rootMat : isTip ? this.tipMat : this.jointMat
          );
          mesh.renderOrder = 960;
          const meta: SpringJointHandleMeta = {
            isSpringJointHandle: true,
            charId,
            chainId: chain.id,
            jointIndex: i,
          };
          mesh.userData = { ...meta, isSpringOverlay: true };
          grp.add(mesh);
          handles.push(mesh);
        }
        const lineGeom = new THREE.BufferGeometry().setFromPoints(worldPositions);
        const line = new THREE.Line(
          lineGeom,
          isSelectedChain ? this.selectedLineMat : this.lineMat
        );
        line.renderOrder = 955;
        line.userData.isSpringOverlay = true;
        grp.add(line);

        // Two lightweight influence-radius rings (mid & tip) visible when this chain is selected
        const radiusRings: THREE.Line[] = [];
        for (let r = 0; r < 2; r++) {
          const ring = new THREE.Line(this.radiusRingGeom, this.radiusRingMat);
          ring.renderOrder = 952;
          ring.visible = false;
          ring.userData.isSpringOverlay = true;
          grp.add(ring);
          radiusRings.push(ring);
        }

        this.chainsGroup.add(grp);
        built = { group: grp, handles, line, radiusRings, jointCount: worldPositions.length };
        this.chainMeshes.set(key, built);
      }

      built.group.visible = true;
      built.line.material = isSelectedChain ? this.selectedLineMat : this.lineMat;

      const posAttr = built.line.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < worldPositions.length; i++) {
        const wp = worldPositions[i];
        const h = built.handles[i];
        h.position.copy(wp);
        const isSelectedJoint = isSelectedChain && selectedJointIndex === i;
        const isHoveredJoint = hoveredJointIndex === i;
        const isRoot = i === 0;
        const isTip = i === worldPositions.length - 1;

        if (isSelectedJoint) {
          h.material = this.selectedJointMat;
          h.scale.setScalar(1.22);
        } else if (isHoveredJoint) {
          h.material = this.hoveredJointMat;
          h.scale.setScalar(1.16);
        } else {
          h.material = isRoot ? this.rootMat : isTip ? this.tipMat : this.jointMat;
          h.scale.setScalar(1.0);
        }
        posAttr.setXYZ(i, wp.x, wp.y, wp.z);
      }
      posAttr.needsUpdate = true;

      // Update influence radius rings for selected chain when paused/editing
      const showRings = isSelectedChain && showInfluenceRings && worldPositions.length >= 2;
      const ringRadius = Math.max(0.04, chain.influenceRadius * Math.max(0.1, worldScale));
      const ringIndices = [
        Math.max(1, Math.floor((worldPositions.length - 1) * 0.5)),
        worldPositions.length - 1,
      ];
      for (let r = 0; r < built.radiusRings.length; r++) {
        const ring = built.radiusRings[r];
        if (!showRings) {
          ring.visible = false;
          continue;
        }
        const jIdx = ringIndices[r];
        const prevIdx = Math.max(0, jIdx - 1);
        ring.visible = true;
        ring.position.copy(worldPositions[jIdx]);
        ring.scale.setScalar(ringRadius);
        _segDir.subVectors(worldPositions[jIdx], worldPositions[prevIdx]);
        if (_segDir.lengthSq() > 1e-6) {
          _segDir.normalize();
          _ringQuat.setFromUnitVectors(_upAxis, _segDir);
          ring.quaternion.copy(_ringQuat);
        } else {
          ring.quaternion.identity();
        }
      }
    }

    for (const [k, entry] of Array.from(this.chainMeshes.entries())) {
      if (!activeKeys.has(k)) {
        this.chainsGroup.remove(entry.group);
        entry.line.geometry.dispose();
        this.chainMeshes.delete(k);
      }
    }
  }

  public dispose(): void {
    this.chainMeshes.forEach((entry) => {
      entry.line.geometry.dispose();
    });
    this.chainMeshes.clear();
    this.drawPreviewLine.geometry.dispose();
    this.drawPreviewJoints.length = 0;
    this.rootGeom.dispose();
    this.jointGeom.dispose();
    this.tipGeom.dispose();
    this.radiusRingGeom.dispose();
    this.rootMat.dispose();
    this.jointMat.dispose();
    this.tipMat.dispose();
    this.hoveredJointMat.dispose();
    this.selectedJointMat.dispose();
    this.lineMat.dispose();
    this.selectedLineMat.dispose();
    this.radiusRingMat.dispose();
    this.drawPreviewMat.dispose();
  }
}
