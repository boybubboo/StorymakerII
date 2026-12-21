import * as THREE from 'three';
import {
  isBrowBoneName,
  isEyeballBoneName,
  isEyelidBoneName,
  normalizeMorphKey,
} from '../characterMaker/mouthAnimator';
import type {
  ActorVoiceDefaultsBundle,
  CustomRigSettings,
  FaceExpressionLandmarkId,
  FacePinOffsets,
  JawHingeAxis,
  RigBoneRole,
  SavedPhonemeEntry,
  SavedVoiceMoodPreset,
} from '../../types/motion';
import type { CustomAssetMeta } from '../../types/maker/assets';

/** Mouth shape described with the six morph channels the mouth animator understands. */
export interface MouthShape {
  openAh: number;
  roundOo: number;
  wideEe: number;
  close: number;
  smile: number;
  snarl: number;
  /** Side-locked upper lip arch: -1 curves center down, +1 arches center up into an O/W shape while locking sides */
  upperMouthCurve?: number;
  /** Side-locked upper teeth arch: -1 curves down, +1 arches center upper teeth up while locking outer sides */
  upperTeethCurve?: number;
  /** Side-locked lower teeth arch: -1.25 curves center lower teeth down (O), +1 arches center up while locking outer sides */
  lowerTeethCurve?: number;
  /** Overall mouth scale around mouth center: -0.65 shrinks the current shape, +0.55 enlarges it */
  mouthSize?: number;
  /** Jaw slide in/out: -1 tucks lower jaw back (F/V overbite), +1 juts lower jaw forward (M/B/P seal) */
  jawForward?: number;
  /** Flatten natural smile/U-curve of the lips into a straighter horizontal line for M/B/P (0..1) */
  lipFlatten?: number;
  /** Upper lip purse: curves upper lip up in the center and pinches very small toward center X (top of W shape, 0..1) */
  upperLipPurse?: number;
  /** Lower lip purse: keeps lower downward curve and pinches very small toward center X (bottom of W shape, 0..1) */
  lowerLipPurse?: number;
  /** Oval O / funnel shape: sides pull inward while upper lip goes higher and lower lip goes lower (0..1) */
  mouthFunnelO?: number;
  /** Upper lip roll/fold: -1 flares/curls outward, +1 folds inward over top teeth (-1..1) */
  upperLipRoll?: number;
  /** Lower lip roll/fold: -1 flares/pouts outward, +1 folds inward over bottom teeth or under top teeth for F/V (-1..1) */
  lowerLipRoll?: number;
  /** Upper lip vertical lift/drop independent of jaw (-1 drops low, +1 lifts high) */
  upperLipRaise?: number;
  /** Lower lip vertical drop/raise independent of jaw (-1 drops low, +1 raises high) */
  lowerLipRaise?: number;
  /** Cheek hollow / puff (-0.35..1), useful for B/P plosive air buildup */
  cheekPuff?: number;
  /** Teeth reveal only; moves teeth without bending the lips */
  teeth: number;
  /** Tiny circle lips, like whistling or saying "wow" (0..1) */
  pursed?: number;
  /** Upper teeth slide: -1 tucked up out of sight, +1 dropped down */
  upperTeeth?: number;
  /** Lower teeth slide: -1 lowered out of sight, +1 raised */
  lowerTeeth?: number;
  /** Upper teeth depth: -1 tucked back, +1 pushed forward */
  upperTeethDepth?: number;
  /** Lower teeth depth: -1 tucked back, +1 pushed forward */
  lowerTeethDepth?: number;
  /** Upper teeth tilt in/out (-1 angled in toward tongue, +1 angled out/flared forward) */
  upperTeethPitch?: number;
  /** Lower teeth tilt in/out (-1 angled in toward tongue, +1 angled out/flared forward) */
  lowerTeethPitch?: number;
  /** Upper teeth height: -1 short, +1 tall */
  upperTeethThickness?: number;
  /** Lower teeth height: -1 short, +1 tall */
  lowerTeethThickness?: number;
  /** Upper teeth horizontal width: -1 narrow, +1 wide */
  upperTeethWidth?: number;
  /** Lower teeth horizontal width: -1 narrow, +1 wide */
  lowerTeethWidth?: number;
  /** Upper teeth overall 3D size: -1 small, +1 large */
  upperTeethSize?: number;
  /** Lower teeth overall 3D size: -1 small, +1 large */
  lowerTeethSize?: number;
  /** Tongue: -1 thin, +1 thick */
  tongueWidth?: number;
  /** Tongue back/root width: -1 narrow, +1 wide */
  tongueRootWidth?: number;
  /** Tongue front/tip width: -1 narrow, +1 wide */
  tongueTipWidth?: number;
  /** Tongue overall 3D size: -1 small, +1 large */
  tongueSize?: number;
  /** Tongue: -1 pulled in, +1 poking out */
  tongueOut?: number;
  /** Tongue body: -1 down, +1 up */
  tongueLift?: number;
  /** Tongue tip only: -1 down, +1 up */
  tongueTip?: number;
  /** Direct raw GLB shape-key weights (e.g. CC5/ARKit morph target name -> 0..1) for full character mouth sculpting. */
  morphOverrides?: Record<string, number>;
  /** Direct jaw bone opening (0..1) for external rigs (e.g. CC_Base_JawRoot) in Direct Morph mode. */
  jawBoneAmount?: number;
  /** When true, only morphOverrides + jawBoneAmount drive external GLB mouth morphs (bypasses auto-mapped presets). */
  useDirectMorphs?: boolean;
  /** Fine 3D facial pin offsets (in character Head-origin meters) sculpted for this viseme. */
  pinOffsets?: FacePinOffsets;
}

export interface MouthSliderDef {
  key: keyof MouthShape;
  label: string;
  hint: string;
  group: 'Lips and jaw' | 'Teeth' | 'Tongue';
  min: number;
  max: number;
  lo?: string;
  hi?: string;
}

export const MOUTH_SHAPE_KEYS: MouthSliderDef[] = [
  { key: 'openAh', label: 'Jaw open', hint: 'How far the jaw drops. Zero is shut.', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'jawForward', label: 'Jaw in / out', hint: 'Slides the lower jaw back inside (for F/V overbite) or forward out (for M/B/P seal)', group: 'Lips and jaw', min: -1, max: 1, lo: 'Back (F/V)', hi: 'Forward (M)' },
  { key: 'close', label: 'Lips pressed', hint: 'Pressed shut, like m, b, p. Closes the mouth completely.', group: 'Lips and jaw', min: 0, max: 1 },
  { key: 'lipFlatten', label: 'Flatten lip curve', hint: 'Flattens the curved U-smile shape of the lips into a flatter horizontal seal for M/B/P', group: 'Lips and jaw', min: 0, max: 1, lo: 'Natural curve', hi: 'Flat seal' },
  { key: 'upperLipPurse', label: 'Upper lip purse', hint: 'Curves the upper lip center upward and shrinks it very small toward center (top of W shape)', group: 'Lips and jaw', min: 0, max: 1, lo: 'Relaxed', hi: 'Tight W top' },
  { key: 'lowerLipPurse', label: 'Lower lip purse', hint: 'Keeps the lower lip curved down and shrinks it very small toward center (bottom of W shape)', group: 'Lips and jaw', min: 0, max: 1, lo: 'Relaxed', hi: 'Tight W bot' },
  { key: 'mouthFunnelO', label: 'O shape (oval)', hint: 'Draws sides moderately inward while upper lip rises high and lower lip drops low into an oval O', group: 'Lips and jaw', min: 0, max: 1, lo: 'Relaxed', hi: 'Oval O' },
  { key: 'upperLipRoll', label: 'Upper lip roll / fold', hint: 'Left flares upper lip outward; right folds upper lip inward over top teeth for M/B/P', group: 'Lips and jaw', min: -1, max: 1, lo: 'Flare out', hi: 'Fold in' },
  { key: 'lowerLipRoll', label: 'Lower lip roll / fold', hint: 'Left pouts lower lip outward; right folds lower lip inward over teeth or under upper teeth for F/V & M/B/P', group: 'Lips and jaw', min: -1, max: 1, lo: 'Flare out', hi: 'Fold in' },
  { key: 'upperLipRaise', label: 'Upper lip up / down', hint: 'Independently drops or lifts the upper lip vertically', group: 'Lips and jaw', min: -1, max: 1, lo: 'Drop', hi: 'Raise' },
  { key: 'lowerLipRaise', label: 'Lower lip up / down', hint: 'Independently drops or raises the lower lip vertically', group: 'Lips and jaw', min: -1, max: 1, lo: 'Drop', hi: 'Raise' },
  { key: 'roundOo', label: 'Round lips', hint: 'Pucker, like oo and oh', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'pursed', label: 'Pursed lips', hint: 'Top and bottom lips small and curled in to a tiny circle, like whistling or wow', group: 'Lips and jaw', min: 0, max: 1 },
  { key: 'wideEe', label: 'Wide lips', hint: 'Stretch sideways, like ee', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'smile', label: 'Smile corners', hint: 'Pull the corners up', group: 'Lips and jaw', min: 0, max: 1.4 },
  { key: 'upperMouthCurve', label: 'Upper mouth curve', hint: 'Locks the mouth sides and curves the top lip up into an inverted-smile arch for O and W shapes (left curves down)', group: 'Lips and jaw', min: -1, max: 1.25, lo: 'Smile down', hi: 'Arch up (O)' },
  { key: 'snarl', label: 'Snarl / lip flare', hint: 'Left: pulls corners down. Right: lifts and flares canines, like f and v', group: 'Lips and jaw', min: -1, max: 1, lo: 'Curl down', hi: 'Flare up' },
  { key: 'cheekPuff', label: 'Cheek puff / hollow', hint: 'Inflates cheeks for B/P plosives or sucks them in slightly', group: 'Lips and jaw', min: -0.35, max: 1, lo: 'Hollow', hi: 'Puff' },
  { key: 'mouthSize', label: 'Mouth size', hint: 'Shrinks or enlarges the whole mouth shape around its center while keeping its current pose', group: 'Lips and jaw', min: -0.65, max: 0.55, lo: 'Smaller', hi: 'Larger' },
  { key: 'teeth', label: 'Part the teeth', hint: 'Opens the teeth only. The lips stay put', group: 'Teeth', min: 0, max: 1.4 },
  { key: 'upperTeeth', label: 'Upper teeth position', hint: 'Slide the top teeth up to hide them, or down to show them', group: 'Teeth', min: -1, max: 1, lo: 'Hidden', hi: 'Dropped' },
  { key: 'upperTeethCurve', label: 'Upper teeth curve', hint: 'Locks the outer teeth at the sides and curves the top center teeth up to follow the upper lip in O and W shapes', group: 'Teeth', min: -1, max: 1.25, lo: 'Curve down', hi: 'Arch up (O)' },
  { key: 'upperTeethWidth', label: 'Upper teeth width', hint: 'Make the top teeth narrower or wider side-to-side', group: 'Teeth', min: -1, max: 1, lo: 'Narrow', hi: 'Wide' },
  { key: 'upperTeethThickness', label: 'Upper teeth height', hint: 'Make the top teeth shorter or taller. The gum line stays put', group: 'Teeth', min: -1, max: 1, lo: 'Short', hi: 'Tall' },
  { key: 'upperTeethSize', label: 'Upper teeth overall size', hint: 'Shrink or enlarge the top teeth overall in all dimensions', group: 'Teeth', min: -1, max: 1, lo: 'Small', hi: 'Large' },
  { key: 'upperTeethDepth', label: 'Upper teeth depth', hint: 'Push the top teeth back inside the mouth or forward past the lip', group: 'Teeth', min: -1, max: 1, lo: 'Back', hi: 'Forward' },
  { key: 'upperTeethPitch', label: 'Upper teeth tilt', hint: 'Rotate the top teeth inward toward the tongue or flared outward', group: 'Teeth', min: -1, max: 1, lo: 'Tilt in', hi: 'Tilt out' },
  { key: 'lowerTeeth', label: 'Lower teeth position', hint: 'Slide the bottom teeth down to hide them, or up to show them', group: 'Teeth', min: -1, max: 1, lo: 'Hidden', hi: 'Raised' },
  { key: 'lowerTeethCurve', label: 'Lower teeth curve', hint: 'Locks the outer lower teeth at the sides and curves the bottom center teeth down (O) or up while keeping the sides anchored', group: 'Teeth', min: -1.25, max: 1, lo: 'Curve down (O)', hi: 'Arch up' },
  { key: 'lowerTeethWidth', label: 'Lower teeth width', hint: 'Make the bottom teeth narrower or wider side-to-side', group: 'Teeth', min: -1, max: 1, lo: 'Narrow', hi: 'Wide' },
  { key: 'lowerTeethThickness', label: 'Lower teeth height', hint: 'Make the bottom teeth shorter or taller. The gum line stays put', group: 'Teeth', min: -1, max: 1, lo: 'Short', hi: 'Tall' },
  { key: 'lowerTeethSize', label: 'Lower teeth overall size', hint: 'Shrink or enlarge the bottom teeth overall in all dimensions', group: 'Teeth', min: -1, max: 1, lo: 'Small', hi: 'Large' },
  { key: 'lowerTeethDepth', label: 'Lower teeth depth', hint: 'Push the bottom teeth back inside the mouth or forward past the lip', group: 'Teeth', min: -1, max: 1, lo: 'Back', hi: 'Forward' },
  { key: 'lowerTeethPitch', label: 'Lower teeth tilt', hint: 'Rotate the bottom teeth inward toward the tongue or flared outward', group: 'Teeth', min: -1, max: 1, lo: 'Tilt in', hi: 'Tilt out' },
  { key: 'tongueRootWidth', label: 'Tongue width root', hint: 'Narrow or widen the back/root base of the tongue', group: 'Tongue', min: -1, max: 1, lo: 'Narrow', hi: 'Wide' },
  { key: 'tongueTipWidth', label: 'Tongue width tip', hint: 'Narrow or widen the front tip of the tongue', group: 'Tongue', min: -1, max: 1, lo: 'Narrow', hi: 'Wide' },
  { key: 'tongueSize', label: 'Overall tongue size', hint: 'Shrink or enlarge the entire tongue in all directions', group: 'Tongue', min: -1, max: 1, lo: 'Small', hi: 'Large' },
  { key: 'tongueWidth', label: 'Tongue thickness', hint: 'Thin to thick', group: 'Tongue', min: -1, max: 1, lo: 'Thin', hi: 'Thick' },
  { key: 'tongueOut', label: 'Tongue in or out', hint: 'Pull the tongue back or poke it out', group: 'Tongue', min: -1, max: 1, lo: 'In', hi: 'Out' },
  { key: 'tongueLift', label: 'Tongue up or down', hint: 'Raise or lower the whole tongue', group: 'Tongue', min: -1, max: 1, lo: 'Down', hi: 'Up' },
  { key: 'tongueTip', label: 'Tongue tip only', hint: 'Curl just the tip up or down', group: 'Tongue', min: -1, max: 1, lo: 'Tip down', hi: 'Tip up' },
];

export const NEUTRAL_MOUTH: MouthShape = {
  openAh: 0,
  roundOo: 0,
  wideEe: 0,
  close: 0,
  smile: 0,
  snarl: 0,
  upperMouthCurve: 0,
  upperTeethCurve: 0,
  lowerTeethCurve: 0,
  mouthSize: 0,
  jawForward: 0,
  lipFlatten: 0,
  upperLipPurse: 0,
  lowerLipPurse: 0,
  mouthFunnelO: 0,
  upperLipRoll: 0,
  lowerLipRoll: 0,
  upperLipRaise: 0,
  lowerLipRaise: 0,
  cheekPuff: 0,
  teeth: 0,
  pursed: 0,
  upperTeeth: 0,
  lowerTeeth: 0,
  upperTeethDepth: 0,
  lowerTeethDepth: 0,
  upperTeethPitch: 0,
  lowerTeethPitch: 0,
  upperTeethThickness: 0,
  lowerTeethThickness: 0,
  upperTeethWidth: 0,
  lowerTeethWidth: 0,
  upperTeethSize: 0,
  lowerTeethSize: 0,
  tongueWidth: 0,
  tongueRootWidth: 0,
  tongueTipWidth: 0,
  tongueSize: 0,
  tongueOut: 0,
  tongueLift: 0,
  tongueTip: 0,
};

export interface Phoneme {
  id: string;
  label: string;
  sounds: string;
  shape: MouthShape;
  custom?: boolean;
}

