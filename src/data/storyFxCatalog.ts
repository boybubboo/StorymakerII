import type { FxEmitterConfig, FxEmitterPresetId } from '../types/maker/assets';
import type { StoryAttachJoint } from '../types/story';
import { createDefaultFxEmitterConfig } from './fxEmitterPresets';

export type StoryFxCategoryId =
  | 'wildlife'
  | 'fireCozy'
  | 'forestWater'
  | 'skyWhimsy'
  | 'emotes';

export type StoryFxControlGroup =
  | 'wildlife'
  | 'classic'
  | 'customMesh'
  | 'weather'
  | 'burst';

export interface StoryFxLayerSpec {
  id: string;
  name: string;
  enabled: boolean;
  config: FxEmitterConfig;
  offset?: [number, number, number];
}

export interface StoryFxCatalogItem {
  id: string;
  name: string;
  subtitle: string;
  category: StoryFxCategoryId;
  summary: string;
  accentHex: string;
  secondaryHex: string;
  iconKey:
    | 'firefly'
    | 'butterfly'
    | 'bird'
    | 'flock'
    | 'hawk'
    | 'dragonfly'
    | 'bee'
    | 'campfire'
    | 'hearth'
    | 'chimney'
    | 'steam'
    | 'lantern'
    | 'dandelion'
    | 'leaf'
    | 'petal'
    | 'spore'
    | 'mist'
    | 'waterfall'
    | 'splash'
    | 'dust'
    | 'rain'
    | 'snow'
    | 'stars'
    | 'shootingStar'
    | 'sparkle'
    | 'breath'
    | 'stink'
    | 'music'
    | 'zzz'
    | 'heart'
    | 'idea';
  tags: string[];
  recommendedAttachJoint?: StoryAttachJoint;
  defaultSpawnHeight?: number;
  layers: StoryFxLayerSpec[];
}

export const STORY_FX_CATEGORIES: { id: StoryFxCategoryId; label: string; accent: string }[] = [
  { id: 'wildlife', label: 'Wildlife', accent: '#A3E635' },
  { id: 'fireCozy', label: 'Fire & Cozy', accent: '#FB923C' },
  { id: 'forestWater', label: 'Forest & Water', accent: '#34D399' },
  { id: 'skyWhimsy', label: 'Sky & Whimsy', accent: '#60A5FA' },
  { id: 'emotes', label: 'Emotes', accent: '#F472B6' },
];

export function getStoryFxControlGroup(preset: FxEmitterPresetId): StoryFxControlGroup {
  if (
    preset === 'bees' ||
    preset === 'beesHive' ||
    preset === 'beesChasing' ||
    preset === 'flies' ||
    preset === 'butterflies' ||
    preset === 'dragonflies' ||
    preset === 'moths' ||
    preset === 'fireflies' ||
    preset === 'birds'
  ) {
    return 'wildlife';
  }
  if (
    preset === 'fallingLeaves' ||
    preset === 'cherryBlossoms' ||
    preset === 'dandelionFluff' ||
    preset === 'iceShards'
  ) {
    return 'customMesh';
  }
  if (
    preset === 'rain' ||
    preset === 'snow' ||
    preset === 'fog' ||
    preset === 'clouds' ||
    preset === 'starfield'
  ) {
    return 'weather';
  }
  if (preset === 'waterSplash') {
    return 'burst';
  }
  return 'classic';
}

function makeLayer(
  id: string,
  name: string,
  preset: FxEmitterPresetId,
  overrides: Partial<FxEmitterConfig> = {},
  offset?: [number, number, number]
): StoryFxLayerSpec {
  const base = createDefaultFxEmitterConfig(preset);
  return {
    id,
    name,
    enabled: true,
    config: {
      ...base,
      ...overrides,
      preset,
      enabled: true,
      targetOffset: overrides.targetOffset
        ? ([...overrides.targetOffset] as [number, number, number])
        : ([...base.targetOffset] as [number, number, number]),
    },
    ...(offset ? { offset } : {}),
  };
}

export function cloneStoryFxLayers(layers: StoryFxLayerSpec[]): StoryFxLayerSpec[] {
  return layers.map((layer) => ({
    id: layer.id,
    name: layer.name,
    enabled: layer.enabled,
    config: {
      ...layer.config,
      targetOffset: [...layer.config.targetOffset] as [number, number, number],
    },
    ...(layer.offset ? { offset: [...layer.offset] as [number, number, number] } : {}),
  }));
}

