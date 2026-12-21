import { loadAiPreferences } from '../../ai/aiPreferences';
import type { CustomClipSlot } from '../../types/maker';
import type {
  CoreMotionCategoryId,
  CoreMotionStance,
  CustomMotionPreset,
  MotionAiActionRole,
  MotionLibraryCategory,
} from '../../types/motion';

export const COMMON_MOTION_MOODS = [
  'neutral',
  'happy',
  'sad',
  'confident',
  'tired',
  'angry',
  'sneaky',
  'scared',
  'playful',
  'relaxed',
  'urgent',
  'injured',
  'drunk',
  'romantic',
] as const;

export const CORE_CATEGORY_ACCENTS: Record<CoreMotionCategoryId, string> = {
  anchors_idles: '#06B6D4',
  locomotion_transitions: '#38BDF8',
  travel_cycles: '#3B82F6',
  elevation_obstacles: '#F59E0B',
  rest_sleep_floor: '#8B5CF6',
  seated_props: '#10B981',
  dialogue_beats: '#A855F7',
  reactions_drama: '#EC4899',
  social_two_person: '#22C55E',
};

export function mapCoreCategoryToLegacyCategory(
  coreCat: CoreMotionCategoryId
): MotionLibraryCategory {
  switch (coreCat) {
    case 'locomotion_transitions':
    case 'travel_cycles':
    case 'elevation_obstacles':
      return 'travel';
    case 'rest_sleep_floor':
      return 'pleasure';
    case 'seated_props':
      return 'working';
    case 'dialogue_beats':
    case 'reactions_drama':
    case 'social_two_person':
      return 'social';
    case 'anchors_idles':
    default:
      return 'custom';
  }
}

export function detectMotionOrigin(
  preset: CustomMotionPreset
): 'native' | 'mixamo' | 'actorcore' | 'custom' {
  if (
    preset.sourceType === 'builtin' ||
    preset.id.startsWith('builtin_') ||
    preset.id.startsWith('native_')
  ) {
    return 'native';
  }
  const tagStr = (preset.tags ?? []).join(' ');
  const hay = `${preset.name} ${tagStr}`.toLowerCase();
  if (/actorcore|reallusion|iclone|\brl_|\bcc_/.test(hay)) {
    return 'actorcore';
  }
  if (preset.sourceType === 'mixamo' || /mixamo/.test(hay)) {
    return 'mixamo';
  }
  return 'custom';
}

const VALID_CORE_CATEGORIES = new Set<CoreMotionCategoryId>([
  'anchors_idles',
  'locomotion_transitions',
  'travel_cycles',
  'elevation_obstacles',
  'rest_sleep_floor',
  'seated_props',
  'dialogue_beats',
  'reactions_drama',
  'social_two_person',
]);

const VALID_AI_ROLES = new Set<MotionAiActionRole>([
  'idle',
  'walk',
  'run',
  'turn',
  'sit',
  'stand_up',
  'jump',
  'crouch',
  'sleep',
  'gesture',
  'reaction',
  'combat',
  'dance',
  'prop',
  'other',
]);

const VALID_STANCES = new Set<CoreMotionStance>([
  'stand_square',
  'stand_weight_l',
  'stand_weight_r',
  'sit_chair',
  'sit_ground',
  'lie_back',
  'lie_side',
  'crouch',
  'moving_fwd',
  'moving_back',
  'hang_ledge',
  'airborne',
  'floor_prone',
  'floor_supine',
]);