export const PHONEME_LIBRARY: Phoneme[] = [
  { id: 'rest', label: 'Rest', sounds: 'silence', shape: { ...NEUTRAL_MOUTH } },
  {
    id: 'mbp',
    label: 'M B P',
    sounds: 'mom, bop, pup',
    shape: {
      ...NEUTRAL_MOUTH,
      openAh: 0,
      roundOo: 0.05,
      wideEe: 0,
      close: 1,
      lipFlatten: 0.55,
      upperLipRoll: 0.42,
      lowerLipRoll: 0.42,
      jawForward: 0.15,
      smile: 0,
      snarl: 0,
      teeth: 0,
    },
  },
  { id: 'ai', label: 'A I', sounds: 'cat, bike, ah', shape: { ...NEUTRAL_MOUTH, openAh: 0.95, roundOo: 0, wideEe: 0.15, close: 0, smile: 0, snarl: 0, teeth: 0 } },
  { id: 'e', label: 'E', sounds: 'bed, yes, eh', shape: { ...NEUTRAL_MOUTH, openAh: 0.5, roundOo: 0, wideEe: 0.55, close: 0, smile: 0.1, snarl: 0, teeth: 0 } },
  { id: 'ee', label: 'EE', sounds: 'feet, me, see', shape: { ...NEUTRAL_MOUTH, openAh: 0.2, roundOo: 0, wideEe: 0.95, close: 0, smile: 0.35, snarl: 0, teeth: 0 } },
  { id: 'o', label: 'O', sounds: 'go, hot, saw', shape: { ...NEUTRAL_MOUTH, openAh: 0.6, roundOo: 0.65, mouthFunnelO: 0.72, wideEe: 0, close: 0, smile: 0, snarl: 0, upperMouthCurve: 0.72, upperTeethCurve: 0.72, teeth: 0 } },
  { id: 'oh', label: 'Open O', sounds: 'oh, open, wow', shape: { ...NEUTRAL_MOUTH, openAh: 1.1, roundOo: 0.85, mouthFunnelO: 0.92, upperMouthCurve: 0.95, upperTeethCurve: 0.95, upperTeeth: -0.35 } },
  { id: 'pur', label: 'Pursed', sounds: 'whistle, when, who', shape: { ...NEUTRAL_MOUTH, pursed: 0.65, upperLipPurse: 0.85, lowerLipPurse: 0.85, roundOo: 0.45, upperMouthCurve: 0.45, upperTeethCurve: 0.45 } },
  { id: 'u', label: 'U / OO', sounds: 'you, boot, moon', shape: { ...NEUTRAL_MOUTH, openAh: 0.2, roundOo: 0.95, upperLipPurse: 0.25, lowerLipPurse: 0.25, wideEe: 0, close: 0, smile: 0, snarl: 0, upperMouthCurve: 0.62, upperTeethCurve: 0.62, teeth: 0 } },
  { id: 'wq', label: 'W Q', sounds: 'we, queen, wow', shape: { ...NEUTRAL_MOUTH, openAh: 0.15, roundOo: 0.65, upperLipPurse: 0.55, lowerLipPurse: 0.55, wideEe: 0, close: 0.1, smile: 0, snarl: 0, upperMouthCurve: 0.65, upperTeethCurve: 0.65, teeth: 0 } },
  { id: 'fv', label: 'F V', sounds: 'fish, very', shape: { ...NEUTRAL_MOUTH, openAh: 0.12, jawForward: -0.28, lowerLipRoll: 0.62, upperLipRaise: 0.18, roundOo: 0, wideEe: 0.1, close: 0.25, smile: 0, snarl: 0, teeth: 0.7 } },
  { id: 'lth', label: 'L TH', sounds: 'lull, think, the', shape: { ...NEUTRAL_MOUTH, openAh: 0.4, roundOo: 0, wideEe: 0.25, close: 0, smile: 0, snarl: 0, teeth: 0.2 } },
  { id: 'sh', label: 'SH CH J', sounds: 'ship, chop, jam', shape: { ...NEUTRAL_MOUTH, openAh: 0.28, roundOo: 0.55, wideEe: 0, close: 0, smile: 0, snarl: 0, teeth: 0.15 } },
  { id: 'r', label: 'R', sounds: 'run, red, car', shape: { ...NEUTRAL_MOUTH, openAh: 0.25, roundOo: 0.55, wideEe: 0, close: 0, smile: 0, snarl: 0, upperMouthCurve: 0.35, upperTeethCurve: 0.35, teeth: 0.12 } },
  { id: 'cdg', label: 'C D G K N S T', sounds: 'dog, sit, cat', shape: { ...NEUTRAL_MOUTH, openAh: 0.28, roundOo: 0, wideEe: 0.45, close: 0, smile: 0.05, snarl: 0, teeth: 0.1 } },
];

export function getPhoneme(id: string, library: Phoneme[] = PHONEME_LIBRARY): Phoneme {
  return library.find((p) => p.id === id) ?? PHONEME_LIBRARY.find((p) => p.id === id) ?? PHONEME_LIBRARY[0];
}

export function cloneFacePinOffsets(raw?: FacePinOffsets | null): FacePinOffsets | undefined {
  if (!raw) return undefined;
  let out: FacePinOffsets | undefined;
  for (const [k, v] of Object.entries(raw)) {
    if (!Array.isArray(v) || v.length < 3) continue;
    const x = Number(v[0]);
    const y = Number(v[1]);
    const z = Number(v[2]);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    if (Math.abs(x) < 1e-5 && Math.abs(y) < 1e-5 && Math.abs(z) < 1e-5) continue;
    if (!out) out = {};
    out[k as FaceExpressionLandmarkId] = [
      Math.round(THREE.MathUtils.clamp(x, -0.35, 0.35) * 10000) / 10000,
      Math.round(THREE.MathUtils.clamp(y, -0.35, 0.35) * 10000) / 10000,
      Math.round(THREE.MathUtils.clamp(z, -0.35, 0.35) * 10000) / 10000,
    ];
  }
  return out;
}

export function lerpFacePinOffsets(
  a?: FacePinOffsets | null,
  b?: FacePinOffsets | null,
  k = 0.5
): FacePinOffsets | undefined {
  if (!a && !b) return undefined;
  const keys = new Set([
    ...(a ? Object.keys(a) : []),
    ...(b ? Object.keys(b) : []),
  ]) as Set<FaceExpressionLandmarkId>;
  let out: FacePinOffsets | undefined;
  for (const id of keys) {
    const va = a?.[id];
    const vb = b?.[id];
    const x = lerp(va?.[0] ?? 0, vb?.[0] ?? 0, k);
    const y = lerp(va?.[1] ?? 0, vb?.[1] ?? 0, k);
    const z = lerp(va?.[2] ?? 0, vb?.[2] ?? 0, k);
    if (Math.abs(x) < 1e-5 && Math.abs(y) < 1e-5 && Math.abs(z) < 1e-5) continue;
    if (!out) out = {};
    out[id] = [x, y, z];
  }
  return out;
}

export function areFacePinOffsetsEqual(
  a?: FacePinOffsets | null,
  b?: FacePinOffsets | null,
  eps = 0.0002
): boolean {
  const keys = new Set([
    ...(a ? Object.keys(a) : []),
    ...(b ? Object.keys(b) : []),
  ]) as Set<FaceExpressionLandmarkId>;
  for (const id of keys) {
    const va = a?.[id];
    const vb = b?.[id];
    if (
      Math.abs((va?.[0] ?? 0) - (vb?.[0] ?? 0)) > eps ||
      Math.abs((va?.[1] ?? 0) - (vb?.[1] ?? 0)) > eps ||
      Math.abs((va?.[2] ?? 0) - (vb?.[2] ?? 0)) > eps
    ) {
      return false;
    }
  }
  return true;
}

export function withDefaults(shape: Partial<MouthShape>): MouthShape {
  return {
    ...NEUTRAL_MOUTH,
    ...shape,
    morphOverrides: shape.morphOverrides ? { ...shape.morphOverrides } : undefined,
    pinOffsets: cloneFacePinOffsets(shape.pinOffsets),
  };
}

const LIB_KEY = 'voice-phoneme-library-v1';
const CHAR_LIB_PREFIX = 'voice-phoneme-char-v1:';
const CHAR_NAME_LIB_PREFIX = 'voice-phoneme-name-v1:';
const CHAR_INTENSITY_PREFIX = 'voice-mouth-intensity-v1:';

function normalizeCharLabelKey(label?: string): string | null {
  if (!label) return null;
  const clean = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return clean.length >= 2 ? clean : null;
}

/**
 * Strips runtime studio role suffixes like `" (Equipped Hero)"` from actor labels so
 * defaults saved while equipped as Hero still match when unequipped or used elsewhere.
 */
function getCandidateCharLabelKeys(label?: string): string[] {
  if (!label) return [];
  const keys: string[] = [];
  const stripped = label.replace(/\s*\([^)]*\)\s*$/g, '').trim();
  const baseKey = normalizeCharLabelKey(stripped);
  const fullKey = normalizeCharLabelKey(label);
  if (baseKey) keys.push(baseKey);
  if (fullKey && fullKey !== baseKey) keys.push(fullKey);
  return keys;
}

export function serializePhonemeLibrary(lib: Phoneme[]): SavedPhonemeEntry[] {
  return lib.map((p) => ({
    id: p.id,
    ...(p.custom ? { label: p.label, sounds: p.sounds, custom: true } : {}),
    shape: withDefaults(p.shape) as unknown as Record<string, unknown>,
  }));
}

export function hydratePhonemeLibrary(saved: SavedPhonemeEntry[]): Phoneme[] {
  const out: Phoneme[] = PHONEME_LIBRARY.map((p) => {
    const hit = saved.find((s) => s.id === p.id);
    return { ...p, shape: hit ? withDefaults(hit.shape as Partial<MouthShape>) : { ...p.shape } };
  });
  saved
    .filter((s) => s.custom)
    .forEach((s) =>
      out.push({
        id: s.id,
        label: typeof s.label === 'string' && s.label.trim() ? s.label : 'Custom',
        sounds: typeof s.sounds === 'string' ? s.sounds : 'custom',
        shape: withDefaults((s.shape ?? {}) as Partial<MouthShape>),
        custom: true,
      })
    );
  return out;
}

function hydrateLibraryFromRaw(raw: string): Phoneme[] {
  const saved = JSON.parse(raw) as SavedPhonemeEntry[];
  return hydratePhonemeLibrary(saved);
}

export function loadSavedLibrary(
  characterId?: string,
  characterLabel?: string,
  persisted?: ActorVoiceDefaultsBundle | null
): Phoneme[] {
  try {
    if (persisted?.visemeLibrary && Array.isArray(persisted.visemeLibrary) && persisted.visemeLibrary.length > 0) {
      return hydratePhonemeLibrary(persisted.visemeLibrary);
    }
    if (typeof localStorage === 'undefined') {
      return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
    }
    if (characterId) {
      const byId = localStorage.getItem(`${CHAR_LIB_PREFIX}${characterId}`);
      if (byId) return hydrateLibraryFromRaw(byId);
    }
    for (const nameKey of getCandidateCharLabelKeys(characterLabel)) {
      const byName = localStorage.getItem(`${CHAR_NAME_LIB_PREFIX}${nameKey}`);
      if (byName) return hydrateLibraryFromRaw(byName);
    }
    // For imported external characters without a saved profile yet, start from clean factory library
    // rather than inheriting a different Character Maker default.
    if (characterId && !characterId.startsWith('cm:')) {
      return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
    }
    const raw = localStorage.getItem(LIB_KEY);
    if (!raw) return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
    return hydrateLibraryFromRaw(raw);
  } catch {
    return PHONEME_LIBRARY.map((p) => ({ ...p, shape: { ...p.shape } }));
  }
}

export function saveLibraryAsDefault(lib: Phoneme[], characterId?: string, characterLabel?: string): boolean {
  try {
    const payload = JSON.stringify(serializePhonemeLibrary(lib));
    if (characterId) {
      localStorage.setItem(`${CHAR_LIB_PREFIX}${characterId}`, payload);
      for (const nameKey of getCandidateCharLabelKeys(characterLabel)) {
        // Mirror under canonical base name & full label so equip/unequip/re-import retains sculpted visemes
        localStorage.setItem(`${CHAR_NAME_LIB_PREFIX}${nameKey}`, payload);
      }
      if (characterId.startsWith('cm:')) {
        localStorage.setItem(LIB_KEY, payload);
      }
    } else {
      localStorage.setItem(LIB_KEY, payload);
    }
    return true;
  } catch {
    /* storage full or blocked */
    return false;
  }
}

