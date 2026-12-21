import React, { useEffect, useState } from 'react';
import {
  BoxSelect,
  Check,
  Crosshair,
  Eye,
  FlipHorizontal2,
  Magnet,
  Maximize2,
  Move,
  RotateCcw,
  RotateCw,
  Save,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type {
  FaceAnchorId,
  FaceExpressionLandmarkId,
  FaceGazeMode,
  FaceRigTestPose,
  ProceduralFaceRigSettings,
  ProceduralTeethStyle,
  ProceduralTongueStyle,
} from '../../types/maker';
import {
  applySavedClosedMouthPose,
  captureClosedMouthPose,
  cloneProceduralFaceRigSettings,
  createDefaultProceduralFaceRigSettings,
  DEFAULT_EYE_SOCKET_FILL_TRANSFORM,
  DEFAULT_FACE_RIG_TEST_POSE,
  deriveMouthPartAnchors,
  ensureMouthPartAnchors,
  FACE_ANCHOR_META,
  mirrorAnchorRotationX,
  mirrorEyeSocketFillTransformX,
  normalizeEyeSocketFillTransform,
  PROCEDURAL_TEETH_STYLE_OPTIONS,
  PROCEDURAL_TONGUE_STYLE_OPTIONS,
  type ProceduralFaceRigStats,
} from '../../three/facialRig/proceduralFaceRig';
import {
  ensureExpressionLandmarks,
  EXPRESSION_LANDMARK_IDS,
  EXPRESSION_LANDMARK_META,
} from '../../three/facialRig/proceduralExpressionMorphs';
import { MOOD_PRESETS, normalizeFaceParams } from '../../three/animation/voiceDirector';

export interface FaceSetupPanelProps {
  settings: ProceduralFaceRigSettings | undefined;
  stats: ProceduralFaceRigStats | null;
  selectedAnchor: FaceAnchorId | null;
  selectedAnchors?: FaceAnchorId[];
  faceMarqueeMode?: boolean;
  gizmoMode: 'translate' | 'rotate' | 'scale';
  showGuides: boolean;
  testPose: FaceRigTestPose;
  variant?: 'vault' | 'voice';
  onSelectAnchor: (id: FaceAnchorId | null) => void;
  onSelectAnchors?: (ids: FaceAnchorId[], primary: FaceAnchorId | null) => void;
  onToggleFaceMarqueeMode?: () => void;
  onSnapSelectedToMesh?: (ids: FaceAnchorId[]) => void;
  onChangeGizmoMode: (mode: 'translate' | 'rotate' | 'scale') => void;
  onToggleGuides: () => void;
  onChangeSettings: (next: ProceduralFaceRigSettings) => void;
  onAutoFit: () => void;
  onFrameHead?: () => void;
  onChangeTestPose: (next: FaceRigTestPose) => void;
  facePickMode?: 'idle' | 'eyeL' | 'eyeR' | 'upperTeeth' | 'lowerTeeth';
  eyePicks?: {
    eyeLWorld?: [number, number, number] | null;
    eyeRWorld?: [number, number, number] | null;
  };
  upperArchCount?: number;
  lowerArchCount?: number;
  onChangeFacePickMode?: (mode: 'idle' | 'eyeL' | 'eyeR' | 'upperTeeth' | 'lowerTeeth') => void;
  canUndoAutoFit?: boolean;
  canUndoEyeFit?: boolean;
  canUndoMouthFit?: boolean;
  onClearAutoFit?: () => void;
  onClearEyePicks?: () => void;
  onClearArchPicks?: () => void;
  onAutoInsertEyes?: () => void;
  onAutoInsertMouth?: () => void;
  nativeJawSection?: React.ReactNode;
}

const IRIS_SWATCHES = ['#4A7BD0', '#6E472B', '#2F9E66', '#B7791F', '#6B5CE7', '#334155'];
const PUPIL_SWATCHES = ['#090A0F', '#1E293B', '#3B1E08', '#312E81', '#7F1D1D', '#064E3B'];
const EYELID_SWATCHES = ['#D4A484', '#C58B65', '#A96B44', '#E0B899', '#7D5136', '#94A3B8'];
const TOOTH_SWATCHES = ['#F7F3E9', '#FFFFFF', '#EDE3C8', '#DFD3B0'];
const TONGUE_SWATCHES = ['#D86776', '#E57A89', '#B94A5A', '#9F4D6B'];

type MouthBoxAnchorId = 'mouthCavity' | 'upperTeeth' | 'lowerTeeth' | 'tongue';
const isMouthBoxAnchor = (id: FaceAnchorId | null): id is MouthBoxAnchorId =>
  id === 'mouthCavity' || id === 'upperTeeth' || id === 'lowerTeeth' || id === 'tongue';

const EXPRESSION_ID_SET = new Set<string>(EXPRESSION_LANDMARK_IDS);
const isExpressionAnchor = (id: FaceAnchorId | null): id is FaceExpressionLandmarkId =>
  id !== null && EXPRESSION_ID_SET.has(id);

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export const FaceSetupPanel: React.FC<FaceSetupPanelProps> = ({
  settings,
  stats,
  selectedAnchor,
  selectedAnchors,
  faceMarqueeMode = false,
  gizmoMode,
  showGuides,
  testPose,
  variant = 'vault',
  onSelectAnchor,
  onSelectAnchors,
  onToggleFaceMarqueeMode,
  onSnapSelectedToMesh,
  onChangeGizmoMode,
  onToggleGuides,
  onChangeSettings,
  onAutoFit,
  onFrameHead,
  onChangeTestPose,
  facePickMode = 'idle',
  eyePicks,
  upperArchCount = 0,
  lowerArchCount = 0,
  onChangeFacePickMode,
  canUndoAutoFit = false,
  canUndoEyeFit = false,
  canUndoMouthFit = false,
  onClearAutoFit,
  onClearEyePicks,
  onClearArchPicks,
  onAutoInsertEyes,
  onAutoInsertMouth,
  nativeJawSection,
}) => {
  const isVoice = variant === 'voice';
  const cfg = settings ?? createDefaultProceduralFaceRigSettings();
  const mouthParts = ensureMouthPartAnchors(cfg);
  const landmarks = ensureExpressionLandmarks(cfg);
  const isEnabled = Boolean(settings?.enabled);
  const snapToMeshEnabled = cfg.liveSnapToMesh === true;
  const activeSelectedList: FaceAnchorId[] =
    selectedAnchors !== undefined
      ? selectedAnchors
      : selectedAnchor
      ? [selectedAnchor]
      : [];
  const selectedSet = new Set<FaceAnchorId>(activeSelectedList);
  const hasMultiSelection = activeSelectedList.length > 1;
  const [anchorTab, setAnchorTab] = useState<'core' | 'expressions'>(
    isExpressionAnchor(selectedAnchor) ? 'expressions' : 'core'
  );
  const [testPresetId, setTestPresetId] = useState<string>('neutral');
  const [closedMouthNotice, setClosedMouthNotice] = useState<'rest' | 'closed' | 'restored' | null>(null);
  const [socketFillAdjustOpen, setSocketFillAdjustOpen] = useState(true);
  const [socketFillTopOpen, setSocketFillTopOpen] = useState(false);
  const [socketFillSide, setSocketFillSide] = useState<'both' | 'L' | 'R'>('both');
  const showSocketFillAtTop =
    socketFillTopOpen || selectedAnchor === 'eyeL' || selectedAnchor === 'eyeR';

  useEffect(() => {
    if (!closedMouthNotice) return;
    const t = window.setTimeout(() => setClosedMouthNotice(null), 2200);
    return () => window.clearTimeout(t);
  }, [closedMouthNotice]);

  // Follow 3D viewport marker picks automatically so the inspector shows the picked marker's tab
  useEffect(() => {
    if (!selectedAnchor) return;
    setAnchorTab(isExpressionAnchor(selectedAnchor) ? 'expressions' : 'core');
  }, [selectedAnchor]);

  const surfaceCls = isVoice
    ? 'rounded-xl border border-[#2d584b] bg-[#132924]/90 p-3 text-[#f3ead3]'
    : 'rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#12151E] p-3.5 text-slate-900 dark:text-white';
  const subTextCls = isVoice ? 'text-[#f3ead3]/70' : 'text-slate-500 dark:text-[#949BB0]';
  const btnIdleCls = isVoice
    ? 'bg-[#0e1d18] text-[#f3ead3]/85 hover:bg-[#1b3a32] border border-[#2d584b]'
    : 'bg-white dark:bg-[#1A1F2B] text-slate-700 dark:text-[#C8D0E4] hover:bg-slate-100 dark:hover:bg-[#242A3A] border border-slate-200 dark:border-white/[0.08]';
  const btnActiveCls = isVoice
    ? 'bg-[#f2b84b] text-[#0e1d18] border border-[#f2b84b]'
    : 'bg-[#7C5CFF] text-white border border-[#7C5CFF]';
  const accentRangeCls = isVoice ? 'accent-[#f2b84b]' : 'accent-[#7C5CFF]';
  const selectCls = isVoice
    ? 'rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] focus:outline-none focus:border-[#f2b84b]'
    : 'rounded-lg bg-white dark:bg-[#1A1F2B] border border-slate-200 dark:border-white/[0.1] px-2 py-1 text-[11px] font-bold text-slate-800 dark:text-white focus:outline-none focus:border-[#7C5CFF]';

  const commitPatch = (updater: (draft: ProceduralFaceRigSettings) => void) => {
    const draft = cloneProceduralFaceRigSettings(cfg)!;
    draft.landmarks = ensureExpressionLandmarks(draft);
    const parts = ensureMouthPartAnchors(draft);
    if (!draft.upperTeeth) draft.upperTeeth = parts.upperTeeth;
    if (!draft.lowerTeeth) draft.lowerTeeth = parts.lowerTeeth;
    if (!draft.tongue) draft.tongue = parts.tongue;
    updater(draft);
    onChangeSettings(draft);
  };

  const handleToggleEnabled = () => {
    if (!isEnabled) {
      if (!settings) {
        onAutoFit();
      } else {
        commitPatch((d) => {
          d.enabled = true;
        });
      }
      onFrameHead?.();
    } else {
      commitPatch((d) => {
        d.enabled = false;
      });
      onChangeTestPose({ ...DEFAULT_FACE_RIG_TEST_POSE });
    }
  };

  const updateAnchorPosition = (axisIdx: 0 | 1 | 2, val: number) => {
    if (!selectedAnchor) return;
    const v = round3(val);
    commitPatch((d) => {
      if (isExpressionAnchor(selectedAnchor)) {
        const lm = ensureExpressionLandmarks(d);
        d.landmarks = lm;
        const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === selectedAnchor);
        const cur = lm[selectedAnchor];
        if (d.symmetryX && axisIdx === 0) {
          if (meta?.midline) {
            cur.position[0] = 0;
          } else if (selectedAnchor.endsWith('L')) {
            cur.position[0] = Math.max(0.002, v);
          } else if (selectedAnchor.endsWith('R')) {
            cur.position[0] = Math.min(-0.002, v);
          } else {
            cur.position[0] = v;
          }
        } else {
          cur.position[axisIdx] = v;
        }
        if (d.symmetryX && meta?.mirrorPair) {
          lm[meta.mirrorPair].position = [-cur.position[0], cur.position[1], cur.position[2]];
        }
        return;
      }

      if (selectedAnchor === 'eyeL') {
        d.eyeL.position[axisIdx] = d.symmetryX && axisIdx === 0 ? Math.max(0.004, v) : v;
        if (d.symmetryX) {
          d.eyeR.position = [-d.eyeL.position[0], d.eyeL.position[1], d.eyeL.position[2]];
        }
      } else if (selectedAnchor === 'eyeR') {
        d.eyeR.position[axisIdx] = d.symmetryX && axisIdx === 0 ? Math.min(-0.004, v) : v;
        if (d.symmetryX) {
          d.eyeL.position = [-d.eyeR.position[0], d.eyeR.position[1], d.eyeR.position[2]];
        }
      } else if (selectedAnchor === 'upperJawPivot') {
        d.upperJawPivot.position[axisIdx] = d.symmetryX && axisIdx === 0 ? 0 : v;
      } else if (selectedAnchor === 'lowerJawPivot') {
        d.lowerJawPivot.position[axisIdx] = d.symmetryX && axisIdx === 0 ? 0 : v;
      } else if (selectedAnchor === 'upperTeeth') {
        d.upperTeeth!.position[axisIdx] = v;
      } else if (selectedAnchor === 'lowerTeeth') {
        d.lowerTeeth!.position[axisIdx] = v;
      } else if (selectedAnchor === 'tongue') {
        d.tongue!.position[axisIdx] = v;
      } else {
        d.mouthCavity.position[axisIdx] = d.symmetryX && axisIdx === 0 ? 0 : v;
      }
    });
  };

  const handlePinButtonClick = (id: FaceAnchorId, shiftKey: boolean) => {
    if (shiftKey && onSelectAnchors) {
      const exists = activeSelectedList.includes(id);
      const nextIds = exists
        ? activeSelectedList.filter((x) => x !== id)
        : [...activeSelectedList, id];
      const primary =
        nextIds.length === 0 ? null : nextIds.includes(id) ? id : nextIds[0];
      onSelectAnchors(nextIds, primary);
      return;
    }
    if (onSelectAnchors) {
      onSelectAnchors([id], id);
    } else {
      onSelectAnchor(id);
    }
  };

  const handleClearSelection = () => {
    if (onSelectAnchors) onSelectAnchors([], null);
    else onSelectAnchor(null);
  };

  const nudgeSelectedGroup = (axisIdx: 0 | 1 | 2, delta: number) => {
    commitPatch((d) => {
      const lm = ensureExpressionLandmarks(d);
      d.landmarks = lm;
      const handled = new Set<FaceAnchorId>();
      const clampP = (n: number) => round3(Math.max(-0.6, Math.min(0.6, n)));

      for (const id of activeSelectedList) {
        if (handled.has(id)) continue;
        if (id === 'eyeL' || id === 'eyeR') {
          const both = selectedSet.has('eyeL') && selectedSet.has('eyeR');
          if (d.symmetryX && both) {
            const dx = axisIdx === 0 ? delta : 0;
            const dy = axisIdx === 1 ? delta : 0;
            const dz = axisIdx === 2 ? delta : 0;
            const nx = Math.max(0.004, clampP(Math.abs(d.eyeL.position[0]) + dx));
            const ny = clampP(d.eyeL.position[1] + dy);
            const nz = clampP(d.eyeL.position[2] + dz);
            d.eyeL.position = [nx, ny, nz];
            d.eyeR.position = [-nx, ny, nz];
            handled.add('eyeL');
            handled.add('eyeR');
          } else {
            const target = id === 'eyeL' ? d.eyeL : d.eyeR;
            target.position[axisIdx] = clampP(target.position[axisIdx] + delta);
            if (d.symmetryX) {
              if (id === 'eyeL' && target.position[0] < 0.004) target.position[0] = 0.004;
              if (id === 'eyeR' && target.position[0] > -0.004) target.position[0] = -0.004;
              const other = id === 'eyeL' ? d.eyeR : d.eyeL;
              other.position = [-target.position[0], target.position[1], target.position[2]];
              handled.add(id === 'eyeL' ? 'eyeR' : 'eyeL');
            }
            handled.add(id);
          }
        } else if (id === 'upperJawPivot') {
          d.upperJawPivot.position[axisIdx] =
            d.symmetryX && axisIdx === 0 ? 0 : clampP(d.upperJawPivot.position[axisIdx] + delta);
          handled.add(id);
        } else if (id === 'lowerJawPivot') {
          d.lowerJawPivot.position[axisIdx] =
            d.symmetryX && axisIdx === 0 ? 0 : clampP(d.lowerJawPivot.position[axisIdx] + delta);
          handled.add(id);
        } else if (id === 'mouthCavity') {
          d.mouthCavity.position[axisIdx] =
            d.symmetryX && axisIdx === 0 ? 0 : clampP(d.mouthCavity.position[axisIdx] + delta);
          handled.add(id);
        } else if (id === 'upperTeeth') {
          d.upperTeeth!.position[axisIdx] = clampP(d.upperTeeth!.position[axisIdx] + delta);
          handled.add(id);
        } else if (id === 'lowerTeeth') {
          d.lowerTeeth!.position[axisIdx] = clampP(d.lowerTeeth!.position[axisIdx] + delta);
          handled.add(id);
        } else if (id === 'tongue') {
          d.tongue!.position[axisIdx] = clampP(d.tongue!.position[axisIdx] + delta);
          handled.add(id);
        } else if (isExpressionAnchor(id)) {
          const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === id);
          const pairId = meta?.mirrorPair;
          const both = Boolean(pairId && selectedSet.has(pairId));
          if (d.symmetryX && pairId && both) {
            const leftId = id.endsWith('L') ? id : pairId;
            const rightId = id.endsWith('L') ? pairId : id;
            const nx =
              axisIdx === 0
                ? Math.max(0.002, clampP(Math.abs(lm[leftId].position[0]) + delta))
                : Math.max(0.002, Math.abs(lm[leftId].position[0]));
            const ny = axisIdx === 1 ? clampP(lm[leftId].position[1] + delta) : lm[leftId].position[1];
            const nz = axisIdx === 2 ? clampP(lm[leftId].position[2] + delta) : lm[leftId].position[2];
            lm[leftId].position = [nx, ny, nz];
            lm[rightId].position = [-nx, ny, nz];
            handled.add(leftId);
            handled.add(rightId);
          } else {
            const cur = lm[id];
            cur.position[axisIdx] = clampP(cur.position[axisIdx] + delta);
            if (d.symmetryX && meta?.midline) {
              cur.position[0] = 0;
            } else if (d.symmetryX && pairId) {
              if (id.endsWith('L') && cur.position[0] < 0.002) cur.position[0] = 0.002;
              if (id.endsWith('R') && cur.position[0] > -0.002) cur.position[0] = -0.002;
              lm[pairId].position = [-cur.position[0], cur.position[1], cur.position[2]];
              handled.add(pairId);
            }
            handled.add(id);
          }
        }
      }
    });
  };

  const updateAnchorRadius = (val: number) => {
    if (!selectedAnchor) return;
    const v = round3(val);
    commitPatch((d) => {
      if (isExpressionAnchor(selectedAnchor)) {
        const lm = ensureExpressionLandmarks(d);
        d.landmarks = lm;
        const meta = EXPRESSION_LANDMARK_META.find((m) => m.id === selectedAnchor);
        lm[selectedAnchor].radius = v;
        if (d.symmetryX && meta?.mirrorPair) {
          lm[meta.mirrorPair].radius = v;
        }
        return;
      }

      if (selectedAnchor === 'eyeL') {
        d.eyeL.radius = v;
        if (d.symmetryX) d.eyeR.radius = v;
      } else if (selectedAnchor === 'eyeR') {
        d.eyeR.radius = v;
        if (d.symmetryX) d.eyeL.radius = v;
      } else if (selectedAnchor === 'upperJawPivot') {
        d.upperJawPivot.radius = v;
      } else if (selectedAnchor === 'lowerJawPivot') {
        d.lowerJawPivot.radius = v;
      }
    });
  };

  const updateMouthBoxScale = (axisIdx: 0 | 1 | 2, val: number) => {
    if (!selectedAnchor) return;
    const v = round3(val);
    commitPatch((d) => {
      if (selectedAnchor === 'upperTeeth') d.upperTeeth!.scale[axisIdx] = v;
      else if (selectedAnchor === 'lowerTeeth') d.lowerTeeth!.scale[axisIdx] = v;
      else if (selectedAnchor === 'tongue') d.tongue!.scale[axisIdx] = v;
      else d.mouthCavity.scale[axisIdx] = v;
    });
  };

  const updateAnchorRotation = (axisIdx: 0 | 1 | 2, degVal: number) => {
    if (!selectedAnchor) return;
    const deg = Math.round(Math.max(-180, Math.min(180, degVal)) * 10) / 10;
    commitPatch((d) => {
      if (isExpressionAnchor(selectedAnchor)) return;
      const getNextRot = (cur?: [number, number, number]): [number, number, number] => {
        const next: [number, number, number] = cur ? [cur[0], cur[1], cur[2]] : [0, 0, 0];
        next[axisIdx] = deg;
        return next;
      };
      if (selectedAnchor === 'eyeL') {
        const rot = getNextRot(d.eyeL.rotationDeg);
        d.eyeL.rotationDeg = rot;
        if (d.symmetryX) d.eyeR.rotationDeg = mirrorAnchorRotationX(rot);
      } else if (selectedAnchor === 'eyeR') {
        const rot = getNextRot(d.eyeR.rotationDeg);
        d.eyeR.rotationDeg = rot;
        if (d.symmetryX) d.eyeL.rotationDeg = mirrorAnchorRotationX(rot);
      } else if (selectedAnchor === 'upperJawPivot') {
        d.upperJawPivot.rotationDeg = getNextRot(d.upperJawPivot.rotationDeg);
      } else if (selectedAnchor === 'lowerJawPivot') {
        d.lowerJawPivot.rotationDeg = getNextRot(d.lowerJawPivot.rotationDeg);
      } else if (selectedAnchor === 'upperTeeth') {
        d.upperTeeth!.rotationDeg = getNextRot(d.upperTeeth!.rotationDeg);
      } else if (selectedAnchor === 'lowerTeeth') {
        d.lowerTeeth!.rotationDeg = getNextRot(d.lowerTeeth!.rotationDeg);
      } else if (selectedAnchor === 'tongue') {
        d.tongue!.rotationDeg = getNextRot(d.tongue!.rotationDeg);
      } else {
        d.mouthCavity.rotationDeg = getNextRot(d.mouthCavity.rotationDeg);
      }
    });
  };

  const resetAnchorRotation = () => {
    if (!selectedAnchor) return;
    commitPatch((d) => {
      if (isExpressionAnchor(selectedAnchor)) return;
      if (selectedAnchor === 'eyeL') {
        delete d.eyeL.rotationDeg;
        if (d.symmetryX) delete d.eyeR.rotationDeg;
      } else if (selectedAnchor === 'eyeR') {
        delete d.eyeR.rotationDeg;
        if (d.symmetryX) delete d.eyeL.rotationDeg;
      } else if (selectedAnchor === 'upperJawPivot') {
        delete d.upperJawPivot.rotationDeg;
      } else if (selectedAnchor === 'lowerJawPivot') {
        delete d.lowerJawPivot.rotationDeg;
      } else if (selectedAnchor === 'upperTeeth') {
        delete d.upperTeeth!.rotationDeg;
      } else if (selectedAnchor === 'lowerTeeth') {
        delete d.lowerTeeth!.rotationDeg;
      } else if (selectedAnchor === 'tongue') {
        delete d.tongue!.rotationDeg;
      } else {
        delete d.mouthCavity.rotationDeg;
      }
    });
  };

  const currentPos: [number, number, number] = !selectedAnchor
    ? [0, 0, 0]
    : isExpressionAnchor(selectedAnchor)
    ? landmarks[selectedAnchor].position
    : selectedAnchor === 'eyeL'
    ? cfg.eyeL.position
    : selectedAnchor === 'eyeR'
    ? cfg.eyeR.position
    : selectedAnchor === 'upperJawPivot'
    ? cfg.upperJawPivot.position
    : selectedAnchor === 'lowerJawPivot'
    ? cfg.lowerJawPivot.position
    : selectedAnchor === 'upperTeeth'
    ? mouthParts.upperTeeth.position
    : selectedAnchor === 'lowerTeeth'
    ? mouthParts.lowerTeeth.position
    : selectedAnchor === 'tongue'
    ? mouthParts.tongue.position
    : cfg.mouthCavity.position;

  const currentRotDeg: [number, number, number] = !selectedAnchor || isExpressionAnchor(selectedAnchor)
    ? [0, 0, 0]
    : selectedAnchor === 'eyeL'
    ? cfg.eyeL.rotationDeg ?? [0, 0, 0]
    : selectedAnchor === 'eyeR'
    ? cfg.eyeR.rotationDeg ?? [0, 0, 0]
    : selectedAnchor === 'upperJawPivot'
    ? cfg.upperJawPivot.rotationDeg ?? [0, 0, 0]
    : selectedAnchor === 'lowerJawPivot'
    ? cfg.lowerJawPivot.rotationDeg ?? [0, 0, 0]
    : selectedAnchor === 'upperTeeth'
    ? mouthParts.upperTeeth.rotationDeg ?? [0, 0, 0]
    : selectedAnchor === 'lowerTeeth'
    ? mouthParts.lowerTeeth.rotationDeg ?? [0, 0, 0]
    : selectedAnchor === 'tongue'
    ? mouthParts.tongue.rotationDeg ?? [0, 0, 0]
    : cfg.mouthCavity.rotationDeg ?? [0, 0, 0];

  const currentBoxScale: [number, number, number] =
    selectedAnchor === 'upperTeeth'
      ? mouthParts.upperTeeth.scale
      : selectedAnchor === 'lowerTeeth'
      ? mouthParts.lowerTeeth.scale
      : selectedAnchor === 'tongue'
      ? mouthParts.tongue.scale
      : cfg.mouthCavity.scale;

  const currentRadius = !selectedAnchor
    ? 0
    : isExpressionAnchor(selectedAnchor)
    ? landmarks[selectedAnchor].radius
    : selectedAnchor === 'eyeL'
    ? cfg.eyeL.radius
    : selectedAnchor === 'eyeR'
    ? cfg.eyeR.radius
    : selectedAnchor === 'upperJawPivot'
    ? cfg.upperJawPivot.radius
    : selectedAnchor === 'lowerJawPivot'
    ? cfg.lowerJawPivot.radius
    : 0;

  const selectedCoreMeta = selectedAnchor
    ? FACE_ANCHOR_META.find((m) => m.id === selectedAnchor)
    : undefined;
  const selectedExprMeta = isExpressionAnchor(selectedAnchor)
    ? EXPRESSION_LANDMARK_META.find((m) => m.id === selectedAnchor)
    : undefined;
  const selectedHint = !selectedAnchor
    ? 'No pin selected — click any colored pin on the face, drag a marquee box, or pick a pin above.'
    : selectedExprMeta
    ? selectedExprMeta.group === 'brow'
      ? `${selectedExprMeta.label}: blends smoothly across all 3 eyebrow curve points so brows arch, furrow, or droop naturally.`
      : selectedExprMeta.group === 'mouth'
      ? `${selectedExprMeta.label}: connected along the upper and lower lip arches with smooth cheek coupling.`
      : `${selectedExprMeta.label}: controls soft radial ${selectedExprMeta.id.startsWith('cheek') ? 'cheek puff & smile lift' : 'nostril flare'} falloff.`
    : selectedCoreMeta?.hint ?? '';
  const selectedIsCenterLocked =
    cfg.symmetryX &&
    (selectedAnchor === 'upperJawPivot' ||
      selectedAnchor === 'lowerJawPivot' ||
      selectedAnchor === 'mouthCavity' ||
      Boolean(selectedExprMeta?.midline));

  const updateManualTest = (patch: Partial<FaceRigTestPose>) => {
    onChangeTestPose({
      ...testPose,
      active: true,
      talkWave: false,
      ...patch,
    });
  };

  const applyTestPreset = (presetId: string) => {
    const preset = MOOD_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setTestPresetId(presetId);
    const nf = normalizeFaceParams(preset.face);
    const keepAttachMouth = testPose.attachMouth !== false;
    onChangeTestPose({
      ...testPose,
      active: presetId !== 'neutral' || testPose.lowerJawOpen > 0.01,
      talkWave: false,
      eyeOpen: nf.eyeOpen,
      eyeSquint: nf.eyeSquint,
      upperLidOpen: nf.upperLidOpen,
      lowerLidOpen: nf.lowerLidOpen,
      eyeYaw: nf.eyeYaw,
      eyePitch: nf.eyePitch,
      browInner: nf.browInner,
      browMid: nf.browMid,
      browOuter: nf.browOuter,
      mouthCornerY: keepAttachMouth ? nf.mouthCornerY : 0,
      mouthWidth: keepAttachMouth ? nf.mouthWidth : 0,
      upperLipLift: keepAttachMouth ? nf.upperLipLift : 0,
      lowerLipDrop: keepAttachMouth ? nf.lowerLipDrop : 0,
      mouthClose: keepAttachMouth ? nf.mouthClose : 0,
      upperTeethSlide: keepAttachMouth ? nf.upperTeethSlide : 0,
      upperTeethDepth: keepAttachMouth ? nf.upperTeethDepth : 0,
      lowerTeethSlide: keepAttachMouth ? nf.lowerTeethSlide : 0,
      cheekPuff: nf.cheekPuff,
      nostrilFlare: nf.nostrilFlare,
      attachMouth: keepAttachMouth,
    });
  };

  const exprGroups: { title: string; group: 'brow' | 'mouth' | 'noseCheek' }[] = [
    { title: 'Eyebrows (3 curve points per side)', group: 'brow' },
    { title: 'Mouth Curve (12 lip & side-muzzle points)', group: 'mouth' },
    { title: 'Nostrils & Cheeks', group: 'noseCheek' },
  ];

  const exprMorphsEnabled = cfg.enableExpressionMorphs !== false;

  const renderEyeSocketFillCard = (extraCls = '') => {
    const sfL = normalizeEyeSocketFillTransform(cfg.eyeSocketFillL);
    const sfR = normalizeEyeSocketFillTransform(
      cfg.eyeSocketFillR ?? mirrorEyeSocketFillTransformX(sfL)
    );
    const activeSf = socketFillSide === 'R' ? sfR : sfL;
    const updateSf = (
      updater: (draft: {
        offset: [number, number, number];
        scale: [number, number, number];
        rotationDeg: [number, number, number];
      }) => void
    ) => {
      commitPatch((d) => {
        const baseL = normalizeEyeSocketFillTransform(d.eyeSocketFillL);
        const baseR = normalizeEyeSocketFillTransform(
          d.eyeSocketFillR ?? mirrorEyeSocketFillTransformX(baseL)
        );
        if (socketFillSide === 'both') {
          const nextL = normalizeEyeSocketFillTransform(baseL);
          updater(nextL);
          d.eyeSocketFillL = nextL;
          d.eyeSocketFillR = mirrorEyeSocketFillTransformX(nextL);
        } else if (socketFillSide === 'L') {
          const nextL = normalizeEyeSocketFillTransform(baseL);
          updater(nextL);
          d.eyeSocketFillL = nextL;
          if (!d.eyeSocketFillR) d.eyeSocketFillR = baseR;
        } else {
          const nextR = normalizeEyeSocketFillTransform(baseR);
          updater(nextR);
          d.eyeSocketFillR = nextR;
          if (!d.eyeSocketFillL) d.eyeSocketFillL = baseL;
        }
      });
    };

    return (
      <div
        className={`rounded-lg border p-2.5 space-y-2.5 ${
          isVoice
            ? 'border-[#2d584b] bg-[#0e1d18]/80'
            : 'border-slate-200 dark:border-white/[0.1] bg-white/80 dark:bg-white/[0.04]'
        } ${extraCls}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold">Eye Socket Fill</span>
            <button
              type="button"
              onClick={() =>
                commitPatch((d) => {
                  d.showEyeSocketFill = d.showEyeSocketFill === false ? true : false;
                })
              }
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                cfg.showEyeSocketFill !== false ? btnActiveCls : btnIdleCls
              }`}
              title="Fills behind the eyeballs with your skin/eyelid color so socket gaps don't show black holes"
            >
              {cfg.showEyeSocketFill !== false ? 'Filled' : 'Off'}
            </button>
            <button
              type="button"
              onClick={() =>
                commitPatch((d) => {
                  d.showEyeballs = d.showEyeballs === false ? true : false;
                })
              }
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                cfg.showEyeballs === false ? btnActiveCls : btnIdleCls
              }`}
              title="Temporarily hide the eyeballs so you can see straight into the eye sockets and adjust the socket fill"
            >
              {cfg.showEyeballs === false ? 'Show Eyeballs' : 'Hide Eyeballs'}
            </button>
            {cfg.showEyeSocketFill !== false && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    commitPatch((d) => {
                      d.eyeSocketClampToSkin = d.eyeSocketClampToSkin === false ? true : false;
                    })
                  }
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    cfg.eyeSocketClampToSkin !== false ? btnActiveCls : btnIdleCls
                  }`}
                  title="Automatically tucks any edge of the fill cup behind the face skin so it seals black leaks without breaking through the cheek, brow, or nose"
                >
                  {cfg.eyeSocketClampToSkin !== false ? 'Auto-Tuck Behind Skin: ON' : 'Auto-Tuck: OFF'}
                </button>
                <button
                  type="button"
                  onClick={() => setSocketFillAdjustOpen((v) => !v)}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    socketFillAdjustOpen ? btnActiveCls : btnIdleCls
                  }`}
                >
                  {socketFillAdjustOpen ? 'Hide Transform' : 'Move / Scale / Rotate'}
                </button>
              </>
            )}
          </div>
          <span className="font-mono tabular-nums">
            Size {Math.round((cfg.eyeSocketSize ?? 1.32) * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0.6}
          max={1.85}
          step={0.05}
          aria-label="Eye Socket Fill Size"
          disabled={cfg.showEyeSocketFill === false}
          value={cfg.eyeSocketSize ?? 1.32}
          onChange={(e) =>
            commitPatch((d) => {
              d.eyeSocketSize = Number(e.target.value);
            })
          }
          className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
        />

        {cfg.showEyeSocketFill !== false && socketFillAdjustOpen && (
          <div className="space-y-2 pt-1.5 border-t border-black/10 dark:border-white/[0.06]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className={`text-[10px] font-bold uppercase tracking-wider ${subTextCls}`}>
                Move · Scale · Rotate Socket Fill
              </span>
              <div className="flex items-center gap-1">
                {(
                  [
                    ['both', 'Both (Mirror)'],
                    ['L', 'Left'],
                    ['R', 'Right'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setSocketFillSide(id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      socketFillSide === id ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() =>
                    commitPatch((d) => {
                      d.eyeSocketFillL = normalizeEyeSocketFillTransform(
                        DEFAULT_EYE_SOCKET_FILL_TRANSFORM
                      );
                      d.eyeSocketFillR = normalizeEyeSocketFillTransform(
                        DEFAULT_EYE_SOCKET_FILL_TRANSFORM
                      );
                      d.eyeSocketSize = 1.32;
                      d.eyeSocketClampToSkin = true;
                    })
                  }
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                  title="Reset Eye Socket Fill position, scale, and rotation to default"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Move (Offset X / Y / Z) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  [0, 'Move X (Side)', -1.2, 1.2],
                  [1, 'Move Y (Up/Dn)', -1.2, 1.2],
                  [2, 'Move Z (Back/Fwd)', -1.2, 0.8],
                ] as const
              ).map(([axis, label, min, max]) => (
                <label key={label} className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={subTextCls}>{label}</span>
                    <span className="font-mono tabular-nums">
                      {activeSf.offset[axis].toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={0.02}
                    aria-label={`Eye Socket Fill ${label}`}
                    value={activeSf.offset[axis]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSf((draft) => {
                        draft.offset[axis] = val;
                      });
                    }}
                    className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                  />
                </label>
              ))}
            </div>

            {/* Scale (Width X / Height Y / Depth Z) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  [0, 'Scale Width (X)', 0.35, 2.0],
                  [1, 'Scale Height (Y)', 0.35, 2.0],
                  [2, 'Scale Depth (Z)', 0.1, 1.4],
                ] as const
              ).map(([axis, label, min, max]) => (
                <label key={label} className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={subTextCls}>{label}</span>
                    <span className="font-mono tabular-nums">
                      {activeSf.scale[axis].toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={min}
                    max={max}
                    step={0.02}
                    aria-label={`Eye Socket Fill ${label}`}
                    value={activeSf.scale[axis]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSf((draft) => {
                        draft.scale[axis] = val;
                      });
                    }}
                    className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                  />
                </label>
              ))}
            </div>

            {/* Rotate (Pitch X / Yaw Y / Roll Z) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  [0, 'Rotate Pitch (X)'],
                  [1, 'Rotate Yaw (Y)'],
                  [2, 'Rotate Roll (Z)'],
                ] as const
              ).map(([axis, label]) => (
                <label key={label} className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className={subTextCls}>{label}</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(activeSf.rotationDeg[axis])}°
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-65}
                    max={65}
                    step={1}
                    aria-label={`Eye Socket Fill ${label}`}
                    value={activeSf.rotationDeg[axis]}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      updateSf((draft) => {
                        draft.rotationDeg[axis] = val;
                      });
                    }}
                    className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Master Enable & Auto-Fit Header */}
      <div className={surfaceCls}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold tracking-tight">Procedural Facial Rig &amp; Expressions</h4>
            <p className={`text-[11px] mt-0.5 ${subTextCls}`}>
              Spawns eyes, eyelids, skinned jaw bones, teeth, tongue &amp; smooth curved expression blendshapes.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {onFrameHead && (
              <button
                type="button"
                onClick={onFrameHead}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
              >
                <Crosshair size={12} />
                <span>Frame Head</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleEnabled}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                isEnabled ? btnActiveCls : btnIdleCls
              }`}
            >
              {isEnabled ? 'Face Rig Active' : 'Enable Face Rig'}
            </button>
          </div>
        </div>

        {/* Clean Unboxed Diagnostic Metadata Line */}
        {isEnabled && (
          <div className={`mt-2.5 pt-2.5 border-t ${isVoice ? 'border-[#2d584b]' : 'border-slate-200 dark:border-white/[0.08]'} flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tabular-nums ${subTextCls}`}>
            <span>Head: <strong className={isVoice ? 'text-[#f3ead3]' : 'text-slate-900 dark:text-white'}>{stats?.headBoneName ?? 'Searching...'}</strong></span>
            <span aria-hidden="true">·</span>
            <span>Lower Jaw: <strong className={isVoice ? 'text-[#f2b84b]' : 'text-rose-500 dark:text-rose-400'}>{stats?.lowerJawVertexCount ?? 0}v</strong></span>
            <span aria-hidden="true">·</span>
            <span>Upper Jaw: <strong className={isVoice ? 'text-[#f2b84b]' : 'text-amber-600 dark:text-amber-400'}>{stats?.upperJawVertexCount ?? 0}v</strong></span>
            <span aria-hidden="true">·</span>
            <span>Morphs: <strong className={isVoice ? 'text-[#4fb59a]' : 'text-violet-500 dark:text-violet-400'}>{stats?.bakedMorphCount ?? 0}</strong></span>
          </div>
        )}
      </div>

      {/* Guided Surface Dot & Curve Auto-Insert */}
      {onChangeFacePickMode && (
        <div className={`${surfaceCls} space-y-2.5`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h5 className="text-[11px] font-bold uppercase tracking-wider">Guided Eye &amp; Mouth Auto-Insert</h5>
              <p className={`text-[11px] mt-0.5 ${subTextCls}`}>
                Place socket dots for eyeballs and draw top/bottom tooth curves directly on the 3D head.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onChangeFacePickMode('idle');
                  onAutoFit();
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${btnIdleCls}`}
              >
                <Sparkles size={11} />
                <span>Auto-Fit All</span>
              </button>
              {canUndoAutoFit && onClearAutoFit && (
                <button
                  type="button"
                  onClick={onClearAutoFit}
                  title="Undo the last Auto-Fit All move"
                  className={`px-2 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${btnIdleCls}`}
                >
                  <RotateCcw size={11} />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {/* Step 1: Eye Socket Dots */}
            <div className={`rounded-lg border p-2 space-y-1.5 ${isVoice ? 'border-[#2d584b] bg-[#0e1d18]/60' : 'border-slate-200 dark:border-white/[0.08] bg-white/70 dark:bg-[#171B26]'}`}>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold">1. Eye Sockets</span>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onChangeFacePickMode(facePickMode === 'eyeL' ? 'idle' : 'eyeL')}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 ${
                      facePickMode === 'eyeL' ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    {eyePicks?.eyeLWorld ? '✓ Left Eye' : 'Mark Left Eye'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeFacePickMode(facePickMode === 'eyeR' ? 'idle' : 'eyeR')}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 ${
                      facePickMode === 'eyeR' ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    {eyePicks?.eyeRWorld ? '✓ Right Eye' : 'Mark Right Eye'}
                  </button>
                  <button
                    type="button"
                    disabled={!eyePicks?.eyeLWorld && !eyePicks?.eyeRWorld}
                    onClick={() => onAutoInsertEyes?.()}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 disabled:opacity-40 ${
                      isVoice
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-cyan-600 text-white hover:bg-cyan-500'
                    }`}
                  >
                    Fit Eyes
                  </button>
                  {(eyePicks?.eyeLWorld || eyePicks?.eyeRWorld || canUndoEyeFit) && (
                    <button
                      type="button"
                      onClick={() => onClearEyePicks?.()}
                      title={canUndoEyeFit ? 'Undo Fit Eyes and clear socket markers' : 'Clear eye socket markers'}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${btnIdleCls}`}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <p className={`text-[11px] ${subTextCls}`}>
                {facePickMode === 'eyeL'
                  ? 'Click center of Left Eye socket on the 3D face now.'
                  : facePickMode === 'eyeR'
                  ? 'Click center of Right Eye socket on the 3D face now.'
                  : 'Place 1 dot (X-Sym mirrors) or 2 dots, then press Fit Eyes to size & seat eyeballs to socket rims.'}
              </p>
            </div>

            {/* Step 2: Top & Bottom Teeth Curves -> Teeth + Tongue + Lip Curve */}
            <div className={`rounded-lg border p-2 space-y-1.5 ${isVoice ? 'border-[#2d584b] bg-[#0e1d18]/60' : 'border-slate-200 dark:border-white/[0.08] bg-white/70 dark:bg-[#171B26]'}`}>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold">2. Teeth &amp; Tongue Arch</span>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeFacePickMode(facePickMode === 'upperTeeth' ? 'idle' : 'upperTeeth')
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 ${
                      facePickMode === 'upperTeeth' ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    {upperArchCount > 0 ? `Top Teeth (${upperArchCount})` : 'Draw Top Teeth'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeFacePickMode(facePickMode === 'lowerTeeth' ? 'idle' : 'lowerTeeth')
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 ${
                      facePickMode === 'lowerTeeth' ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    {lowerArchCount > 0 ? `Bottom Teeth (${lowerArchCount})` : 'Draw Bottom Teeth'}
                  </button>
                  <button
                    type="button"
                    disabled={upperArchCount < 2 && lowerArchCount < 2}
                    onClick={() => onAutoInsertMouth?.()}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 disabled:opacity-40 ${
                      isVoice
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-[#7C5CFF] text-white hover:bg-[#6A48F5]'
                    }`}
                  >
                    Auto-Insert Teeth &amp; Tongue
                  </button>
                  {(upperArchCount > 0 || lowerArchCount > 0 || canUndoMouthFit) && (
                    <button
                      type="button"
                      onClick={() => onClearArchPicks?.()}
                      title={canUndoMouthFit ? 'Undo Auto-Insert Teeth & Tongue and clear curves' : 'Clear mouth arch curves'}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 ${btnIdleCls}`}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <p className={`text-[11px] ${subTextCls}`}>
                {facePickMode === 'upperTeeth'
                  ? 'Drag or click points across the upper lip/gum line.'
                  : facePickMode === 'lowerTeeth'
                  ? 'Drag or click points across the lower lip/gum line.'
                  : 'Trace Top Teeth and Bottom Teeth curves (2+ pts each) — tongue seats neatly just behind bottom teeth.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {isEnabled && (
        <>
          {/* 1. Interactive 3D Face Anchors & Expression Landmarks */}
          <div className={`${surfaceCls} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setAnchorTab('core');
                    if (selectedAnchor && isExpressionAnchor(selectedAnchor)) onSelectAnchor('eyeL');
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                    anchorTab === 'core' ? btnActiveCls : btnIdleCls
                  }`}
                >
                  Core Rig (8)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnchorTab('expressions');
                    if (selectedAnchor && !isExpressionAnchor(selectedAnchor)) onSelectAnchor('browMidL');
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                    anchorTab === 'expressions' ? btnActiveCls : btnIdleCls
                  }`}
                >
                  Expression Pins ({EXPRESSION_LANDMARK_IDS.length})
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('translate')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    gizmoMode === 'translate' ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Move size={11} />
                  <span>Move</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('rotate')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    gizmoMode === 'rotate' ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <RotateCw size={11} />
                  <span>Rotate</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeGizmoMode('scale')}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    gizmoMode === 'scale' ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Maximize2 size={11} />
                  <span>Scale</span>
                </button>
                {onToggleFaceMarqueeMode && (
                  <button
                    type="button"
                    onClick={onToggleFaceMarqueeMode}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                      faceMarqueeMode ? btnActiveCls : btnIdleCls
                    }`}
                    title="Drag a 2D marquee box in the 3D view to select multiple pins (e.g. eyes + brows) and move them together. Tip: Shift+Drag also marquee-selects anytime."
                  >
                    <BoxSelect size={11} />
                    <span>{hasMultiSelection ? `Marquee (${activeSelectedList.length})` : 'Marquee'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    commitPatch((d) => {
                      d.symmetryX = !d.symmetryX;
                      if (d.symmetryX) {
                        d.eyeR = {
                          position: [-Math.abs(d.eyeL.position[0]), d.eyeL.position[1], d.eyeL.position[2]],
                          radius: d.eyeL.radius,
                          ...(d.eyeL.rotationDeg
                            ? { rotationDeg: mirrorAnchorRotationX(d.eyeL.rotationDeg) }
                            : {}),
                        };
                        d.eyeL.position[0] = Math.abs(d.eyeL.position[0]);
                        d.upperJawPivot.position[0] = 0;
                        d.lowerJawPivot.position[0] = 0;
                        d.mouthCavity.position[0] = 0;
                        const lm = ensureExpressionLandmarks(d);
                        d.landmarks = lm;
                        for (const meta of EXPRESSION_LANDMARK_META) {
                          if (meta.midline) {
                            lm[meta.id].position[0] = 0;
                          } else if (meta.id.endsWith('L') && meta.mirrorPair) {
                            lm[meta.id].position[0] = Math.abs(lm[meta.id].position[0]);
                            lm[meta.mirrorPair].position = [
                              -lm[meta.id].position[0],
                              lm[meta.id].position[1],
                              lm[meta.id].position[2],
                            ];
                            lm[meta.mirrorPair].radius = lm[meta.id].radius;
                          }
                        }
                      }
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    cfg.symmetryX ? btnActiveCls : btnIdleCls
                  }`}
                  title="Mirror left & right pins symmetrically across X=0 (e.g. moving right cheek mirrors left cheek)"
                >
                  <FlipHorizontal2 size={11} />
                  <span>X Mirror</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commitPatch((d) => {
                      const nextLive = !(d.liveSnapToMesh === true);
                      d.liveSnapToMesh = nextLive;
                      d.snapToMesh = nextLive;
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    snapToMeshEnabled ? btnActiveCls : btnIdleCls
                  }`}
                  title="Auto Snap while dragging: keep OFF to move pins freely and smoothly, then click Snap to Mesh when finished"
                >
                  <Magnet size={11} />
                  <span>{snapToMeshEnabled ? 'Auto Snap: On' : 'Auto Snap'}</span>
                </button>
                {onSnapSelectedToMesh && (
                  <button
                    type="button"
                    onClick={() => {
                      const exprTargets = activeSelectedList.filter((id) =>
                        isExpressionAnchor(id)
                      );
                      onSnapSelectedToMesh(exprTargets);
                    }}
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
                    title={
                      activeSelectedList.some((id) => isExpressionAnchor(id))
                        ? 'Snap the selected expression pin(s) onto the nearest point on the head mesh'
                        : 'Snap all expression pins (mouth, brows, nostrils, cheeks) onto the head mesh'
                    }
                  >
                    <Magnet size={11} />
                    <span>
                      {activeSelectedList.some((id) => isExpressionAnchor(id))
                        ? 'Snap to Mesh'
                        : 'Snap All Pins'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleGuides}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    showGuides ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Eye size={11} />
                  <span>{showGuides ? 'Guides On' : 'Guides Off'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!showGuides) onToggleGuides();
                    commitPatch((d) => {
                      d.isolateSelectedGuide = !d.isolateSelectedGuide;
                    });
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    cfg.isolateSelectedGuide ? btnActiveCls : btnIdleCls
                  }`}
                  title="Toggle between showing all facial pins or only the selected pin(s)"
                >
                  <Crosshair size={11} />
                  <span>{cfg.isolateSelectedGuide ? 'Selected Only' : 'All Pins'}</span>
                </button>
                <label
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    cfg.showWireframe ? btnActiveCls : btnIdleCls
                  }`}
                  title="Show the wireframe influence globe for Upper/Lower Jaw skinning weight & Expression Pin blend radius"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(cfg.showWireframe)}
                    onChange={(e) =>
                      commitPatch((d) => {
                        d.showWireframe = e.target.checked;
                      })
                    }
                    className={`size-3 rounded cursor-pointer ${accentRangeCls}`}
                  />
                  <span>Wire Mesh</span>
                </label>
                <button
                  type="button"
                  onClick={onAutoFit}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
                  title="Re-estimate all anchors and surface landmarks from the Head mesh"
                >
                  <Sparkles size={11} />
                  <span>Auto-Fit</span>
                </button>
              </div>
            </div>

            {hasMultiSelection && (
              <div
                className={`rounded-lg px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] border ${
                  isVoice
                    ? 'bg-[#0e1d18] border-[#f2b84b]/60 text-[#f3ead3]'
                    : 'bg-amber-50 dark:bg-amber-500/10 border-amber-300 dark:border-amber-400/40 text-amber-950 dark:text-amber-100'
                }`}
              >
                <div className="flex items-center gap-1.5 font-bold">
                  <BoxSelect size={12} className="text-amber-500 shrink-0" />
                  <span>{activeSelectedList.length} pins selected</span>
                  <span className={`font-normal ${subTextCls}`}>· Drag 3D gizmo to move group</span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => nudgeSelectedGroup(1, 0.008)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                    title="Nudge selected pins up (+Y)"
                  >
                    Y+
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedGroup(1, -0.008)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                    title="Nudge selected pins down (-Y)"
                  >
                    Y-
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedGroup(2, 0.008)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                    title="Nudge selected pins forward (+Z)"
                  >
                    Z+
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedGroup(2, -0.008)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                    title="Nudge selected pins back (-Z)"
                  >
                    Z-
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedGroup(0, 0.008)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                    title="Nudge selected pins outward / +X"
                  >
                    X+
                  </button>
                  <button
                    type="button"
                    onClick={() => nudgeSelectedGroup(0, -0.008)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                    title="Nudge selected pins inward / -X"
                  >
                    X-
                  </button>
                  {onSnapSelectedToMesh && (
                    <button
                      type="button"
                      onClick={() => onSnapSelectedToMesh(activeSelectedList)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${btnIdleCls}`}
                      title="Snap selected expression pins onto the nearest point on the head mesh"
                    >
                      <Magnet size={10} />
                      <span>Snap to Mesh</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                  >
                    Deselect
                  </button>
                </div>
              </div>
            )}

            {anchorTab === 'core' ? (
              <div className="flex flex-wrap gap-1.5">
                {FACE_ANCHOR_META.map((anchor) => {
                  const isPrimary = selectedAnchor === anchor.id;
                  const isInGroup = selectedSet.has(anchor.id);
                  const multiCls =
                    !isPrimary && isInGroup
                      ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-400'
                      : isPrimary
                      ? btnActiveCls
                      : btnIdleCls;
                  return (
                    <button
                      key={anchor.id}
                      type="button"
                      onClick={(e) => handlePinButtonClick(anchor.id, e.shiftKey)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-left inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${multiCls}`}
                      title="Click to select · Shift+Click to add/remove from multi-selection"
                    >
                      <span
                        className="inline-block size-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: anchor.color }}
                        aria-hidden="true"
                      />
                      <span>{anchor.shortLabel}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => {
                    setSocketFillTopOpen((v) => !v);
                    setSocketFillAdjustOpen(true);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-left inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                    showSocketFillAtTop ? btnActiveCls : btnIdleCls
                  }`}
                  title="Open Eye Socket Fill Move, Scale, Rotate, and Auto-Tuck controls right here"
                >
                  <span
                    className="inline-block size-2.5 rounded-full shrink-0 border border-black/25"
                    style={{ backgroundColor: cfg.eyelidColor }}
                    aria-hidden="true"
                  />
                  <span>Socket Fill</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {exprGroups.map(({ title, group }) => {
                  const items = EXPRESSION_LANDMARK_META.filter((m) => m.group === group);
                  const groupSnapLabel =
                    group === 'mouth'
                      ? 'Snap Mouth'
                      : group === 'brow'
                      ? 'Snap Brows'
                      : 'Snap Group';
                  return (
                    <div key={group} className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className={`text-[10px] font-bold uppercase tracking-wider ${subTextCls}`}>
                          {title}
                        </div>
                        {onSnapSelectedToMesh && (
                          <button
                            type="button"
                            onClick={() => onSnapSelectedToMesh(items.map((m) => m.id))}
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
                            title={`Snap all ${group === 'mouth' ? 'mouth & lip' : group === 'brow' ? 'eyebrow' : 'nostril & cheek'} pins onto the head mesh`}
                          >
                            <Magnet size={9} />
                            <span>{groupSnapLabel}</span>
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                        {items.map((lm) => {
                          const isPrimary = selectedAnchor === lm.id;
                          const isInGroup = selectedSet.has(lm.id);
                          const multiCls =
                            !isPrimary && isInGroup
                              ? 'bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-400'
                              : isPrimary
                              ? btnActiveCls
                              : btnIdleCls;
                          return (
                            <button
                              key={lm.id}
                              type="button"
                              onClick={(e) => handlePinButtonClick(lm.id, e.shiftKey)}
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold text-left inline-flex items-center gap-1.5 transition-colors whitespace-nowrap truncate ${multiCls}`}
                              title="Click to select · Shift+Click to add/remove from multi-selection"
                            >
                              <span
                                className="inline-block size-2 rounded-full shrink-0"
                                style={{ backgroundColor: lm.colorHex }}
                                aria-hidden="true"
                              />
                              <span className="truncate">{lm.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className={`text-[11px] ${subTextCls}`}>{selectedHint}</p>
              <div className="flex items-center gap-1.5">
                {!hasMultiSelection && onSnapSelectedToMesh && isExpressionAnchor(selectedAnchor) && (
                  <button
                    type="button"
                    onClick={() => onSnapSelectedToMesh([selectedAnchor])}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
                    title="Snap this pin directly onto the nearest surface point of the head mesh"
                  >
                    <Magnet size={10} />
                    <span>Snap Pin to Mesh</span>
                  </button>
                )}
                {!hasMultiSelection && selectedAnchor && (
                  <button
                    type="button"
                    onClick={handleClearSelection}
                    className={`px-2 py-0.5 rounded-lg text-[10px] font-bold whitespace-nowrap ${btnIdleCls}`}
                    title="Deselect the active pin (you can also click off the face or press Esc)"
                  >
                    Deselect
                  </button>
                )}
              </div>
            </div>

            {/* Position & Radius/Scale Sliders for Selected Anchor */}
            {selectedAnchor && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 pt-1">
              {(
                [
                  ['X (Left / Right)', 0, -0.35, 0.35],
                  ['Y (Down / Up)', 1, -0.35, 0.45],
                  ['Z (Back / Front)', 2, -0.25, 0.55],
                ] as const
              ).map(([label, idx, min, max]) => {
                const lockedCenter = selectedIsCenterLocked && idx === 0;
                return (
                  <label key={label} className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>{label}</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {currentPos[idx].toFixed(3)}m
                      </span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={0.002}
                      disabled={lockedCenter}
                      value={currentPos[idx]}
                      onChange={(e) => updateAnchorPosition(idx, Number(e.target.value))}
                      className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                    />
                  </label>
                );
              })}

              {!isMouthBoxAnchor(selectedAnchor) ? (
                <label className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={subTextCls}>
                      {selectedAnchor === 'eyeL' || selectedAnchor === 'eyeR'
                        ? 'Eye Radius'
                        : isExpressionAnchor(selectedAnchor)
                        ? 'Curve Blend Radius'
                        : 'Skin Influence Radius'}
                    </span>
                    <span className="font-mono tabular-nums font-semibold">
                      {currentRadius.toFixed(3)}m
                    </span>
                  </div>
                  <input
                    type="range"
                    min={
                      selectedAnchor === 'eyeL' || selectedAnchor === 'eyeR'
                        ? 0.008
                        : isExpressionAnchor(selectedAnchor)
                        ? 0.012
                        : 0.025
                    }
                    max={
                      selectedAnchor === 'eyeL' || selectedAnchor === 'eyeR'
                        ? 0.14
                        : isExpressionAnchor(selectedAnchor)
                        ? 0.22
                        : 0.42
                    }
                    step={0.002}
                    value={currentRadius}
                    onChange={(e) => updateAnchorRadius(Number(e.target.value))}
                    className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                  />
                </label>
              ) : (
                <>
                  {(
                    [
                      ['Width (X)', 0, 0.015, 0.28],
                      ['Height (Y)', 1, 0.012, 0.22],
                      ['Depth (Z)', 2, 0.015, 0.28],
                    ] as const
                  ).map(([axisLabel, idx, min, max]) => {
                    const partPrefix =
                      selectedAnchor === 'upperTeeth'
                        ? 'Top Teeth'
                        : selectedAnchor === 'lowerTeeth'
                        ? 'Bottom Teeth'
                        : selectedAnchor === 'tongue'
                        ? 'Tongue'
                        : 'Cavity';
                    return (
                      <label key={axisLabel} className="block space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={subTextCls}>
                            {partPrefix} {axisLabel}
                          </span>
                          <span className="font-mono tabular-nums font-semibold">
                            {currentBoxScale[idx].toFixed(3)}m
                          </span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          step={0.002}
                          value={currentBoxScale[idx]}
                          onChange={(e) => updateMouthBoxScale(idx, Number(e.target.value))}
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </label>
                    );
                  })}
                </>
              )}

              {!isExpressionAnchor(selectedAnchor) && (
                <div className={`sm:col-span-2 pt-2 border-t ${isVoice ? 'border-[#2d584b]' : 'border-slate-200 dark:border-white/[0.08]'} space-y-1.5`}>
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className={`text-[11px] font-semibold ${subTextCls}`}>
                      Rotation (Pitch / Yaw / Roll)
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(currentRotDeg[0] !== 0 ||
                        currentRotDeg[1] !== 0 ||
                        currentRotDeg[2] !== 0) && (
                        <button
                          type="button"
                          onClick={resetAnchorRotation}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${btnIdleCls}`}
                        >
                          Zero Rotation
                        </button>
                      )}
                      {(selectedAnchor === 'upperTeeth' ||
                        selectedAnchor === 'lowerTeeth' ||
                        selectedAnchor === 'tongue') && (
                        <>
                          <button
                            type="button"
                            onClick={() => updateAnchorPosition(0, 0)}
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${btnIdleCls}`}
                          >
                            Center X
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              commitPatch((d) => {
                                const derived = deriveMouthPartAnchors(d);
                                if (selectedAnchor === 'upperTeeth') d.upperTeeth = derived.upperTeeth;
                                else if (selectedAnchor === 'lowerTeeth') d.lowerTeeth = derived.lowerTeeth;
                                else if (selectedAnchor === 'tongue') d.tongue = derived.tongue;
                              })
                            }
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${btnIdleCls}`}
                          >
                            Reset to Mouth Cavity
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-3 gap-y-1.5">
                    {(
                      [
                        ['Pitch (X)', 0],
                        ['Yaw (Y)', 1],
                        ['Roll (Z)', 2],
                      ] as const
                    ).map(([axisLabel, idx]) => (
                      <label key={axisLabel} className="block space-y-0.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className={subTextCls}>{axisLabel}</span>
                          <span className="font-mono tabular-nums font-semibold">
                            {currentRotDeg[idx].toFixed(0)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={currentRotDeg[idx]}
                          onChange={(e) => updateAnchorRotation(idx, Number(e.target.value))}
                          className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}
            </div>
            )}

            {/* Direct Eye Socket Fill controls right at the top when Eye_L, Eye_R, or Socket Fill is active */}
            {showSocketFillAtTop && renderEyeSocketFillCard('mt-2')}
          </div>

          {/* 2. Attachments, Expression Morphs, Eye Styling & Gaze Controller */}
          <div className={`${surfaceCls} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">Eyes, Mouth &amp; Expression Morphs</span>
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    ['showEyes', 'Eyes & Lids'],
                    ['showMouthInternals', 'Teeth & Tongue'],
                    ['enableJawSkinning', 'Jaw Bones'],
                    ['autoBlink', 'Auto-Blink'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() =>
                      commitPatch((d) => {
                        d[key] = !d[key];
                      })
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                      cfg[key] ? btnActiveCls : btnIdleCls
                    }`}
                  >
                    {label}
                  </button>
                ))}
                {cfg.showEyes && (
                  <button
                    type="button"
                    onClick={() =>
                      commitPatch((d) => {
                        d.showEyeballs = d.showEyeballs === false ? true : false;
                      })
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                      cfg.showEyeballs === false ? btnActiveCls : btnIdleCls
                    }`}
                    title="Hide just the eyeball spheres so you can inspect and adjust the eye sockets behind them"
                  >
                    {cfg.showEyeballs === false ? 'Show Eyeballs' : 'Hide Eyeballs'}
                  </button>
                )}
                {cfg.showMouthInternals && (
                  <button
                    type="button"
                    onClick={() =>
                      commitPatch((d) => {
                        d.showMouthCavity = d.showMouthCavity === false ? true : false;
                      })
                    }
                    className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                      cfg.showMouthCavity !== false ? btnActiveCls : btnIdleCls
                    }`}
                    title="Dark backdrop dome behind the teeth — turn off if your character model already has a sculpted hollow mouth"
                  >
                    Mouth Dome
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    commitPatch((d) => {
                      d.enableExpressionMorphs = d.enableExpressionMorphs === false ? true : false;
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                    exprMorphsEnabled ? btnActiveCls : btnIdleCls
                  }`}
                >
                  Expression Morphs
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Iris Show/Hide, Color & Size */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className={subTextCls}>Iris</span>
                    <button
                      type="button"
                      onClick={() =>
                        commitPatch((d) => {
                          d.showIris = d.showIris === false ? true : false;
                        })
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        cfg.showIris !== false ? btnActiveCls : btnIdleCls
                      }`}
                    >
                      {cfg.showIris !== false ? 'Visible' : 'Hidden'}
                    </button>
                  </div>
                  <div className={`flex items-center gap-1 ${cfg.showIris === false ? 'opacity-40 pointer-events-none' : ''}`}>
                    {IRIS_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Iris ${hex}`}
                        onClick={() =>
                          commitPatch((d) => {
                            d.irisColor = hex;
                          })
                        }
                        className={`size-4 rounded-full border ${
                          cfg.irisColor.toLowerCase() === hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-black/25'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom iris color"
                      value={cfg.irisColor}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.irisColor = e.target.value;
                        })
                      }
                      className="size-5 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>
                <label className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={subTextCls}>Iris Size</span>
                    <span className="font-mono tabular-nums">
                      {Math.round((cfg.irisSize ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.45}
                    max={1.65}
                    step={0.05}
                    value={cfg.irisSize ?? 1.0}
                    onChange={(e) =>
                      commitPatch((d) => {
                        d.irisSize = Number(e.target.value);
                      })
                    }
                    className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                  />
                </label>
              </div>

              {/* Pupil Show/Hide, Color & Size */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className={subTextCls}>Pupil</span>
                    <button
                      type="button"
                      onClick={() =>
                        commitPatch((d) => {
                          d.showPupil = d.showPupil === false ? true : false;
                        })
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        cfg.showPupil !== false ? btnActiveCls : btnIdleCls
                      }`}
                    >
                      {cfg.showPupil !== false ? 'Visible' : 'Hidden'}
                    </button>
                  </div>
                  <div className={`flex items-center gap-1 ${cfg.showPupil === false ? 'opacity-40 pointer-events-none' : ''}`}>
                    {PUPIL_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Pupil ${hex}`}
                        onClick={() =>
                          commitPatch((d) => {
                            d.pupilColor = hex;
                          })
                        }
                        className={`size-4 rounded-full border ${
                          (cfg.pupilColor ?? '#090A0F').toLowerCase() === hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-black/25'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom pupil color"
                      value={cfg.pupilColor ?? '#090A0F'}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.pupilColor = e.target.value;
                        })
                      }
                      className="size-5 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>
                <label className="block space-y-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={subTextCls}>Pupil Size</span>
                    <span className="font-mono tabular-nums">{Math.round(cfg.pupilSize * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={0.85}
                    step={0.02}
                    disabled={cfg.showPupil === false}
                    value={cfg.pupilSize}
                    onChange={(e) =>
                      commitPatch((d) => {
                        d.pupilSize = Number(e.target.value);
                      })
                    }
                    className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                  />
                </label>
              </div>

              {/* Main Skin / Eyelid Color & Socket Fill */}
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={subTextCls}>Main Skin / Eyelid Color</span>
                  <div className="flex items-center gap-1">
                    {EYELID_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        aria-label={`Eyelid ${hex}`}
                        onClick={() =>
                          commitPatch((d) => {
                            d.eyelidColor = hex;
                          })
                        }
                        className={`size-4 rounded-full border ${
                          cfg.eyelidColor.toLowerCase() === hex.toLowerCase()
                            ? 'border-white scale-110'
                            : 'border-black/25'
                        }`}
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom eyelid and socket skin color"
                      value={cfg.eyelidColor}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.eyelidColor = e.target.value;
                        })
                      }
                      className="size-5 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>

                {!showSocketFillAtTop && renderEyeSocketFillCard('sm:col-span-2')}
              </div>

              {/* Independent Upper & Lower Eyelid Rest Calibration & Visibility */}
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className={subTextCls}>Upper Lid Rest</span>
                      <button
                        type="button"
                        onClick={() =>
                          commitPatch((d) => {
                            d.showUpperLid = d.showUpperLid === false ? true : false;
                          })
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          cfg.showUpperLid !== false ? btnActiveCls : btnIdleCls
                        }`}
                      >
                        {cfg.showUpperLid !== false ? 'Visible' : 'Hidden'}
                      </button>
                    </div>
                    <span className="font-mono tabular-nums">
                      {Math.round((cfg.upperLidRest ?? 1.0) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.02}
                    aria-label="Upper Lid Rest"
                    disabled={cfg.showUpperLid === false}
                    value={cfg.upperLidRest ?? 1.0}
                    onChange={(e) =>
                      commitPatch((d) => {
                        d.upperLidRest = Number(e.target.value);
                      })
                    }
                    className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className={subTextCls}>Lower Lid Rest</span>
                      <button
                        type="button"
                        onClick={() =>
                          commitPatch((d) => {
                            d.showLowerLid = d.showLowerLid === false ? true : false;
                          })
                        }
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          cfg.showLowerLid !== false ? btnActiveCls : btnIdleCls
                        }`}
                      >
                        {cfg.showLowerLid !== false ? 'Visible' : 'Hidden'}
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.lowerLidRest ?? 1.0) * 100)}%
                      </span>
                      {((cfg.upperLidRest ?? 1.0) !== 1.0 ||
                        (cfg.lowerLidRest ?? 1.0) !== 1.0 ||
                        cfg.showUpperLid === false ||
                        cfg.showLowerLid === false) && (
                        <button
                          type="button"
                          onClick={() =>
                            commitPatch((d) => {
                              d.showUpperLid = true;
                              d.showLowerLid = true;
                              d.upperLidRest = 1.0;
                              d.lowerLidRest = 1.0;
                            })
                          }
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                        >
                          Reset Lids
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.02}
                    aria-label="Lower Lid Rest"
                    disabled={cfg.showLowerLid === false}
                    value={cfg.lowerLidRest ?? 1.0}
                    onChange={(e) =>
                      commitPatch((d) => {
                        d.lowerLidRest = Number(e.target.value);
                      })
                    }
                    className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                  />
                </div>
              </div>

              {/* Gaze Mode */}
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className={subTextCls}>Gaze Tracking</span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      ['camera', 'Camera'],
                      ['target', 'Speaker'],
                      ['manual', 'Manual'],
                    ] as [FaceGazeMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        commitPatch((d) => {
                          d.gazeMode = mode;
                        })
                      }
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${
                        cfg.gazeMode === mode ? btnActiveCls : btnIdleCls
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Teeth Style, Buck Teeth & Mouth Colors */}
            {cfg.showMouthInternals && (
              <div
                className={`pt-2.5 border-t ${
                  isVoice ? 'border-[#2d584b]' : 'border-slate-200 dark:border-white/[0.08]'
                } space-y-2.5`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold">Teeth Style &amp; Mouth Colors</span>
                  <div className="flex flex-wrap items-center gap-1">
                    {(
                      [
                        ['upperTeeth', 'Place Top Teeth'],
                        ['lowerTeeth', 'Place Bottom Teeth'],
                        ['tongue', 'Place Tongue'],
                      ] as const
                    ).map(([anchorId, label]) => (
                      <button
                        key={anchorId}
                        type="button"
                        onClick={() => {
                          setAnchorTab('core');
                          onSelectAnchor(anchorId);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                          selectedAnchor === anchorId ? btnActiveCls : btnIdleCls
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={subTextCls}>Top Teeth Style</span>
                    <select
                      value={cfg.upperTeethStyle ?? 'rounded'}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.upperTeethStyle = e.target.value as ProceduralTeethStyle;
                        })
                      }
                      className={selectCls}
                    >
                      {PROCEDURAL_TEETH_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={subTextCls}>Bottom Teeth Style</span>
                    <select
                      value={cfg.lowerTeethStyle ?? 'rounded'}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.lowerTeethStyle = e.target.value as ProceduralTeethStyle;
                        })
                      }
                      className={selectCls}
                    >
                      {PROCEDURAL_TEETH_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Upper Teeth Gap</span>
                      <span className="font-mono tabular-nums">
                        {(cfg.upperTeethGap ?? 1).toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.05}
                      value={cfg.upperTeethGap ?? 1}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.upperTeethGap = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Lower Teeth Gap</span>
                      <span className="font-mono tabular-nums">
                        {(cfg.lowerTeethGap ?? 1).toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.5}
                      step={0.05}
                      value={cfg.lowerTeethGap ?? 1}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.lowerTeethGap = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>
                </div>

                {((cfg.upperTeethStyle ?? 'rounded') === 'buck' ||
                  (cfg.lowerTeethStyle ?? 'rounded') === 'buck') && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Buck Teeth Size</span>
                        <span className="font-mono tabular-nums">
                          {(cfg.buckTeethSize ?? 1.15).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={1.8}
                        step={0.05}
                        value={cfg.buckTeethSize ?? 1.15}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.buckTeethSize = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Buck Top Root Width</span>
                        <span className="font-mono tabular-nums">
                          {(cfg.buckTeethTopWidth ?? 0.9).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={1.6}
                        step={0.05}
                        value={cfg.buckTeethTopWidth ?? 0.9}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.buckTeethTopWidth = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Buck Bottom Tip Width</span>
                        <span className="font-mono tabular-nums">
                          {(cfg.buckTeethBottomWidth ?? 1.08).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={1.6}
                        step={0.05}
                        value={cfg.buckTeethBottomWidth ?? 1.08}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.buckTeethBottomWidth = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </label>
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Buck End Flatness</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums">
                            {Math.round((cfg.buckTeethFlatness ?? 0) * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              commitPatch((d) => {
                                d.buckTeethFlatness = (d.buckTeethFlatness ?? 0) >= 0.95 ? 0 : 1;
                              })
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              (cfg.buckTeethFlatness ?? 0) >= 0.95 ? btnActiveCls : btnIdleCls
                            }`}
                          >
                            {(cfg.buckTeethFlatness ?? 0) >= 0.95 ? 'Flat' : 'Flatten'}
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        aria-label="Buck End Flatness"
                        value={cfg.buckTeethFlatness ?? 0}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.buckTeethFlatness = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>
                  </div>
                )}

                {(['fangs', 'canine', 'stripsAndCanine'].includes(cfg.upperTeethStyle ?? 'rounded') ||
                  ['fangs', 'canine', 'stripsAndCanine'].includes(cfg.lowerTeethStyle ?? 'rounded')) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
                    <div className="space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Fang Sharpness (Dull ↔ Sharp)</span>
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono tabular-nums">
                            {Math.round((cfg.fangSharpness ?? 0.7) * 100)}%
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              commitPatch((d) => {
                                d.fangSharpness = (d.fangSharpness ?? 0.7) >= 0.5 ? 0 : 1;
                              })
                            }
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              (cfg.fangSharpness ?? 0.7) < 0.25 ? btnActiveCls : btnIdleCls
                            }`}
                            title="Toggle between dull rounded fangs and razor-sharp pointed fangs"
                          >
                            {(cfg.fangSharpness ?? 0.7) < 0.25 ? 'Dull' : (cfg.fangSharpness ?? 0.7) > 0.85 ? 'Sharp' : 'Toggle'}
                          </button>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        aria-label="Fang Sharpness"
                        value={cfg.fangSharpness ?? 0.7}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.fangSharpness = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </div>
                    <label className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Fang Length</span>
                        <span className="font-mono tabular-nums">
                          {(cfg.fangSize ?? 1.0).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.05}
                        aria-label="Fang Length"
                        value={cfg.fangSize ?? 1.0}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.fangSize = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </label>
                  </div>
                )}

                {/* Tongue Shape, Vertical Tip Thickness & Horizontal Width */}
                <div className="space-y-2 pt-1 border-t border-black/10 dark:border-white/[0.06]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold ${subTextCls}`}>Tongue Shape</span>
                    <div className="flex flex-wrap items-center gap-1">
                      {PROCEDURAL_TONGUE_STYLE_OPTIONS.map((opt) => {
                        const active = (cfg.tongueStyle ?? 'curved') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              commitPatch((d) => {
                                d.tongueStyle = opt.id as ProceduralTongueStyle;
                              })
                            }
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap ${
                              active ? btnActiveCls : btnIdleCls
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Tongue End Thickness (Vertical)</span>
                        <span className="font-mono tabular-nums">
                          {(cfg.tongueTipThickness ?? 1.0).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.35}
                        max={2.2}
                        step={0.05}
                        aria-label="Tongue End Thickness Vertical"
                        value={cfg.tongueTipThickness ?? 1.0}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.tongueTipThickness = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={subTextCls}>Tongue Width (Horizontal)</span>
                        <span className="font-mono tabular-nums">
                          {(cfg.tongueWidth ?? 1.0).toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.45}
                        max={1.8}
                        step={0.05}
                        aria-label="Tongue Width Horizontal"
                        value={cfg.tongueWidth ?? 1.0}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.tongueWidth = Number(e.target.value);
                          })
                        }
                        className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={subTextCls}>Tooth Color</span>
                    <div className="flex items-center gap-1">
                      {TOOTH_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Tooth ${hex}`}
                          onClick={() =>
                            commitPatch((d) => {
                              d.toothColor = hex;
                            })
                          }
                          className={`size-4 rounded-full border ${
                            (cfg.toothColor ?? '#F7F3E9').toLowerCase() === hex.toLowerCase()
                              ? 'border-white scale-110'
                              : 'border-black/25'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        value={cfg.toothColor ?? '#F7F3E9'}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.toothColor = e.target.value;
                          })
                        }
                        className="size-5 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px]">
                    <span className={subTextCls}>Tongue Color</span>
                    <div className="flex items-center gap-1">
                      {TONGUE_SWATCHES.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          aria-label={`Tongue ${hex}`}
                          onClick={() =>
                            commitPatch((d) => {
                              d.tongueColor = hex;
                            })
                          }
                          className={`size-4 rounded-full border ${
                            (cfg.tongueColor ?? '#D86776').toLowerCase() === hex.toLowerCase()
                              ? 'border-white scale-110'
                              : 'border-black/25'
                          }`}
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                      <input
                        type="color"
                        value={cfg.tongueColor ?? '#D86776'}
                        onChange={(e) =>
                          commitPatch((d) => {
                            d.tongueColor = e.target.value;
                          })
                        }
                        className="size-5 rounded cursor-pointer bg-transparent border-0"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Jaw & Expression Range Calibration */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Lower Jaw Max</span>
                  <span className="font-mono tabular-nums">{cfg.lowerJawMaxDeg ?? 28}°</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={50}
                  step={1}
                  value={cfg.lowerJawMaxDeg ?? 28}
                  onChange={(e) =>
                    commitPatch((d) => {
                      d.lowerJawMaxDeg = Number(e.target.value);
                    })
                  }
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Upper Jaw Lift</span>
                  <span className="font-mono tabular-nums">{cfg.upperJawMaxDeg ?? 8}°</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={20}
                  step={1}
                  value={cfg.upperJawMaxDeg ?? 8}
                  onChange={(e) =>
                    commitPatch((d) => {
                      d.upperJawMaxDeg = Number(e.target.value);
                    })
                  }
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>
              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Expression Depth</span>
                  <span className="font-mono tabular-nums">{(cfg.expressionStrength ?? 1).toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.4}
                  max={1.8}
                  step={0.05}
                  disabled={!exprMorphsEnabled}
                  value={cfg.expressionStrength ?? 1}
                  onChange={(e) =>
                    commitPatch((d) => {
                      d.expressionStrength = Number(e.target.value);
                    })
                  }
                  className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                />
              </label>
              <div
                className={`sm:col-span-3 rounded-lg border p-2.5 space-y-2.5 ${
                  isVoice
                    ? 'border-[#2d584b] bg-[#0e1d18]/70'
                    : 'border-slate-200 dark:border-white/[0.08] bg-white/60 dark:bg-white/[0.03]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold">
                      Closed Mouth Pose &amp; Lip Seal (Any GLB)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitPatch((d) => {
                          d.restMouthClose = (d.restMouthClose ?? 0) >= 0.9 ? 0 : 1;
                        })
                      }
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        (cfg.restMouthClose ?? 0) >= 0.9 ? btnActiveCls : btnIdleCls
                      }`}
                      title="Close the character mouth in neutral rest poses while you dial in front & side lip sealing"
                    >
                      {(cfg.restMouthClose ?? 0) >= 0.9 ? 'Sealed' : 'Close Mouth'}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const previewClose =
                          testPose.active && (testPose.mouthClose ?? 0) > 0.02
                            ? testPose.mouthClose!
                            : 0;
                        const targetRestClose =
                          previewClose > 0.02
                            ? previewClose
                            : (cfg.restMouthClose ?? 0) > 0.02
                            ? cfg.restMouthClose!
                            : 1;
                        commitPatch((d) => {
                          d.restMouthClose = Math.round(targetRestClose * 100) / 100;
                          d.savedClosedMouthPose = captureClosedMouthPose(d, d.restMouthClose);
                        });
                        if (testPose.active && (testPose.mouthClose ?? 0) > 0.02) {
                          onChangeTestPose({
                            ...testPose,
                            mouthClose: 0,
                          });
                        }
                        setClosedMouthNotice('rest');
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${btnActiveCls}`}
                      title="Save these closed-mouth slider settings as the character's persistent Default Mouth Rest position"
                    >
                      {closedMouthNotice === 'rest' ? <Check size={11} /> : <Save size={11} />}
                      <span>
                        {closedMouthNotice === 'rest' ? 'Saved as Default Rest' : 'Save as Default Rest'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const targetSnapClose =
                          testPose.active && (testPose.mouthClose ?? 0) > 0.02
                            ? testPose.mouthClose!
                            : (cfg.restMouthClose ?? 0) > 0.02
                            ? cfg.restMouthClose!
                            : 1;
                        commitPatch((d) => {
                          d.savedClosedMouthPose = captureClosedMouthPose(d, targetSnapClose);
                        });
                        setClosedMouthNotice('closed');
                      }}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold inline-flex items-center gap-1 ${btnIdleCls}`}
                      title="Save these lip-seal & jaw-close calibration values as the character's Closed Mouth (M/B/P) pose without changing Default Rest openness"
                    >
                      {closedMouthNotice === 'closed' ? <Check size={11} /> : <Save size={11} />}
                      <span>
                        {closedMouthNotice === 'closed' ? 'Saved Closed Pose' : 'Save Closed Mouth'}
                      </span>
                    </button>
                    {cfg.savedClosedMouthPose && (
                      <button
                        type="button"
                        onClick={() => {
                          const saved = cfg.savedClosedMouthPose!;
                          commitPatch((d) => {
                            const restored = applySavedClosedMouthPose(d, saved, true);
                            Object.assign(d, restored);
                          });
                          if (testPose.active && (testPose.mouthClose ?? 0) > 0.02) {
                            onChangeTestPose({ ...testPose, mouthClose: 0 });
                          }
                          setClosedMouthNotice('restored');
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                        title="Restore your last saved Closed Mouth / Default Rest pose"
                      >
                        {closedMouthNotice === 'restored' ? 'Restored' : 'Load Saved'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        commitPatch((d) => {
                          d.restMouthClose = 1;
                          d.jawCloseMaxDeg = Math.max(24, d.jawCloseMaxDeg ?? 20);
                          d.jawCloseLift = 0.75;
                          d.mouthCloseFront = 0.2;
                          d.mouthCloseSides = 0.25;
                          d.mouthCloseTuck = 0.15;
                        })
                      }
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                      title="Close primarily by swinging and lifting the whole lower jaw bone up with minimal lip stretching"
                    >
                      Jaw-Only Close
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateManualTest({
                          mouthClose: (testPose.mouthClose ?? 0) >= 0.9 ? 0 : 1,
                          lowerJawOpen: 0,
                          upperJawLift: 0,
                        })
                      }
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        testPose.active && (testPose.mouthClose ?? 0) >= 0.9
                          ? btnActiveCls
                          : btnIdleCls
                      }`}
                      title="Preview temporary M/B/P closure pose without changing Neutral Rest"
                    >
                      {(testPose.mouthClose ?? 0) >= 0.9 && testPose.active
                        ? 'Previewing M/B/P'
                        : 'Preview M/B/P'}
                    </button>
                    {((cfg.mouthCloseFront ?? 1.0) !== 1.0 ||
                      (cfg.mouthCloseSides ?? 1.25) !== 1.25 ||
                      (cfg.mouthCloseTuck ?? 0.4) !== 0.4 ||
                      (cfg.mouthCloseReach ?? 1.45) !== 1.45 ||
                      (cfg.mouthCloseBalance ?? 0.15) !== 0.15 ||
                      (cfg.jawCloseMaxDeg ?? 20) !== 20 ||
                      (cfg.jawCloseLift ?? 0.35) !== 0.35 ||
                      (cfg.upperTeethCloseSlide ?? 0.25) !== 0.25 ||
                      (cfg.upperTeethCloseDepth ?? 0.15) !== 0.15) && (
                      <button
                        type="button"
                        onClick={() =>
                          commitPatch((d) => {
                            d.mouthCloseFront = 1.0;
                            d.mouthCloseSides = 1.25;
                            d.mouthCloseTuck = 0.4;
                            d.mouthCloseReach = 1.45;
                            d.mouthCloseBalance = 0.15;
                            d.jawCloseMaxDeg = 20;
                            d.jawCloseLift = 0.35;
                            d.upperTeethCloseSlide = 0.25;
                            d.upperTeethCloseDepth = 0.15;
                          })
                        }
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${btnIdleCls}`}
                      >
                        Reset Seal
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
                  <label className="sm:col-span-2 block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Mouth Closed Rest</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.restMouthClose ?? 0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      aria-label="Mouth Closed Rest"
                      value={cfg.restMouthClose ?? 0}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.restMouthClose = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Lower Jaw Close Angle</span>
                      <span className="font-mono tabular-nums">{cfg.jawCloseMaxDeg ?? 20}°</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={45}
                      step={1}
                      aria-label="Lower Jaw Close Angle"
                      value={cfg.jawCloseMaxDeg ?? 20}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.jawCloseMaxDeg = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Whole Jaw Lift (Upward)</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.jawCloseLift ?? 0.35) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.8}
                      step={0.05}
                      aria-label="Whole Jaw Lift"
                      value={cfg.jawCloseLift ?? 0.35}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.jawCloseLift = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Front Lip Seal</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.mouthCloseFront ?? 1.0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.2}
                      step={0.05}
                      aria-label="Front Lip Seal"
                      value={cfg.mouthCloseFront ?? 1.0}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.mouthCloseFront = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Mid-Side Lips Seal</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.mouthCloseSides ?? 1.25) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2.8}
                      step={0.05}
                      aria-label="Mid-Side Lips Seal"
                      value={cfg.mouthCloseSides ?? 1.25}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.mouthCloseSides = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Inward Lip Tuck</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.mouthCloseTuck ?? 0.4) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-0.4}
                      max={1.8}
                      step={0.05}
                      aria-label="Inward Lip Tuck"
                      value={cfg.mouthCloseTuck ?? 0.4}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.mouthCloseTuck = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Lip Capture Reach</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.mouthCloseReach ?? 1.45) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.8}
                      max={2.4}
                      step={0.05}
                      aria-label="Lip Capture Reach"
                      value={cfg.mouthCloseReach ?? 1.45}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.mouthCloseReach = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="sm:col-span-2 block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>
                        Meet Line (Upper Drops ← → Lower Lifts)
                      </span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.mouthCloseBalance ?? 0.15) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.05}
                      aria-label="Meet Line Balance"
                      value={cfg.mouthCloseBalance ?? 0.15}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.mouthCloseBalance = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Upper Teeth Tuck (Up on Close)</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.upperTeethCloseSlide ?? 0.25) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      aria-label="Upper Teeth Close Tuck Up"
                      value={cfg.upperTeethCloseSlide ?? 0.25}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.upperTeethCloseSlide = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>

                  <label className="block space-y-0.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className={subTextCls}>Upper Teeth Tuck (Inward)</span>
                      <span className="font-mono tabular-nums">
                        {Math.round((cfg.upperTeethCloseDepth ?? 0.15) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      aria-label="Upper Teeth Close Tuck Inward"
                      value={cfg.upperTeethCloseDepth ?? 0.15}
                      onChange={(e) =>
                        commitPatch((d) => {
                          d.upperTeethCloseDepth = Number(e.target.value);
                        })
                      }
                      className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Live Manual Override Sliders, Expression Presets & Talk/Blink Test */}
          <div className={`${surfaceCls} space-y-2.5`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold">Live Rig &amp; Expression Test</span>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeTestPose({
                      ...testPose,
                      active: !testPose.talkWave,
                      talkWave: !testPose.talkWave,
                    })
                  }
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${
                    testPose.talkWave ? btnActiveCls : btnIdleCls
                  }`}
                >
                  <Volume2 size={11} />
                  <span>{testPose.talkWave ? 'Stop Talk' : 'Test Talk'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeTestPose({
                      ...testPose,
                      blinkNonce: (testPose.blinkNonce ?? 0) + 1,
                    })
                  }
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${btnIdleCls}`}
                >
                  Blink
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTestPresetId('neutral');
                    onChangeTestPose({ ...DEFAULT_FACE_RIG_TEST_POSE });
                  }}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap ${btnIdleCls}`}
                >
                  <RotateCcw size={11} />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Expression Preset & Attach Mouth Row */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px]">
                <span className={`font-semibold ${subTextCls}`}>Preset:</span>
                <select
                  value={testPresetId}
                  onChange={(e) => applyTestPreset(e.target.value)}
                  className={selectCls}
                >
                  {MOOD_PRESETS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => {
                  const nextAttach = testPose.attachMouth === false;
                  updateManualTest({
                    attachMouth: nextAttach,
                    ...(nextAttach
                      ? {}
                      : { mouthCornerY: 0, mouthWidth: 0, upperLipLift: 0, lowerLipDrop: 0, mouthClose: 0 }),
                  });
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${
                  testPose.attachMouth !== false ? btnActiveCls : btnIdleCls
                }`}
                title="When off, expression presets animate brows, eyes, nostrils & cheeks while leaving mouth free for lip-sync"
              >
                {testPose.attachMouth !== false ? 'Mouth Attached' : 'Eyes & Brows Only'}
              </button>
            </div>

            {/* Quick Eye State Row */}
            <div className="flex flex-wrap items-center gap-1">
              <span className={`text-[11px] font-semibold mr-0.5 ${subTextCls}`}>Eyes:</span>
              {(
                [
                  ['Normal', { upperLidOpen: 1, lowerLidOpen: 1, eyeOpen: 1, eyeSquint: 0 }],
                  ['Wide Eyed', { upperLidOpen: 1.45, lowerLidOpen: 1.38, eyeOpen: 1.42, eyeSquint: 0 }],
                  ['Sleepy / Squint', { upperLidOpen: 0.62, lowerLidOpen: 0.45, eyeOpen: 0.54, eyeSquint: 0.72 }],
                  ['Closed', { upperLidOpen: 0, lowerLidOpen: 0, eyeOpen: 0, eyeSquint: 0 }],
                ] as const
              ).map(([label, patch]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => updateManualTest(patch)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold whitespace-nowrap ${btnIdleCls}`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Lower Jaw Open</span>
                  <span className="font-mono tabular-nums">{Math.round(testPose.lowerJawOpen * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={testPose.lowerJawOpen}
                  onChange={(e) => updateManualTest({ lowerJawOpen: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Upper Jaw Lift</span>
                  <span className="font-mono tabular-nums">{Math.round(testPose.upperJawLift * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={testPose.upperJawLift}
                  onChange={(e) => updateManualTest({ upperJawLift: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Upper Eyelid (Closed / Wide)</span>
                  <span className="font-mono tabular-nums">
                    {Math.round((testPose.upperLidOpen ?? testPose.eyeOpen) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.02}
                  aria-label="Upper Eyelid"
                  value={testPose.upperLidOpen ?? testPose.eyeOpen}
                  onChange={(e) => {
                    const nextUpper = Number(e.target.value);
                    const curLower = testPose.lowerLidOpen ?? testPose.eyeOpen;
                    updateManualTest({
                      upperLidOpen: nextUpper,
                      eyeOpen: Math.round(((nextUpper + curLower) * 0.5) * 100) / 100,
                      eyeSquint: 0,
                    });
                  }}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Lower Eyelid (Raised / Dropped)</span>
                  <span className="font-mono tabular-nums">
                    {Math.round((testPose.lowerLidOpen ?? testPose.eyeOpen) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.02}
                  aria-label="Lower Eyelid"
                  value={testPose.lowerLidOpen ?? testPose.eyeOpen}
                  onChange={(e) => {
                    const nextLower = Number(e.target.value);
                    const curUpper = testPose.upperLidOpen ?? testPose.eyeOpen;
                    updateManualTest({
                      lowerLidOpen: nextLower,
                      eyeOpen: Math.round(((curUpper + nextLower) * 0.5) * 100) / 100,
                      eyeSquint: 0,
                    });
                  }}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Brow Inner</span>
                  <span className="font-mono tabular-nums">{(testPose.browInner ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.browInner ?? 0}
                  onChange={(e) => updateManualTest({ browInner: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Brow Middle Arch</span>
                  <span className="font-mono tabular-nums">{(testPose.browMid ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.browMid ?? 0}
                  onChange={(e) => updateManualTest({ browMid: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Brow Outer</span>
                  <span className="font-mono tabular-nums">{(testPose.browOuter ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.browOuter ?? 0}
                  onChange={(e) => updateManualTest({ browOuter: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Mouth Corners (Frown / Smile)</span>
                  <span className="font-mono tabular-nums">{(testPose.mouthCornerY ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  disabled={testPose.attachMouth === false}
                  value={testPose.mouthCornerY ?? 0}
                  onChange={(e) => updateManualTest({ mouthCornerY: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Mouth Width (Pucker / Wide)</span>
                  <span className="font-mono tabular-nums">{(testPose.mouthWidth ?? 0).toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  disabled={testPose.attachMouth === false}
                  value={testPose.mouthWidth ?? 0}
                  onChange={(e) => updateManualTest({ mouthWidth: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer disabled:opacity-40 ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Cheek Puff</span>
                  <span className="font-mono tabular-nums">{Math.round((testPose.cheekPuff ?? 0) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={testPose.cheekPuff ?? 0}
                  onChange={(e) => updateManualTest({ cheekPuff: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Nostril Flare</span>
                  <span className="font-mono tabular-nums">{Math.round((testPose.nostrilFlare ?? 0) * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={testPose.nostrilFlare ?? 0}
                  onChange={(e) => updateManualTest({ nostrilFlare: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>

              <label className="block space-y-0.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className={subTextCls}>Tongue Tip Curl (L / T / D)</span>
                  <span className="font-mono tabular-nums">{testPose.tongueTip.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.02}
                  value={testPose.tongueTip}
                  onChange={(e) => updateManualTest({ tongueTip: Number(e.target.value) })}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </label>
              <div className="block space-y-0.5">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <span className={subTextCls}>Mouth Closed (M / B / P)</span>
                  <div className="flex items-center gap-1.5">
                    {(testPose.mouthClose ?? 0) > 0.02 && (
                      <button
                        type="button"
                        onClick={() => {
                          const closeAmt = Math.round((testPose.mouthClose ?? 1) * 100) / 100;
                          commitPatch((d) => {
                            d.restMouthClose = closeAmt;
                            d.savedClosedMouthPose = captureClosedMouthPose(d, closeAmt);
                          });
                          onChangeTestPose({ ...testPose, mouthClose: 0 });
                          setClosedMouthNotice('rest');
                        }}
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${btnActiveCls}`}
                        title="Save this closed mouth amount & lip seal as the character's Default Mouth Rest position"
                      >
                        Set Default Rest
                      </button>
                    )}
                    <span className="font-mono tabular-nums">
                      {Math.round((testPose.mouthClose ?? 0) * 100)}%
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  aria-label="Mouth Closed"
                  value={testPose.mouthClose ?? 0}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    updateManualTest({
                      mouthClose: v,
                      ...(v > 0.05 ? { lowerJawOpen: 0, upperJawLift: 0 } : {}),
                    });
                  }}
                  className={`w-full h-1.5 cursor-pointer ${accentRangeCls}`}
                />
              </div>
            </div>

            {/* Quick Phoneme Tongue & Jaw Test Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className={`text-[11px] font-semibold ${subTextCls}`}>Jaw Shapes:</span>
              {(
                [
                  ['Rest', { lowerJawOpen: 0, upperJawLift: 0, mouthClose: 0, tongueTip: 0, tongueOut: 0, tongueLift: 0 }],
                  ['M / B / P (Closed)', { lowerJawOpen: 0, upperJawLift: 0, mouthClose: 1, tongueTip: 0, tongueOut: 0, tongueLift: 0 }],
                  ['AA (Open)', { lowerJawOpen: 0.9, upperJawLift: 0.45, mouthClose: 0, tongueTip: 0, tongueOut: -0.1, tongueLift: -0.75 }],
                  ['L / T / D', { lowerJawOpen: 0.45, upperJawLift: 0.15, mouthClose: 0, tongueTip: 0.95, tongueOut: 0.1, tongueLift: 0.2 }],
                  ['O / U', { lowerJawOpen: 0.55, upperJawLift: 0.35, mouthClose: 0, tongueTip: 0, tongueOut: -0.85, tongueLift: 0.25 }],
                ] as const
              ).map(([label, preset]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => updateManualTest(preset)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${btnIdleCls}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
      {nativeJawSection}
    </div>
  );
};