const MOOD_RULES: Array<{ mood: string; pattern: RegExp; energyBias: number }> = [
  { mood: 'happy', pattern: /\b(happy|happily|joy|joyful|joyfully|cheerful|cheerfully|upbeat|excited|bouncy|elated|skip|victorious|victory)\b/i, energyBias: 0.16 },
  { mood: 'sad', pattern: /\b(sad|sadly|sorrow|depressed|grief|mourn|defeat|defeated|glum|slump|dejected|cry|crying|weep|heartbroken)\b/i, energyBias: -0.22 },
  { mood: 'angry', pattern: /\b(angry|angrily|furious|mad|rage|aggressive|hostile|yell|fuming|threat|threatening)\b/i, energyBias: 0.2 },
  { mood: 'confident', pattern: /\b(confident|confidently|strut|swagger|catwalk|proud|proudly|boss|cool|heroic|cocky|model|fashion)\b/i, energyBias: 0.1 },
  { mood: 'tired', pattern: /\b(tired|exhausted|fatigued|weary|sleepy|limp|groggy|heavy|old|elderly|shuffle)\b/i, energyBias: -0.25 },
  { mood: 'drunk', pattern: /\b(drunk|tipsy|stagger|stumble|wobble|wobbly|dizzy)\b/i, energyBias: -0.05 },
  { mood: 'injured', pattern: /\b(injured|hurt|limp|limping|wounded|pain|agony|crawl)\b/i, energyBias: -0.18 },
  { mood: 'sneaky', pattern: /\b(sneak|sneaky|sneakily|stealth|creeping|tiptoe|prowl|cautious)\b/i, energyBias: -0.1 },
  { mood: 'scared', pattern: /\b(scared|fear|terrified|afraid|panic|flinch|cower|startle|nervous|nervously|anxious|worried)\b/i, energyBias: 0.12 },
  { mood: 'playful', pattern: /\b(playful|playfully|silly|goofy|quirky|groovy|funky|dance|dancing|party)\b/i, energyBias: 0.18 },
  { mood: 'relaxed', pattern: /\b(relaxed|calm|calmly|casual|casually|chill|easy|gentle|soft|peaceful)\b/i, energyBias: -0.08 },
  { mood: 'urgent', pattern: /\b(urgent|urgently|rush|rushing|hurry|fast|brisk|briskly|sprint|panic|frantic)\b/i, energyBias: 0.25 },
  { mood: 'romantic', pattern: /\b(romantic|flirt|shy|kiss|hug|love|tender)\b/i, energyBias: -0.02 },
];

interface RoleRule {
  role: MotionAiActionRole;
  pattern: RegExp;
  coreCategory: CoreMotionCategoryId;
  category: MotionLibraryCategory;
  defaultSlot: CustomClipSlot;
  stance: CoreMotionStance;
  baseEnergy: number;
  upperBodyFriendly: boolean;
}