export function loadCharacterMouthIntensity(
  characterId?: string,
  characterLabel?: string,
  isExternal = false,
  persisted?: ActorVoiceDefaultsBundle | null
): number {
  const fallback = isExternal ? 0.65 : 1.0;
  try {
    if (typeof persisted?.visemeMouthIntensity === 'number' && Number.isFinite(persisted.visemeMouthIntensity)) {
      return THREE.MathUtils.clamp(persisted.visemeMouthIntensity, 0.15, 1.5);
    }
    if (typeof localStorage === 'undefined') return fallback;
    if (characterId) {
      const raw = localStorage.getItem(`${CHAR_INTENSITY_PREFIX}${characterId}`);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return THREE.MathUtils.clamp(parsed, 0.15, 1.5);
      }
    }
    for (const nameKey of getCandidateCharLabelKeys(characterLabel)) {
      const raw = localStorage.getItem(`${CHAR_INTENSITY_PREFIX}name:${nameKey}`);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return THREE.MathUtils.clamp(parsed, 0.15, 1.5);
      }
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export function saveCharacterMouthIntensity(value: number, characterId?: string, characterLabel?: string): boolean {
  try {
    const clamped = String(THREE.MathUtils.clamp(value, 0.15, 1.5));
    if (characterId) localStorage.setItem(`${CHAR_INTENSITY_PREFIX}${characterId}`, clamped);
    for (const nameKey of getCandidateCharLabelKeys(characterLabel)) {
      localStorage.setItem(`${CHAR_INTENSITY_PREFIX}name:${nameKey}`, clamped);
    }
    return true;
  } catch {
    /* ignore */
    return false;
  }
}

/**
 * Converts an auto-mapped abstract MouthShape into concrete native GLB morph weights + jaw bone drop
 * using the rig's matched mouth channels, giving artists a clean starting sculpt they can fine-tune.
 */
export function seedDirectMorphsFromAutoShape(
  shape: MouthShape,
  matchedMouthChannels: Record<string, string[]>,
  intensity = 0.65
): { morphOverrides: Record<string, number>; jawBoneAmount: number } {
  const overrides: Record<string, number> = {};
  const scale = THREE.MathUtils.clamp(intensity, 0.15, 1.5);
  const put = (channel: string, rawVal: number) => {
    const names = matchedMouthChannels[channel];
    if (!names || names.length === 0) return;
    const v = Math.round(THREE.MathUtils.clamp(rawVal * scale, 0, 1) * 100) / 100;
    if (v <= 0.005) return;
    for (const n of names) {
      overrides[n] = Math.max(overrides[n] ?? 0, v);
    }
  };

  const mouthSizeScale = Math.max(0.35, 1 + THREE.MathUtils.clamp(shape.mouthSize ?? 0, -0.65, 0.55));
  const close = THREE.MathUtils.clamp(shape.close ?? 0, 0, 1);
  const openFade = 1 - close * 0.45;
  const pursed = THREE.MathUtils.clamp(shape.pursed ?? 0, 0, 1);
  const upperPurse = THREE.MathUtils.clamp(shape.upperLipPurse ?? 0, 0, 1);
  const lowerPurse = THREE.MathUtils.clamp(shape.lowerLipPurse ?? 0, 0, 1);
  const funnelO = THREE.MathUtils.clamp(shape.mouthFunnelO ?? 0, 0, 1);
  const lowerRoll = THREE.MathUtils.clamp(shape.lowerLipRoll ?? 0, -1, 1);
  const upperRaise = THREE.MathUtils.clamp(shape.upperLipRaise ?? 0, -1, 1);
  const openAh = THREE.MathUtils.clamp(shape.openAh ?? 0, 0, 1.4) * (1 - close * 0.35) * (1 - pursed * 0.85) * mouthSizeScale;
  const roundOo = THREE.MathUtils.clamp((shape.roundOo ?? 0) + pursed * 0.9 + funnelO * 0.75, 0, 1.4);
  const wideEe = THREE.MathUtils.clamp(shape.wideEe ?? 0, 0, 1.4) * (1 - pursed * 0.85) * mouthSizeScale;
  const smile = THREE.MathUtils.clamp(shape.smile ?? 0, 0, 1.4) * (1 - pursed * 0.8) * mouthSizeScale;
  const snarl = THREE.MathUtils.clamp(shape.snarl ?? 0, -1, 1) * mouthSizeScale;
  const upperMouthCurve = THREE.MathUtils.clamp(shape.upperMouthCurve ?? 0, -1, 1.35) * mouthSizeScale;
  const teeth = THREE.MathUtils.clamp(shape.teeth ?? 0, 0, 1.4) * mouthSizeScale;

  const rawOpenVal = (openAh * 0.92 + funnelO * 0.25 + (roundOo * 0.32 * mouthSizeScale + wideEe * 0.22 + teeth * 0.25) * openFade) - close * 0.65;
  put('open', Math.min(1, rawOpenVal));
  put('openExtreme', Math.max(0, (rawOpenVal - 0.85) * 1.4));
  put('close', close);
  put('round', Math.max(roundOo * (1 - pursed * 0.35), funnelO) * mouthSizeScale);
  put('pucker', Math.max(pursed, (upperPurse + lowerPurse) * 0.5, roundOo * 0.6) + Math.max(0, 1 - mouthSizeScale) * 0.5);
  put('wide', wideEe);
  put('smile', smile);
  put('snarlUp', Math.max(0, snarl, upperRaise) + Math.max(0, upperMouthCurve) * 0.75 + teeth * 0.35);
  put('snarlDown', Math.max(0, -snarl) + Math.max(0, -upperMouthCurve) * 0.55);
  put('lowerDrop', teeth * 0.45 + openAh * 0.18 + Math.max(0, -(shape.lowerLipRaise ?? 0)) * 0.65);
  put('dental', Math.max(teeth * 0.85, Math.max(0, lowerRoll) * 0.7));

  const jawBoneAmount =
    Math.round(
      THREE.MathUtils.clamp(
        (openAh * 0.8 + (roundOo * 0.35 * mouthSizeScale + wideEe * 0.2 + teeth * 0.2 + Math.max(0, snarl) * 0.12) * (1 - close * 0.85)) *
          scale,
        0,
        1
      ) * 100
    ) / 100;

  return { morphOverrides: overrides, jawBoneAmount };
}

export function guessPhonemes(rawWord: string): string[] {
  let w = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return ['rest'];
  if (w.length > 3 && w.endsWith('e') && !w.endsWith('ee')) w = w.slice(0, -1);
  const out: string[] = [];
  const push = (id: string) => {
    if (out[out.length - 1] !== id) out.push(id);
  };
  const digraphs: [string, string][] = [
    ['th', 'lth'],
    ['sh', 'sh'],
    ['ch', 'sh'],
    ['zh', 'sh'],
    ['ph', 'fv'],
    ['ee', 'ee'],
    ['ea', 'ee'],
    ['ie', 'ee'],
    ['oo', 'u'],
    ['ou', 'o'],
    ['ow', 'o'],
    ['oa', 'o'],
    ['ai', 'e'],
    ['ay', 'e'],
    ['ey', 'e'],
    ['qu', 'wq'],
    ['wh', 'wq'],
  ];
  let i = 0;
  while (i < w.length) {
    const two = w.slice(i, i + 2);
    const dg = digraphs.find(([k]) => k === two);
    if (dg) {
      push(dg[1]);
      i += 2;
      continue;
    }
    const c = w[i];
    if ('mbp'.includes(c)) push('mbp');
    else if ('fv'.includes(c)) push('fv');
    else if (c === 'l') push('lth');
    else if ('wq'.includes(c)) push('wq');
    else if (c === 'a') push('ai');
    else if (c === 'e') push('e');
    else if (c === 'i') push('e');
    else if (c === 'y') push(i === w.length - 1 ? 'ee' : 'e');
    else if (c === 'o') push('o');
    else if (c === 'u') push('u');
    else if ('j'.includes(c)) push('sh');
    else if (c === 'r') push('r');
    else push('cdg');
    i += 1;
  }
  return out.length ? out : ['rest'];
}

export interface FaceParams {
  browRaise: number;
  browAngle: number;
  eyeOpen: number;
  smile: number;
  /** Independent eyeball horizontal gaze (-1 = left, +1 = right), added on top of head lookYaw. */
  eyeYaw?: number;
  /** Independent eyeball vertical gaze (-1 = down, +1 = up), added on top of head lookPitch. */
  eyePitch?: number;
  /** Lower-lid / cheek squint (0 = relaxed, 1 = tight squint / sleepy / happy squint). */
  eyeSquint?: number;
  /** Independent upper eyelid openness (0 = closed at midline, 1 = relaxed open, 1.5 = wide). */
  upperLidOpen?: number;
  /** Independent lower eyelid openness (0 = raised to midline, 1 = relaxed open, 1.5 = wide dropped). */
  lowerLidOpen?: number;
  /** Eyelid rotation angle around Z (-1 = uncertain/worried / \, 0 = level, +1 = displeased/stern \ /). */
  eyelidAngle?: number;
  /** Inner eyebrow vertical offset (-1 = furrowed down, +1 = worried/sad lift). */
  browInner?: number;
  /** Middle eyebrow arch offset (-1 = pressed down, +1 = high arch). */
  browMid?: number;
  /** Outer eyebrow tail offset (-1 = drooped, +1 = lifted). */
  browOuter?: number;
  /** Mouth corners vertical curve (-1 = frown, +1 = smile). */
  mouthCornerY?: number;
  /** Mouth horizontal width (-1 = pucker/narrow, +1 = wide grin). */
  mouthWidth?: number;
  /** Upper lip center lift (-1 = tucked down, +1 = sneer/lift). */
  upperLipLift?: number;
  /** Lower lip center drop (-1 = pushed up/pout, +1 = dropped/open). */
  lowerLipDrop?: number;
  /** Cheek puff (-0.5 = sucked in, 0 = neutral, +1 = puffed cheeks). */
  cheekPuff?: number;
  /** Nostril flare (0 = neutral, 1 = flared wide). */
  nostrilFlare?: number;
  /** Lip seal / mouth close (0 = natural/open rest, 1 = lips pressed shut for M/B/P or closed pose). */
  mouthClose?: number;
  /** Upper teeth vertical slide (-1 = slid up out of sight, +1 = dropped down). */
  upperTeethSlide?: number;
  /** Upper teeth depth (-1 = tucked back inside mouth, +1 = pushed forward). */
  upperTeethDepth?: number;
  /** Upper teeth height scale (-1 = shorter, +1 = taller). */
  upperTeethHeight?: number;
  /** Lower teeth vertical slide (-1 = lowered out of sight, +1 = raised up). */
  lowerTeethSlide?: number;
  /** Lower teeth depth (-1 = tucked back inside mouth, +1 = pushed forward). */
  lowerTeethDepth?: number;
  /** Lower teeth height scale (-1 = shorter, +1 = taller). */
  lowerTeethHeight?: number;
  /** When false ("Eyes & Brows Only"), mouth expression channels yield to speech lip-sync. Defaults to true. */
  attachMouth?: boolean;
  /** Fine 3D facial pin offsets (in character Head-origin meters) sculpted for this expression. */
  pinOffsets?: FacePinOffsets;
}
export interface HeadParams {
  nod: number;
  turn: number;
  tilt: number;
  lookYaw: number;
  lookPitch: number;
  lean: number;
}
export interface DirectorKey {
  id: string;
  t: number;
  face: FaceParams;
  head: HeadParams;
}

export const DEFAULT_FACE: Required<FaceParams> = {
  browRaise: 0,
  browAngle: 0,
  eyeOpen: 1,
  smile: 0,
  eyeYaw: 0,
  eyePitch: 0,
  eyeSquint: 0,
  upperLidOpen: 1,
  lowerLidOpen: 1,
  eyelidAngle: 0,
  browInner: 0,
  browMid: 0,
  browOuter: 0,
  mouthCornerY: 0,
  mouthWidth: 0,
  upperLipLift: 0,
  lowerLipDrop: 0,
  cheekPuff: 0,
  nostrilFlare: 0,
  mouthClose: 0,
  upperTeethSlide: 0,
  upperTeethDepth: 0,
  upperTeethHeight: 0,
  lowerTeethSlide: 0,
  lowerTeethDepth: 0,
  lowerTeethHeight: 0,
  attachMouth: true,
  pinOffsets: {},
};
export const DEFAULT_HEAD: HeadParams = { nod: 1, turn: 0.6, tilt: 0.5, lookYaw: 0, lookPitch: 0, lean: 0 };

export interface MoodPreset {
  id: string;
  label: string;
  face: FaceParams;
  head: Partial<HeadParams>;
  custom?: boolean;
}
export const MOOD_PRESETS: MoodPreset[] = [
  {
    id: 'neutral',
    label: 'Neutral',
    face: { ...DEFAULT_FACE },
    head: { lookYaw: 0, lookPitch: 0, lean: 0 },
  },
  {
    id: 'closed',
    label: 'Mouth Closed',
    face: {
      ...DEFAULT_FACE,
      mouthClose: 1,
      upperTeethSlide: -0.35,
      upperTeethDepth: -0.18,
    },
    head: { lookYaw: 0, lookPitch: 0, lean: 0 },
  },
  {
    id: 'happy',
    label: 'Happy',
    face: {
      ...DEFAULT_FACE,
      browRaise: 0.3,
      browAngle: -0.1,
      browInner: 0.15,
      browMid: 0.35,
      browOuter: 0.25,
      eyeOpen: 1.0,
      eyeSquint: 0.32,
      upperLidOpen: 0.96,
      lowerLidOpen: 0.68,
      smile: 0.8,
      mouthCornerY: 0.85,
      mouthWidth: 0.45,
      upperLipLift: 0.15,
      lowerLipDrop: 0.1,
      cheekPuff: 0.28,
      nostrilFlare: 0.12,
    },
    head: { lookPitch: 0.12, lean: 0.08, nod: 1.2 },
  },
  {
    id: 'mad',
    label: 'Mad',
    face: {
      ...DEFAULT_FACE,
      browRaise: -0.45,
      browAngle: 0.92,
      browInner: -0.92,
      browMid: -0.45,
      browOuter: 0.22,
      eyeOpen: 0.72,
      eyeSquint: 0.45,
      upperLidOpen: 0.62,
      lowerLidOpen: 0.56,
      smile: 0,
      mouthCornerY: -0.7,
      mouthWidth: -0.25,
      upperLipLift: 0.48,
      lowerLipDrop: -0.22,
      cheekPuff: 0.1,
      nostrilFlare: 0.85,
    },
    head: { lookPitch: -0.12, nod: 1.45, turn: 0.3 },
  },
  {
    id: 'sad',
    label: 'Sad',
    face: {
      ...DEFAULT_FACE,
      browRaise: 0.08,
      browAngle: -0.88,
      browInner: 0.85,
      browMid: 0.18,
      browOuter: -0.58,
      eyeOpen: 0.68,
      eyeSquint: 0.18,
      upperLidOpen: 0.64,
      lowerLidOpen: 0.86,
      smile: 0,
      mouthCornerY: -0.82,
      mouthWidth: -0.32,
      upperLipLift: -0.1,
      lowerLipDrop: -0.28,
      cheekPuff: -0.12,
      nostrilFlare: 0.05,
    },
    head: { lookPitch: -0.42, nod: 0.4 },
  },
  {
    id: 'shy',
    label: 'Shy',
    face: {
      ...DEFAULT_FACE,
      browRaise: 0.28,
      browAngle: -0.52,
      browInner: 0.58,
      browMid: 0.28,
      browOuter: -0.18,
      eyeOpen: 0.82,
      eyeSquint: 0.22,
      upperLidOpen: 0.78,
      lowerLidOpen: 0.78,
      eyeYaw: 0.42,
      eyePitch: -0.22,
      smile: 0.32,
      mouthCornerY: 0.35,
      mouthWidth: -0.35,
      upperLipLift: -0.05,
      lowerLipDrop: -0.15,
      cheekPuff: 0.18,
      nostrilFlare: 0,
    },
    head: { lookYaw: 0.48, lookPitch: -0.3, lean: -0.28, nod: 0.45 },
  },
  {
    id: 'surprised',
    label: 'Surprised',
    face: {
      ...DEFAULT_FACE,
      browRaise: 0.95,
      browAngle: -0.15,
      browInner: 0.82,
      browMid: 1.0,
      browOuter: 0.78,
      eyeOpen: 1.45,
      eyeSquint: 0,
      upperLidOpen: 1.45,
      lowerLidOpen: 1.38,
      smile: 0,
      mouthCornerY: -0.12,
      mouthWidth: -0.62,
      upperLipLift: 0.28,
      lowerLipDrop: 0.75,
      cheekPuff: -0.15,
      nostrilFlare: 0.38,
    },
    head: { lookPitch: 0.22, nod: 0.55 },
  },
  {
    id: 'bored',
    label: 'Bored',
    face: {
      ...DEFAULT_FACE,
      browRaise: -0.2,
      browAngle: -0.08,
      browInner: -0.18,
      browMid: -0.22,
      browOuter: -0.26,
      eyeOpen: 0.46,
      eyeSquint: 0.38,
      upperLidOpen: 0.42,
      lowerLidOpen: 0.76,
      eyeYaw: -0.15,
      eyePitch: -0.1,
      smile: 0,
      mouthCornerY: -0.25,
      mouthWidth: -0.15,
      upperLipLift: -0.12,
      lowerLipDrop: -0.08,
      cheekPuff: 0.08,
      nostrilFlare: 0,
    },
    head: { lookPitch: -0.18, lean: 0.45, nod: 0.28, turn: 0.2 },
  },
  {
    id: 'scared',
    label: 'Scared',
    face: {
      ...DEFAULT_FACE,
      browRaise: 0.72,
      browAngle: -0.78,
      browInner: 0.95,
      browMid: 0.65,
      browOuter: -0.28,
      eyeOpen: 1.48,
      eyeSquint: 0.08,
      upperLidOpen: 1.48,
      lowerLidOpen: 1.32,
      smile: 0,
      mouthCornerY: -0.58,
      mouthWidth: 0.52,
      upperLipLift: 0.25,
      lowerLipDrop: 0.58,
      cheekPuff: -0.22,
      nostrilFlare: 0.72,
    },
    head: { lookPitch: 0.1, lean: -0.25, nod: 0.35 },
  },
  {
    id: 'excited',
    label: 'Excited',
    face: {
      ...DEFAULT_FACE,
      browRaise: 0.75,
      browAngle: -0.12,
      browInner: 0.55,
      browMid: 0.85,
      browOuter: 0.72,
      eyeOpen: 1.32,
      eyeSquint: 0.15,
      upperLidOpen: 1.32,
      lowerLidOpen: 0.92,
      smile: 0.95,
      mouthCornerY: 0.96,
      mouthWidth: 0.68,
      upperLipLift: 0.32,
      lowerLipDrop: 0.48,
      cheekPuff: 0.36,
      nostrilFlare: 0.32,
    },
    head: { lookPitch: 0.2, lean: 0.15, nod: 1.55, tilt: 1.1 },
  },
];

export interface FaceSliderDef {
  key: Exclude<keyof FaceParams, 'attachMouth'>;
  label: string;
  group: 'Brows' | 'Eyes' | 'Mouth' | 'Cheeks & Nose';
  min: number;
  max: number;
  lo: string;
  hi: string;
}

export const FACE_SLIDERS: FaceSliderDef[] = [
  { key: 'browInner', label: 'Inner Brow', group: 'Brows', min: -1, max: 1, lo: 'Furrow', hi: 'Lift' },
  { key: 'browMid', label: 'Brow Arch (Mid)', group: 'Brows', min: -1, max: 1, lo: 'Low', hi: 'Arch' },
  { key: 'browOuter', label: 'Outer Brow', group: 'Brows', min: -1, max: 1, lo: 'Droop', hi: 'Lift' },
  { key: 'upperLidOpen', label: 'Upper Eyelid', group: 'Eyes', min: 0, max: 1.5, lo: 'Closed', hi: 'Wide' },
  { key: 'lowerLidOpen', label: 'Lower Eyelid', group: 'Eyes', min: 0, max: 1.5, lo: 'Raised / Closed', hi: 'Dropped' },
  { key: 'eyelidAngle', label: 'Eyelid Angle', group: 'Eyes', min: -1, max: 1, lo: 'Uncertain', hi: 'Displeased' },
  { key: 'eyeYaw', label: 'Eye Gaze L / R', group: 'Eyes', min: -1, max: 1, lo: 'Left', hi: 'Right' },
  { key: 'eyePitch', label: 'Eye Gaze U / D', group: 'Eyes', min: -1, max: 1, lo: 'Down', hi: 'Up' },
  { key: 'mouthCornerY', label: 'Mouth Corners', group: 'Mouth', min: -1, max: 1, lo: 'Frown', hi: 'Smile' },
  { key: 'mouthWidth', label: 'Mouth Width', group: 'Mouth', min: -1, max: 1, lo: 'Pucker', hi: 'Wide' },
  { key: 'upperLipLift', label: 'Upper Lip', group: 'Mouth', min: -1, max: 1, lo: 'Tuck', hi: 'Sneer' },
  { key: 'lowerLipDrop', label: 'Lower Lip', group: 'Mouth', min: -1, max: 1, lo: 'Pout', hi: 'Drop' },
  { key: 'mouthClose', label: 'Mouth Closed (M / B / P)', group: 'Mouth', min: 0, max: 1, lo: 'Rest', hi: 'Sealed' },
  { key: 'upperTeethSlide', label: 'Top Teeth Up / Down', group: 'Mouth', min: -1, max: 1, lo: 'Tuck Up', hi: 'Drop Down' },
  { key: 'upperTeethDepth', label: 'Top Teeth In / Out', group: 'Mouth', min: -1, max: 1, lo: 'Back Inside', hi: 'Forward' },
  { key: 'lowerTeethSlide', label: 'Bottom Teeth Down / Up', group: 'Mouth', min: -1, max: 1, lo: 'Hide Down', hi: 'Raise Up' },
  { key: 'cheekPuff', label: 'Cheek Puff', group: 'Cheeks & Nose', min: -0.5, max: 1, lo: 'Hollow', hi: 'Puff' },
  { key: 'nostrilFlare', label: 'Nostril Flare', group: 'Cheeks & Nose', min: 0, max: 1, lo: 'Relaxed', hi: 'Flare' },
];

export const HEAD_SLIDERS: { key: keyof HeadParams; label: string; min: number; max: number; lo: string; hi: string }[] = [
  { key: 'nod', label: 'Nod when speaking', min: 0, max: 2, lo: 'Still', hi: 'Bobbing' },
  { key: 'turn', label: 'Sway side to side', min: 0, max: 2, lo: 'Still', hi: 'Swaying' },
  { key: 'tilt', label: 'Tilt while speaking', min: 0, max: 2, lo: 'Still', hi: 'Tilting' },
  { key: 'lookYaw', label: 'Look away', min: -1, max: 1, lo: 'Left', hi: 'Right' },
  { key: 'lookPitch', label: 'Look up or down', min: -1, max: 1, lo: 'Down', hi: 'Up' },
  { key: 'lean', label: 'Head lean', min: -1, max: 1, lo: 'Left', hi: 'Right' },
];

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Sync legacy browRaise/browAngle/smile fields from detailed brow & mouth fields (and vice-versa). */
export function normalizeFaceParams(raw: Partial<FaceParams>): Required<FaceParams> {
  const browInner =
    raw.browInner !== undefined
      ? raw.browInner
      : THREE.MathUtils.clamp((raw.browRaise ?? 0) - (raw.browAngle ?? 0) * 0.75, -1, 1);
  const browMid =
    raw.browMid !== undefined
      ? raw.browMid
      : THREE.MathUtils.clamp((raw.browRaise ?? 0) - (raw.browAngle ?? 0) * 0.15, -1, 1);
  const browOuter =
    raw.browOuter !== undefined
      ? raw.browOuter
      : THREE.MathUtils.clamp((raw.browRaise ?? 0) + (raw.browAngle ?? 0) * 0.45, -1, 1);
  const browRaise =
    raw.browRaise !== undefined
      ? raw.browRaise
      : THREE.MathUtils.clamp((browInner + browMid + browOuter) / 3, -1, 1);
  const browAngle =
    raw.browAngle !== undefined
      ? raw.browAngle
      : THREE.MathUtils.clamp((browOuter - browInner) * 0.65, -1, 1);
  const mouthCornerY = raw.mouthCornerY !== undefined ? raw.mouthCornerY : raw.smile ?? 0;
  const smile = raw.smile !== undefined ? raw.smile : Math.max(0, mouthCornerY);
  const rawEyeOpen = raw.eyeOpen ?? DEFAULT_FACE.eyeOpen;
  const rawSquint = raw.eyeSquint ?? DEFAULT_FACE.eyeSquint;
  const useLegacyEyeFallback =
    raw.upperLidOpen === undefined ||
    raw.lowerLidOpen === undefined ||
    (raw.upperLidOpen === DEFAULT_FACE.upperLidOpen &&
      raw.lowerLidOpen === DEFAULT_FACE.lowerLidOpen &&
      (Math.abs(rawEyeOpen - DEFAULT_FACE.eyeOpen) > 1e-3 ||
        Math.abs(rawSquint - DEFAULT_FACE.eyeSquint) > 1e-3));
  const upperLidOpen = !useLegacyEyeFallback
    ? THREE.MathUtils.clamp(raw.upperLidOpen!, 0, 1.5)
    : THREE.MathUtils.clamp(rawEyeOpen - rawSquint * 0.28, 0, 1.5);
  const lowerLidOpen = !useLegacyEyeFallback
    ? THREE.MathUtils.clamp(raw.lowerLidOpen!, 0, 1.5)
    : rawEyeOpen <= 0.05
    ? 0
    : THREE.MathUtils.clamp(
        rawEyeOpen < 1
          ? rawEyeOpen * (1 - rawSquint * 0.62)
          : 1 + (rawEyeOpen - 1) * 0.78 - rawSquint * 0.55,
        0,
        1.5
      );
  return {
    browRaise,
    browAngle,
    eyeOpen: rawEyeOpen,
    smile,
    eyeYaw: raw.eyeYaw ?? DEFAULT_FACE.eyeYaw,
    eyePitch: raw.eyePitch ?? DEFAULT_FACE.eyePitch,
    eyeSquint: rawSquint,
    upperLidOpen,
    lowerLidOpen,
    eyelidAngle: THREE.MathUtils.clamp(raw.eyelidAngle ?? DEFAULT_FACE.eyelidAngle, -1, 1),
    browInner,
    browMid,
    browOuter,
    mouthCornerY,
    mouthWidth: raw.mouthWidth ?? DEFAULT_FACE.mouthWidth,
    upperLipLift: raw.upperLipLift ?? DEFAULT_FACE.upperLipLift,
    lowerLipDrop: raw.lowerLipDrop ?? DEFAULT_FACE.lowerLipDrop,
    cheekPuff: raw.cheekPuff ?? DEFAULT_FACE.cheekPuff,
    nostrilFlare: raw.nostrilFlare ?? DEFAULT_FACE.nostrilFlare,
    mouthClose: THREE.MathUtils.clamp(raw.mouthClose ?? DEFAULT_FACE.mouthClose, 0, 1),
    upperTeethSlide: THREE.MathUtils.clamp(raw.upperTeethSlide ?? DEFAULT_FACE.upperTeethSlide, -1, 1),
    upperTeethDepth: THREE.MathUtils.clamp(raw.upperTeethDepth ?? DEFAULT_FACE.upperTeethDepth, -1, 1),
    upperTeethHeight: THREE.MathUtils.clamp(raw.upperTeethHeight ?? DEFAULT_FACE.upperTeethHeight, -1, 1),
    lowerTeethSlide: THREE.MathUtils.clamp(raw.lowerTeethSlide ?? DEFAULT_FACE.lowerTeethSlide, -1, 1),
    lowerTeethDepth: THREE.MathUtils.clamp(raw.lowerTeethDepth ?? DEFAULT_FACE.lowerTeethDepth, -1, 1),
    lowerTeethHeight: THREE.MathUtils.clamp(raw.lowerTeethHeight ?? DEFAULT_FACE.lowerTeethHeight, -1, 1),
    attachMouth: raw.attachMouth !== false,
    pinOffsets: cloneFacePinOffsets(raw.pinOffsets) ?? {},
  };
}

export function faceParamsToMouthShape(
  rawFace: Partial<FaceParams>,
  mouthPinOffsets?: FacePinOffsets
): MouthShape {
  const nf = normalizeFaceParams(rawFace);
  const cornerY = THREE.MathUtils.clamp(nf.mouthCornerY ?? 0, -1, 1);
  const width = THREE.MathUtils.clamp(nf.mouthWidth ?? 0, -1, 1);
  const lowerDrop = THREE.MathUtils.clamp(nf.lowerLipDrop ?? 0, -1, 1);
  const upperLift = THREE.MathUtils.clamp(nf.upperLipLift ?? 0, -1, 1);
  const close = THREE.MathUtils.clamp(nf.mouthClose ?? 0, 0, 1);
  const filteredPins = cloneFacePinOffsets(
    nf.pinOffsets
      ? (Object.fromEntries(
          Object.entries(nf.pinOffsets).filter(([k]) => !k.startsWith('brow'))
        ) as FacePinOffsets)
      : undefined
  );
  return {
    ...NEUTRAL_MOUTH,
    openAh: Math.max(0, lowerDrop) * (1 - close * 0.7),
    wideEe: Math.max(0, width),
    roundOo: width < 0 ? -width * 0.75 : 0,
    pursed: width < 0 ? -width * 0.65 : 0,
    close,
    smile: Math.max(nf.smile ?? 0, Math.max(0, cornerY)),
    snarl: cornerY < 0 ? cornerY : Math.max(0, upperLift * 0.5),
    upperLipRaise: upperLift,
    lowerLipRoll: lowerDrop < 0 ? -lowerDrop * 0.65 : 0,
    cheekPuff: nf.cheekPuff ?? 0,
    upperTeeth: nf.upperTeethSlide ?? 0,
    upperTeethDepth: nf.upperTeethDepth ?? 0,
    upperTeethThickness: nf.upperTeethHeight ?? 0,
    lowerTeeth: nf.lowerTeethSlide ?? 0,
    lowerTeethDepth: nf.lowerTeethDepth ?? 0,
    lowerTeethThickness: nf.lowerTeethHeight ?? 0,
    pinOffsets: mouthPinOffsets !== undefined ? cloneFacePinOffsets(mouthPinOffsets) : filteredPins,
  };
}

export function sampleKeys(keys: DirectorKey[], t: number): { face: FaceParams; head: HeadParams } {
  if (keys.length === 0) return { face: { ...DEFAULT_FACE }, head: { ...DEFAULT_HEAD } };
  if (t <= keys[0].t) return { face: normalizeFaceParams(keys[0].face), head: keys[0].head };
  const last = keys[keys.length - 1];
  if (t >= last.t) return { face: normalizeFaceParams(last.face), head: last.head };
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t <= t) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const span = Math.max(1e-4, b.t - a.t);
  const raw = THREE.MathUtils.clamp((t - a.t) / span, 0, 1);
  const k = THREE.MathUtils.smoothstep(Math.min(1, raw * (span / 0.35)), 0, 1);
  const fa = normalizeFaceParams(a.face);
  const fb = normalizeFaceParams(b.face);
  const face: FaceParams = {
    browRaise: lerp(fa.browRaise, fb.browRaise, k),
    browAngle: lerp(fa.browAngle, fb.browAngle, k),
    eyeOpen: lerp(fa.eyeOpen, fb.eyeOpen, k),
    smile: lerp(fa.smile, fb.smile, k),
    eyeYaw: lerp(fa.eyeYaw ?? 0, fb.eyeYaw ?? 0, k),
    eyePitch: lerp(fa.eyePitch ?? 0, fb.eyePitch ?? 0, k),
    eyeSquint: lerp(fa.eyeSquint ?? 0, fb.eyeSquint ?? 0, k),
    upperLidOpen: lerp(fa.upperLidOpen, fb.upperLidOpen, k),
    lowerLidOpen: lerp(fa.lowerLidOpen, fb.lowerLidOpen, k),
    eyelidAngle: lerp(fa.eyelidAngle ?? 0, fb.eyelidAngle ?? 0, k),
    browInner: lerp(fa.browInner ?? 0, fb.browInner ?? 0, k),
    browMid: lerp(fa.browMid ?? 0, fb.browMid ?? 0, k),
    browOuter: lerp(fa.browOuter ?? 0, fb.browOuter ?? 0, k),
    mouthCornerY: lerp(fa.mouthCornerY ?? 0, fb.mouthCornerY ?? 0, k),
    mouthWidth: lerp(fa.mouthWidth ?? 0, fb.mouthWidth ?? 0, k),
    upperLipLift: lerp(fa.upperLipLift ?? 0, fb.upperLipLift ?? 0, k),
    lowerLipDrop: lerp(fa.lowerLipDrop ?? 0, fb.lowerLipDrop ?? 0, k),
    cheekPuff: lerp(fa.cheekPuff ?? 0, fb.cheekPuff ?? 0, k),
    nostrilFlare: lerp(fa.nostrilFlare ?? 0, fb.nostrilFlare ?? 0, k),
    mouthClose: lerp(fa.mouthClose ?? 0, fb.mouthClose ?? 0, k),
    upperTeethSlide: lerp(fa.upperTeethSlide ?? 0, fb.upperTeethSlide ?? 0, k),
    upperTeethDepth: lerp(fa.upperTeethDepth ?? 0, fb.upperTeethDepth ?? 0, k),
    upperTeethHeight: lerp(fa.upperTeethHeight ?? 0, fb.upperTeethHeight ?? 0, k),
    lowerTeethSlide: lerp(fa.lowerTeethSlide ?? 0, fb.lowerTeethSlide ?? 0, k),
    lowerTeethDepth: lerp(fa.lowerTeethDepth ?? 0, fb.lowerTeethDepth ?? 0, k),
    lowerTeethHeight: lerp(fa.lowerTeethHeight ?? 0, fb.lowerTeethHeight ?? 0, k),
    attachMouth: k < 0.5 ? fa.attachMouth : fb.attachMouth,
    pinOffsets: lerpFacePinOffsets(fa.pinOffsets, fb.pinOffsets, k) ?? {},
  };
  const head = {} as HeadParams;
  (Object.keys(a.head) as (keyof HeadParams)[]).forEach((f) => (head[f] = lerp(a.head[f], b.head[f], k)));
  return { face, head };
}