/** Curated Story-Mode Particle FX presets tailored for anthropomorphic woodland animation */
export const STORY_FX_CATALOG: StoryFxCatalogItem[] = [
  // =========================================================================
  // WILDLIFE & INSECTS
  // =========================================================================
  {
    id: 'story_fx_fireflies',
    name: 'Firefly Glade',
    subtitle: 'Glowing twilight swarm',
    category: 'wildlife',
    summary: 'Warm golden fireflies pulsing softly through dusk clearings and around lanterns.',
    accentHex: '#BEF264',
    secondaryHex: '#4ADE80',
    iconKey: 'firefly',
    tags: ['fireflies', 'glow', 'night', 'glade', 'insects', 'lantern', 'wildlife'],
    layers: [
      makeLayer('main', 'Fireflies', 'fireflies', {
        elevationY: 0.9,
        critterCount: 22,
        roamRadius: 4.5,
        moveSpeed: 0.85,
        erraticness: 0.55,
        critterSize: 0.24,
        glowEnabled: true,
        emissiveIntensity: 1.9,
        startColor: '#D9F99D',
        endColor: '#FACC15',
      }),
    ],
  },
  {
    id: 'story_fx_butterflies',
    name: 'Butterfly Meadow',
    subtitle: 'Fluttering woodland wings',
    category: 'wildlife',
    summary: 'Delicate sun-kissed butterflies drifting and bobbing above wildflowers.',
    accentHex: '#F9A8D4',
    secondaryHex: '#FDE047',
    iconKey: 'butterfly',
    tags: ['butterflies', 'meadow', 'spring', 'flowers', 'insects', 'wildlife'],
    layers: [
      makeLayer('main', 'Butterflies', 'butterflies', {
        elevationY: 1.0,
        critterCount: 12,
        roamRadius: 4.8,
        moveSpeed: 1.15,
        erraticness: 0.72,
        flutterSpeed: 7.5,
        wingFlapAmplitude: 65,
        critterSize: 0.36,
        startColor: '#FDBA74',
        endColor: '#F472B6',
      }),
    ],
  },
  {
    id: 'story_fx_songbirds',
    name: 'Perching Songbirds',
    subtitle: 'Flock that lands & rests',
    category: 'wildlife',
    summary: 'Lively woodland songbirds that flutter around the clearing and occasionally land to perch.',
    accentHex: '#38BDF8',
    secondaryHex: '#FCD34D',
    iconKey: 'bird',
    tags: ['birds', 'songbirds', 'perch', 'land', 'forest', 'wildlife', 'animals'],
    layers: [
      makeLayer('main', 'Songbirds', 'birds', {
        elevationY: 1.6,
        critterCount: 8,
        roamRadius: 6.5,
        moveSpeed: 3.1,
        erraticness: 0.42,
        flutterSpeed: 9.5,
        wingFlapAmplitude: 58,
        critterSize: 0.42,
        flightPattern: 'flock',
        flightMode: 'random',
        landingEnabled: true,
        landingFrequency: 0.48,
        startColor: '#38BDF8',
        endColor: '#FEF3C7',
      }),
    ],
  },
  {
    id: 'story_fx_v_flock',
    name: 'V-Formation Flock',
    subtitle: 'Migrating woodland birds',
    category: 'wildlife',
    summary: 'Coordinated V-formation flock gliding smoothly across the sky on a set heading.',
    accentHex: '#94A3B8',
    secondaryHex: '#F8FAFC',
    iconKey: 'flock',
    tags: ['birds', 'flock', 'v-formation', 'geese', 'sky', 'migration', 'wildlife'],
    layers: [
      makeLayer('main', 'V-Flock', 'birds', {
        elevationY: 4.2,
        critterCount: 9,
        roamRadius: 11.0,
        moveSpeed: 4.2,
        erraticness: 0.14,
        flutterSpeed: 6.5,
        wingFlapAmplitude: 50,
        critterSize: 0.55,
        flightPattern: 'vFormation',
        flightMode: 'directional',
        flightHeading: 35,
        landingEnabled: false,
        startColor: '#CBD5E1',
        endColor: '#475569',
      }),
    ],
  },
  {
    id: 'story_fx_soaring_hawk',
    name: 'Soaring Hawk',
    subtitle: 'High circling thermal glide',
    category: 'wildlife',
    summary: 'Majestic solitary woodland hawk circling overhead on wide sunlit thermals.',
    accentHex: '#D97706',
    secondaryHex: '#78350F',
    iconKey: 'hawk',
    tags: ['hawk', 'eagle', 'bird', 'soaring', 'circle', 'sky', 'wildlife'],
    layers: [
      makeLayer('main', 'Hawk', 'birds', {
        elevationY: 5.5,
        critterCount: 1,
        roamRadius: 9.0,
        moveSpeed: 3.6,
        erraticness: 0.08,
        flutterSpeed: 4.0,
        wingFlapAmplitude: 38,
        critterSize: 0.95,
        flightPattern: 'circle',
        flightMode: 'random',
        landingEnabled: false,
        startColor: '#92400E',
        endColor: '#FDE68A',
      }),
    ],
  },
  {
    id: 'story_fx_dragonflies',
    name: 'Pond Dragonflies',
    subtitle: 'Darting creek skimmers',
    category: 'wildlife',
    summary: 'Iridescent teal dragonflies hovering and darting swiftly over ponds and reeds.',
    accentHex: '#2DD4BF',
    secondaryHex: '#38BDF8',
    iconKey: 'dragonfly',
    tags: ['dragonflies', 'pond', 'creek', 'water', 'insects', 'wildlife'],
    layers: [
      makeLayer('main', 'Dragonflies', 'dragonflies', {
        elevationY: 0.75,
        critterCount: 8,
        roamRadius: 4.2,
        moveSpeed: 2.8,
        erraticness: 0.65,
        flutterSpeed: 20,
        critterSize: 0.36,
        startColor: '#2DD4BF',
        endColor: '#38BDF8',
      }),
    ],
  },
  {
    id: 'story_fx_bees_hive',
    name: 'Bees Orbiting Hive',
    subtitle: 'Busy honeybee cloud',
    category: 'wildlife',
    summary: 'Golden honeybees circling tightly around a hollow tree, beehive, or berry bush.',
    accentHex: '#FACC15',
    secondaryHex: '#78350F',
    iconKey: 'bee',
    tags: ['bees', 'hive', 'honey', 'insects', 'swarm', 'wildlife'],
    layers: [
      makeLayer('main', 'Honeybees', 'beesHive', {
        elevationY: 0.8,
        critterCount: 18,
        roamRadius: 1.6,
        moveSpeed: 2.3,
        erraticness: 0.78,
        critterSize: 0.2,
        startColor: '#FACC15',
        endColor: '#451A03',
      }),
    ],
  },
  {
    id: 'story_fx_bees_chasing',
    name: 'Chasing Bees',
    subtitle: 'Comedic cartoon swarm',
    category: 'wildlife',
    summary: 'A frantic buzzing bee swarm — attach behind a running character for classic animated comedy!',
    accentHex: '#F59E0B',
    secondaryHex: '#1C1917',
    iconKey: 'bee',
    tags: ['bees', 'chasing', 'swarm', 'comedy', 'cartoon', 'insects', 'wildlife'],
    recommendedAttachJoint: 'torso',
    layers: [
      makeLayer('main', 'Angry Bees', 'beesChasing', {
        elevationY: 0.4,
        critterCount: 22,
        roamRadius: 1.35,
        moveSpeed: 3.4,
        erraticness: 0.92,
        critterSize: 0.22,
        startColor: '#FDE047',
        endColor: '#292524',
      }),
    ],
  },

  // =========================================================================
  // COZY FIRE & KITCHEN
  // =========================================================================
  {
    id: 'story_fx_campfire',
    name: 'Campfire',
    subtitle: 'Flames + embers + soft smoke',
    category: 'fireCozy',
    summary: 'Three-layer woodland campfire with dancing flames, drifting sparks, and gentle woodsmoke.',
    accentHex: '#F97316',
    secondaryHex: '#FDE047',
    iconKey: 'campfire',
    tags: ['campfire', 'fire', 'flames', 'embers', 'smoke', 'cozy', 'camp'],
    layers: [
      makeLayer('flames', 'Flames', 'fire', {
        elevationY: 0.06,
        maxParticles: 64,
        spawnRate: 28,
        lifetime: 0.95,
        startSize: 0.42,
        endSize: 0.14,
        startColor: '#FFF3B0',
        endColor: '#EA580C',
        emissiveIntensity: 2.1,
        speed: 1.15,
        spreadAngle: 18,
        gravity: 1.25,
        turbulence: 0.75,
      }),
      makeLayer('embers', 'Rising Embers', 'sparks', {
        elevationY: 0.18,
        maxParticles: 40,
        spawnRate: 9,
        lifetime: 1.9,
        startSize: 0.08,
        endSize: 0.02,
        startColor: '#FEF08A',
        endColor: '#F97316',
        emissiveIntensity: 2.6,
        speed: 1.1,
        spreadAngle: 34,
        gravity: 0.55,
        turbulence: 1.15,
      }),
      makeLayer('smoke', 'Woodsmoke', 'smoke', {
        elevationY: 0.72,
        maxParticles: 36,
        spawnRate: 7,
        lifetime: 3.2,
        startSize: 0.34,
        endSize: 1.25,
        startColor: '#D6D3D1',
        endColor: '#78716C',
        emissiveIntensity: 0.05,
        speed: 0.65,
        spreadAngle: 20,
        gravity: 0.35,
        turbulence: 0.55,
      }),
    ],
  },
  {
    id: 'story_fx_fireplace',
    name: 'Fireplace Hearth',
    subtitle: 'Cozy cottage fire + embers',
    category: 'fireCozy',
    summary: 'Warm indoor cottage hearth with golden licking flames, soft crackling embers, and light chimney wisp.',
    accentHex: '#EA580C',
    secondaryHex: '#FBBF24',
    iconKey: 'hearth',
    tags: ['fireplace', 'hearth', 'cottage', 'fire', 'cozy', 'indoor', 'home'],
    layers: [
      makeLayer('flames', 'Hearth Flames', 'fire', {
        elevationY: 0.04,
        maxParticles: 52,
        spawnRate: 22,
        lifetime: 0.85,
        startSize: 0.34,
        endSize: 0.12,
        startColor: '#FEF3C7',
        endColor: '#D97706',
        emissiveIntensity: 1.85,
        speed: 0.9,
        spreadAngle: 22,
        gravity: 1.05,
        turbulence: 0.6,
      }),
      makeLayer('embers', 'Hearth Embers', 'sparks', {
        elevationY: 0.14,
        maxParticles: 28,
        spawnRate: 6,
        lifetime: 1.5,
        startSize: 0.06,
        endSize: 0.02,
        startColor: '#FDE68A',
        endColor: '#EA580C',
        emissiveIntensity: 2.3,
        speed: 0.85,
        spreadAngle: 28,
        gravity: 0.45,
        turbulence: 0.85,
      }),
      makeLayer('smoke', 'Faint Smoke', 'coffeeSteam', {
        elevationY: 0.55,
        maxParticles: 20,
        spawnRate: 4,
        lifetime: 2.2,
        startSize: 0.25,
        endSize: 0.72,
        startColor: '#E7E5E4',
        endColor: '#A8A29E',
        emissiveIntensity: 0.02,
        speed: 0.45,
        spreadAngle: 16,
        gravity: 0.32,
        turbulence: 0.38,
      }),
    ],
  },
  {
    id: 'story_fx_chimney_smoke',
    name: 'Chimney Smoke',
    subtitle: 'Soft cottage plume',
    category: 'fireCozy',
    summary: 'Slow, curling puffs of cozy cottage chimney smoke drifting gently on the forest breeze.',
    accentHex: '#CBD5E1',
    secondaryHex: '#94A3B8',
    iconKey: 'chimney',
    tags: ['chimney', 'smoke', 'cottage', 'roof', 'plume', 'cozy'],
    layers: [
      makeLayer('main', 'Chimney Plume', 'smoke', {
        elevationY: 0.1,
        maxParticles: 54,
        spawnRate: 9,
        lifetime: 4.4,
        startSize: 0.38,
        endSize: 1.85,
        startColor: '#F1F5F9',
        endColor: '#94A3B8',
        emissiveIntensity: 0.05,
        speed: 0.75,
        spreadAngle: 16,
        gravity: 0.38,
        turbulence: 0.52,
        windDrift: 0.45,
        windAngle: 35,
      }),
    ],
  },
  {
    id: 'story_fx_cup_steam',
    name: 'Tea & Coffee Steam',
    subtitle: 'Delicate curling vapor',
    category: 'fireCozy',
    summary: 'Fine aromatic wisps rising from a mug, soup bowl, or kettle — attach directly to a prop or character hand!',
    accentHex: '#F8FAFC',
    secondaryHex: '#E2E8F0',
    iconKey: 'steam',
    tags: ['tea', 'coffee', 'cup', 'mug', 'soup', 'steam', 'kitchen', 'cozy'],
    recommendedAttachJoint: 'rightHand',
    layers: [
      makeLayer('main', 'Steam Wisps', 'coffeeSteam', {
        elevationY: 0.06,
        maxParticles: 34,
        spawnRate: 9,
        lifetime: 1.9,
        startSize: 0.09,
        endSize: 0.34,
        startColor: '#FFFFFF',
        endColor: '#E2E8F0',
        emissiveIntensity: 0.15,
        speed: 0.36,
        spreadAngle: 12,
        gravity: 0.24,
        turbulence: 0.46,
      }),
    ],
  },
  {
    id: 'story_fx_lantern_embers',
    name: 'Warm Lantern Embers',
    subtitle: 'Golden glowing motes',
    category: 'fireCozy',
    summary: 'Tiny warm embers and soft golden motes drifting delicately around a handheld or porch lantern.',
    accentHex: '#FBBF24',
    secondaryHex: '#F97316',
    iconKey: 'lantern',
    tags: ['lantern', 'candle', 'embers', 'warm', 'glow', 'cozy'],
    recommendedAttachJoint: 'rightHand',
    layers: [
      makeLayer('main', 'Lantern Glow Motes', 'sparks', {
        elevationY: 0.08,
        maxParticles: 36,
        spawnRate: 10,
        lifetime: 1.6,
        startSize: 0.07,
        endSize: 0.02,
        startColor: '#FEF08A',
        endColor: '#FB923C',
        emissiveIntensity: 2.2,
        speed: 0.32,
        spreadAngle: 55,
        gravity: 0.16,
        turbulence: 0.65,
      }),
    ],
  },

  // =========================================================================
  // FOREST GLADE & WATER
  // =========================================================================
  {
    id: 'story_fx_dandelion',
    name: 'Flying Dandelion Fluff',
    subtitle: 'Floating meadow seeds',
    category: 'forestWater',
    summary: 'Delicate 3D dandelion parachute seeds drifting weightlessly across a sunlit glade.',
    accentHex: '#FEF9C3',
    secondaryHex: '#E5E7EB',
    iconKey: 'dandelion',
    tags: ['dandelion', 'seeds', 'fluff', 'meadow', 'wind', 'spring', 'forest'],
    layers: [
      makeLayer('main', 'Dandelion Seeds', 'dandelionFluff', {
        elevationY: 1.1,
        maxParticles: 48,
        spawnRate: 7,
        lifetime: 6.5,
        startSize: 0.34,
        areaRadius: 4.5,
        fallSpeed: 0.08,
        windDrift: 0.55,
        windAngle: 25,
        swayAmplitude: 0.9,
        swayFrequency: 1.1,
        tumbleSpeed: 0.7,
        startColor: '#FFFFFF',
        endColor: '#FEF9C3',
      }),
    ],
  },
  {
    id: 'story_fx_autumn_leaves',
    name: 'Falling Autumn Leaves',
    subtitle: 'Tumbling 3D forest foliage',
    category: 'forestWater',
    summary: 'Sculpted golden and amber woodland leaves fluttering and spiraling gently to the forest floor.',
    accentHex: '#EA580C',
    secondaryHex: '#FACC15',
    iconKey: 'leaf',
    tags: ['leaves', 'autumn', 'fall', 'trees', 'wind', 'forest'],
    layers: [
      makeLayer('main', 'Autumn Leaves', 'fallingLeaves', {
        elevationY: 4.2,
        maxParticles: 56,
        spawnRate: 8,
        lifetime: 6.8,
        startSize: 0.32,
        areaRadius: 5.0,
        fallSpeed: 0.72,
        windDrift: 0.65,
        windAngle: 40,
        swayAmplitude: 0.85,
        swayFrequency: 1.35,
        tumbleSpeed: 1.6,
        startColor: '#F59E0B',
        endColor: '#C2410C',
      }),
    ],
  },
  {
    id: 'story_fx_blossom_petals',
    name: 'Blossom Petals',
    subtitle: 'Drifting spring sakura',
    category: 'forestWater',
    summary: 'Soft blush-pink 3D flower petals dancing through the air on a gentle spring breeze.',
    accentHex: '#F9A8D4',
    secondaryHex: '#FCE7F3',
    iconKey: 'petal',
    tags: ['blossom', 'petals', 'cherry', 'spring', 'pink', 'flowers', 'forest'],
    layers: [
      makeLayer('main', 'Blossom Petals', 'cherryBlossoms', {
        elevationY: 3.8,
        maxParticles: 60,
        spawnRate: 10,
        lifetime: 6.2,
        startSize: 0.28,
        areaRadius: 4.8,
        fallSpeed: 0.58,
        windDrift: 0.7,
        windAngle: 30,
        swayAmplitude: 0.95,
        swayFrequency: 1.4,
        tumbleSpeed: 1.5,
        startColor: '#FBCFE8',
        endColor: '#F472B6',
      }),
    ],
  },
  {
    id: 'story_fx_forest_spores',
    name: 'Glowing Forest Spores',
    subtitle: 'Sunbeam & moss motes',
    category: 'forestWater',
    summary: 'Luminous woodland spores and sunlit dust motes floating dreamily among mossy trunks.',
    accentHex: '#6EE7B7',
    secondaryHex: '#FDE68A',
    iconKey: 'spore',
    tags: ['spores', 'pollen', 'sunbeam', 'dust', 'motes', 'forest', 'magical'],
    layers: [
      makeLayer('main', 'Forest Spores', 'forestSpores', {
        elevationY: 1.1,
        maxParticles: 65,
        spawnRate: 14,
        lifetime: 4.6,
        startSize: 0.11,
        endSize: 0.05,
        startColor: '#A7F3D0',
        endColor: '#FDE68A',
        emissiveIntensity: 1.75,
        speed: 0.22,
        spreadAngle: 120,
        gravity: 0.05,
        turbulence: 0.65,
      }),
    ],
  },
  {
    id: 'story_fx_meadow_mist',
    name: 'Morning Meadow Mist',
    subtitle: 'Low drifting valley fog',
    category: 'forestWater',
    summary: 'Soft translucent ground mist hugging the creek bank and rolling lazily across morning grass.',
    accentHex: '#E0F2FE',
    secondaryHex: '#CBD5E1',
    iconKey: 'mist',
    tags: ['mist', 'fog', 'morning', 'meadow', 'valley', 'atmosphere'],
    layers: [
      makeLayer('main', 'Ground Mist', 'fog', {
        elevationY: 0.2,
        maxParticles: 34,
        density: 24,
        areaRadius: 6.5,
        areaHeight: 1.1,
        startSize: 2.2,
        endSize: 2.9,
        startColor: '#F0F9FF',
        endColor: '#CBD5E1',
        emissiveIntensity: 0.08,
        windDrift: 0.42,
        windAngle: 20,
      }),
    ],
  },
  {
    id: 'story_fx_waterfall',
    name: 'Waterfall Cascade',
    subtitle: 'Falling water + splash mist',
    category: 'forestWater',
    summary: 'Two-layer woodland waterfall combining tumbling silver-blue water curtains with rising base mist.',
    accentHex: '#38BDF8',
    secondaryHex: '#E0F2FE',
    iconKey: 'waterfall',
    tags: ['waterfall', 'water', 'cascade', 'creek', 'stream', 'mist', 'river'],
    layers: [
      makeLayer('cascade', 'Water Curtain', 'waterfall', {
        elevationY: 2.8,
        maxParticles: 90,
        spawnRate: 44,
        lifetime: 1.25,
        startSize: 0.34,
        endSize: 0.54,
        startColor: '#E0F2FE',
        endColor: '#38BDF8',
        emissiveIntensity: 0.28,
        speed: 0.85,
        spreadAngle: 16,
        gravity: -5.2,
        turbulence: 0.32,
        areaRadius: 0.9,
      }),
      makeLayer('mist', 'Splash Mist', 'fog', {
        elevationY: 0.15,
        maxParticles: 24,
        density: 16,
        areaRadius: 1.5,
        areaHeight: 0.8,
        startSize: 0.85,
        endSize: 1.35,
        startColor: '#F0F9FF',
        endColor: '#BAE6FD',
        emissiveIntensity: 0.12,
        windDrift: 0.25,
      }),
    ],
  },
  {
    id: 'story_fx_creek_splash',
    name: 'Creek Splashes',
    subtitle: 'Playful water droplets',
    category: 'forestWater',
    summary: 'Sparkling arcs of water droplets splashing upward — great for pond hops, fishing, or babbling brooks.',
    accentHex: '#67E8F9',
    secondaryHex: '#0EA5E9',
    iconKey: 'splash',
    tags: ['splash', 'water', 'creek', 'pond', 'droplets', 'ripples'],
    layers: [
      makeLayer('main', 'Water Droplets', 'waterSplash', {
        elevationY: 0.08,
        maxParticles: 56,
        burstCount: 22,
        burstInterval: 1.4,
        lifetime: 0.95,
        startSize: 0.16,
        endSize: 0.06,
        startColor: '#E0F2FE',
        endColor: '#38BDF8',
        emissiveIntensity: 0.25,
        speed: 2.6,
        spreadAngle: 48,
        gravity: -6.5,
      }),
    ],
  },
  {
    id: 'story_fx_footstep_dust',
    name: 'Footstep & Gallop Dust',
    subtitle: 'Trail puffs behind paws',
    category: 'forestWater',
    summary: 'Warm earthy puffs kicked up on woodland trails — attach to a character’s foot or root when walking or running!',
    accentHex: '#D6B892',
    secondaryHex: '#A88B68',
    iconKey: 'dust',
    tags: ['dust', 'footsteps', 'running', 'walking', 'gallop', 'dirt', 'paws'],
    recommendedAttachJoint: 'leftFoot',
    layers: [
      makeLayer('main', 'Trail Dust', 'walkingDust', {
        elevationY: 0.04,
        maxParticles: 36,
        spawnRate: 12,
        lifetime: 1.25,
        startSize: 0.18,
        endSize: 0.56,
        startColor: '#E7D4B5',
        endColor: '#A68A64',
        emissiveIntensity: 0.02,
        speed: 0.55,
        spreadAngle: 62,
        gravity: 0.15,
        turbulence: 0.45,
      }),
    ],
  },

  // =========================================================================
  // SKY & WHIMSY
  // =========================================================================
  {
    id: 'story_fx_gentle_rain',
    name: 'Gentle Rain',
    subtitle: 'Soft woodland shower',
    category: 'skyWhimsy',
    summary: 'Fine silver raindrops falling steadily across the clearing with delicate ground splashes.',
    accentHex: '#60A5FA',
    secondaryHex: '#BFDBFE',
    iconKey: 'rain',
    tags: ['rain', 'weather', 'shower', 'storm', 'sky', 'water'],
    layers: [
      makeLayer('main', 'Raindrops', 'rain', {
        elevationY: 0.1,
        maxParticles: 160,
        density: 115,
        areaRadius: 6.5,
        areaHeight: 7.0,
        fallSpeed: 8.5,
        windDrift: 0.6,
        windAngle: 25,
        startSize: 0.24,
        startColor: '#DBEAFE',
        endColor: '#60A5FA',
      }),
    ],
  },
  {
    id: 'story_fx_quiet_snow',
    name: 'Quiet Snowfall',
    subtitle: 'Soft swirling snowflakes',
    category: 'skyWhimsy',
    summary: 'Hushed winter snowflakes drifting lazily down through evergreen boughs.',
    accentHex: '#E0F2FE',
    secondaryHex: '#FFFFFF',
    iconKey: 'snow',
    tags: ['snow', 'snowflakes', 'winter', 'weather', 'sky'],
    layers: [
      makeLayer('main', 'Snowflakes', 'snow', {
        elevationY: 0.1,
        maxParticles: 140,
        density: 95,
        areaRadius: 6.5,
        areaHeight: 6.5,
        fallSpeed: 1.15,
        windDrift: 0.35,
        windAngle: 35,
        turbulence: 0.65,
        startSize: 0.2,
        startColor: '#FFFFFF',
        endColor: '#DBEAFE',
      }),
    ],
  },
  {
    id: 'story_fx_twinkling_stars',
    name: 'Twinkling Stars',
    subtitle: 'Storybook night sky shimmer',
    category: 'skyWhimsy',
    summary: 'Gently twinkling constellations and golden starlight glints hovering above a night glade.',
    accentHex: '#FEF08A',
    secondaryHex: '#93C5FD',
    iconKey: 'stars',
    tags: ['stars', 'night', 'twinkle', 'sky', 'storybook'],
    layers: [
      makeLayer('main', 'Starlight', 'starfield', {
        elevationY: 3.5,
        maxParticles: 80,
        density: 55,
        areaRadius: 9.0,
        areaHeight: 4.5,
        startSize: 0.22,
        startColor: '#FEF9C3',
        endColor: '#BAE6FD',
        emissiveIntensity: 1.9,
      }),
    ],
  },
  {
    id: 'story_fx_shooting_stars',
    name: 'Shooting Stars',
    subtitle: 'Wishing-star streaks',
    category: 'skyWhimsy',
    summary: 'Luminous golden-silver shooting stars gliding smoothly across the evening sky.',
    accentHex: '#FDE047',
    secondaryHex: '#E0E7FF',
    iconKey: 'shootingStar',
    tags: ['shooting stars', 'meteor', 'wish', 'night', 'sky'],
    layers: [
      makeLayer('main', 'Shooting Stars', 'shootingStars', {
        elevationY: 5.0,
        maxParticles: 24,
        spawnRate: 1.4,
        lifetime: 1.4,
        startSize: 0.26,
        endSize: 0.08,
        startColor: '#FEF08A',
        endColor: '#93C5FD',
        emissiveIntensity: 2.5,
        speed: 4.8,
        spreadAngle: 14,
        emitPitch: 112,
        emitYaw: 25,
        gravity: -0.6,
      }),
    ],
  },
  {
    id: 'story_fx_fairy_glitter',
    name: 'Fairy Sparkles & Glitter',
    subtitle: 'Enchanted storybook shimmer',
    category: 'skyWhimsy',
    summary: 'Soft shimmering stardust and delicate fairy glitter for magical storybook discoveries.',
    accentHex: '#F5D0FE',
    secondaryHex: '#FDE68A',
    iconKey: 'sparkle',
    tags: ['glitter', 'sparkles', 'fairy', 'magic', 'shimmer', 'whimsy'],
    layers: [
      makeLayer('main', 'Fairy Glitter', 'magicSparkleDust', {
        elevationY: 0.85,
        maxParticles: 72,
        spawnRate: 22,
        lifetime: 2.1,
        startSize: 0.22,
        endSize: 0.04,
        startColor: '#FEF08A',
        endColor: '#F0ABFC',
        emissiveIntensity: 2.1,
        speed: 0.52,
        spreadAngle: 95,
        gravity: 0.06,
        turbulence: 0.85,
      }),
    ],
  },
  {
    id: 'story_fx_morning_breath',
    name: 'Chilly Morning Breath',
    subtitle: 'Visible breath vapor',
    category: 'skyWhimsy',
    summary: 'Puffs of crisp frosty breath vapor — attach to a character’s head when talking on cold mornings!',
    accentHex: '#E0F2FE',
    secondaryHex: '#94A3B8',
    iconKey: 'breath',
    tags: ['breath', 'cold', 'winter', 'morning', 'vapor', 'talking', 'head'],
    recommendedAttachJoint: 'head',
    layers: [
      makeLayer('main', 'Breath Vapor', 'breathVapor', {
        elevationY: 0.0,
        maxParticles: 34,
        spawnRate: 7.5,
        lifetime: 1.45,
        startSize: 0.09,
        endSize: 0.36,
        startColor: '#F0F9FF',
        endColor: '#CBD5E1',
        emissiveIntensity: 0.18,
        speed: 0.65,
        spreadAngle: 18,
        emitPitch: 74,
        gravity: 0.22,
        turbulence: 0.42,
      }),
    ],
  },
  {
    id: 'story_fx_stink_cloud',
    name: 'Cartoon Stink Cloud',
    subtitle: 'Wavy green whiff',
    category: 'skyWhimsy',
    summary: 'Playful billowing green stink fumes for skunks, burnt pies, or muddy socks.',
    accentHex: '#84CC16',
    secondaryHex: '#4D7C0F',
    iconKey: 'stink',
    tags: ['stink', 'smell', 'skunk', 'comedy', 'cartoon', 'green', 'cloud'],
    recommendedAttachJoint: 'root',
    layers: [
      makeLayer('main', 'Stink Fumes', 'poisonBadSmellCloud', {
        elevationY: 0.35,
        maxParticles: 36,
        spawnRate: 9,
        lifetime: 2.4,
        startSize: 0.28,
        endSize: 0.88,
        startColor: '#BEF264',
        endColor: '#4D7C0F',
        emissiveIntensity: 0.35,
        speed: 0.48,
        spreadAngle: 36,
        gravity: 0.22,
        turbulence: 0.85,
      }),
    ],
  },

  // =========================================================================
  // STORYBOOK EMOTES (Attach right above a character's head!)
  // =========================================================================
  {
    id: 'story_fx_emote_music',
    name: 'Floating Music Notes',
    subtitle: 'Humming & whistling',
    category: 'emotes',
    summary: 'Charming beamed eighth-notes drifting gracefully upward as a character hums or whistles.',
    accentHex: '#FBBF24',
    secondaryHex: '#F59E0B',
    iconKey: 'music',
    tags: ['music', 'notes', 'singing', 'humming', 'whistling', 'emote', 'head'],
    recommendedAttachJoint: 'head',
    defaultSpawnHeight: 1.55,
    layers: [
      makeLayer('main', 'Music Notes', 'emoteMusicNotes', {
        elevationY: 0.22,
        maxParticles: 20,
        spawnRate: 2.1,
        lifetime: 2.4,
        startSize: 0.22,
        endSize: 0.34,
        startColor: '#FEF08A',
        endColor: '#F59E0B',
        emissiveIntensity: 0.9,
        speed: 0.45,
        spreadAngle: 24,
        gravity: 0.14,
        turbulence: 0.55,
      }),
    ],
  },
  {
    id: 'story_fx_emote_zzz',
    name: 'Sleepy Zzzs',
    subtitle: 'Cozy naptime drift',
    category: 'emotes',
    summary: 'Soft pastel Zzz letters floating lazily upward above a snoozing woodland friend.',
    accentHex: '#93C5FD',
    secondaryHex: '#E0F2FE',
    iconKey: 'zzz',
    tags: ['sleep', 'zzz', 'nap', 'snore', 'tired', 'emote', 'head'],
    recommendedAttachJoint: 'head',
    defaultSpawnHeight: 1.45,
    layers: [
      makeLayer('main', 'Sleepy Zzzs', 'emoteSleepZzz', {
        elevationY: 0.2,
        maxParticles: 16,
        spawnRate: 1.15,
        lifetime: 2.9,
        startSize: 0.16,
        endSize: 0.36,
        startColor: '#E0F2FE',
        endColor: '#93C5FD',
        emissiveIntensity: 0.7,
        speed: 0.34,
        spreadAngle: 16,
        gravity: 0.1,
        turbulence: 0.38,
      }),
    ],
  },
  {
    id: 'story_fx_emote_hearts',
    name: 'Soft Hearts',
    subtitle: 'Warm affectionate glow',
    category: 'emotes',
    summary: 'Plump storybook hearts drifting gently skyward for friendship, hugs, and sweet moments.',
    accentHex: '#FB7185',
    secondaryHex: '#FDA4AF',
    iconKey: 'heart',
    tags: ['heart', 'love', 'cute', 'happy', 'friendship', 'emote', 'head'],
    recommendedAttachJoint: 'head',
    defaultSpawnHeight: 1.55,
    layers: [
      makeLayer('main', 'Hearts', 'emoteHearts', {
        elevationY: 0.22,
        maxParticles: 20,
        spawnRate: 2.0,
        lifetime: 2.3,
        startSize: 0.18,
        endSize: 0.32,
        startColor: '#FDA4AF',
        endColor: '#FB7185',
        emissiveIntensity: 0.75,
        speed: 0.45,
        spreadAngle: 26,
        gravity: 0.16,
        turbulence: 0.5,
      }),
    ],
  },
  {
    id: 'story_fx_emote_idea',
    name: 'Idea Sparkles',
    subtitle: 'Aha! bright burst',
    category: 'emotes',
    summary: 'Radiant golden star-bursts popping above a character’s head when inspiration strikes!',
    accentHex: '#FACC15',
    secondaryHex: '#FEF08A',
    iconKey: 'idea',
    tags: ['idea', 'aha', 'eureka', 'sparkle', 'lightbulb', 'emote', 'head'],
    recommendedAttachJoint: 'head',
    defaultSpawnHeight: 1.6,
    layers: [
      makeLayer('main', 'Idea Burst', 'emoteIdeaSparkles', {
        elevationY: 0.22,
        maxParticles: 34,
        spawnRate: 5.5,
        lifetime: 1.5,
        startSize: 0.26,
        endSize: 0.08,
        startColor: '#FEF08A',
        endColor: '#F59E0B',
        emissiveIntensity: 1.85,
        speed: 0.58,
        spreadAngle: 68,
        gravity: 0.08,
        turbulence: 0.65,
      }),
    ],
  },
];