const ROLE_RULES: RoleRule[] = [
  // Notice order matters: turns / transitions and specific states before generic walk/idle
  {
    role: 'turn',
    pattern: /\b(turn\s*left|turn\s*right|turn\s*around|turn\s*180|left\s*turn|right\s*turn|pivot|spin\s*turn|step\s*turn|start\s*walking|stop\s*walking|walk\s*start|walk\s*stop|run\s*to\s*stop|transition)\b/i,
    coreCategory: 'locomotion_transitions',
    category: 'travel',
    defaultSlot: 'idle',
    stance: 'stand_square',
    baseEnergy: 0.5,
    upperBodyFriendly: false,
  },
  {
    role: 'run',
    pattern: /\b(run|running|jog|jogging|sprint|sprinting|dash|dashing|charge|flee)\b/i,
    coreCategory: 'travel_cycles',
    category: 'travel',
    defaultSlot: 'run',
    stance: 'moving_fwd',
    baseEnergy: 0.85,
    upperBodyFriendly: false,
  },
  {
    role: 'walk',
    pattern: /\b(walk|walking|stroll|march|marching|stride|strut|catwalk|patrol|pace|pacing|limp|limping|tiptoe|sneak|prowl|swagger|wander|stumble|drunk\s*walk)\b/i,
    coreCategory: 'travel_cycles',
    category: 'travel',
    defaultSlot: 'walk',
    stance: 'moving_fwd',
    baseEnergy: 0.55,
    upperBodyFriendly: false,
  },
  {
    role: 'jump',
    pattern: /\b(jump|jumping|leap|hop|vault|climb|climbing|mantle|land|landing|fall|falling|parkour|flip|roll)\b/i,
    coreCategory: 'elevation_obstacles',
    category: 'travel',
    defaultSlot: 'jump',
    stance: 'airborne',
    baseEnergy: 0.8,
    upperBodyFriendly: false,
  },
  {
    role: 'stand_up',
    pattern: /\b(stand\s*up|get\s*up|getting\s*up|sit\s*to\s*stand|kneel\s*to\s*stand|rise|arise)\b/i,
    coreCategory: 'seated_props',
    category: 'custom',
    defaultSlot: 'getUp',
    stance: 'stand_square',
    baseEnergy: 0.4,
    upperBodyFriendly: false,
  },
  {
    role: 'sit',
    pattern: /\b(sit|sitting|seated|chair|bench|stool|couch|sofa|throne|typing|desk|sit\s*down)\b/i,
    coreCategory: 'seated_props',
    category: 'working',
    defaultSlot: 'sit',
    stance: 'sit_chair',
    baseEnergy: 0.25,
    upperBodyFriendly: false,
  },
  {
    role: 'sleep',
    pattern: /\b(sleep|sleeping|lie\s*down|lying|lay\s*down|nap|bed|prone|supine|passed\s*out|unconscious|faint|death|dying|dead)\b/i,
    coreCategory: 'rest_sleep_floor',
    category: 'pleasure',
    defaultSlot: 'sleep',
    stance: 'lie_back',
    baseEnergy: 0.12,
    upperBodyFriendly: false,
  },
  {
    role: 'crouch',
    pattern: /\b(crouch|crouching|kneel|kneeling|squat|duck|crawl|crawling|pick\s*up|pickup|grab\s*low)\b/i,
    coreCategory: 'elevation_obstacles',
    category: 'working',
    defaultSlot: 'crouch',
    stance: 'crouch',
    baseEnergy: 0.45,
    upperBodyFriendly: false,
  },
  {
    role: 'dance',
    pattern: /\b(dance|dancing|hip\s*hop|salsa|samba|rumba|tango|waltz|breakdance|groove|macarena|boogie|ballet|moonwalk|party)\b/i,
    coreCategory: 'reactions_drama',
    category: 'pleasure',
    defaultSlot: 'dance',
    stance: 'stand_square',
    baseEnergy: 0.85,
    upperBodyFriendly: false,
  },
  {
    role: 'combat',
    pattern: /\b(punch|kick|fight|fighting|combat|boxing|jab|hook|uppercut|sword|slash|stab|block|dodge|shoot|gun|rifle|pistol|aim|reload|martial|karate|hit\s*reaction)\b/i,
    coreCategory: 'reactions_drama',
    category: 'combat',
    defaultSlot: 'attack',
    stance: 'stand_square',
    baseEnergy: 0.88,
    upperBodyFriendly: false,
  },
  {
    role: 'reaction',
    pattern: /\b(react|reaction|shock|surprised|startle|gasp|laugh|laughing|cry|crying|cheer|clapping|clap|applause|victory|defeat|disappoint|pain|flinch|embarrassed|facepalm|shrug|headshake|nod|look\s*around)\b/i,
    coreCategory: 'reactions_drama',
    category: 'social',
    defaultSlot: 'interact',
    stance: 'stand_square',
    baseEnergy: 0.65,
    upperBodyFriendly: true,
  },
  {
    role: 'gesture',
    pattern: /\b(talk|talking|speak|speaking|explain|argue|arguing|tell|ask|point|pointing|wave|waving|greet|greeting|salute|bow|beckon|come\s*here|thumbs\s*up|handshake|hug|kiss|phone|call|texting|read|reading|write|writing|drink|drinking|eat|eating|smoke|smoking|watch|look\s*at\s*watch)\b/i,
    coreCategory: 'dialogue_beats',
    category: 'social',
    defaultSlot: 'talk',
    stance: 'stand_square',
    baseEnergy: 0.5,
    upperBodyFriendly: true,
  },
  {
    role: 'prop',
    pattern: /\b(carry|carrying|hold|holding|push|pushing|pull|pulling|lift|lifting|open\s*door|door|lever|button|hammer|axe|sweep|dig|digging|work|working|fix|repair|type)\b/i,
    coreCategory: 'seated_props',
    category: 'working',
    defaultSlot: 'interact',
    stance: 'stand_square',
    baseEnergy: 0.55,
    upperBodyFriendly: false,
  },
  {
    role: 'idle',
    pattern: /\b(idle|stand|standing|breathing|wait|waiting|neutral|alert|relaxed\s*stand|arms\s*crossed|hands\s*on\s*hips|weight\s*shift|bored)\b/i,
    coreCategory: 'anchors_idles',
    category: 'custom',
    defaultSlot: 'idle',
    stance: 'stand_square',
    baseEnergy: 0.25,
    upperBodyFriendly: false,
  },
];

