import React, { useMemo, useState } from 'react';
import { MapPin, RotateCcw } from 'lucide-react';
import {
  EXPRESSION_LANDMARK_META,
  type ExpressionLandmarkVisualMeta,
} from '../../../three/facialRig/proceduralExpressionMorphs';
import type { FaceExpressionLandmarkId, FacePinOffsets } from '../../../types/motion';
import {
  EMBOSSED_TAB_BASE,
  EMBOSSED_TAB_DARK,
  EMBOSSED_TAB_DARKER,
  EMBOSSED_TAB_YELLOW,
} from '../../world/DrawnWorldIcons';
import type { StoryFaceRegion } from '../leftPanel/StoryFaceMannequinPicker';
import { SliderNumericPair } from './StoryRightShared';

const UPPER_LIP_PINS: FaceExpressionLandmarkId[] = [
  'upperLipBackL',
  'upperLipSideL',
  'upperLipMid',
  'upperLipSideR',
  'upperLipBackR',
  'mouthCornerL',
  'mouthCornerR',
];

const LOWER_LIP_PINS: FaceExpressionLandmarkId[] = [
  'lowerLipBackL',
  'lowerLipSideL',
  'lowerLipMid',
  'lowerLipSideR',
  'lowerLipBackR',
  'mouthCornerL',
  'mouthCornerR',
];

const ALL_LIP_PINS: FaceExpressionLandmarkId[] = [
  'upperLipBackL',
  'upperLipSideL',
  'upperLipMid',
  'upperLipSideR',
  'upperLipBackR',
  'lowerLipBackL',
  'lowerLipSideL',
  'lowerLipMid',
  'lowerLipSideR',
  'lowerLipBackR',
  'mouthCornerL',
  'mouthCornerR',
];

const BROW_PINS: FaceExpressionLandmarkId[] = [
  'browInnerL',
  'browMidL',
  'browOuterL',
  'browInnerR',
  'browMidR',
  'browOuterR',
];

const NOSTRIL_PINS: FaceExpressionLandmarkId[] = ['nostrilL', 'nostrilR'];
const CHEEK_PINS: FaceExpressionLandmarkId[] = ['cheekL', 'cheekR'];

export function getPinIdsForFaceRegion(
  region: StoryFaceRegion | null
): FaceExpressionLandmarkId[] {
  switch (region) {
    case 'eyebrows':
      return BROW_PINS;
    case 'nostrils':
      return NOSTRIL_PINS;
    case 'cheeks':
      return CHEEK_PINS;
    case 'upperLip':
      return UPPER_LIP_PINS;
    case 'lowerLip':
      return LOWER_LIP_PINS;
    default:
      return [];
  }
}

interface StoryFacePinControllersProps {
  /** 'all' for Expression Presets, 'lips' for Visemes, or a specific list for a Mannequin region */
  scope: 'all' | 'lips' | FaceExpressionLandmarkId[];
  pinOffsets?: FacePinOffsets;
  onChangePinOffsets: (next: FacePinOffsets | undefined) => void;
  buttonLabel?: string;
}

