import * as THREE from 'three';
import type { FingerBoneKey, HandSideKey, RigBoneRole } from '../../types/motion';
import {
  FINGER_BONE_KEYS,
  FINGER_COLORS,
  detectHandRig,
  type DetectedHandRig,
} from './handRigCalibration';

interface BoneSegmentVisual {
  startNode: THREE.Object3D;
  endNode: THREE.Object3D | null;
  fallbackParent: THREE.Object3D | null;
  finger: FingerBoneKey | 'wrist';
  boneName: string;
  mesh: THREE.Mesh;
  baseColor: THREE.Color;
}

interface JointDotVisual {
  node: THREE.Object3D;
  boneName: string;
  finger: FingerBoneKey | 'wrist';
  side: HandSideKey;
  mesh: THREE.Mesh;
  hitMesh: THREE.Mesh;
  baseColor: THREE.Color;
  isTip: boolean;
}

const _pA = new THREE.Vector3();
const _pB = new THREE.Vector3();
const _pPrev = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _quat = new THREE.Quaternion();

/**
 * Always-on-top color-coded 3D X-Ray bone overlay for inspecting and clicking individual hand & finger bones.
 * Draws thick tapered bone shafts + glowing joint spheres matching HandPoseControlsCard finger colors.
 */
export class HandXrayOverlayManager {
  public readonly group = new THREE.Group();
  private segments: BoneSegmentVisual[] = [];
  private joints: JointDotVisual[] = [];
  private hitMeshes: THREE.Mesh[] = [];
  private signature = '';
  private shaftGeo: THREE.CylinderGeometry;
  private sphereGeo: THREE.SphereGeometry;
  private hitSphereGeo: THREE.SphereGeometry;
  private hitMat: THREE.MeshBasicMaterial;
  private currentScale = 1.0;