const MOOD_KEY = 'voice-mood-presets-v1';
const CHAR_MOOD_PREFIX = 'voice-mood-char-v1:';
const CHAR_NAME_MOOD_PREFIX = 'voice-mood-name-v1:';

function cloneMoodPreset(p: MoodPreset): MoodPreset {
  return {
    id: p.id,
    label: p.label,
    face: normalizeFaceParams(p.face),
    head: { ...(p.head ?? {}) },
    ...(p.custom ? { custom: true } : {}),
  };
}

export function serializeMoodPresetList(presets: MoodPreset[]): SavedVoiceMoodPreset[] {
  return presets.map((p) => ({
    id: p.id,
    label: p.label,
    face: normalizeFaceParams(p.face) as unknown as Record<string, unknown>,
    head: { ...(p.head ?? {}) } as Record<string, unknown>,
    ...(p.custom ? { custom: true } : {}),
  }));
}

export function hydrateMoodPresetList(saved: SavedVoiceMoodPreset[]): MoodPreset[] {
  const out: MoodPreset[] = MOOD_PRESETS.map((p) => {
    const hit = saved.find((s) => s.id === p.id);
    if (!hit) return cloneMoodPreset(p);
    return {
      id: p.id,
      label: typeof hit.label === 'string' && hit.label.trim() ? hit.label : p.label,
      face: normalizeFaceParams((hit.face ?? p.face) as unknown as FaceParams),
      head: { ...p.head, ...((hit.head ?? {}) as Partial<HeadParams>) },
    };
  });
  saved
    .filter((s) => s.custom && s.id && s.label)
    .forEach((s) => {
      out.push({
        id: s.id!,
        label: s.label!,
        face: normalizeFaceParams((s.face ?? DEFAULT_FACE) as unknown as FaceParams),
        head: { ...((s.head ?? {}) as Partial<HeadParams>) },
        custom: true,
      });
    });
  return out;
}

function hydrateMoodPresetsFromRaw(raw: string): MoodPreset[] {
  const saved = JSON.parse(raw) as SavedVoiceMoodPreset[];
  return hydrateMoodPresetList(saved);
}

export function loadSavedMoodPresets(
  characterId?: string,
  characterLabel?: string,
  persisted?: ActorVoiceDefaultsBundle | null
): MoodPreset[] {
  const fallback = () => MOOD_PRESETS.map(cloneMoodPreset);
  try {
    if (persisted?.voiceMoodPresets && Array.isArray(persisted.voiceMoodPresets) && persisted.voiceMoodPresets.length > 0) {
      return hydrateMoodPresetList(persisted.voiceMoodPresets);
    }
    if (typeof localStorage === 'undefined') return fallback();
    if (characterId) {
      const byId = localStorage.getItem(`${CHAR_MOOD_PREFIX}${characterId}`);
      if (byId) return hydrateMoodPresetsFromRaw(byId);
    }
    for (const nameKey of getCandidateCharLabelKeys(characterLabel)) {
      const byName = localStorage.getItem(`${CHAR_NAME_MOOD_PREFIX}${nameKey}`);
      if (byName) return hydrateMoodPresetsFromRaw(byName);
    }
    if (characterId && !characterId.startsWith('cm:')) {
      return fallback();
    }
    const raw = localStorage.getItem(MOOD_KEY);
    return raw ? hydrateMoodPresetsFromRaw(raw) : fallback();
  } catch {
    return fallback();
  }
}