function extractMood(text: string): { mood: string; energyBias: number } {
  for (const r of MOOD_RULES) {
    if (r.pattern.test(text)) return { mood: r.mood, energyBias: r.energyBias };
  }
  return { mood: 'neutral', energyBias: 0 };
}

export function inferUnifiedCoreCategory(
  preset: CustomMotionPreset
): CoreMotionCategoryId {
  if (preset.coreCategory && VALID_CORE_CATEGORIES.has(preset.coreCategory)) {
    return preset.coreCategory;
  }
  return classifyMotionPresetDeterministically(preset).coreCategory ?? 'reactions_drama';
}

function buildReadableSummary(
  name: string,
  role: MotionAiActionRole,
  mood: string,
  duration: number,
  loop: boolean,
  upperBodyFriendly: boolean
): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  const moodPrefix = mood !== 'neutral' ? `${mood} ` : '';
  const durTag = `${Math.max(0.2, duration).toFixed(1)}s ${loop ? 'loop' : 'one-shot'}`;
  const layerHint = upperBodyFriendly ? ', upper-body layerable' : '';
  const rolePhrase: Record<MotionAiActionRole, string> = {
    walk: `${moodPrefix}walking cycle`,
    run: `${moodPrefix}running stride`,
    turn: `${moodPrefix}directional turn / locomotion transition`,
    sit: `${moodPrefix}seated pose / prop action`,
    stand_up: `${moodPrefix}stand-up transition`,
    jump: `${moodPrefix}jump / obstacle traversal`,
    crouch: `${moodPrefix}crouch / low stance`,
    sleep: `${moodPrefix}lying / floor rest pose`,
    gesture: `${moodPrefix}conversational or hand gesture`,
    reaction: `${moodPrefix}emotional body reaction`,
    combat: `${moodPrefix}combat / athletic strike`,
    dance: `${moodPrefix}rhythmic dance sequence`,
    prop: `${moodPrefix}object / work interaction`,
    idle: `${moodPrefix}standing idle`,
    other: `${moodPrefix}authored performance clip`,
  };
  return `${clean}: ${rolePhrase[role]} (${durTag}${layerHint})`;
}

/**
 * Instantly classifies an imported motion clip deterministically from its filename/name,
 * existing tags, slot, duration, and loop flag so every Extra clip immediately becomes
 * categorized and searchable even without an external AI key.
 */