export function getStoryFxCatalogItem(id: string): StoryFxCatalogItem | undefined {
  return STORY_FX_CATALOG.find((item) => item.id === id);
}

/** Curated presets allowed when a user clicks "+ Add Layer" inside a Story FX item */
export const STORY_FX_ADDABLE_LAYER_PRESETS: {
  presetId: FxEmitterPresetId;
  label: string;
  group: string;
}[] = [
  { presetId: 'fire', label: 'Dancing Flames', group: 'Fire & Cozy' },
  { presetId: 'sparks', label: 'Rising Embers', group: 'Fire & Cozy' },
  { presetId: 'smoke', label: 'Soft Woodsmoke', group: 'Fire & Cozy' },
  { presetId: 'coffeeSteam', label: 'Delicate Steam', group: 'Fire & Cozy' },
  { presetId: 'magicSparkleDust', label: 'Fairy Glitter', group: 'Whimsy' },
  { presetId: 'forestSpores', label: 'Glowing Spores', group: 'Forest & Water' },
  { presetId: 'fog', label: 'Soft Mist', group: 'Forest & Water' },
  { presetId: 'waterSplash', label: 'Water Droplets', group: 'Forest & Water' },
  { presetId: 'fallingLeaves', label: 'Autumn Leaves', group: 'Forest & Water' },
  { presetId: 'cherryBlossoms', label: 'Blossom Petals', group: 'Forest & Water' },
  { presetId: 'dandelionFluff', label: 'Dandelion Fluff', group: 'Forest & Water' },
  { presetId: 'fireflies', label: 'Fireflies', group: 'Wildlife' },
  { presetId: 'butterflies', label: 'Butterflies', group: 'Wildlife' },
  { presetId: 'birds', label: 'Songbirds', group: 'Wildlife' },
  { presetId: 'emoteMusicNotes', label: 'Music Notes', group: 'Emotes' },
  { presetId: 'emoteHearts', label: 'Soft Hearts', group: 'Emotes' },
  { presetId: 'emoteIdeaSparkles', label: 'Idea Sparkles', group: 'Emotes' },
];