export function saveMoodPresetsForCharacter(
  presets: MoodPreset[],
  characterId?: string,
  characterLabel?: string
): boolean {
  try {
    const payload = JSON.stringify(serializeMoodPresetList(presets));
    if (characterId) {
      localStorage.setItem(`${CHAR_MOOD_PREFIX}${characterId}`, payload);
      for (const nameKey of getCandidateCharLabelKeys(characterLabel)) {
        // Mirror under canonical base name & full label so equip/unequip/re-import retains saved expressions
        localStorage.setItem(`${CHAR_NAME_MOOD_PREFIX}${nameKey}`, payload);
      }
      if (characterId.startsWith('cm:')) {
        localStorage.setItem(MOOD_KEY, payload);
      }
    } else {
      localStorage.setItem(MOOD_KEY, payload);
    }
    return true;
  } catch {
    /* ignore storage quota errors */
    return false;
  }
}

/**
 * Ensures any viseme library, mouth intensity, or expression presets stored in localStorage for a custom character
 * are merged into `meta.rigSettings` before exporting a `.character.zip` or project archive.
 */
export function enrichCustomAssetVoiceMeta(meta: CustomAssetMeta): CustomAssetMeta {
  if (typeof localStorage === 'undefined') return meta;
  const actorKey = `customAsset:${meta.id}`;
  const existingRig = meta.rigSettings;
  let nextVisemes = existingRig?.visemeLibrary;
  let nextIntensity = existingRig?.visemeMouthIntensity;
  let nextMoods = existingRig?.voiceMoodPresets;

  const hasSavedVisemes = Boolean(Array.isArray(nextVisemes) && nextVisemes.length > 0);
  const hasSavedMoods = Boolean(Array.isArray(nextMoods) && nextMoods.length > 0);
  const hasSavedIntensity = typeof nextIntensity === 'number' && Number.isFinite(nextIntensity);

  if (!hasSavedVisemes) {
    const rawById = localStorage.getItem(`${CHAR_LIB_PREFIX}${actorKey}`);
    let raw = rawById;
    if (!raw) {
      for (const nameKey of getCandidateCharLabelKeys(meta.name)) {
        raw = localStorage.getItem(`${CHAR_NAME_LIB_PREFIX}${nameKey}`);
        if (raw) break;
      }
    }
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as SavedPhonemeEntry[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          nextVisemes = parsed;
        }
      } catch {
        // ignore malformed localStorage cache
      }
    }
  }

  if (!hasSavedIntensity) {
    let rawInt = localStorage.getItem(`${CHAR_INTENSITY_PREFIX}${actorKey}`);
    if (rawInt === null) {
      for (const nameKey of getCandidateCharLabelKeys(meta.name)) {
        rawInt = localStorage.getItem(`${CHAR_INTENSITY_PREFIX}name:${nameKey}`);
        if (rawInt !== null) break;
      }
    }
    if (rawInt !== null) {
      const parsedInt = Number(rawInt);
      if (Number.isFinite(parsedInt)) {
        nextIntensity = THREE.MathUtils.clamp(parsedInt, 0.15, 1.5);
      }
    }
  }

  if (!hasSavedMoods) {
    let rawMood = localStorage.getItem(`${CHAR_MOOD_PREFIX}${actorKey}`);
    if (!rawMood) {
      for (const nameKey of getCandidateCharLabelKeys(meta.name)) {
        rawMood = localStorage.getItem(`${CHAR_NAME_MOOD_PREFIX}${nameKey}`);
        if (rawMood) break;
      }
    }
    if (rawMood) {
      try {
        const parsedMood = JSON.parse(rawMood) as SavedVoiceMoodPreset[];
        if (Array.isArray(parsedMood) && parsedMood.length > 0) {
          nextMoods = parsedMood;
        }
      } catch {
        // ignore malformed localStorage cache
      }
    }
  }

  if (
    nextVisemes === existingRig?.visemeLibrary &&
    nextIntensity === existingRig?.visemeMouthIntensity &&
    nextMoods === existingRig?.voiceMoodPresets
  ) {
    return meta;
  }

  const baseRig: CustomRigSettings = existingRig ?? {
    mode: 'procedural',
    boneMap: {},
    limbSwingAxis: 'auto',
    armRelaxAngle: 0,
    armSpreadAngle: 0,
    idleArmSpreadAngle: 0,
    mirrorArmRelax: true,
    mirrorLimbSwing: false,
    motionStrength: 1,
    headMotion: 1,
    facingOffsetDeg: 0,
  };

  return {
    ...meta,
    rigSettings: {
      ...baseRig,
      ...(nextVisemes && nextVisemes.length > 0 ? { visemeLibrary: nextVisemes } : {}),
      ...(typeof nextIntensity === 'number' && Number.isFinite(nextIntensity)
        ? { visemeMouthIntensity: nextIntensity }
        : {}),
      ...(nextMoods && nextMoods.length > 0 ? { voiceMoodPresets: nextMoods } : {}),
    },
  };
}

export function isMoodPresetCustomized(preset: MoodPreset): boolean {
  if (preset.custom) return true;
  const factory = MOOD_PRESETS.find((m) => m.id === preset.id);
  if (!factory) return true;
  const a = normalizeFaceParams(preset.face);
  const b = normalizeFaceParams(factory.face);
  const keys = Object.keys(b) as (keyof Required<FaceParams>)[];
  for (const k of keys) {
    if (k === 'pinOffsets') {
      if (!areFacePinOffsetsEqual(a.pinOffsets, b.pinOffsets)) return true;
      continue;
    }
    if (a[k] !== b[k]) {
      if (typeof a[k] === 'number' && typeof b[k] === 'number') {
        if (Math.abs((a[k] as number) - (b[k] as number)) > 0.005) return true;
      } else {
        return true;
      }
    }
  }
  const headKeys = new Set([...Object.keys(preset.head ?? {}), ...Object.keys(factory.head ?? {})]) as Set<keyof HeadParams>;
  for (const hk of headKeys) {
    const va = preset.head?.[hk];
    const vb = factory.head?.[hk];
    if ((va ?? undefined) !== (vb ?? undefined)) {
      if (va !== undefined && vb !== undefined && Math.abs(va - vb) <= 0.005) continue;
      return true;
    }
  }
  return false;
}

export interface VoiceOverrideFrame {
  speaking: boolean;
  mouth: MouthShape;
  face: FaceParams;
  headPitch: number;
  headYaw: number;
  headRoll: number;
  /** Optional eye gaze in -1..1 (follows lookYaw / lookPitch). */
  lookYaw?: number;
  lookPitch?: number;
  /** Natural periodic auto-blinking while talking/idle (defaults true). */
  autoBlink?: boolean;
  /** Instant manual blink pulse (0..1) overlaid on eyeOpen. */
  blinkPulse?: number;
  /** null = auto (ON for CC_Base hybrid or bone-only rigs), boolean = explicit override. */
  forceDriveJawBone?: boolean | null;
  flipJawAxis?: boolean;
  jawHingeAxis?: JawHingeAxis;
  /** Scales auto-mapped mouth presets for external rigs (0.15..1.5); direct sculpted morphs stay 1:1. */
  mouthIntensity?: number;
}

interface FacePart {
  node: THREE.Object3D;
  side: number;
  restPosY: number;
  restRotZ: number;
  restScaleY: number;
  unit: number;
}

interface ExternalFaceMorphBinding {
  mesh: THREE.Mesh;
  eyeBlink: number[];
  eyeWide: number[];
  eyeSquint: number[];
  eyeLookUp: number[];
  eyeLookDown: number[];
  eyeLookLeft: number[];
  eyeLookRight: number[];
  browInnerUp: number[];
  browOuterUp: number[];
  browDown: number[];
  browLateral: number[];
  cheekPuff: number[];
  nostrilFlare: number[];
}

interface ExternalEyeBoneBinding {
  bone: THREE.Object3D;
  restQuat: THREE.Quaternion;
  /** Character +Y axis in bone.parent local space (positive rotates gaze right/left). */
  yawAxisParent: THREE.Vector3;
  /** Character +X axis in bone.parent local space (positive pitches gaze down, negative pitches up). */
  pitchAxisParent: THREE.Vector3;
}

interface ExternalEyelidBoneBinding {
  bone: THREE.Object3D;
  isUpper: boolean;
  side: 1 | -1; // +1 = left (+X), -1 = right (-X)
  restQuat: THREE.Quaternion;
  /** Character +X axis in bone.parent local space (positive closes upper lid downward). */
  pitchAxisParent: THREE.Vector3;
  /** Character +Z axis in bone.parent local space (roll axis for eyelid angle tilt). */
  rollAxisParent: THREE.Vector3;
}

interface ExternalBrowBoneBinding {
  bone: THREE.Object3D;
  side: 1 | -1; // +1 = left (+X), -1 = right (-X)
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
  upTravelParent: THREE.Vector3;
  rollAxisParent: THREE.Vector3;
}

const _eyeQuatYaw = new THREE.Quaternion();
const _eyeQuatPitch = new THREE.Quaternion();
const _eyeQuatDelta = new THREE.Quaternion();
const _eyeTmpRootQ = new THREE.Quaternion();
const _eyeTmpParentQ = new THREE.Quaternion();
const _eyeTmpParentScale = new THREE.Vector3();
const _eyeTmpOffset = new THREE.Vector3();
const _eyeCharY = new THREE.Vector3(0, 1, 0);
const _eyeCharX = new THREE.Vector3(1, 0, 0);
const _eyeCharZ = new THREE.Vector3(0, 0, 1);

function facialBoneMapSignature(boneMap?: Partial<Record<RigBoneRole, string>>): string {
  if (!boneMap) return '';
  return [
    boneMap.leftEye ?? '',
    boneMap.rightEye ?? '',
    boneMap.leftUpperEyelid ?? '',
    boneMap.rightUpperEyelid ?? '',
    boneMap.leftLowerEyelid ?? '',
    boneMap.rightLowerEyelid ?? '',
    boneMap.leftBrow ?? '',
    boneMap.rightBrow ?? '',
  ].join('|');
}

const partCache = new WeakMap<
  THREE.Object3D,
  {
    sig: string;
    brows: FacePart[];
    eyes: FacePart[];
    eyelidRotators: FacePart[];
    faceMorphs: ExternalFaceMorphBinding[];
    eyeBones: ExternalEyeBoneBinding[];
    eyelidBones: ExternalEyelidBoneBinding[];
    browBones: ExternalBrowBoneBinding[];
  }
>();

export function invalidateFacePartsCache(root: THREE.Object3D): void {
  partCache.delete(root);
}

function collectFaceParts(
  root: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
) {
  const sig = facialBoneMapSignature(boneMap);
  const cached = partCache.get(root);
  if (cached && cached.sig === sig) return cached;
  const brows: FacePart[] = [];
  const eyes: FacePart[] = [];
  const eyelidRotators: FacePart[] = [];
  const faceMorphs: ExternalFaceMorphBinding[] = [];
  const eyeBones: ExternalEyeBoneBinding[] = [];
  const eyelidBones: ExternalEyelidBoneBinding[] = [];
  const browBones: ExternalBrowBoneBinding[] = [];
  const seenEyeBones = new Set<THREE.Object3D>();
  const seenLidBones = new Set<THREE.Object3D>();
  const seenBrowBones = new Set<THREE.Object3D>();
  const nodeByName = new Map<string, THREE.Object3D>();
  const skeletonBoneSet = new Set<THREE.Object3D>();
  const box = new THREE.Box3();
  const size = new THREE.Vector3();
  const wp = new THREE.Vector3();
  const ws = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  root.getWorldQuaternion(_eyeTmpRootQ);
  const rootBox = new THREE.Box3().setFromObject(root);
  const charHeight = rootBox.isEmpty() ? 1.7 : THREE.MathUtils.clamp(rootBox.getSize(size).y, 0.3, 6.0);
  const browTravelMeters = charHeight * 0.008;
  let eyeUnit = 0;

  root.traverse((o) => {
    if (o.name && !nodeByName.has(o.name)) nodeByName.set(o.name, o);
    const sm = o as THREE.SkinnedMesh;
    if (sm.isSkinnedMesh && sm.skeleton) {
      for (const b of sm.skeleton.bones) {
        skeletonBoneSet.add(b);
        if (b.name && !nodeByName.has(b.name)) nodeByName.set(b.name, b);
      }
    }
    if (/^CharEye_\d+$/.test(o.name)) {
      box.setFromObject(o).getSize(size);
      if (size.y > eyeUnit) eyeUnit = size.y;
    }
  });

  const bindEyeBone = (bone: THREE.Object3D) => {
    if (seenEyeBones.has(bone)) return;
    seenEyeBones.add(bone);
    if (!bone.userData._voiceEyeRestQuat) {
      bone.userData._voiceEyeRestQuat = bone.quaternion.clone();
    }
    const restQuat = (bone.userData._voiceEyeRestQuat as THREE.Quaternion).clone();
    const parent = bone.parent ?? root;
    parent.getWorldQuaternion(_eyeTmpParentQ);
    const qParentInv = _eyeTmpParentQ.clone().invert();
    const yawAxisParent = _eyeCharY.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
    const pitchAxisParent = _eyeCharX.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
    eyeBones.push({ bone, restQuat, yawAxisParent, pitchAxisParent });
  };

  const bindEyelidBone = (bone: THREE.Object3D, isUpper: boolean, sideOverride?: 1 | -1) => {
    if (seenLidBones.has(bone)) return;
    seenLidBones.add(bone);
    if (!bone.userData._voiceLidRestQuat) {
      bone.userData._voiceLidRestQuat = bone.quaternion.clone();
    }
    const restQuat = (bone.userData._voiceLidRestQuat as THREE.Quaternion).clone();
    const parent = bone.parent ?? root;
    parent.getWorldQuaternion(_eyeTmpParentQ);
    const qParentInv = _eyeTmpParentQ.clone().invert();
    const pitchAxisParent = _eyeCharX.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
    const rollAxisParent = _eyeCharZ.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
    let side: 1 | -1 = sideOverride ?? 1;
    if (!sideOverride) {
      bone.getWorldPosition(wp);
      const local = root.worldToLocal(wp.clone());
      side = local.x >= 0 ? 1 : -1;
    }
    eyelidBones.push({ bone, isUpper, side, restQuat, pitchAxisParent, rollAxisParent });
  };

  const bindBrowBone = (bone: THREE.Object3D, sideOverride?: 1 | -1) => {
    if (seenBrowBones.has(bone)) return;
    seenBrowBones.add(bone);
    if (!bone.userData._voiceBrowRestQuat) {
      bone.userData._voiceBrowRestQuat = bone.quaternion.clone();
      bone.userData._voiceBrowRestPos = bone.position.clone();
    }
    const restQuat = (bone.userData._voiceBrowRestQuat as THREE.Quaternion).clone();
    const restPos = (bone.userData._voiceBrowRestPos as THREE.Vector3).clone();
    const parent = bone.parent ?? root;
    parent.getWorldQuaternion(_eyeTmpParentQ);
    parent.getWorldScale(_eyeTmpParentScale);
    const qParentInv = _eyeTmpParentQ.clone().invert();
    const upAxisParent = _eyeCharY.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
    const rollAxisParent = _eyeCharZ.clone().applyQuaternion(_eyeTmpRootQ).applyQuaternion(qParentInv).normalize();
    const sx = Math.max(1e-4, Math.abs(_eyeTmpParentScale.x));
    const sy = Math.max(1e-4, Math.abs(_eyeTmpParentScale.y));
    const sz = Math.max(1e-4, Math.abs(_eyeTmpParentScale.z));
    const upTravelParent = new THREE.Vector3(
      (upAxisParent.x * browTravelMeters) / sx,
      (upAxisParent.y * browTravelMeters) / sy,
      (upAxisParent.z * browTravelMeters) / sz
    );
    let side: 1 | -1 = sideOverride ?? 1;
    if (!sideOverride) {
      bone.getWorldPosition(wp);
      const local = root.worldToLocal(wp.clone());
      side = local.x >= 0 ? 1 : -1;
    }
    browBones.push({ bone, side, restPos, restQuat, upTravelParent, rollAxisParent });
  };

  // Explicit user boneMap assignments take priority
  if (boneMap?.leftEye) {
    const b = nodeByName.get(boneMap.leftEye);
    if (b) bindEyeBone(b);
  }
  if (boneMap?.rightEye) {
    const b = nodeByName.get(boneMap.rightEye);
    if (b) bindEyeBone(b);
  }
  if (boneMap?.leftUpperEyelid) {
    const b = nodeByName.get(boneMap.leftUpperEyelid);
    if (b) bindEyelidBone(b, true, 1);
  }
  if (boneMap?.rightUpperEyelid) {
    const b = nodeByName.get(boneMap.rightUpperEyelid);
    if (b) bindEyelidBone(b, true, -1);
  }
  if (boneMap?.leftLowerEyelid) {
    const b = nodeByName.get(boneMap.leftLowerEyelid);
    if (b) bindEyelidBone(b, false, 1);
  }
  if (boneMap?.rightLowerEyelid) {
    const b = nodeByName.get(boneMap.rightLowerEyelid);
    if (b) bindEyelidBone(b, false, -1);
  }
  if (boneMap?.leftBrow) {
    const b = nodeByName.get(boneMap.leftBrow);
    if (b) bindBrowBone(b, 1);
  }
  if (boneMap?.rightBrow) {
    const b = nodeByName.get(boneMap.rightBrow);
    if (b) bindBrowBone(b, -1);
  }

  const unitFor = (o: THREE.Object3D) => {
    const parent = o.parent ?? root;
    parent.getWorldScale(ws);
    return (eyeUnit || 0.04) / Math.max(1e-4, ws.y);
  };
  root.traverse((o) => {
    const isBoneLike = Boolean((o as THREE.Bone).isBone) || skeletonBoneSet.has(o);
    const isStandaloneEyeMesh =
      !isBoneLike &&
      Boolean((o as THREE.Mesh).isMesh) &&
      !(o as THREE.SkinnedMesh).isSkinnedMesh &&
      isEyeballBoneName(o.name);
    if (isBoneLike) {
      if (isEyelidBoneName(o.name)) {
        const low = o.name.toLowerCase();
        const isLower = /(lower|bot|bottom|down|_d(?:$|_|\d)|_lwr)/.test(low) && !/(upper|top|up|_u(?:$|_|\d))/.test(low);
        bindEyelidBone(o, !isLower);
      } else if (isBrowBoneName(o.name)) {
        bindBrowBone(o);
      } else if (isEyeballBoneName(o.name)) {
        bindEyeBone(o);
      }
    } else if (isStandaloneEyeMesh) {
      bindEyeBone(o);
    }

    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
      const eyeBlink: number[] = [];
      const eyeWide: number[] = [];
      const eyeSquint: number[] = [];
      const eyeLookUp: number[] = [];
      const eyeLookDown: number[] = [];
      const eyeLookLeft: number[] = [];
      const eyeLookRight: number[] = [];
      const browInnerUp: number[] = [];
      const browOuterUp: number[] = [];
      const browDown: number[] = [];
      const browLateral: number[] = [];
      const cheekPuff: number[] = [];
      const nostrilFlare: number[] = [];

      for (const [rawName, idx] of Object.entries(mesh.morphTargetDictionary)) {
        if (rawName.startsWith('proc_') || rawName.startsWith('_synth')) continue;
        const norm = normalizeMorphKey(rawName);
        if (norm.includes('eyeblink') || norm === 'blink' || norm.includes('eyesclosed')) {
          eyeBlink.push(idx);
        } else if (norm.includes('eyewide') || norm.includes('eyeswide')) {
          eyeWide.push(idx);
        } else if (norm.startsWith('eyesquint') || norm.startsWith('eyecheekraise')) {
          eyeSquint.push(idx);
        } else if (norm.startsWith('eyelookup')) {
          eyeLookUp.push(idx);
        } else if (norm.startsWith('eyelookdown')) {
          eyeLookDown.push(idx);
        } else if (norm.startsWith('eyelookleft') || norm === 'eyelookinright' || norm === 'eyelookoutleft') {
          eyeLookLeft.push(idx);
        } else if (norm.startsWith('eyelookright') || norm === 'eyelookinleft' || norm === 'eyelookoutright') {
          eyeLookRight.push(idx);
        } else if (norm.includes('browinnerup') || norm.includes('browraisein')) {
          browInnerUp.push(idx);
        } else if (
          norm.includes('browouterup') ||
          norm.includes('browraiseouter') ||
          norm === 'browraise' ||
          norm === 'browup'
        ) {
          browOuterUp.push(idx);
        } else if (
          norm.includes('browdown') ||
          norm.includes('browdrop') ||
          norm.includes('browangry') ||
          norm.includes('browfurrow')
        ) {
          browDown.push(idx);
        } else if (norm.startsWith('browlateral')) {
          browLateral.push(idx);
        } else if (norm.includes('cheekpuff')) {
          cheekPuff.push(idx);
        } else if (norm.includes('nosesneer') || norm.includes('nostril') || norm.includes('noseflare')) {
          nostrilFlare.push(idx);
        }
      }
      if (
        eyeBlink.length > 0 ||
        eyeWide.length > 0 ||
        eyeSquint.length > 0 ||
        eyeLookUp.length > 0 ||
        eyeLookDown.length > 0 ||
        eyeLookLeft.length > 0 ||
        eyeLookRight.length > 0 ||
        browInnerUp.length > 0 ||
        browOuterUp.length > 0 ||
        browDown.length > 0 ||
        browLateral.length > 0 ||
        cheekPuff.length > 0 ||
        nostrilFlare.length > 0
      ) {
        faceMorphs.push({
          mesh,
          eyeBlink,
          eyeWide,
          eyeSquint,
          eyeLookUp,
          eyeLookDown,
          eyeLookLeft,
          eyeLookRight,
          browInnerUp,
          browOuterUp,
          browDown,
          browLateral,
          cheekPuff,
          nostrilFlare,
        });
      }
    }

    const isEye = /^CharEye_\d+$/.test(o.name);
    const isEyelidRotate = /^CharEye_\d+_EyelidRotate$/.test(o.name);
    const isBrow = o.name.startsWith('CharEyebrow_');
    if (!isEye && !isEyelidRotate && !isBrow) return;
    o.getWorldPosition(wp);
    const local = root.worldToLocal(wp.clone());
    const part: FacePart = {
      node: o,
      side: local.x >= 0 ? 1 : -1,
      restPosY: o.position.y,
      restRotZ: o.rotation.z,
      restScaleY: o.scale.y,
      unit: unitFor(o),
    };
    if (isEye) eyes.push(part);
    else if (isEyelidRotate) eyelidRotators.push(part);
    else brows.push(part);
  });
  const result = { sig, brows, eyes, eyelidRotators, faceMorphs, eyeBones, eyelidBones, browBones };
  partCache.set(root, result);
  return result;
}