export const StoryFacePinControllers: React.FC<StoryFacePinControllersProps> = ({
  scope,
  pinOffsets,
  onChangePinOffsets,
  buttonLabel = 'Pin Controllers',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [mirrorLR, setMirrorLR] = useState(true);
  const [groupFilter, setGroupFilter] = useState<'all' | 'brow' | 'mouth' | 'noseCheek'>('all');

  const availableMetas = useMemo<ExpressionLandmarkVisualMeta[]>(() => {
    if (scope === 'all') {
      return groupFilter === 'all'
        ? EXPRESSION_LANDMARK_META
        : EXPRESSION_LANDMARK_META.filter((m) => m.group === groupFilter);
    }
    const idSet = new Set<FaceExpressionLandmarkId>(
      scope === 'lips' ? ALL_LIP_PINS : scope
    );
    return EXPRESSION_LANDMARK_META.filter((m) => idSet.has(m.id));
  }, [scope, groupFilter]);

  const [selectedPinId, setSelectedPinId] = useState<FaceExpressionLandmarkId>(
    () => availableMetas[0]?.id ?? 'upperLipMid'
  );

  if (scope !== 'all' && scope !== 'lips' && scope.length === 0) {
    return null;
  }

  const activeMeta =
    availableMetas.find((m) => m.id === selectedPinId) ?? availableMetas[0];
  const curId = activeMeta?.id;
  const curOffset: [number, number, number] =
    (curId && pinOffsets?.[curId]) || [0, 0, 0];

  const activePinCount = useMemo(() => {
    if (!pinOffsets) return 0;
    const allowed = new Set(
      scope === 'all'
        ? EXPRESSION_LANDMARK_META.map((m) => m.id)
        : scope === 'lips'
        ? ALL_LIP_PINS
        : scope
    );
    let count = 0;
    for (const [k, v] of Object.entries(pinOffsets)) {
      if (!allowed.has(k as FaceExpressionLandmarkId) || !v) continue;
      if (Math.abs(v[0]) > 1e-4 || Math.abs(v[1]) > 1e-4 || Math.abs(v[2]) > 1e-4) {
        count++;
      }
    }
    return count;
  }, [pinOffsets, scope]);

  const updateAxis = (axis: 0 | 1 | 2, val: number) => {
    if (!curId || !activeMeta) return;
    const nextMap: FacePinOffsets = { ...(pinOffsets ?? {}) };
    const nextVec: [number, number, number] = [curOffset[0], curOffset[1], curOffset[2]];
    nextVec[axis] = Number(val.toFixed(4));
    nextMap[curId] = nextVec;

    if (mirrorLR && activeMeta.mirrorPair) {
      const mirrorVec: [number, number, number] = [
        axis === 0 ? -nextVec[0] : nextVec[0],
        nextVec[1],
        nextVec[2],
      ];
      nextMap[activeMeta.mirrorPair] = mirrorVec;
    }

    onChangePinOffsets(nextMap);
  };

  const resetCurrentPin = () => {
    if (!curId || !pinOffsets) return;
    const nextMap: FacePinOffsets = { ...pinOffsets };
    delete nextMap[curId];
    if (mirrorLR && activeMeta?.mirrorPair) {
      delete nextMap[activeMeta.mirrorPair];
    }
    onChangePinOffsets(Object.keys(nextMap).length > 0 ? nextMap : undefined);
  };

  const resetAllScopedPins = () => {
    if (!pinOffsets) return;
    if (scope === 'all') {
      onChangePinOffsets(undefined);
      return;
    }
    const removeIds = new Set(scope === 'lips' ? ALL_LIP_PINS : scope);
    const nextMap: FacePinOffsets = {};
    for (const [k, v] of Object.entries(pinOffsets)) {
      if (!removeIds.has(k as FaceExpressionLandmarkId) && v) {
        nextMap[k as FaceExpressionLandmarkId] = v;
      }
    }
    onChangePinOffsets(Object.keys(nextMap).length > 0 ? nextMap : undefined);
  };

  return (
    <div className="space-y-2 pt-1.5 border-t border-[#365B43]/50">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className={`w-full py-1.5 px-2.5 rounded-xl text-[11px] font-black inline-flex items-center justify-center gap-1.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_YELLOW}`}
      >
        <MapPin size={12} />
        <span>
          {isOpen ? `Hide ${buttonLabel}` : buttonLabel}
          {activePinCount > 0 ? ` (${activePinCount})` : ''}
        </span>
      </button>

      {isOpen && activeMeta && (
        <div className="p-2 rounded-lg bg-[#E6F0E4]/90 dark:bg-[#0B1710] border border-[#F3C454]/70 space-y-2">
          <div className="flex items-center justify-between gap-1.5">
            <label className="inline-flex items-center gap-1.5 text-[10px] font-bold text-slate-700 dark:text-[#DCE8DC] cursor-pointer">
              <input
                type="checkbox"
                checked={mirrorLR}
                onChange={(e) => setMirrorLR(e.target.checked)}
                className="accent-[#F3C454]"
              />
              <span>Mirror L/R</span>
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={resetCurrentPin}
                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARKER}`}
                title="Reset selected pin to (0, 0, 0)"
              >
                Reset Pin
              </button>
              <button
                type="button"
                onClick={resetAllScopedPins}
                className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold inline-flex items-center gap-0.5 ${EMBOSSED_TAB_BASE} ${EMBOSSED_TAB_DARK}`}
                title="Reset all pins in this section"
              >
                <RotateCcw size={9} />
                <span>All</span>
              </button>
            </div>
          </div>

          {scope === 'all' && (
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'brow', label: 'Brows' },
                  { id: 'mouth', label: 'Lips' },
                  { id: 'noseCheek', label: 'Nose/Ch' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setGroupFilter(tab.id)}
                  className={`py-0.5 px-1 rounded text-[9px] font-extrabold ${EMBOSSED_TAB_BASE} ${
                    groupFilter === tab.id ? EMBOSSED_TAB_YELLOW : EMBOSSED_TAB_DARKER
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}

          {/* Pin Selector Pills */}
          <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto maker-scroll">
            {availableMetas.map((meta) => {
              const isSel = meta.id === curId;
              const v = pinOffsets?.[meta.id];
              const isMoved =
                Boolean(v) &&
                (Math.abs(v![0]) > 1e-4 || Math.abs(v![1]) > 1e-4 || Math.abs(v![2]) > 1e-4);
              return (
                <button
                  key={meta.id}
                  type="button"
                  onClick={() => setSelectedPinId(meta.id)}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold border inline-flex items-center gap-1 ${
                    isSel
                      ? 'bg-[#F3C454] text-[#0B1710] border-[#D99B26]'
                      : isMoved
                      ? 'bg-[#15251B] text-[#F3C454] border-[#F3C454]/60'
                      : 'bg-[#15251B] text-[#C4D6CA] border-[#365B43]'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.colorHex }}
                  />
                  <span>{meta.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {/* X / Y / Z Pin Offset Sliders */}
          <div className="space-y-1.5 pt-1 border-t border-[#365B43]/40">
            <div className="text-[10px] font-extrabold text-[#D99B26] dark:text-[#F3C454]">
              {activeMeta.label}
            </div>
            <SliderNumericPair
              label="X (Left / Right)"
              value={curOffset[0]}
              min={-0.05}
              max={0.05}
              step={0.001}
              unit="m"
              onChange={(v) => updateAxis(0, v)}
            />
            <SliderNumericPair
              label="Y (Down / Up)"
              value={curOffset[1]}
              min={-0.05}
              max={0.05}
              step={0.001}
              unit="m"
              onChange={(v) => updateAxis(1, v)}
            />
            <SliderNumericPair
              label="Z (Back / Forward)"
              value={curOffset[2]}
              min={-0.05}
              max={0.05}
              step={0.001}
              unit="m"
              onChange={(v) => updateAxis(2, v)}
            />
          </div>
        </div>
      )}
    </div>
  );
};
