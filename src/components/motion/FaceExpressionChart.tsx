import React, { useRef, useState } from 'react';
import { BookmarkPlus, Eye, RotateCcw } from 'lucide-react';
import {
  DEFAULT_FACE,
  FACE_SLIDERS,
  MOOD_PRESETS,
  normalizeFaceParams,
  type FaceParams,
  type MoodPreset,
} from '../../three/animation/voiceDirector';

export interface FaceExpressionChartProps {
  face: FaceParams;
  activePresetId: string;
  presets?: MoodPreset[];
  autoBlink: boolean;
  playheadLabel?: string;
  hidePresetSelector?: boolean;
  hideKeyButton?: boolean;
  onSelectPreset: (presetId: string) => void;
  onChangeFace: (next: FaceParams) => void;
  onToggleAutoBlink: (next: boolean) => void;
  onTriggerBlink: () => void;
  onKeyExpression?: () => void;
}

type DragHandleId =
  | 'browInner'
  | 'browMid'
  | 'browOuter'
  | 'eyeLidUpper'
  | 'eyeLidLower'
  | 'pupil'
  | 'nostril'
  | 'cheek'
  | 'mouthCorner'
  | 'upperLip'
  | 'lowerLip';

interface DragState {
  handle: DragHandleId;
  side: -1 | 0 | 1; // -1 = left side of SVG (character right), +1 = right side of SVG (character left)
  startX: number;
  startY: number;
  startFace: Required<FaceParams>;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

const syncLegacyFaceFields = (nf: Required<FaceParams>): FaceParams => ({
  ...nf,
  browRaise: round2(clamp((nf.browInner + nf.browMid + nf.browOuter) / 3, -1, 1)),
  browAngle: round2(clamp((nf.browOuter - nf.browInner) * 0.65, -1, 1)),
  smile: round2(clamp(nf.mouthCornerY, -1, 1)),
  eyeOpen: round2(clamp((nf.upperLidOpen + nf.lowerLidOpen) * 0.5, 0, 1.5)),
  eyeSquint: round2(clamp(Math.max(0, 1 - nf.lowerLidOpen) * 0.65, 0, 1)),
});

const HANDLE_LABELS: Record<DragHandleId, string> = {
  browInner: 'Brow Inner',
  browMid: 'Brow Arch',
  browOuter: 'Brow Outer',
  eyeLidUpper: 'Upper Lid (Close / Wide)',
  eyeLidLower: 'Lower Lid (Raise / Drop)',
  pupil: 'Eye Gaze',
  nostril: 'Nostril Flare',
  cheek: 'Cheek Puff',
  mouthCorner: 'Mouth Corners',
  upperLip: 'Upper Lip',
  lowerLip: 'Lower Lip',
};

const SLIDER_GROUPS: ('Brows' | 'Eyes' | 'Mouth' | 'Cheeks & Nose')[] = [
  'Brows',
  'Eyes',
  'Mouth',
  'Cheeks & Nose',
];

export const FaceExpressionChart: React.FC<FaceExpressionChartProps> = ({
  face,
  activePresetId,
  presets = MOOD_PRESETS,
  autoBlink,
  playheadLabel,
  hidePresetSelector = false,
  hideKeyButton = false,
  onSelectPreset,
  onChangeFace,
  onToggleAutoBlink,
  onTriggerBlink,
  onKeyExpression,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [activeHandle, setActiveHandle] = useState<DragHandleId | null>(null);
  const [hoveredHandle, setHoveredHandle] = useState<DragHandleId | null>(null);

  const nf = normalizeFaceParams(face);
  const mouthAttached = nf.attachMouth !== false;

  const commitFace = (patch: Partial<Required<FaceParams>>) => {
    const merged: Required<FaceParams> = { ...nf, ...patch };
    onChangeFace(syncLegacyFaceFields(merged));
  };

  const toSvgCoords = (clientX: number, clientY: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 120, y: 124 };
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * 240;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * 248;
    return { x, y };
  };

  const beginDrag = (
    e: React.PointerEvent<SVGElement>,
    handle: DragHandleId,
    side: -1 | 0 | 1 = 0
  ) => {
    if (!mouthAttached && (handle === 'mouthCorner' || handle === 'upperLip' || handle === 'lowerLip')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const pt = toSvgCoords(e.clientX, e.clientY);
    dragRef.current = {
      handle,
      side,
      startX: pt.x,
      startY: pt.y,
      startFace: { ...nf },
    };
    setActiveHandle(handle);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const pt = toSvgCoords(e.clientX, e.clientY);
    const dx = pt.x - d.startX;
    const dy = pt.y - d.startY;
    const sf = d.startFace;

    if (d.handle === 'browInner') {
      commitFace({ browInner: round2(clamp(sf.browInner - dy / 18, -1, 1)) });
    } else if (d.handle === 'browMid') {
      commitFace({ browMid: round2(clamp(sf.browMid - dy / 18, -1, 1)) });
    } else if (d.handle === 'browOuter') {
      commitFace({ browOuter: round2(clamp(sf.browOuter - dy / 18, -1, 1)) });
    } else if (d.handle === 'eyeLidUpper') {
      commitFace({ upperLidOpen: round2(clamp(sf.upperLidOpen - dy / 22, 0, 1.5)) });
    } else if (d.handle === 'eyeLidLower') {
      commitFace({ lowerLidOpen: round2(clamp(sf.lowerLidOpen + dy / 22, 0, 1.5)) });
    } else if (d.handle === 'pupil') {
      commitFace({
        eyeYaw: round2(clamp(sf.eyeYaw + dx / 14, -1, 1)),
        eyePitch: round2(clamp(sf.eyePitch - dy / 14, -1, 1)),
      });
    } else if (d.handle === 'nostril') {
      const outward = d.side !== 0 ? dx * d.side : Math.abs(dx);
      const flareDelta = (outward - dy * 0.5) / 14;
      commitFace({ nostrilFlare: round2(clamp(sf.nostrilFlare + flareDelta, 0, 1)) });
    } else if (d.handle === 'cheek') {
      const outward = d.side !== 0 ? dx * d.side : Math.abs(dx);
      commitFace({ cheekPuff: round2(clamp(sf.cheekPuff + outward / 18, 0, 1)) });
    } else if (d.handle === 'mouthCorner') {
      const outward = d.side !== 0 ? dx * d.side : dx;
      commitFace({
        mouthCornerY: round2(clamp(sf.mouthCornerY - dy / 20, -1, 1)),
        mouthWidth: round2(clamp(sf.mouthWidth + outward / 22, -1, 1)),
      });
    } else if (d.handle === 'upperLip') {
      commitFace({
        upperLipLift: round2(clamp(sf.upperLipLift - dy / 18, -0.5, 1)),
        mouthClose: 0,
      });
    } else if (d.handle === 'lowerLip') {
      commitFace({
        lowerLipDrop: round2(clamp(sf.lowerLipDrop + dy / 18, -0.5, 1)),
        mouthClose: 0,
      });
    }
  };

  const endDrag = () => {
    dragRef.current = null;
    setActiveHandle(null);
  };

  // --- Compute live SVG geometry from normalized expression state ---
  // Left side of SVG = x < 120 (side = -1), Right side of SVG = x > 120 (side = +1)
  const browYBase = 76;
  const browShift = 13;
  const bInY = browYBase - nf.browInner * browShift;
  const bMidY = browYBase - 7 - nf.browMid * browShift;
  const bOutY = browYBase - 2 - nf.browOuter * browShift;

  // Inner brows pinch slightly inward when furrowing (browInner < 0)
  const browPinch = Math.max(0, -nf.browInner) * 5;
  const browL_in = { x: 102 + browPinch, y: bInY };
  const browL_mid = { x: 80, y: bMidY };
  const browL_out = { x: 56, y: bOutY };
  const browR_in = { x: 138 - browPinch, y: bInY };
  const browR_mid = { x: 160, y: bMidY };
  const browR_out = { x: 184, y: bOutY };

  // Eyes
  const eyeCenterY = 109;
  const eyeLX = 82;
  const eyeRX = 158;
  const eyeHalfW = 20;
  // Upper & Lower lids track their own independent channels cleanly
  const upperArch = clamp(nf.upperLidOpen, 0, 1.5) * 12.5;
  const lowerArch = clamp(nf.lowerLidOpen, 0, 1.5) * 8.5;
  const pupilDx = clamp(nf.eyeYaw, -1, 1) * 7.5;
  const pupilDy = clamp(-nf.eyePitch, -1, 1) * 5.2;
  const pupilVisible = nf.upperLidOpen + nf.lowerLidOpen > 0.16;

  // Nostrils
  const noseFlarePx = nf.nostrilFlare * 5.5;
  const nostrilY = 143 - nf.nostrilFlare * 2.5;
  const nostrilLX = 107 - noseFlarePx;
  const nostrilRX = 133 + noseFlarePx;

  // Cheeks (puff + gentle Duchenne smile lift)
  const smileLift = mouthAttached ? Math.max(0, nf.mouthCornerY) : 0;
  const cheekOut = nf.cheekPuff * 9 + smileLift * 3;
  const cheekLift = nf.cheekPuff * 3 + smileLift * 5;
  const cheekLX = 56 - cheekOut;
  const cheekRX = 184 + cheekOut;
  const cheekY = 150 - cheekLift;

  // Mouth curve (respects attachMouth & mouthClose lip-sealing)
  const mCornerY = mouthAttached ? nf.mouthCornerY : 0;
  const mWidth = mouthAttached ? nf.mouthWidth : 0;
  const mClose = mouthAttached ? clamp(nf.mouthClose ?? 0, 0, 1) : 0;
  const mUpLift = mouthAttached ? nf.upperLipLift * (1 - mClose) : 0;
  const mLowDrop = mouthAttached ? nf.lowerLipDrop * (1 - mClose) : 0;

  const mouthYBase = 184;
  const cornerXOffset = 31 + mWidth * 10;
  const cornerY = mouthYBase - mCornerY * 14;
  const mouthL = { x: 120 - cornerXOffset, y: cornerY };
  const mouthR = { x: 120 + cornerXOffset, y: cornerY };
  const openUpperMidY = mouthYBase - 3 - mUpLift * 11 - Math.max(0, mCornerY) * 2;
  const openLowerMidY = mouthYBase + 4 + mLowDrop * 14 + Math.max(0, mCornerY) * 3;
  const seamMidY = (openUpperMidY + openLowerMidY) * 0.5;
  const upperMidY = openUpperMidY + (seamMidY - openUpperMidY) * mClose;
  const lowerMidY = openLowerMidY + (seamMidY - openLowerMidY) * mClose;
  const mouthGap = Math.max(0, lowerMidY - upperMidY);

  const displayedHandle = activeHandle ?? hoveredHandle;
  const handleStatusText = displayedHandle ? HANDLE_LABELS[displayedHandle] : 'Drag any point to sculpt';

  const handleDotClass = (id: DragHandleId, disabled = false) =>
    disabled
      ? 'opacity-30 cursor-not-allowed'
      : activeHandle === id
      ? 'cursor-grabbing'
      : 'cursor-grab';

  return (
    <div className="flex flex-col gap-2.5 text-xs text-[#f3ead3]">
      {/* Top Preset Dropdown & Attach Mouth Toggle */}
      <div className="flex flex-col gap-1.5">
        {!hidePresetSelector && (
          <div className="flex items-center justify-between gap-1.5">
            <label className="flex flex-1 items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-bold text-[#f3ead3]/75 shrink-0">Preset</span>
              <select
                aria-label="Expression preset"
                value={activePresetId}
                onChange={(e) => onSelectPreset(e.target.value)}
                className="flex-1 min-w-0 rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-xs font-bold text-[#f3ead3] focus:outline-none focus:border-[#f2b84b]"
              >
                {presets.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => onChangeFace({ ...DEFAULT_FACE, attachMouth: mouthAttached })}
              className="rounded-lg bg-[#0e1d18] border border-[#2d584b] px-2 py-1 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b] inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
              title="Reset expression sliders to Neutral"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              <span>Reset</span>
            </button>
          </div>
        )}

        {/* Attach Mouth to Expressions Toggle */}
        <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0e1d18] px-2.5 py-1.5 border border-[#2d584b]">
          <label className="flex items-center gap-2 text-[11px] font-bold cursor-pointer select-none">
            <input
              type="checkbox"
              checked={mouthAttached}
              onChange={(e) => commitFace({ attachMouth: e.target.checked })}
              className="accent-[#f2b84b]"
            />
            <span>Include mouth in expression</span>
          </label>
          <span className="text-[10px] font-semibold text-[#f3ead3]/65 shrink-0">
            {mouthAttached ? 'Full Face' : 'Brows + Eyes'}
          </span>
        </div>
      </div>

      {/* Interactive 2D Keyline Face Chart */}
      <div className="relative rounded-xl border border-[#2d584b] bg-[#0c1a15] p-1.5 select-none">
        <div className="flex items-center justify-between px-1.5 pb-1 text-[10px] font-semibold text-[#f3ead3]/75">
          <span className="truncate text-[#f2b84b]">{handleStatusText}</span>
          {!mouthAttached && (
            <span className="text-[#4fb59a] shrink-0">Mouth on lip-sync</span>
          )}
        </div>

        <svg
          ref={svgRef}
          viewBox="0 0 240 248"
          className="w-full h-auto touch-none block"
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          role="img"
          aria-label="Interactive 2D Keyline Face Expression Chart"
        >
          {/* Subtle Center Symmetry Axis */}
          <line
            x1="120"
            y1="20"
            x2="120"
            y2="232"
            stroke="#2d584b"
            strokeWidth="0.75"
            strokeDasharray="3 4"
            opacity="0.5"
          />

          {/* Keyline Ears */}
          <path
            d="M 38 106 C 27 104 25 130 34 140 C 37 143 40 142 41 139"
            fill="none"
            stroke="#3a6e5f"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M 202 106 C 213 104 215 130 206 140 C 203 143 200 142 199 139"
            fill="none"
            stroke="#3a6e5f"
            strokeWidth="1.5"
            strokeLinecap="round"
          />

          {/* Keyline Head Contour */}
          <path
            d="M 120 20 C 174 20 202 58 201 112 C 200 164 176 212 142 228 C 132 233 126 234 120 234 C 114 234 108 233 98 228 C 64 212 40 164 39 112 C 38 58 66 20 120 20 Z"
            fill="#11241f"
            stroke="#4c8473"
            strokeWidth="1.75"
          />

          {/* Subtle Nose Bridge & Tip Keyline */}
          <path
            d="M 116 98 L 114 134 C 114 140 117 143 120 143 C 123 143 126 140 126 134 L 124 98"
            fill="none"
            stroke="#3c7060"
            strokeWidth="1.25"
            strokeLinecap="round"
          />

          {/* Cheeks (puff arcs + draggable handles) */}
          <path
            d={`M ${cheekLX + 12} ${cheekY - 12} Q ${cheekLX - 4} ${cheekY} ${cheekLX + 10} ${cheekY + 14}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={1.6 + nf.cheekPuff * 1.1}
            strokeLinecap="round"
            opacity={0.6 + nf.cheekPuff * 0.4}
          />
          <path
            d={`M ${cheekRX - 12} ${cheekY - 12} Q ${cheekRX + 4} ${cheekY} ${cheekRX - 10} ${cheekY + 14}`}
            fill="none"
            stroke="#38BDF8"
            strokeWidth={1.6 + nf.cheekPuff * 1.1}
            strokeLinecap="round"
            opacity={0.6 + nf.cheekPuff * 0.4}
          />
          <circle
            cx={cheekLX}
            cy={cheekY}
            r="5.5"
            fill="#0c1a15"
            stroke="#38BDF8"
            strokeWidth="2"
            className={handleDotClass('cheek')}
            onPointerEnter={() => setHoveredHandle('cheek')}
            onPointerLeave={() => setHoveredHandle(null)}
            onPointerDown={(e) => beginDrag(e, 'cheek', -1)}
          />
          <circle
            cx={cheekRX}
            cy={cheekY}
            r="5.5"
            fill="#0c1a15"
            stroke="#38BDF8"
            strokeWidth="2"
            className={handleDotClass('cheek')}
            onPointerEnter={() => setHoveredHandle('cheek')}
            onPointerLeave={() => setHoveredHandle(null)}
            onPointerDown={(e) => beginDrag(e, 'cheek', 1)}
          />

          {/* Nostrils (flare arcs + draggable handles) */}
          <path
            d={`M ${nostrilLX + 4} ${nostrilY - 4} Q ${nostrilLX - 5} ${nostrilY} ${nostrilLX + 4} ${nostrilY + 4}`}
            fill="none"
            stroke="#2DD4BF"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d={`M ${nostrilRX - 4} ${nostrilY - 4} Q ${nostrilRX + 5} ${nostrilY} ${nostrilRX - 4} ${nostrilY + 4}`}
            fill="none"
            stroke="#2DD4BF"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle
            cx={nostrilLX - 1}
            cy={nostrilY}
            r="4.5"
            fill="#0c1a15"
            stroke="#2DD4BF"
            strokeWidth="1.8"
            className={handleDotClass('nostril')}
            onPointerEnter={() => setHoveredHandle('nostril')}
            onPointerLeave={() => setHoveredHandle(null)}
            onPointerDown={(e) => beginDrag(e, 'nostril', -1)}
          />
          <circle
            cx={nostrilRX + 1}
            cy={nostrilY}
            r="4.5"
            fill="#0c1a15"
            stroke="#2DD4BF"
            strokeWidth="1.8"
            className={handleDotClass('nostril')}
            onPointerEnter={() => setHoveredHandle('nostril')}
            onPointerLeave={() => setHoveredHandle(null)}
            onPointerDown={(e) => beginDrag(e, 'nostril', 1)}
          />

          {/* Left & Right Eyes (eyelid arcs + pupils + lid handles) */}
          {[
            { cx: eyeLX, side: -1 as const },
            { cx: eyeRX, side: 1 as const },
          ].map(({ cx, side }) => {
            const xL = cx - eyeHalfW;
            const xR = cx + eyeHalfW;
            const upperCtrlY = eyeCenterY - upperArch * 1.55;
            const lowerCtrlY = eyeCenterY + lowerArch * 1.5;
            const upperMidYPos = eyeCenterY - upperArch * 0.78;
            const lowerMidYPos = eyeCenterY + lowerArch * 0.75;
            const clipId = side < 0 ? 'faceChartEyeClipL' : 'faceChartEyeClipR';

            return (
              <g key={cx}>
                <defs>
                  <clipPath id={clipId}>
                    <path
                      d={`M ${xL} ${eyeCenterY} Q ${cx} ${upperCtrlY} ${xR} ${eyeCenterY} Q ${cx} ${lowerCtrlY} ${xL} ${eyeCenterY} Z`}
                    />
                  </clipPath>
                </defs>

                {/* Eye white fill */}
                <path
                  d={`M ${xL} ${eyeCenterY} Q ${cx} ${upperCtrlY} ${xR} ${eyeCenterY} Q ${cx} ${lowerCtrlY} ${xL} ${eyeCenterY} Z`}
                  fill={pupilVisible ? '#f3ead3' : '#1b382f'}
                  opacity={pupilVisible ? 0.92 : 0.7}
                />

                {/* Iris & Pupil clipped inside eyelids */}
                {pupilVisible && (
                  <g
                    clipPath={`url(#${clipId})`}
                    className={handleDotClass('pupil')}
                    onPointerEnter={() => setHoveredHandle('pupil')}
                    onPointerLeave={() => setHoveredHandle(null)}
                    onPointerDown={(e) => beginDrag(e, 'pupil', side)}
                  >
                    <circle
                      cx={cx + pupilDx}
                      cy={eyeCenterY + pupilDy}
                      r="7.2"
                      fill="#38BDF8"
                      stroke="#0c1a15"
                      strokeWidth="1.2"
                    />
                    <circle cx={cx + pupilDx} cy={eyeCenterY + pupilDy} r="3.4" fill="#0c1a15" />
                    <circle cx={cx + pupilDx + 2} cy={eyeCenterY + pupilDy - 2} r="1.3" fill="#ffffff" />
                  </g>
                )}

                {/* Upper & Lower Eyelid Keylines */}
                <path
                  d={`M ${xL} ${eyeCenterY} Q ${cx} ${upperCtrlY} ${xR} ${eyeCenterY}`}
                  fill="none"
                  stroke="#f3ead3"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                />
                <path
                  d={`M ${xL} ${eyeCenterY} Q ${cx} ${lowerCtrlY} ${xR} ${eyeCenterY}`}
                  fill="none"
                  stroke="#90c8b6"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />

                {/* Draggable Upper Lid Handle */}
                <circle
                  cx={cx}
                  cy={upperMidYPos - 2}
                  r="4"
                  fill="#0c1a15"
                  stroke="#f2b84b"
                  strokeWidth="1.6"
                  className={handleDotClass('eyeLidUpper')}
                  onPointerEnter={() => setHoveredHandle('eyeLidUpper')}
                  onPointerLeave={() => setHoveredHandle(null)}
                  onPointerDown={(e) => beginDrag(e, 'eyeLidUpper', side)}
                />

                {/* Draggable Lower Lid (Squint) Handle */}
                <circle
                  cx={cx}
                  cy={lowerMidYPos + 2}
                  r="3.8"
                  fill="#0c1a15"
                  stroke="#4fb59a"
                  strokeWidth="1.6"
                  className={handleDotClass('eyeLidLower')}
                  onPointerEnter={() => setHoveredHandle('eyeLidLower')}
                  onPointerLeave={() => setHoveredHandle(null)}
                  onPointerDown={(e) => beginDrag(e, 'eyeLidLower', side)}
                />
              </g>
            );
          })}

          {/* Smooth 3-Point Quadratic Eyebrow Curves */}
          <path
            d={`M ${browL_out.x} ${browL_out.y} Q ${browL_mid.x} ${browL_mid.y * 2 - (browL_out.y + browL_in.y) / 2} ${browL_in.x} ${browL_in.y}`}
            fill="none"
            stroke="#C084FC"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <path
            d={`M ${browR_in.x} ${browR_in.y} Q ${browR_mid.x} ${browR_mid.y * 2 - (browR_out.y + browR_in.y) / 2} ${browR_out.x} ${browR_out.y}`}
            fill="none"
            stroke="#C084FC"
            strokeWidth="3.2"
            strokeLinecap="round"
          />

          {/* 3 Interactive Knots per Eyebrow */}
          {(
            [
              { pt: browL_out, id: 'browOuter' as const, side: -1 as const },
              { pt: browL_mid, id: 'browMid' as const, side: -1 as const },
              { pt: browL_in, id: 'browInner' as const, side: -1 as const },
              { pt: browR_in, id: 'browInner' as const, side: 1 as const },
              { pt: browR_mid, id: 'browMid' as const, side: 1 as const },
              { pt: browR_out, id: 'browOuter' as const, side: 1 as const },
            ]
          ).map(({ pt, id, side }, idx) => (
            <circle
              key={`${id}-${idx}`}
              cx={pt.x}
              cy={pt.y}
              r="5"
              fill={activeHandle === id ? '#C084FC' : '#0c1a15'}
              stroke="#C084FC"
              strokeWidth="2"
              className={handleDotClass(id)}
              onPointerEnter={() => setHoveredHandle(id)}
              onPointerLeave={() => setHoveredHandle(null)}
              onPointerDown={(e) => beginDrag(e, id, side)}
            />
          ))}

          {/* Smooth Connected Mouth Curve */}
          <g opacity={mouthAttached ? 1 : 0.32}>
            {/* Inner dark mouth cavity fill when parted */}
            {mouthGap > 2.5 && (
              <path
                d={`M ${mouthL.x} ${mouthL.y} Q 120 ${upperMidY * 2 - mouthL.y} ${mouthR.x} ${mouthR.y} Q 120 ${lowerMidY * 2 - mouthL.y} ${mouthL.x} ${mouthL.y} Z`}
                fill="#29121a"
              />
            )}
            {/* Upper Lip Curve */}
            <path
              d={`M ${mouthL.x} ${mouthL.y} Q 120 ${upperMidY * 2 - mouthL.y} ${mouthR.x} ${mouthR.y}`}
              fill="none"
              stroke="#F472B6"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            {/* Lower Lip Curve */}
            <path
              d={`M ${mouthL.x} ${mouthL.y} Q 120 ${lowerMidY * 2 - mouthL.y} ${mouthR.x} ${mouthR.y}`}
              fill="none"
              stroke="#F472B6"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
            {/* Mouth Corner Knots */}
            <circle
              cx={mouthL.x}
              cy={mouthL.y}
              r="5.5"
              fill={activeHandle === 'mouthCorner' ? '#F472B6' : '#0c1a15'}
              stroke="#F472B6"
              strokeWidth="2"
              className={handleDotClass('mouthCorner', !mouthAttached)}
              onPointerEnter={() => mouthAttached && setHoveredHandle('mouthCorner')}
              onPointerLeave={() => setHoveredHandle(null)}
              onPointerDown={(e) => beginDrag(e, 'mouthCorner', -1)}
            />
            <circle
              cx={mouthR.x}
              cy={mouthR.y}
              r="5.5"
              fill={activeHandle === 'mouthCorner' ? '#F472B6' : '#0c1a15'}
              stroke="#F472B6"
              strokeWidth="2"
              className={handleDotClass('mouthCorner', !mouthAttached)}
              onPointerEnter={() => mouthAttached && setHoveredHandle('mouthCorner')}
              onPointerLeave={() => setHoveredHandle(null)}
              onPointerDown={(e) => beginDrag(e, 'mouthCorner', 1)}
            />
            {/* Upper & Lower Lip Center Knots */}
            <circle
              cx={120}
              cy={upperMidY}
              r="4.2"
              fill={activeHandle === 'upperLip' ? '#F472B6' : '#0c1a15'}
              stroke="#F472B6"
              strokeWidth="1.8"
              className={handleDotClass('upperLip', !mouthAttached)}
              onPointerEnter={() => mouthAttached && setHoveredHandle('upperLip')}
              onPointerLeave={() => setHoveredHandle(null)}
              onPointerDown={(e) => beginDrag(e, 'upperLip', 0)}
            />
            <circle
              cx={120}
              cy={lowerMidY}
              r="4.2"
              fill={activeHandle === 'lowerLip' ? '#F472B6' : '#0c1a15'}
              stroke="#F472B6"
              strokeWidth="1.8"
              className={handleDotClass('lowerLip', !mouthAttached)}
              onPointerEnter={() => mouthAttached && setHoveredHandle('lowerLip')}
              onPointerLeave={() => setHoveredHandle(null)}
              onPointerDown={(e) => beginDrag(e, 'lowerLip', 0)}
            />
          </g>
        </svg>

        {/* Quick Eye State Buttons + Blink Controls */}
        <div className="mt-1.5 flex flex-wrap items-center gap-1 border-t border-[#2d584b]/70 pt-1.5">
          {(
            [
              ['Normal', { upperLidOpen: 1, lowerLidOpen: 1 }],
              ['Wide', { upperLidOpen: 1.45, lowerLidOpen: 1.38 }],
              ['Sleepy', { upperLidOpen: 0.62, lowerLidOpen: 0.45 }],
              ['Closed', { upperLidOpen: 0, lowerLidOpen: 0 }],
            ] as const
          ).map(([label, patch]) => (
            <button
              key={label}
              type="button"
              onClick={() => commitFace(patch)}
              className="flex-1 rounded-md bg-[#16302a] border border-[#2d584b] px-1.5 py-1 text-[10px] font-bold text-[#f3ead3] hover:border-[#f2b84b] whitespace-nowrap"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Primary "Key Expression" Action */}
      {!hideKeyButton && onKeyExpression && (
        <button
          type="button"
          onClick={onKeyExpression}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#f2b84b] px-3 py-2 text-xs font-black text-[#0e1d18] hover:brightness-105 active:scale-[0.99] transition whitespace-nowrap"
        >
          <BookmarkPlus className="size-3.5" aria-hidden="true" />
          <span>{playheadLabel ? `Key Expression at ${playheadLabel}` : 'Key Expression'}</span>
        </button>
      )}

      {/* Blink Row */}
      <div className="flex items-center justify-between gap-2 rounded-xl bg-[#0e1d18] px-2.5 py-1.5 border border-[#2d584b]">
        <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
          <input
            type="checkbox"
            checked={autoBlink}
            onChange={(e) => onToggleAutoBlink(e.target.checked)}
            className="accent-[#f2b84b]"
          />
          <span>Auto-blink</span>
        </label>
        <button
          type="button"
          onClick={onTriggerBlink}
          className="inline-flex items-center gap-1 rounded-lg bg-[#16302a] border border-[#2d584b] px-2 py-0.5 text-[11px] font-bold text-[#f3ead3] hover:border-[#f2b84b]"
        >
          <Eye className="size-3" aria-hidden="true" />
          <span>Blink</span>
        </button>
      </div>

      {/* Micro-Control Sliders by Facial Region */}
      <div className="space-y-3 pt-0.5">
        {SLIDER_GROUPS.map((group) => {
          const items = FACE_SLIDERS.filter((s) => s.group === group);
          if (items.length === 0) return null;
          const isMouthGroup = group === 'Mouth';
          return (
            <div key={group} className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h4 className="text-[10px] font-black uppercase tracking-wider text-[#f2b84b]">
                  {group}
                </h4>
                {isMouthGroup && !mouthAttached && (
                  <span className="text-[10px] text-[#4fb59a] font-semibold">Detached</span>
                )}
                {isMouthGroup && mouthAttached && (
                  <button
                    type="button"
                    onClick={() =>
                      commitFace({
                        mouthClose: mClose >= 0.9 ? 0 : 1,
                        ...(mClose < 0.9 ? { upperLipLift: 0, lowerLipDrop: 0 } : {}),
                      })
                    }
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold border transition ${
                      mClose >= 0.9
                        ? 'bg-[#f2b84b] text-[#0e1d18] border-[#f2b84b]'
                        : 'bg-[#16302a] text-[#f3ead3] border-[#2d584b] hover:border-[#f2b84b]'
                    }`}
                  >
                    {mClose >= 0.9 ? 'Mouth Sealed' : 'Seal Lips (M)'}
                  </button>
                )}
              </div>
              <div className={`space-y-2 ${isMouthGroup && !mouthAttached ? 'opacity-45' : ''}`}>
                {items.map((s) => {
                  const rawVal = nf[s.key];
                  const val = typeof rawVal === 'number' ? rawVal : 0;
                  return (
                    <label key={s.key} className="block space-y-0.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#f3ead3]/90">{s.label}</span>
                        <span className="font-mono tabular-nums text-[#f3ead3]/75">
                          {val >= 0 && s.min < 0 ? `+${val.toFixed(2)}` : val.toFixed(2)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={s.min}
                        max={s.max}
                        step={0.02}
                        disabled={isMouthGroup && !mouthAttached}
                        value={val}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          commitFace({ [s.key]: v } as Partial<Required<FaceParams>>);
                        }}
                        className="w-full h-1.5 cursor-pointer accent-[#f2b84b] disabled:cursor-not-allowed"
                      />
                      <div className="flex items-center justify-between text-[9px] text-[#f3ead3]/55">
                        <span>{s.lo}</span>
                        <span>{s.hi}</span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