export function applyVoiceFace(
  root: THREE.Object3D,
  face: FaceParams,
  extra?: {
    autoBlinkT?: number;
    lookYaw?: number;
    lookPitch?: number;
    boneMap?: Partial<Record<RigBoneRole, string>>;
  }
): void {
  const { brows, eyes, eyelidRotators, faceMorphs, eyeBones, eyelidBones, browBones } = collectFaceParts(
    root,
    extra?.boneMap
  );
  const nf = normalizeFaceParams(face);
  const autoBlinkT = THREE.MathUtils.clamp(extra?.autoBlinkT ?? 0, 0, 1);
  const effectiveUpperOpen =
    nf.upperLidOpen > 0.25 ? nf.upperLidOpen * (1 - autoBlinkT * 0.96) : nf.upperLidOpen;
  const effectiveLowerOpen =
    nf.lowerLidOpen > 0.25 ? nf.lowerLidOpen * (1 - autoBlinkT * 0.96) : nf.lowerLidOpen;
  const effectiveEyeOpen = (effectiveUpperOpen + effectiveLowerOpen) * 0.5;
  const lidAngleRad = THREE.MathUtils.degToRad(42) * nf.eyelidAngle;

  for (const b of brows) {
    b.node.position.y = b.restPosY + face.browRaise * b.unit * 0.55;
    b.node.rotation.z = b.restRotZ + b.side * face.browAngle * 0.42;
  }
  for (const e of eyes) {
    e.node.scale.y = e.restScaleY * THREE.MathUtils.clamp(effectiveEyeOpen, 0.04, 1.5);
  }
  for (const lr of eyelidRotators) {
    lr.node.rotation.z = lr.restRotZ + lr.side * lidAngleRad;
  }

  const lookYaw = THREE.MathUtils.clamp((extra?.lookYaw ?? 0) + (face.eyeYaw ?? 0), -1, 1);
  const lookPitch = THREE.MathUtils.clamp((extra?.lookPitch ?? 0) + (face.eyePitch ?? 0), -1, 1);

  // Procedural eyeball bone look-at for CC_Base_L_Eye / CC_Base_R_Eye, ActorCore & custom mapped eye bones
  if (eyeBones.length > 0) {
    const yawAngle = lookYaw * 0.42; // ~±24 deg horizontal gaze
    const pitchAngle = -lookPitch * 0.28; // ~±16 deg vertical gaze (positive lookPitch looks up)
    const hasGaze = Math.abs(yawAngle) > 1e-4 || Math.abs(pitchAngle) > 1e-4;
    for (let i = 0; i < eyeBones.length; i++) {
      const eb = eyeBones[i];
      if (!hasGaze) {
        eb.bone.quaternion.copy(eb.restQuat);
      } else {
        _eyeQuatYaw.setFromAxisAngle(eb.yawAxisParent, yawAngle);
        _eyeQuatPitch.setFromAxisAngle(eb.pitchAxisParent, pitchAngle);
        _eyeQuatDelta.copy(_eyeQuatYaw).multiply(_eyeQuatPitch);
        eb.bone.quaternion.copy(_eyeQuatDelta).multiply(eb.restQuat);
      }
    }
  }

  // Bone-driven eyelid blinking, independent upper/lower lid opening & eyelid angle tilt (ActorCore / extended facial rigs)
  if (eyelidBones.length > 0) {
    const closeUpperAmt = THREE.MathUtils.clamp(1 - effectiveUpperOpen, -0.45, 1);
    const closeLowerAmt = THREE.MathUtils.clamp(1 - effectiveLowerOpen, -0.45, 1);
    const rollAmt = nf.eyelidAngle * 0.42;
    for (let i = 0; i < eyelidBones.length; i++) {
      const lid = eyelidBones[i];
      const angle = lid.isUpper ? closeUpperAmt * 0.52 : -closeLowerAmt * 0.26;
      const roll = lid.side * rollAmt;
      if (Math.abs(angle) < 1e-4 && Math.abs(roll) < 1e-4) {
        lid.bone.quaternion.copy(lid.restQuat);
      } else {
        _eyeQuatPitch.setFromAxisAngle(lid.pitchAxisParent, angle);
        _eyeQuatDelta.setFromAxisAngle(lid.rollAxisParent, roll);
        lid.bone.quaternion.copy(_eyeQuatDelta).multiply(_eyeQuatPitch).multiply(lid.restQuat);
      }
    }
  }

  // Bone-driven eyebrow height & tilt
  if (browBones.length > 0) {
    const hasBrowMove = Math.abs(face.browRaise) > 1e-4 || Math.abs(face.browAngle) > 1e-4;
    for (let i = 0; i < browBones.length; i++) {
      const bb = browBones[i];
      if (!hasBrowMove) {
        bb.bone.position.copy(bb.restPos);
        bb.bone.quaternion.copy(bb.restQuat);
      } else {
        _eyeTmpOffset.copy(bb.upTravelParent).multiplyScalar(face.browRaise);
        bb.bone.position.copy(bb.restPos).add(_eyeTmpOffset);
        _eyeQuatDelta.setFromAxisAngle(bb.rollAxisParent, bb.side * face.browAngle * 0.24);
        bb.bone.quaternion.copy(_eyeQuatDelta).multiply(bb.restQuat);
      }
    }
  }

  if (faceMorphs.length > 0) {
    const nf = normalizeFaceParams(face);
    const blinkVal = THREE.MathUtils.clamp(1 - effectiveEyeOpen, 0, 1);
    const wideVal = THREE.MathUtils.clamp((effectiveEyeOpen - 1) * 2, 0, 1);
    const squintVal = THREE.MathUtils.clamp(
      Math.max(nf.eyeSquint ?? 0, nf.smile * 0.42 + Math.max(0, nf.browAngle) * 0.25),
      0,
      0.95
    );
    const innerUpVal = THREE.MathUtils.clamp(
      Math.max(0, nf.browInner ?? 0) * 0.85 + Math.max(0, nf.browMid ?? 0) * 0.25,
      0,
      1
    );
    const outerUpVal = THREE.MathUtils.clamp(
      Math.max(0, nf.browOuter ?? 0) * 0.8 + Math.max(0, nf.browMid ?? 0) * 0.35,
      0,
      1
    );
    const downVal = THREE.MathUtils.clamp(
      Math.max(0, -(nf.browInner ?? 0)) * 0.85 + Math.max(0, -(nf.browMid ?? 0)) * 0.4,
      0,
      1
    );
    const lateralVal = THREE.MathUtils.clamp(Math.max(0, nf.browAngle) * 0.65, 0, 1);
    const cheekPuffVal = THREE.MathUtils.clamp(nf.cheekPuff ?? 0, 0, 1);
    const nostrilVal = THREE.MathUtils.clamp(nf.nostrilFlare ?? 0, 0, 1);

    const lookUpVal = Math.max(0, lookPitch) * 0.7;
    const lookDownVal = Math.max(0, -lookPitch) * 0.7;
    const lookRightVal = Math.max(0, lookYaw) * 0.7;
    const lookLeftVal = Math.max(0, -lookYaw) * 0.7;

    for (let i = 0; i < faceMorphs.length; i++) {
      const fm = faceMorphs[i];
      const inf = fm.mesh.morphTargetInfluences;
      if (!inf) continue;
      for (let j = 0; j < fm.eyeBlink.length; j++) inf[fm.eyeBlink[j]] = blinkVal;
      for (let j = 0; j < fm.eyeWide.length; j++) inf[fm.eyeWide[j]] = wideVal;
      for (let j = 0; j < fm.eyeSquint.length; j++) inf[fm.eyeSquint[j]] = squintVal;
      for (let j = 0; j < fm.eyeLookUp.length; j++) inf[fm.eyeLookUp[j]] = lookUpVal;
      for (let j = 0; j < fm.eyeLookDown.length; j++) inf[fm.eyeLookDown[j]] = lookDownVal;
      for (let j = 0; j < fm.eyeLookLeft.length; j++) inf[fm.eyeLookLeft[j]] = lookLeftVal;
      for (let j = 0; j < fm.eyeLookRight.length; j++) inf[fm.eyeLookRight[j]] = lookRightVal;
      for (let j = 0; j < fm.browInnerUp.length; j++) inf[fm.browInnerUp[j]] = innerUpVal;
      for (let j = 0; j < fm.browOuterUp.length; j++) inf[fm.browOuterUp[j]] = outerUpVal;
      for (let j = 0; j < fm.browDown.length; j++) inf[fm.browDown[j]] = downVal;
      for (let j = 0; j < fm.browLateral.length; j++) inf[fm.browLateral[j]] = lateralVal;
      for (let j = 0; j < fm.cheekPuff.length; j++) inf[fm.cheekPuff[j]] = cheekPuffVal;
      for (let j = 0; j < fm.nostrilFlare.length; j++) inf[fm.nostrilFlare[j]] = nostrilVal;
    }
  }
}

/**
 * Drives natural blinking on external CC4/CC5/ARKit/ActorCore GLBs even outside Voice override (idle/walking/scene).
 */
export function applyAutoBlinkToExternalFace(
  root: THREE.Object3D,
  blinkT: number,
  boneMap?: Partial<Record<RigBoneRole, string>>
): void {
  const { faceMorphs, eyelidBones } = collectFaceParts(root, boneMap);
  const v = THREE.MathUtils.clamp(blinkT, 0, 1);
  for (let i = 0; i < faceMorphs.length; i++) {
    const fm = faceMorphs[i];
    const inf = fm.mesh.morphTargetInfluences;
    if (!inf) continue;
    for (let j = 0; j < fm.eyeBlink.length; j++) inf[fm.eyeBlink[j]] = v;
  }
  for (let i = 0; i < eyelidBones.length; i++) {
    const lid = eyelidBones[i];
    const angle = lid.isUpper ? v * 0.52 : -v * 0.22;
    if (Math.abs(angle) < 1e-4) {
      lid.bone.quaternion.copy(lid.restQuat);
    } else {
      _eyeQuatPitch.setFromAxisAngle(lid.pitchAxisParent, angle);
      lid.bone.quaternion.copy(_eyeQuatPitch).multiply(lid.restQuat);
    }
  }
}

export function resetVoiceFace(
  root: THREE.Object3D,
  boneMap?: Partial<Record<RigBoneRole, string>>
): void {
  applyVoiceFace(root, DEFAULT_FACE, { boneMap });
}

export interface PhonemeChip {
  id: string;
  phoneme: string;
  weight?: number;
  custom?: MouthShape;
}
export interface DialogueWord {
  id: string;
  text: string;
  start: number;
  end: number;
  chips: PhonemeChip[];
}

let uid = 0;
export const makeId = (p: string) => `${p}${Date.now().toString(36)}${(uid++).toString(36)}`;
const VOWEL_SHAPES = new Set(['ai', 'e', 'ee', 'o', 'oh', 'u']);
export function phonemeWeight(id: string): number {
  return VOWEL_SHAPES.has(id) ? 2 : 1;
}
export function chipsForWord(text: string): PhonemeChip[] {
  return guessPhonemes(text).map((phoneme) => ({ id: makeId('c'), phoneme, weight: phonemeWeight(phoneme) }));
}
export function makeWord(text: string, start: number, end: number): DialogueWord {
  return { id: makeId('w'), text, start, end, chips: chipsForWord(text) };
}