export function classifyMotionPresetDeterministically(
  preset: CustomMotionPreset
): CustomMotionPreset {
  const tagText = (preset.tags ?? []).filter((t) => !t.startsWith('folder:')).join(' ');
  const folderTags = (preset.tags ?? [])
    .filter((t) => t.startsWith('folder:'))
    .map((t) => t.replace(/^folder:/, ''));
  const hay = `${preset.name} ${tagText} ${folderTags.join(' ')}`.trim();

  let matchedRule: RoleRule | null = null;
  for (const r of ROLE_RULES) {
    if (r.pattern.test(hay)) {
      matchedRule = r;
      break;
    }
  }

  // Fallback inference from existing slot if filename didn't match a rule
  if (!matchedRule) {
    if (preset.slot === 'walk') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'walk')!;
    } else if (preset.slot === 'run') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'run')!;
    } else if (preset.slot === 'sit') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'sit')!;
    } else if (preset.slot === 'jump') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'jump')!;
    } else if (preset.slot === 'dance') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'dance')!;
    } else if (preset.slot === 'attack') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'combat')!;
    } else if (preset.slot === 'wave' || preset.slot === 'talk') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'gesture')!;
    } else if (preset.slot === 'idle') {
      matchedRule = ROLE_RULES.find((r) => r.role === 'idle')!;
    }
  }

  const aiActionRole: MotionAiActionRole = matchedRule?.role ?? 'other';
  const coreCategory: CoreMotionCategoryId =
    preset.coreCategory && VALID_CORE_CATEGORIES.has(preset.coreCategory)
      ? preset.coreCategory
      : matchedRule?.coreCategory ?? 'reactions_drama';
  const category: MotionLibraryCategory =
    matchedRule?.category ?? preset.category ?? 'custom';
  const extractedMood = extractMood(hay);
  const aiMood =
    extractedMood.mood !== 'neutral'
      ? extractedMood.mood
      : preset.aiMood && preset.aiMood.trim()
      ? preset.aiMood.trim().toLowerCase()
      : 'neutral';
  const energyBias = extractedMood.energyBias;
  const aiEnergy = Number(
    Math.max(0.08, Math.min(1, (matchedRule?.baseEnergy ?? 0.5) + energyBias)).toFixed(2)
  );
  const aiStance: CoreMotionStance = matchedRule?.stance ?? 'stand_square';
  const upperBodyFriendly =
    preset.upperBodyFriendly ?? matchedRule?.upperBodyFriendly ?? false;

  // Refine slot only if preset was still generic ('idle' / 'interact') or unassigned
  const nextSlot: CustomClipSlot =
    preset.slot && preset.slot !== 'interact' && preset.slot !== 'idle'
      ? preset.slot
      : matchedRule?.defaultSlot ?? preset.slot ?? 'idle';

  const defaultBodyMask =
    preset.defaultBodyMask ??
    (upperBodyFriendly && aiActionRole === 'gesture' ? 'upperBody' : 'fullBody');

  // Refine wave / bow / angry slots for better runtime fallback compatibility
  const refinedSlot: CustomClipSlot =
    /\bwave\b/i.test(hay) && nextSlot === 'talk'
      ? 'wave'
      : /\bbow\b/i.test(hay) && nextSlot === 'talk'
      ? 'greetBow'
      : nextSlot;

  const baseTokens = preset.name
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  const mergedTags = Array.from(
    new Set([
      ...(preset.tags ?? []),
      aiActionRole,
      ...(aiMood !== 'neutral' ? [aiMood] : []),
      ...baseTokens,
    ])
  ).slice(0, 14);

  return {
    ...preset,
    slot: refinedSlot,
    category,
    coreCategory,
    aiActionRole,
    aiMood,
    aiStance,
    aiEnergy,
    upperBodyFriendly,
    defaultBodyMask,
    aiSummary: buildReadableSummary(
      preset.name,
      aiActionRole,
      aiMood,
      preset.duration || 1.5,
      Boolean(preset.loop),
      upperBodyFriendly
    ),
    tags: mergedTags,
    aiCatalogedAt: new Date().toISOString(),
  };
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const clean = text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim();
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(clean.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Clickable post-upload AI sorter: runs deterministic classification across all clips first,
 * then sends compact metadata batches (name, duration, loop, tags) to the configured internal AI
 * (`/api/ai/generate`) so ambiguous titles like "Swagger", "Defeat", or "Look Over Shoulder"
 * get rich semantic roles, moods, categories, and director-ready descriptions.
 * Falls back cleanly to deterministic sorting if no API key is configured or the request fails.
 */
export async function sortMotionLibraryWithAi(
  presets: CustomMotionPreset[],
  onProgress?: (done: number, total: number) => void
): Promise<{ presets: CustomMotionPreset[]; usedAi: boolean; aiUpdatedCount: number }> {
  const baseClassified = presets.map((p) => classifyMotionPresetDeterministically(p));
  if (baseClassified.length === 0) {
    return { presets: baseClassified, usedAi: false, aiUpdatedCount: 0 };
  }

  const prefs = loadAiPreferences();
  const apiKey = prefs.provider === 'gemini' ? prefs.geminiApiKey : prefs.openaiApiKey;
  if (!apiKey || !apiKey.trim()) {
    onProgress?.(baseClassified.length, baseClassified.length);
    return { presets: baseClassified, usedAi: false, aiUpdatedCount: 0 };
  }

  const byId = new Map<string, CustomMotionPreset>(baseClassified.map((p) => [p.id, p]));
  const BATCH_SIZE = 35;
  let anyAiSuccess = false;
  let aiUpdatedCount = 0;

  const systemPrompt = `You are a 3D motion-capture librarian organizing imported character animations (Mixamo / ActorCore / FBX / GLB) for an AI Storyboard Director.
For each clip in the input JSON array, determine:
- coreCategory: EXACTLY one of:
  "anchors_idles" (standing idles, breathing, weight shifts)
  "locomotion_transitions" (turns left/right/180, walk start/stop, pivots)
  "travel_cycles" (any walk, strut, limp, sneaky walk, drunk walk, jog, run, sprint)
  "elevation_obstacles" (jump, climb, vault, crouch, crawl, pick up low, fall/land)
  "rest_sleep_floor" (lying down, sleeping, floor death/collapse)
  "seated_props" (sitting, stand up from chair, typing/desk, carrying/pushing/opening doors)
  "dialogue_beats" (talking, gesturing, waving, nodding, shaking head, pointing, phone, drinking)
  "reactions_drama" (emotional reactions, cheering, crying, laughing, dancing, combat strikes/blocks)
  "social_two_person" (hugging, handshakes, partner social beats)
- aiActionRole: one of "idle"|"walk"|"run"|"turn"|"sit"|"stand_up"|"jump"|"crouch"|"sleep"|"gesture"|"reaction"|"combat"|"dance"|"prop"|"other"
- aiMood: concise lowercase word like "happy","sad","angry","confident","tired","drunk","injured","sneaky","scared","playful","relaxed","urgent","romantic","neutral"
- aiSummary: concise 6-14 word description of what the character physically does and when a film director should pick this clip
- aiStance: one of "stand_square"|"sit_chair"|"sit_ground"|"lie_back"|"crouch"|"moving_fwd"|"moving_back"|"airborne"
- aiEnergy: number 0..1
- upperBodyFriendly: boolean (true if arms/head gesture can layer cleanly over walking legs)
- tags: 3-6 concise lowercase keywords

Return ONLY valid JSON: { "items": [ { "id": "...", ... } ] }`;

  for (let start = 0; start < baseClassified.length; start += BATCH_SIZE) {
    const batch = baseClassified.slice(start, start + BATCH_SIZE);
    const compactInput = batch.map((p) => ({
      id: p.id,
      name: p.name,
      durationSec: Number((p.duration || 1.5).toFixed(2)),
      loop: Boolean(p.loop),
      source: p.sourceType ?? 'custom',
      hintCategory: p.coreCategory,
      hintRole: p.aiActionRole,
      tags: (p.tags ?? []).slice(0, 8),
    }));

    try {
      const resp = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: prefs.provider,
          model: prefs.provider === 'gemini' ? prefs.geminiModel : prefs.openaiModel,
          apiKey,
          systemPrompt,
          userPrompt: `Classify these ${compactInput.length} motion clips:\n${JSON.stringify(compactInput)}`,
          temperature: 0.2,
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { text?: string };
        const parsed = data.text ? extractJsonObject(data.text) : null;
        const items = parsed && Array.isArray(parsed.items) ? parsed.items : null;
        if (items && items.length > 0) {
          anyAiSuccess = true;
          for (const raw of items) {
            if (!raw || typeof raw !== 'object') continue;
            const rec = raw as Record<string, unknown>;
            const id = typeof rec.id === 'string' ? rec.id : '';
            const existing = byId.get(id);
            if (!existing) continue;

            const nextCoreCategory =
              typeof rec.coreCategory === 'string' &&
              VALID_CORE_CATEGORIES.has(rec.coreCategory as CoreMotionCategoryId)
                ? (rec.coreCategory as CoreMotionCategoryId)
                : existing.coreCategory;
            const nextRole =
              typeof rec.aiActionRole === 'string' &&
              VALID_AI_ROLES.has(rec.aiActionRole as MotionAiActionRole)
                ? (rec.aiActionRole as MotionAiActionRole)
                : existing.aiActionRole;
            const nextMood =
              typeof rec.aiMood === 'string' && rec.aiMood.trim()
                ? rec.aiMood.trim().toLowerCase().slice(0, 24)
                : existing.aiMood;
            const nextSummary =
              typeof rec.aiSummary === 'string' && rec.aiSummary.trim()
                ? rec.aiSummary.trim().slice(0, 140)
                : existing.aiSummary;
            const nextStance =
              typeof rec.aiStance === 'string' &&
              VALID_STANCES.has(rec.aiStance as CoreMotionStance)
                ? (rec.aiStance as CoreMotionStance)
                : existing.aiStance;
            const nextEnergy =
              typeof rec.aiEnergy === 'number' && Number.isFinite(rec.aiEnergy)
                ? Number(Math.max(0.05, Math.min(1, rec.aiEnergy)).toFixed(2))
                : existing.aiEnergy;
            const nextUpper =
              typeof rec.upperBodyFriendly === 'boolean'
                ? rec.upperBodyFriendly
                : existing.upperBodyFriendly;
            const extraTags = Array.isArray(rec.tags)
              ? rec.tags
                  .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
                  .map((t) => t.trim().toLowerCase())
              : [];

            // Keep runtime slot in sync with AI role when clip wasn't pinned to an incompatible slot
            let nextSlot = existing.slot;
            if (nextRole === 'walk') nextSlot = 'walk';
            else if (nextRole === 'run') nextSlot = 'run';
            else if (nextRole === 'sit') nextSlot = 'sit';
            else if (nextRole === 'jump') nextSlot = 'jump';
            else if (nextRole === 'dance') nextSlot = 'dance';
            else if (nextRole === 'combat') nextSlot = 'attack';
            else if (nextRole === 'gesture' && existing.slot === 'idle') nextSlot = 'talk';

            byId.set(id, {
              ...existing,
              slot: nextSlot,
              coreCategory: nextCoreCategory,
              aiActionRole: nextRole,
              aiMood: nextMood,
              aiSummary: nextSummary,
              aiStance: nextStance,
              aiEnergy: nextEnergy,
              upperBodyFriendly: nextUpper,
              defaultBodyMask:
                nextUpper && nextRole === 'gesture' ? 'upperBody' : existing.defaultBodyMask,
              tags: Array.from(new Set([...(existing.tags ?? []), ...extraTags])).slice(0, 14),
              aiCatalogedAt: new Date().toISOString(),
            });
            aiUpdatedCount += 1;
          }
        }
      }
    } catch {
      // Fall back to deterministic metadata already computed for this batch
    }

    onProgress?.(Math.min(baseClassified.length, start + batch.length), baseClassified.length);
  }

  return {
    presets: baseClassified.map((p) => byId.get(p.id) ?? p),
    usedAi: anyAiSuccess,
    aiUpdatedCount,
  };
}