  constructor() {
    this.group.name = 'HandXrayOverlay';
    this.group.visible = false;
    // Tapered bone shaft oriented along +Y, unit length 1
    this.shaftGeo = new THREE.CylinderGeometry(0.0022, 0.0046, 1.0, 6, 1);
    this.sphereGeo = new THREE.SphereGeometry(0.0055, 12, 10);
    this.hitSphereGeo = new THREE.SphereGeometry(0.015, 8, 8);
    this.hitMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      side: THREE.DoubleSide,
    });
  }

  public clear() {
    for (const seg of this.segments) {
      this.group.remove(seg.mesh);
      (seg.mesh.material as THREE.Material).dispose();
    }
    for (const j of this.joints) {
      this.group.remove(j.mesh);
      this.group.remove(j.hitMesh);
      (j.mesh.material as THREE.Material).dispose();
    }
    this.segments = [];
    this.joints = [];
    this.hitMeshes = [];
    this.signature = '';
  }

  public dispose() {
    this.clear();
    this.shaftGeo.dispose();
    this.sphereGeo.dispose();
    this.hitSphereGeo.dispose();
    this.hitMat.dispose();
  }

  public getAllHitMeshes(): THREE.Mesh[] {
    return this.hitMeshes;
  }

  public rebuildIfNeeded(
    modelRoot: THREE.Object3D,
    boneMap: Partial<Record<RigBoneRole, string>>,
    activeSides: readonly HandSideKey[] = ['left', 'right'],
    excludedBySide?: Partial<Record<HandSideKey, readonly FingerBoneKey[]>>
  ) {
    const exclL = (excludedBySide?.left ?? []).slice().sort().join(',');
    const exclR = (excludedBySide?.right ?? []).slice().sort().join(',');
    const sig = `${modelRoot.uuid}|${activeSides.join(',')}|${boneMap.leftHand ?? ''}|${boneMap.rightHand ?? ''}|${exclL}|${exclR}`;
    if (sig === this.signature && this.joints.length > 0) return;

    this.clear();
    this.signature = sig;

    const addSide = (rig: DetectedHandRig) => {
      // Measure hand bone scale so spheres/shafts fit chunky or tiny characters cleanly
      const wpWrist = rig.handBone.getWorldPosition(new THREE.Vector3());
      let spanSum = 0;
      let spanCount = 0;
      for (const fk of FINGER_BONE_KEYS) {
        const b0 = rig.chains[fk].bones[0];
        if (b0) {
          spanSum += wpWrist.distanceTo(b0.getWorldPosition(new THREE.Vector3()));
          spanCount++;
        }
      }
      const palmLen = spanCount > 0 ? spanSum / spanCount : 0.08;
      this.currentScale = THREE.MathUtils.clamp(palmLen / 0.08, 0.45, 3.2);

      // Wrist joint marker
      const wristColor = new THREE.Color(FINGER_COLORS.wrist);
      const wristMat = new THREE.MeshBasicMaterial({
        color: wristColor,
        depthTest: false,
        transparent: true,
        opacity: 0.92,
      });
      const wristMesh = new THREE.Mesh(this.sphereGeo, wristMat);
      wristMesh.renderOrder = 998;
      const wristHit = new THREE.Mesh(this.hitSphereGeo, this.hitMat);
      wristHit.userData = {
        boneName: rig.handBone.name,
        side: rig.side,
        finger: 'wrist',
      };
      this.group.add(wristMesh);
      this.group.add(wristHit);
      this.hitMeshes.push(wristHit);
      this.joints.push({
        node: rig.handBone,
        boneName: rig.handBone.name,
        finger: 'wrist',
        side: rig.side,
        mesh: wristMesh,
        hitMesh: wristHit,
        baseColor: wristColor,
        isTip: false,
      });

      const excludedSet = new Set<FingerBoneKey>(excludedBySide?.[rig.side] ?? []);
      for (const fk of FINGER_BONE_KEYS) {
        if (excludedSet.has(fk)) continue;
        const ch = rig.chains[fk];
        if (ch.bones.length === 0) continue;
        const fColor = new THREE.Color(FINGER_COLORS[fk]);

        // Metacarpal strut: Wrist -> knuckle
        const metaMat = new THREE.MeshBasicMaterial({
          color: fColor,
          depthTest: false,
          transparent: true,
          opacity: 0.52,
        });
        const metaMesh = new THREE.Mesh(this.shaftGeo, metaMat);
        metaMesh.renderOrder = 995;
        this.group.add(metaMesh);
        this.segments.push({
          startNode: rig.handBone,
          endNode: ch.bones[0],
          fallbackParent: null,
          finger: fk,
          boneName: ch.bones[0].name,
          mesh: metaMesh,
          baseColor: fColor,
        });

        // Each finger phalanx joint + shaft
        for (let i = 0; i < ch.bones.length; i++) {
          const b = ch.bones[i];
          const jMat = new THREE.MeshBasicMaterial({
            color: fColor,
            depthTest: false,
            transparent: true,
            opacity: 0.96,
          });
          const jMesh = new THREE.Mesh(this.sphereGeo, jMat);
          jMesh.renderOrder = 999;
          const hit = new THREE.Mesh(this.hitSphereGeo, this.hitMat);
          hit.userData = {
            boneName: b.name,
            side: rig.side,
            finger: fk,
          };
          this.group.add(jMesh);
          this.group.add(hit);
          this.hitMeshes.push(hit);
          this.joints.push({
            node: b,
            boneName: b.name,
            finger: fk,
            side: rig.side,
            mesh: jMesh,
            hitMesh: hit,
            baseColor: fColor,
            isTip: false,
          });

          const nextNode = i + 1 < ch.bones.length ? ch.bones[i + 1] : ch.tipBone;
          const segMat = new THREE.MeshBasicMaterial({
            color: fColor,
            depthTest: false,
            transparent: true,
            opacity: 0.9,
          });
          const segMesh = new THREE.Mesh(this.shaftGeo, segMat);
          segMesh.renderOrder = 997;
          this.group.add(segMesh);
          this.segments.push({
            startNode: b,
            endNode: nextNode,
            fallbackParent: i > 0 ? ch.bones[i - 1] : rig.handBone,
            finger: fk,
            boneName: b.name,
            mesh: segMesh,
            baseColor: fColor,
          });
        }

        if (ch.tipBone) {
          const tMat = new THREE.MeshBasicMaterial({
            color: fColor,
            depthTest: false,
            transparent: true,
            opacity: 0.9,
          });
          const tMesh = new THREE.Mesh(this.sphereGeo, tMat);
          tMesh.renderOrder = 999;
          const hit = new THREE.Mesh(this.hitSphereGeo, this.hitMat);
          hit.userData = {
            boneName: ch.tipBone.name,
            side: rig.side,
            finger: fk,
          };
          this.group.add(tMesh);
          this.group.add(hit);
          this.hitMeshes.push(hit);
          this.joints.push({
            node: ch.tipBone,
            boneName: ch.tipBone.name,
            finger: fk,
            side: rig.side,
            mesh: tMesh,
            hitMesh: hit,
            baseColor: fColor,
            isTip: true,
          });
        }
      }
    };

    for (const side of activeSides) {
      const rig = detectHandRig(modelRoot, boneMap, side);
      if (rig) addSide(rig);
    }
  }

  public update(
    visible: boolean,
    selectedBoneName: string | null = null,
    hoveredBoneName: string | null = null
  ) {
    this.group.visible = visible && this.joints.length > 0;
    if (!this.group.visible) return;

    const selectedFinger = selectedBoneName
      ? this.joints.find((j) => j.boneName === selectedBoneName)?.finger ?? null
      : null;

    const sc = this.currentScale;

    for (const j of this.joints) {
      j.node.getWorldPosition(_pA);
      j.mesh.position.copy(_pA);
      j.hitMesh.position.copy(_pA);
      j.hitMesh.scale.setScalar(sc);

      const isSelected = selectedBoneName === j.boneName;
      const isHovered = hoveredBoneName === j.boneName;
      const isSameFinger = selectedFinger && selectedFinger === j.finger;
      const mat = j.mesh.material as THREE.MeshBasicMaterial;

      if (isSelected) {
        mat.color.set('#FFFFFF');
        mat.opacity = 1.0;
        j.mesh.scale.setScalar(sc * 1.65);
      } else if (isHovered) {
        mat.color.copy(j.baseColor).lerp(new THREE.Color('#FFFFFF'), 0.45);
        mat.opacity = 1.0;
        j.mesh.scale.setScalar(sc * 1.38);
      } else if (j.finger === 'wrist') {
        mat.color.copy(j.baseColor);
        mat.opacity = selectedBoneName ? 0.65 : 0.92;
        j.mesh.scale.setScalar(sc * 1.35);
      } else if (j.isTip) {
        mat.color.copy(j.baseColor);
        mat.opacity = isSameFinger ? 0.96 : selectedBoneName ? 0.48 : 0.88;
        j.mesh.scale.setScalar(sc * 0.72);
      } else {
        mat.color.copy(j.baseColor);
        mat.opacity = isSameFinger ? 1.0 : selectedBoneName ? 0.5 : 0.95;
        j.mesh.scale.setScalar(sc * 1.0);
      }
    }

    for (const seg of this.segments) {
      seg.startNode.getWorldPosition(_pA);
      if (seg.endNode) {
        seg.endNode.getWorldPosition(_pB);
      } else if (seg.fallbackParent) {
        seg.fallbackParent.getWorldPosition(_pPrev);
        _dir.subVectors(_pA, _pPrev);
        _pB.copy(_pA).addScaledVector(_dir, 0.75);
      } else {
        seg.mesh.visible = false;
        continue;
      }

      const len = _pA.distanceTo(_pB);
      if (len < 1e-5) {
        seg.mesh.visible = false;
        continue;
      }
      seg.mesh.visible = true;
      _mid.addVectors(_pA, _pB).multiplyScalar(0.5);
      _dir.subVectors(_pB, _pA).normalize();
      _quat.setFromUnitVectors(_up, _dir);

      seg.mesh.position.copy(_mid);
      seg.mesh.quaternion.copy(_quat);
      const isSameFinger = selectedFinger && selectedFinger === seg.finger;
      const isSelected = selectedBoneName === seg.boneName;
      const radiusMul = isSelected ? sc * 1.35 : isSameFinger ? sc * 1.1 : sc * 0.9;
      seg.mesh.scale.set(radiusMul, len, radiusMul);

      const mat = seg.mesh.material as THREE.MeshBasicMaterial;
      if (isSelected) {
        mat.color.set('#FFFFFF');
        mat.opacity = 1.0;
      } else if (seg.startNode === seg.endNode?.parent && seg.finger !== 'wrist') {
        mat.color.copy(seg.baseColor);
        mat.opacity = isSameFinger ? 0.98 : selectedBoneName ? 0.36 : 0.9;
      } else {
        mat.color.copy(seg.baseColor);
        mat.opacity = isSameFinger ? 0.75 : selectedBoneName ? 0.24 : 0.52;
      }
    }
  }
}