export function computeEnvelope(data: Float32Array, sampleRate: number): Float32Array {
  const hop = Math.max(1, Math.round(sampleRate / 100));
  const n = Math.floor(data.length / hop);
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const base = i * hop;
    for (let j = 0; j < hop; j++) {
      const v = data[base + j];
      sum += v * v;
    }
    env[i] = Math.sqrt(sum / hop);
  }
  return env;
}

export function findVoicedSpans(env: Float32Array): [number, number][] {
  if (env.length === 0) return [];
  const sorted = Array.from(env).sort((a, b) => a - b);
  const peak = sorted[Math.floor(sorted.length * 0.95)] || 1e-4;
  const threshold = Math.max(peak * 0.12, 1e-4);
  const spans: [number, number][] = [];
  let start = -1;
  for (let i = 0; i < env.length; i++) {
    if (env[i] > threshold) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      spans.push([start / 100, i / 100]);
      start = -1;
    }
  }
  if (start >= 0) spans.push([start / 100, env.length / 100]);
  const merged: [number, number][] = [];
  for (const s of spans) {
    const prev = merged[merged.length - 1];
    if (prev && s[0] - prev[1] < 0.18) prev[1] = s[1];
    else merged.push([s[0], s[1]]);
  }
  return merged.filter((s) => s[1] - s[0] > 0.06);
}

function syllableCount(token: string): number {
  const clean = token.toLowerCase().replace(/[^a-z]/g, '');
  return Math.max(1, clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').match(/[aeiouy]+/g)?.length ?? 1);
}

function alignBySyllables(tokens: string[], env: Float32Array, spans: [number, number][]): DialogueWord[] | null {
  const n = env.length;
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0,
      c = 0;
    for (let k = -3; k <= 3; k++) {
      const v = env[i + k];
      if (v !== undefined) {
        s += v;
        c++;
      }
    }
    sm[i] = s / c;
  }
  const sorted = Array.from(sm).sort((a, b) => a - b);
  const top = sorted[Math.floor(sorted.length * 0.95)] || 1e-4;
  const inVoiced = (i: number) => spans.length === 0 || spans.some(([a, b]) => i / 100 >= a && i / 100 <= b);
  const peaks: number[] = [];
  for (let i = 4; i < n - 4; i++) {
    if (sm[i] < top * 0.2 || !inVoiced(i)) continue;
    let isMax = true;
    for (let k = -4; k <= 4 && isMax; k++) if (k !== 0 && sm[i + k] > sm[i]) isMax = false;
    if (isMax && sm[i] >= sm[i - 1]) peaks.push(i);
  }
  let merged = true;
  while (merged && peaks.length > 1) {
    merged = false;
    for (let p = 0; p < peaks.length - 1; p++) {
      const a = peaks[p],
        b = peaks[p + 1];
      let low = Infinity;
      for (let i = a; i <= b; i++) low = Math.min(low, sm[i]);
      const lower = Math.min(sm[a], sm[b]);
      if (b - a < 8 || low > lower * 0.8) {
        peaks.splice(sm[a] >= sm[b] ? p + 1 : p, 1);
        merged = true;
        break;
      }
    }
  }
  if (peaks.length < tokens.length) return null;
  const counts = tokens.map(syllableCount);
  const total = counts.reduce((a, b) => a + b, 0);
  const P = peaks.length;
  const firstPeak: number[] = [],
    lastPeak: number[] = [];
  let cs = 0;
  tokens.forEach((_, j) => {
    let first = Math.floor((cs * P) / total);
    let last = Math.ceil(((cs + counts[j]) * P) / total) - 1;
    first = Math.max(first, j === 0 ? 0 : lastPeak[j - 1] + 1);
    first = Math.min(first, P - (tokens.length - j));
    last = Math.max(first, Math.min(last, P - (tokens.length - j - 1) - 1));
    firstPeak.push(first);
    lastPeak.push(last);
    cs += counts[j];
  });
  const dips: number[] = [];
  for (let j = 0; j < tokens.length - 1; j++) {
    let best = peaks[lastPeak[j]],
      low = Infinity;
    for (let i = peaks[lastPeak[j]]; i <= peaks[firstPeak[j + 1]]; i++) {
      if (sm[i] < low) {
        low = sm[i];
        best = i;
      }
    }
    dips.push(best);
  }
  return tokens.map((text, j) => {
    const pStart = peaks[firstPeak[j]],
      pEnd = peaks[lastPeak[j]];
    const limitL = j === 0 ? 0 : dips[j - 1],
      limitR = j === tokens.length - 1 ? n - 1 : dips[j];
    const cutL = sm[pStart] * 0.18,
      cutR = sm[pEnd] * 0.18;
    let s = pStart;
    while (s > limitL && sm[s] > cutL) s--;
    let e = pEnd;
    while (e < limitR && sm[e] > cutR) e++;
    return makeWord(text, Math.max(0, s - 2) / 100, Math.max(e, s + 5) / 100);
  });
}

export function autoTimeWords(script: string, spans: [number, number][], duration: number, env?: Float32Array | null): DialogueWord[] {
  const tokens = script.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const fallbackLen = duration > 0.5 ? duration : tokens.length * 0.45;
  const usable: [number, number][] = spans.length ? spans : [[0, fallbackLen]];
  if (env && env.length > 20) {
    const aligned = alignBySyllables(tokens, env, spans);
    if (aligned) return aligned;
  }
  const total = usable.reduce((s, [a, b]) => s + (b - a), 0);
  const weights = tokens.map((t) => {
    const clean = t.toLowerCase().replace(/[^a-z]/g, '');
    const groups = clean.replace(/e$/, '').match(/[aeiouy]+/g)?.length ?? 1;
    return Math.max(1, groups) * 2 + clean.length * 0.4 + 0.5;
  });
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const toReal = (voiced: number, isStart: boolean) => {
    let left = voiced;
    for (const [a, b] of usable) {
      const len = b - a;
      if (left < len || (!isStart && left <= len)) return a + left;
      left -= len;
    }
    return usable[usable.length - 1][1];
  };
  const cum: number[] = [0];
  weights.forEach((w, i) => cum.push(cum[i] + w));
  const starts = tokens.map((_, i) => toReal((cum[i] / weightSum) * total, true));
  const ends = tokens.map((_, i) => toReal((cum[i + 1] / weightSum) * total, false));
  if (env && env.length > 8) {
    const smooth = (i: number) => {
      let s = 0,
        n = 0;
      for (let k = -2; k <= 2; k++) {
        const v = env[i + k];
        if (v !== undefined) {
          s += v;
          n++;
        }
      }
      return n ? s / n : 0;
    };
    for (let i = 0; i < tokens.length - 1; i++) {
      if (Math.abs(starts[i + 1] - ends[i]) > 1e-6) continue;
      const b = ends[i];
      const lo = i === 0 ? starts[0] : (starts[i] + ends[i]) / 2;
      const hi = i + 1 === tokens.length - 1 ? ends[i + 1] : (starts[i + 1] + ends[i + 1]) / 2;
      const reach = Math.min(0.2, (ends[i] - starts[i]) * 0.45, (ends[i + 1] - starts[i + 1]) * 0.45);
      const from = Math.max(lo + 0.03, b - reach);
      const to = Math.min(hi - 0.03, b + reach);
      if (to <= from) continue;
      let best = b,
        bestScore = Infinity;
      for (let t = from; t <= to; t += 0.01) {
        const score = smooth(Math.floor(t * 100)) * (1 + Math.abs(t - b) * 2);
        if (score < bestScore) {
          bestScore = score;
          best = t;
        }
      }
      ends[i] = best;
      starts[i + 1] = best;
    }
  }
  return tokens.map((text, i) => makeWord(text, starts[i], Math.max(ends[i], starts[i] + 0.03)));
}

export function chipIndexAt(w: DialogueWord, t: number): number {
  const total = w.chips.reduce((sum, c) => sum + (c.weight ?? 1), 0) || 1;
  let pos = ((t - w.start) / Math.max(1e-3, w.end - w.start)) * total;
  for (let i = 0; i < w.chips.length; i++) {
    pos -= w.chips[i].weight ?? 1;
    if (pos < 0) return i;
  }
  return Math.max(0, w.chips.length - 1);
}

export function lerpMouthShape(
  a: MouthShape,
  b: MouthShape,
  k: number
): MouthShape {
  const t = THREE.MathUtils.clamp(k, 0, 1);
  if (t <= 0) return withDefaults(a);
  if (t >= 1) return withDefaults(b);

  const out: MouthShape = {
    openAh: lerp(a.openAh ?? 0, b.openAh ?? 0, t),
    jawForward: lerp(a.jawForward ?? 0, b.jawForward ?? 0, t),
    close: lerp(a.close ?? 0, b.close ?? 0, t),
    lipFlatten: lerp(a.lipFlatten ?? 0, b.lipFlatten ?? 0, t),
    upperLipPurse: lerp(a.upperLipPurse ?? 0, b.upperLipPurse ?? 0, t),
    lowerLipPurse: lerp(a.lowerLipPurse ?? 0, b.lowerLipPurse ?? 0, t),
    mouthFunnelO: lerp(a.mouthFunnelO ?? 0, b.mouthFunnelO ?? 0, t),
    upperLipRoll: lerp(a.upperLipRoll ?? 0, b.upperLipRoll ?? 0, t),
    lowerLipRoll: lerp(a.lowerLipRoll ?? 0, b.lowerLipRoll ?? 0, t),
    upperLipRaise: lerp(a.upperLipRaise ?? 0, b.upperLipRaise ?? 0, t),
    lowerLipRaise: lerp(a.lowerLipRaise ?? 0, b.lowerLipRaise ?? 0, t),
    roundOo: lerp(a.roundOo ?? 0, b.roundOo ?? 0, t),
    pursed: lerp(a.pursed ?? 0, b.pursed ?? 0, t),
    wideEe: lerp(a.wideEe ?? 0, b.wideEe ?? 0, t),
    smile: lerp(a.smile ?? 0, b.smile ?? 0, t),
    upperMouthCurve: lerp(a.upperMouthCurve ?? 0, b.upperMouthCurve ?? 0, t),
    snarl: lerp(a.snarl ?? 0, b.snarl ?? 0, t),
    cheekPuff: lerp(a.cheekPuff ?? 0, b.cheekPuff ?? 0, t),
    mouthSize: lerp(a.mouthSize ?? 0, b.mouthSize ?? 0, t),
    teeth: lerp(a.teeth ?? 0, b.teeth ?? 0, t),
    upperTeeth: lerp(a.upperTeeth ?? 0, b.upperTeeth ?? 0, t),
    upperTeethCurve: lerp(a.upperTeethCurve ?? 0, b.upperTeethCurve ?? 0, t),
    upperTeethWidth: lerp(a.upperTeethWidth ?? 0, b.upperTeethWidth ?? 0, t),
    upperTeethThickness: lerp(a.upperTeethThickness ?? 0, b.upperTeethThickness ?? 0, t),
    upperTeethSize: lerp(a.upperTeethSize ?? 0, b.upperTeethSize ?? 0, t),
    upperTeethDepth: lerp(a.upperTeethDepth ?? 0, b.upperTeethDepth ?? 0, t),
    upperTeethPitch: lerp(a.upperTeethPitch ?? 0, b.upperTeethPitch ?? 0, t),
    lowerTeeth: lerp(a.lowerTeeth ?? 0, b.lowerTeeth ?? 0, t),
    lowerTeethCurve: lerp(a.lowerTeethCurve ?? 0, b.lowerTeethCurve ?? 0, t),
    lowerTeethWidth: lerp(a.lowerTeethWidth ?? 0, b.lowerTeethWidth ?? 0, t),
    lowerTeethThickness: lerp(a.lowerTeethThickness ?? 0, b.lowerTeethThickness ?? 0, t),
    lowerTeethSize: lerp(a.lowerTeethSize ?? 0, b.lowerTeethSize ?? 0, t),
    lowerTeethDepth: lerp(a.lowerTeethDepth ?? 0, b.lowerTeethDepth ?? 0, t),
    lowerTeethPitch: lerp(a.lowerTeethPitch ?? 0, b.lowerTeethPitch ?? 0, t),
    tongueWidth: lerp(a.tongueWidth ?? 0, b.tongueWidth ?? 0, t),
    tongueRootWidth: lerp(a.tongueRootWidth ?? 0, b.tongueRootWidth ?? 0, t),
    tongueTipWidth: lerp(a.tongueTipWidth ?? 0, b.tongueTipWidth ?? 0, t),
    tongueSize: lerp(a.tongueSize ?? 0, b.tongueSize ?? 0, t),
    tongueOut: lerp(a.tongueOut ?? 0, b.tongueOut ?? 0, t),
    tongueLift: lerp(a.tongueLift ?? 0, b.tongueLift ?? 0, t),
    tongueTip: lerp(a.tongueTip ?? 0, b.tongueTip ?? 0, t),
    useDirectMorphs: t < 0.5 ? a.useDirectMorphs : b.useDirectMorphs,
  };

  if (a.jawBoneAmount !== undefined || b.jawBoneAmount !== undefined) {
    out.jawBoneAmount = lerp(a.jawBoneAmount ?? 0, b.jawBoneAmount ?? 0, t);
  }

  if (a.morphOverrides || b.morphOverrides) {
    const morphs: Record<string, number> = {};
    const allKeys = new Set([
      ...Object.keys(a.morphOverrides ?? {}),
      ...Object.keys(b.morphOverrides ?? {}),
    ]);
    allKeys.forEach((k) => {
      const va = a.morphOverrides?.[k] ?? 0;
      const vb = b.morphOverrides?.[k] ?? 0;
      const val = lerp(va, vb, t);
      if (Math.abs(val) > 1e-4) morphs[k] = val;
    });
    out.morphOverrides = Object.keys(morphs).length > 0 ? morphs : undefined;
  }

  out.pinOffsets = lerpFacePinOffsets(a.pinOffsets, b.pinOffsets, t);

  return withDefaults(out);
}