function stemMatchWord(w: string): string {
  if (w === 'happily') return 'happy';
  if (w === 'sadly') return 'sad';
  if (w === 'angrily') return 'angry';
  if (w.length > 5 && w.endsWith('ing')) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith('ed')) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
  return w;
}

/**
 * Scores an individual CustomMotionPreset (including Extra Mixamo / ActorCore variants like
 * "Happy Walk", "Sad Walk", "Turn Left") against a story beat & emotion so the Storyboarder
 * can pick the exact expressive clip instead of collapsing everything to default Walk/Idle.
 */
export function scoreExtraPresetForBeat(
  beatText: string,
  emotion: string | undefined,
  rawPreset: CustomMotionPreset
): number {
  const preset = rawPreset.aiActionRole
    ? rawPreset
    : {
        ...classifyMotionPresetDeterministically(rawPreset),
        ...(rawPreset.aiMood ? { aiMood: rawPreset.aiMood } : {}),
        ...(rawPreset.coreCategory ? { coreCategory: rawPreset.coreCategory } : {}),
        ...(rawPreset.aiSummary ? { aiSummary: rawPreset.aiSummary } : {}),
      };
  const hay = `${beatText} ${emotion ?? ''}`.toLowerCase();
  const rawTokens = hay.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  const beatTokens = new Set<string>();
  for (const t of rawTokens) {
    beatTokens.add(t);
    beatTokens.add(stemMatchWord(t));
  }

  let score = 0;

  // Direct clip name or multi-word phrase overlap
  const nameClean = preset.name.toLowerCase().trim();
  if (nameClean.length >= 3 && hay.includes(nameClean)) {
    score += 18;
  }
  const nameWords = nameClean.split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  let wordHits = 0;
  for (const w of nameWords) {
    if (beatTokens.has(w) || beatTokens.has(stemMatchWord(w))) {
      wordHits += 1;
      score += 5;
    }
  }

  // Intent vs clip role alignment
  const wantsRun = /\b(run|runs|running|sprint|jog|jogging|dash)\b/i.test(hay);
  const wantsWalk = !wantsRun && /\b(walk|walks|walking|stroll|strolls|march|strut|stumble|limp|shuffle|tiptoe|approach|approaches|cross|crosses|enter|enters|steps?\b)\b/i.test(hay);
  const wantsTurn = /\b(turn|turns|turning|pivot|pivots|spin|look\s*back|turns\s*around)\b/i.test(hay);
  const wantsSit = /\b(sit|sits|sitting|seated|chair|bench|log|couch)\b/i.test(hay);
  const wantsJump = /\b(jump|jumps|leap|hop|vault|climb)\b/i.test(hay);
  const wantsDance = /\b(dance|dances|dancing|groove)\b/i.test(hay);
  const wantsFight = /\b(punch|kick|fight|attack|strike|slash|shoot)\b/i.test(hay);
  const wantsWave = /\b(wave|waves|waving|greet)\b/i.test(hay);
  const wantsTalk = /\b(talk|talks|talking|speak|says|asks|explains|chat|discuss)\b/i.test(hay);

  const role = preset.aiActionRole ?? 'other';
  if (wantsWalk) {
    if (role === 'walk') score += 9;
    else if (role === 'turn') score += 1;
    else if (role === 'sit' || role === 'sleep' || role === 'dance') score -= 10;
  } else if (wantsRun) {
    if (role === 'run') score += 10;
    else if (role === 'walk') score += 2;
    else score -= 8;
  } else if (wantsTurn) {
    if (role === 'turn') score += 10;
    else if (role === 'walk' && /\bturn\b/i.test(nameClean)) score += 6;
  } else if (wantsSit) {
    if (role === 'sit') score += 10;
    else if (role === 'walk' || role === 'run') score -= 8;
  } else if (wantsJump) {
    if (role === 'jump') score += 10;
  } else if (wantsDance) {
    if (role === 'dance') score += 11;
  } else if (wantsFight) {
    if (role === 'combat') score += 11;
  } else if (wantsWave || wantsTalk) {
    if (role === 'gesture' || role === 'reaction') score += 7;
  }

  // Mood alignment (e.g., "happy" beat -> "Happy Walk", "sad" beat -> "Sad Walk")
  const beatMood = extractMood(hay).mood;
  const presetMood = (preset.aiMood ?? 'neutral').toLowerCase();
  if (beatMood !== 'neutral') {
    if (presetMood === beatMood) {
      score += 12;
    } else if (presetMood !== 'neutral' && presetMood !== beatMood) {
      score -= 6;
    }
  }
  if (emotion && emotion !== 'neutral') {
    const emoLower = emotion.toLowerCase();
    if (presetMood === emoLower || nameClean.includes(emoLower)) {
      score += 8;
    }
  }

  // Bonus for semantic summary/tag hits
  const summaryHay = `${preset.aiSummary ?? ''} ${(preset.tags ?? []).join(' ')}`.toLowerCase();
  for (const tok of beatTokens) {
    if (tok.length >= 4 && summaryHay.includes(tok)) {
      score += 2;
    }
  }

  // Require at least some specific word or mood match above generic baseline
  if (wordHits === 0 && (beatMood === 'neutral' || presetMood !== beatMood)) {
    score -= 4;
  }

  return score;
}