export function resolveMouthAt(
  words: DialogueWord[],
  t: number,
  library: Phoneme[] = PHONEME_LIBRARY
): { shape: MouthShape; speaking: boolean; wordStart: number } {
  if (words.length === 0) {
    return { shape: NEUTRAL_MOUTH, speaking: false, wordStart: -10 };
  }

  const restShape = withDefaults(getPhoneme('rest', library).shape);

  const getChipShape = (chip?: PhonemeChip): MouthShape =>
    withDefaults(chip?.custom ?? getPhoneme(chip?.phoneme ?? 'rest', library).shape);

  const getWordChipSpans = (w: DialogueWord) => {
    const chips = w.chips.length > 0 ? w.chips : [{ id: 'auto-rest', phoneme: 'rest', weight: 1 }];
    const totalWeight = chips.reduce((sum, c) => sum + (c.weight ?? 1), 0) || 1;
    const wordDur = Math.max(1e-3, w.end - w.start);
    let accum = 0;
    return chips.map((c) => {
      const start = w.start + (accum / totalWeight) * wordDur;
      accum += c.weight ?? 1;
      const end = w.start + (accum / totalWeight) * wordDur;
      return { chip: c, start, end, dur: Math.max(1e-4, end - start), shape: getChipShape(c) };
    });
  };

  for (let wi = 0; wi < words.length; wi++) {
    const w = words[wi];
    const prevWord = wi > 0 ? words[wi - 1] : null;
    const nextWord = wi < words.length - 1 ? words[wi + 1] : null;

    const spans = getWordChipSpans(w);
    const firstSpan = spans[0];
    const leadInWindow = Math.min(0.038, firstSpan.dur * 0.4);

    // Pre-word lead-in attack
    if (t < w.start) {
      if (t >= w.start - leadInWindow) {
        if (prevWord && w.start - prevWord.end <= 0.08) {
          continue; // Handled by contiguous inter-word release
        }
        const u = (t - (w.start - leadInWindow)) / Math.max(1e-4, leadInWindow);
        const k = THREE.MathUtils.smoothstep(u, 0, 1);
        return {
          shape: lerpMouthShape(restShape, firstSpan.shape, k),
          speaking: true,
          wordStart: w.start,
        };
      }
      continue;
    }

    // Inside active word boundaries
    if (t >= w.start && t < w.end) {
      let activeIdx = spans.findIndex((s) => t >= s.start && t < s.end);
      if (activeIdx < 0) activeIdx = spans.length - 1;
      const curSpan = spans[activeIdx];

      // Smooth co-articulation transition to previous chip (or word attack)
      const prevBoundary = curSpan.start;
      if (activeIdx > 0) {
        const prevSpan = spans[activeIdx - 1];
        const halfWin = Math.min(0.032, prevSpan.dur * 0.35, curSpan.dur * 0.35);
        if (t < prevBoundary + halfWin) {
          const u = (t - (prevBoundary - halfWin)) / Math.max(1e-4, halfWin * 2);
          const k = THREE.MathUtils.smoothstep(u, 0, 1);
          return {
            shape: lerpMouthShape(prevSpan.shape, curSpan.shape, k),
            speaking: true,
            wordStart: w.start,
          };
        }
      } else {
        if (t < w.start + leadInWindow) {
          const u = (t - (w.start - leadInWindow)) / Math.max(1e-4, leadInWindow * 2);
          const k = THREE.MathUtils.smoothstep(u, 0, 1);
          return {
            shape: lerpMouthShape(restShape, curSpan.shape, k),
            speaking: true,
            wordStart: w.start,
          };
        }
      }

      // Smooth co-articulation transition to next chip (or word release)
      const nextBoundary = curSpan.end;
      if (activeIdx < spans.length - 1) {
        const nextSpan = spans[activeIdx + 1];
        const halfWin = Math.min(0.032, curSpan.dur * 0.35, nextSpan.dur * 0.35);
        if (t > nextBoundary - halfWin) {
          const u = (t - (nextBoundary - halfWin)) / Math.max(1e-4, halfWin * 2);
          const k = THREE.MathUtils.smoothstep(u, 0, 1);
          return {
            shape: lerpMouthShape(curSpan.shape, nextSpan.shape, k),
            speaking: true,
            wordStart: w.start,
          };
        }
      } else {
        const trailWindow = Math.min(0.038, curSpan.dur * 0.4);
        if (t > w.end - trailWindow) {
          const targetNextShape =
            nextWord && nextWord.start - w.end <= 0.08
              ? getWordChipSpans(nextWord)[0].shape
              : restShape;
          const u = (t - (w.end - trailWindow)) / Math.max(1e-4, trailWindow * 2);
          const k = THREE.MathUtils.smoothstep(u, 0, 1);
          return {
            shape: lerpMouthShape(curSpan.shape, targetNextShape, k),
            speaking: true,
            wordStart: w.start,
          };
        }
      }

      // Core body of active phoneme chip: 100% full hand-sculpted articulation!
      return { shape: curSpan.shape, speaking: true, wordStart: w.start };
    }

    // Post-word release
    const lastSpan = spans[spans.length - 1];
    const trailWindow = Math.min(0.038, lastSpan.dur * 0.4);
    if (t >= w.end && t < w.end + trailWindow) {
      if (nextWord && nextWord.start - w.end <= 0.08) {
        const nextFirstSpan = getWordChipSpans(nextWord)[0];
        const gap = Math.max(1e-4, nextWord.start - w.end);
        const u = (t - w.end) / gap;
        const k = THREE.MathUtils.smoothstep(u, 0, 1);
        return {
          shape: lerpMouthShape(lastSpan.shape, nextFirstSpan.shape, k),
          speaking: true,
          wordStart: nextWord.start,
        };
      }
      const u = (t - (w.end - trailWindow)) / Math.max(1e-4, trailWindow * 2);
      const k = THREE.MathUtils.smoothstep(u, 0, 1);
      return {
        shape: lerpMouthShape(lastSpan.shape, restShape, k),
        speaking: true,
        wordStart: w.start,
      };
    }
  }

  return { shape: restShape, speaking: false, wordStart: -10 };
}

export const TEST_DIALOGUE_SCRIPT = 'Hello there! Open wide, check every smooth sound.';

export interface TestDialogueSample {
  script: string;
  fileName: string;
  words: DialogueWord[];
  wavBuffer: ArrayBuffer;
  pcm: Float32Array;
  sampleRate: number;
  duration: number;
  env: Float32Array;
}

const TEST_PHONEME_FORMANTS: Record<
  string,
  { f1: number; f2: number; voice: number; noise: number; plosive?: boolean }
> = {
  ai: { f1: 730, f2: 1220, voice: 1.0, noise: 0.02 },
  e: { f1: 530, f2: 1840, voice: 1.0, noise: 0.02 },
  ee: { f1: 310, f2: 2240, voice: 1.0, noise: 0.03 },
  o: { f1: 520, f2: 880, voice: 1.0, noise: 0.02 },
  u: { f1: 340, f2: 780, voice: 1.0, noise: 0.02 },
  wq: { f1: 360, f2: 720, voice: 0.95, noise: 0.03 },
  lth: { f1: 420, f2: 1360, voice: 0.78, noise: 0.14 },
  r: { f1: 440, f2: 1260, voice: 0.92, noise: 0.03 },
  mbp: { f1: 280, f2: 940, voice: 0.42, noise: 0.05, plosive: true },
  fv: { f1: 380, f2: 1120, voice: 0.25, noise: 0.26 },
  sh: { f1: 420, f2: 1920, voice: 0.12, noise: 0.36 },
  cdg: { f1: 430, f2: 1520, voice: 0.58, noise: 0.18 },
  rest: { f1: 450, f2: 1100, voice: 0, noise: 0 },
};

/**
 * Generates a self-contained test dialogue clip (16-bit mono WAV + envelope + aligned word/phoneme blocks)
 * so the user can audition timeline lip-sync and viseme playback in one click.
 */
export function buildTestDialogueSample(): TestDialogueSample {
  const timedSpec: Array<{ text: string; start: number; end: number }> = [
    { text: 'Hello', start: 0.14, end: 0.62 },
    { text: 'there!', start: 0.72, end: 1.18 },
    { text: 'Open', start: 1.38, end: 1.88 },
    { text: 'wide,', start: 1.98, end: 2.50 },
    { text: 'check', start: 2.70, end: 3.14 },
    { text: 'every', start: 3.24, end: 3.74 },
    { text: 'smooth', start: 3.84, end: 4.36 },
    { text: 'sound.', start: 4.46, end: 5.04 },
  ];

  const words = timedSpec.map((w) => makeWord(w.text, w.start, w.end));
  const sampleRate = 22050;
  const duration = 5.28;
  const totalSamples = Math.round(duration * sampleRate);
  const pcm = new Float32Array(totalSamples);

  // Two lightweight 2-pole formant resonators (F1, F2) + warm multi-harmonic glottal pulse
  let f1y1 = 0,
    f1y2 = 0,
    f2y1 = 0,
    f2y2 = 0;
  let phase = 0;
  let noiseSeed = 0x13579bdf;
  const nextNoise = () => {
    noiseSeed = (noiseSeed * 1664525 + 1013904223) >>> 0;
    return (noiseSeed / 0xffffffff) * 2 - 1;
  };

  for (let wi = 0; wi < words.length; wi++) {
    const w = words[wi];
    const s0 = Math.max(0, Math.floor(w.start * sampleRate));
    const s1 = Math.min(totalSamples, Math.floor(w.end * sampleRate));
    const wLen = Math.max(1, s1 - s0);
    const totalWeight = w.chips.reduce((acc, c) => acc + (c.weight ?? 1), 0) || 1;

    f1y1 = f1y2 = f2y1 = f2y2 = 0;

    for (let i = s0; i < s1; i++) {
      const localU = (i - s0) / wLen;
      const tGlobal = i / sampleRate;

      // Locate active phoneme chip inside word
      let pos = localU * totalWeight;
      let chip = w.chips[w.chips.length - 1];
      let chipU = localU;
      for (let ci = 0; ci < w.chips.length; ci++) {
        const cw = w.chips[ci].weight ?? 1;
        if (pos <= cw || ci === w.chips.length - 1) {
          chip = w.chips[ci];
          chipU = Math.max(0, Math.min(1, pos / Math.max(1e-4, cw)));
          break;
        }
        pos -= cw;
      }

      const fmt = TEST_PHONEME_FORMANTS[chip?.phoneme ?? 'ai'] ?? TEST_PHONEME_FORMANTS.ai;

      // Expressive animated character pitch contour with subtle vibrato
      const sentenceU = tGlobal / duration;
      const baseHz =
        178 +
        Math.sin(sentenceU * Math.PI * 2.2 + 0.4) * 24 -
        sentenceU * 22 +
        Math.sin(tGlobal * 32) * 2.5;
      phase += (Math.PI * 2 * baseHz) / sampleRate;
      if (phase > Math.PI * 2) phase -= Math.PI * 2;

      // Warm rolled-off glottal harmonic source (avoids harsh buzzing)
      const glottal =
        Math.sin(phase) * 0.56 +
        Math.sin(phase * 2) * 0.32 +
        Math.sin(phase * 3) * 0.18 +
        Math.sin(phase * 4) * 0.10 +
        Math.sin(phase * 5) * 0.05;

      const fricative = nextNoise();
      const exc = glottal * fmt.voice + fricative * fmt.noise;

      // Update F1 & F2 2-pole resonators
      const r1 = 0.945;
      const w1 = (2 * Math.PI * fmt.f1) / sampleRate;
      const out1 = (1 - r1) * exc + 2 * r1 * Math.cos(w1) * f1y1 - r1 * r1 * f1y2;
      f1y2 = f1y1;
      f1y1 = out1;

      const r2 = 0.925;
      const w2 = (2 * Math.PI * fmt.f2) / sampleRate;
      const out2 = (1 - r2) * exc + 2 * r2 * Math.cos(w2) * f2y1 - r2 * r2 * f2y2;
      f2y2 = f2y1;
      f2y1 = out2;

      // Smooth word edge envelope + syllable constriction for plosives (M/B/P)
      const fadeSamples = Math.min(Math.floor(wLen * 0.18), Math.round(0.028 * sampleRate));
      const edgeIn = i - s0 < fadeSamples ? Math.sin(((i - s0) / Math.max(1, fadeSamples)) * (Math.PI / 2)) : 1;
      const edgeOut = s1 - i < fadeSamples ? Math.sin(((s1 - i) / Math.max(1, fadeSamples)) * (Math.PI / 2)) : 1;
      const plosiveEnv = fmt.plosive ? (chipU < 0.45 ? 0.25 : 0.45 + 0.55 * Math.sin(((chipU - 0.45) / 0.55) * Math.PI)) : 1;
      const wordSwell = 0.72 + 0.28 * Math.sin(localU * Math.PI);

      pcm[i] = (out1 * 0.72 + out2 * 0.36 + fricative * fmt.noise * 0.18) * edgeIn * edgeOut * plosiveEnv * wordSwell;
    }
  }

  // Normalize cleanly to ~0.72 peak so the timeline waveform reads crisply without clipping
  let maxAbs = 1e-4;
  for (let i = 0; i < pcm.length; i++) {
    const a = Math.abs(pcm[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const norm = 0.72 / maxAbs;
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = Math.max(-1, Math.min(1, pcm[i] * norm));
  }

  // Encode 16-bit mono WAV
  const wavBuffer = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(wavBuffer);
  const writeStr = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  writeStr(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    view.setInt16(44 + i * 2, Math.round(pcm[i] * 0x7fff), true);
  }

  const env = computeEnvelope(pcm, sampleRate);
  return {
    script: TEST_DIALOGUE_SCRIPT,
    fileName: 'Test_Dialogue.wav',
    words,
    wavBuffer,
    pcm,
    sampleRate,
    duration,
    env,
  };
}

export type TtsVoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export const TTS_VOICE_OPTIONS: ReadonlyArray<{
  id: TtsVoiceName;
  label: string;
  hint: string;
}> = [
  { id: 'Kore', label: 'Kore (Clear / Warm)', hint: 'Balanced conversational female voice' },
  { id: 'Puck', label: 'Puck (Upbeat / Lively)', hint: 'Energetic expressive male voice' },
  { id: 'Charon', label: 'Charon (Deep / Calm)', hint: 'Warm resonant baritone voice' },
  { id: 'Fenrir', label: 'Fenrir (Bold / Dramatic)', hint: 'Strong authoritative character voice' },
  { id: 'Zephyr', label: 'Zephyr (Bright / Airy)', hint: 'Light upbeat female voice' },
];

export function moodToSpeechStyle(moodId: string): string {
  switch (moodId) {
    case 'happy':
      return 'Warm, cheerful, energetic character speaking naturally';
    case 'mad':
      return 'Firm, intense, frustrated character speaking with sharp emphasis';
    case 'sad':
      return 'Soft, gentle, wistful character speaking slowly and softly';
    case 'surprised':
      return 'Animated, wide-eyed, excited character speaking expressively';
    case 'scared':
      return 'Tense, breathless, nervous character speaking quickly';
    default:
      return 'Natural, clear, expressive human character speaking conversationally';
  }
}

export function decodeBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const clean = base64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array(new ArrayBuffer(0));
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(new ArrayBuffer(bin.length));
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  const buf = Buffer.from(clean, 'base64');
  const out = new Uint8Array(new ArrayBuffer(buf.byteLength));
  out.set(buf);
  return out;
}

export type TtsAudioMimeType = 'audio/wav' | 'audio/mp3' | 'audio/ogg_opus';

export interface TtsSpeakerConfig {
  speaker: string;
  voice: TtsVoiceName;
  style?: string;
  language?: string;
}

export interface TtsGenerationOptions {
  apiKey?: string;
  clipName?: string;
  autoPlay?: boolean;
  mode?: 'single' | 'multi';
  model?: 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  voice?: TtsVoiceName;
  style?: string;
  language?: string;
  speakers?: TtsSpeakerConfig[];
  mimeType?: TtsAudioMimeType;
  sampleRate?: 8000 | 16000 | 24000;
  bitRate?: number;
  temperature?: number;
  seed?: number;
}

export const TTS_LANGUAGE_OPTIONS: ReadonlyArray<{ code: string; label: string }> = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-AU', label: 'English (Australia)' },
  { code: 'es-ES', label: 'Spanish (Spain)' },
  { code: 'es-MX', label: 'Spanish (Mexico)' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
  { code: 'it-IT', label: 'Italian' },
  { code: 'pt-BR', label: 'Portuguese (Brazil)' },
  { code: 'ja-JP', label: 'Japanese' },
  { code: 'ko-KR', label: 'Korean' },
  { code: 'hi-IN', label: 'Hindi' },
  { code: 'zh-CN', label: 'Mandarin Chinese' },
];

export const TTS_OUTPUT_FORMATS: ReadonlyArray<{
  mimeType: TtsAudioMimeType;
  label: string;
  ext: string;
}> = [
  { mimeType: 'audio/wav', label: 'WAV (Lossless PCM)', ext: 'wav' },
  { mimeType: 'audio/mp3', label: 'MP3 (Compressed)', ext: 'mp3' },
  { mimeType: 'audio/ogg_opus', label: 'Ogg Opus', ext: 'ogg' },
];

export const TTS_SAMPLE_RATES: ReadonlyArray<8000 | 16000 | 24000> = [24000, 16000, 8000];

export const TTS_VOCAL_BURST_CHIPS: ReadonlyArray<{
  tag: string;
  label: string;
  hint: string;
}> = [
  { tag: '<laugh>', label: '<laugh>', hint: 'Natural laugh' },
  { tag: '<chuckle>', label: '<chuckle>', hint: 'Soft chuckle' },
  { tag: '<gasp>', label: '<gasp>', hint: 'Quick gasp' },
  { tag: '<breath>', label: '<breath>', hint: 'Audible breath' },
  { tag: '<sigh>', label: '<sigh>', hint: 'Gentle sigh' },
  { tag: '|yeah|', label: '|yeah|', hint: 'Overlap backchannel: yeah' },
  { tag: '|mhm|', label: '|mhm|', hint: 'Overlap backchannel: mhm' },
];

export const TTS_STYLE_PRESETS: ReadonlyArray<{ id: string; label: string; style: string }> = [
  { id: 'natural', label: 'Natural', style: 'Natural, warm, conversational human speech' },
  { id: 'heroic', label: 'Heroic', style: 'Confident, brave, cinematic game protagonist' },
  { id: 'whisper', label: 'Whisper', style: 'Low, hushed, conspiratorial close-mic whisper' },
  { id: 'cheerful', label: 'Cheerful', style: 'Bright, upbeat, friendly, smiling delivery' },
  { id: 'urgent', label: 'Urgent', style: 'Fast, breathless, high-stakes action delivery' },
  { id: 'narrator', label: 'Narrator', style: 'Clear, poised, rich documentary storytelling tone' },
];

/**
 * Cleans multi-speaker labels (`Alex: ...`), inline non-verbal tags (`<laugh>`), and
 * overlap delimiters (`|yeah|` -> `yeah`) so timeline word & phoneme alignment matches spoken words.
 */
export function extractSpokenScriptForAlignment(rawScript: string, stripSpeakerLabels = true): string {
  const lines = rawScript.split(/\r?\n/);
  const cleanedLines = lines
    .map((line) => {
      let work = line.trim();
      if (!work) return '';
      if (stripSpeakerLabels) {
        work = work.replace(/^[A-Za-z][A-Za-z0-9 _-]{0,24}:\s+/, '');
      }
      work = work
        .replace(/<[^>]{1,24}>/g, ' ')
        .replace(/\|([^|]{1,24})\|/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
      return work;
    })
    .filter(Boolean);
  return cleanedLines.join(' ').trim();
}



