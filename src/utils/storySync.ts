import type {
  CustomAssetMeta,
  GameLevel,
  GameProject,
  MotionActorTarget,
  StageTab,
  StorySceneItem,
  StorySceneState,
  StorySpringBoneChain,
} from '../types/maker';
import {
  sampleStoryWorldGroundY,
  type StoryWorldBridgeState,
} from '../components/story/storyTerrainGround';

export interface StorySyncAvailability {
  isActiveInStory: boolean;
  kind: 'story' | 'world' | 'character' | 'asset' | 'project';
  targetLabel: string;
  buttonTitle: string;
}

export interface StorySceneSyncResult {
  nextScene: StorySceneState;
  changed: boolean;
  updatedCharacterCount: number;
  updatedPropCount: number;
  syncedWorldTerrain: boolean;
  syncedItemNames: string[];
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function cloneSpringChainWithVisiblePreserved(
  chain: StorySpringBoneChain,
  existingVisibleById: Map<string, boolean>
): StorySpringBoneChain {
  const cloned = JSON.parse(JSON.stringify(chain)) as StorySpringBoneChain;
  const prevVis = existingVisibleById.get(cloned.id);
  if (typeof prevVis === 'boolean') {
    cloned.visible = prevVis;
  }
  return cloned;
}

function springChainsEqual(
  a: StorySpringBoneChain[] | undefined,
  b: StorySpringBoneChain[] | undefined
): boolean {
  const listA = a ?? [];
  const listB = b ?? [];
  if (listA.length !== listB.length) return false;
  if (listA.length === 0) return true;
  return JSON.stringify(listA) === JSON.stringify(listB);
}

/**
 * Resolves the backing CustomAssetMeta ID (if any) for a StorySceneItem,
 * covering direct custom assets, built-in Hero overrides, and level entity links.
 */
export function resolveStoryItemLinkedAssetId(
  item: Pick<StorySceneItem, 'kind' | 'actorTarget' | 'customAssetId'>,
  project: Pick<GameProject, 'heroCustomAssetId'> | null | undefined,
  level: Pick<GameLevel, 'entities'> | null | undefined
): string | null {
  if (item.kind === 'character' && item.actorTarget) {
    if (item.actorTarget.kind === 'customAsset') {
      return item.actorTarget.assetId;
    }
    if (item.actorTarget.kind === 'builtInHero') {
      return project?.heroCustomAssetId ?? null;
    }
    if ('entityId' in item.actorTarget && item.actorTarget.entityId) {
      const ent = level?.entities.find((e) => e.id === (item.actorTarget as { entityId: string }).entityId);
      return ent?.customAssetId ?? null;
    }
    return null;
  }
  if (item.kind === 'object') {
    return item.customAssetId ?? null;
  }
  return null;
}

/**
 * Checks if a MotionActorTarget is currently present in the Story scene cast.
 */
export function doesStorySceneContainActorTarget(
  scene: Pick<StorySceneState, 'items'> | null | undefined,
  target: MotionActorTarget | null | undefined,
  project: Pick<GameProject, 'heroCustomAssetId'> | null | undefined,
  level: Pick<GameLevel, 'entities'> | null | undefined
): boolean {
  if (!scene || !target) return false;
  for (const item of scene.items) {
    if (item.kind !== 'character' || !item.actorTarget) continue;
    const itemTarget = item.actorTarget;
    if (itemTarget.kind === target.kind) {
      if (target.kind === 'builtInHero' || target.kind === 'standardHumanoid') return true;
      if (target.kind === 'customAsset' && itemTarget.kind === 'customAsset') {
        if (itemTarget.assetId === target.assetId) return true;
      } else if (target.kind === 'monsterBlueprint' && itemTarget.kind === 'monsterBlueprint') {
        if (itemTarget.monsterId === target.monsterId) return true;
      } else if (target.kind === 'proceduralBaddie' && itemTarget.kind === 'proceduralBaddie') {
        if (
          (target.entityId && itemTarget.entityId === target.entityId) ||
          target.variant === itemTarget.variant
        ) {
          return true;
        }
      } else if (target.kind === 'buddyCritter' && itemTarget.kind === 'buddyCritter') {
        if (
          (target.entityId && itemTarget.entityId === target.entityId) ||
          target.creatureType === itemTarget.creatureType
        ) {
          return true;
        }
      } else if (
        'entityId' in target &&
        'entityId' in itemTarget &&
        target.entityId === itemTarget.entityId
      ) {
        return true;
      }
    }
    const targetAssetId =
      target.kind === 'customAsset'
        ? target.assetId
        : target.kind === 'builtInHero'
        ? project?.heroCustomAssetId ?? null
        : 'entityId' in target
        ? level?.entities.find((e) => e.id === target.entityId)?.customAssetId ?? null
        : null;
    if (targetAssetId) {
      const linkedId = resolveStoryItemLinkedAssetId(item, project, level);
      if (linkedId === targetAssetId) return true;
    }
  }
  return false;
}

/**
 * Checks whether a CustomAssetMeta (character, prop, tree, plant, building) is currently active
 * in the Story scene — either directly in Story scene items or inside the imported World level.
 */
export function doesStorySceneContainCustomAsset(
  scene: Pick<StorySceneState, 'items' | 'worldImported'> | null | undefined,
  assetId: string | null | undefined,
  project: Pick<GameProject, 'heroCustomAssetId'> | null | undefined,
  level: Pick<GameLevel, 'entities' | 'terrain'> | null | undefined
): boolean {
  if (!scene || !assetId) return false;
  for (const item of scene.items) {
    if (resolveStoryItemLinkedAssetId(item, project, level) === assetId) {
      return true;
    }
  }
  if (scene.worldImported && level) {
    if (level.entities.some((e) => e.customAssetId === assetId)) {
      return true;
    }
    if (level.terrain?.scatter?.some((s) => s.customAssetId === assetId)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a World Maker level is currently active inside Story Mode.
 */
export function isWorldLevelActiveInStory(
  scene: Pick<StorySceneState, 'worldImported'> | null | undefined,
  level: Pick<GameLevel, 'id'> | null | undefined,
  bridge?: Pick<StoryWorldBridgeState, 'active' | 'levelId'> | null
): boolean {
  if (!level) return false;
  if (bridge?.active) {
    return bridge.levelId === level.id;
  }
  return Boolean(scene?.worldImported);
}

/**
 * Describes what the top-bar Sync button will sync from the active workspace page.
 */
export function describeStorySyncAvailability(opts: {
  selectedTab: StageTab;
  project: GameProject | null | undefined;
  level: GameLevel | null | undefined;
  scene: StorySceneState | null | undefined;
  customAssets: CustomAssetMeta[];
  motionActorTarget: MotionActorTarget | null;
  motionAssetId: string | null;
  selectedEntityID: string | null;
  storyWorldBridge: StoryWorldBridgeState | null;
  activeMaker?: {
    kind: 'character' | 'object' | 'plant' | 'tree' | 'monster';
    assetId: string | null;
    entityId: string | null;
  } | null;
}): StorySyncAvailability {
  const {
    selectedTab,
    project,
    level,
    scene,
    customAssets,
    motionActorTarget,
    motionAssetId,
    selectedEntityID,
    storyWorldBridge,
    activeMaker,
  } = opts;

  if (activeMaker) {
    const asset = activeMaker.assetId
      ? customAssets.find((a) => a.id === activeMaker.assetId) ?? null
      : null;
    const ent = activeMaker.entityId
      ? level?.entities.find((e) => e.id === activeMaker.entityId) ?? null
      : null;
    const label = asset?.name ?? ent?.name ?? (activeMaker.kind === 'character' ? 'Character' : 'Asset');
    const inStory = activeMaker.assetId
      ? doesStorySceneContainCustomAsset(scene, activeMaker.assetId, project, level)
      : Boolean(
          ent &&
            scene?.items.some(
              (it) =>
                (it.actorTarget &&
                  'entityId' in it.actorTarget &&
                  it.actorTarget.entityId === ent.id) ||
                (ent.monsterConfig?.id &&
                  it.actorTarget?.kind === 'monsterBlueprint' &&
                  it.actorTarget.monsterId === ent.monsterConfig.id)
            )
        );
    return {
      isActiveInStory: inStory,
      kind: activeMaker.kind === 'character' || activeMaker.kind === 'monster' ? 'character' : 'asset',
      targetLabel: label,
      buttonTitle: inStory
        ? `Sync "${label}" edits back to Story Mode`
        : `"${label}" is not active in Story Mode yet`,
    };
  }

  if (selectedTab === 'world') {
    const worldActive = isWorldLevelActiveInStory(scene, level, storyWorldBridge);
    const landName = level?.name || 'Landscape';
    return {
      isActiveInStory: worldActive,
      kind: 'world',
      targetLabel: landName,
      buttonTitle: worldActive
        ? `Sync "${landName}" landscape & trees back to Story Mode`
        : `"${landName}" isn't active in Story Mode yet — click to check or import`,
    };
  }

  if (selectedTab === 'character') {
    const heroAssetId = project?.heroCustomAssetId ?? null;
    const label = project?.heroName ?? 'Character';
    const inStory = heroAssetId
      ? doesStorySceneContainCustomAsset(scene, heroAssetId, project, level)
      : doesStorySceneContainActorTarget(
          scene,
          project ? { kind: 'builtInHero', category: 'hero', label } : null,
          project,
          level
        );
    return {
      isActiveInStory: inStory,
      kind: 'character',
      targetLabel: label,
      buttonTitle: inStory
        ? `Sync "${label}" updates to Story Mode`
        : `"${label}" is not active in Story Mode`,
    };
  }

  if (selectedTab === 'story') {
    return {
      isActiveInStory: true,
      kind: 'story',
      targetLabel: 'Story Scene',
      buttonTitle: 'Refresh Story Mode from latest Rigging, Cast & World changes',
    };
  }

  return {
    isActiveInStory: Boolean(scene && (scene.items.length > 0 || scene.worldImported)),
    kind: 'project',
    targetLabel: 'Story Mode',
    buttonTitle: 'Sync project updates with Story Mode',
  };
}

/**
 * Reconciles StorySceneState items against updated CustomAssetMeta records (e.g. spring bone chains)
 * and re-grounds items onto modified World Maker terrain when `syncWorldTerrain` is enabled.
 */
export function syncStorySceneWithProjectAndWorld(opts: {
  scene: StorySceneState;
  project: GameProject | null | undefined;
  level: GameLevel | null | undefined;
  customAssets: CustomAssetMeta[];
  filterAssetIds?: Set<string> | null;
  syncWorldTerrain?: boolean;
  bridge?: StoryWorldBridgeState | null;
}): StorySceneSyncResult {
  const { scene, project, level, customAssets, filterAssetIds, syncWorldTerrain, bridge } = opts;

  let changed = false;
  let updatedCharacterCount = 0;
  let updatedPropCount = 0;
  let syncedWorldTerrain = false;
  const syncedItemNames: string[] = [];

  const bridgeItemById = new Map<string, { elevationAboveTerrain: number }>();
  if (bridge?.active && level && bridge.levelId === level.id) {
    for (const bi of bridge.items) {
      bridgeItemById.set(bi.id, { elevationAboveTerrain: bi.elevationAboveTerrain });
    }
  }

  const nextItems = scene.items.map((item) => {
    if (item.kind === 'audio') return item;
    let nextItem = item;
    let itemModified = false;

    const linkedAssetId = resolveStoryItemLinkedAssetId(item, project, level);
    const shouldSyncAsset =
      Boolean(linkedAssetId) && (!filterAssetIds || filterAssetIds.has(linkedAssetId!));

    if (shouldSyncAsset && linkedAssetId) {
      const meta = customAssets.find((a) => a.id === linkedAssetId);
      if (meta) {
        const existingVis = new Map<string, boolean>();
        for (const ch of item.springBoneChains ?? []) {
          existingVis.set(ch.id, ch.visible);
        }
        const nextChains =
          meta.springBoneChains && meta.springBoneChains.length > 0
            ? meta.springBoneChains.map((ch) => cloneSpringChainWithVisiblePreserved(ch, existingVis))
            : undefined;
        if (!springChainsEqual(item.springBoneChains, nextChains)) {
          nextItem = {
            ...nextItem,
            springBoneChains: nextChains,
          };
          itemModified = true;
        }
      }
    }

    if (syncWorldTerrain && scene.worldImported && level && !item.parentItemId) {
      const newTerrainY = round3(
        sampleStoryWorldGroundY(level, nextItem.position[0], nextItem.position[2], nextItem.position[1])
      );
      const keepPlanted = nextItem.kind === 'character' ? nextItem.keepFeetPlanted !== false : true;
      const bridgeEntry = bridgeItemById.get(nextItem.id);
      let deltaY = 0;

      if (bridgeEntry && keepPlanted) {
        const targetY = round3(newTerrainY + Math.max(0, bridgeEntry.elevationAboveTerrain));
        deltaY = round3(targetY - nextItem.position[1]);
      } else if (typeof nextItem.lastWorldTerrainY === 'number' && keepPlanted) {
        deltaY = round3(newTerrainY - nextItem.lastWorldTerrainY);
      } else if (keepPlanted && nextItem.position[1] < newTerrainY) {
        deltaY = round3(newTerrainY - nextItem.position[1]);
      }

      if (Math.abs(deltaY) >= 0.005) {
        const shiftPos = (pos: [number, number, number]): [number, number, number] => [
          pos[0],
          round3(pos[1] + deltaY),
          pos[2],
        ];
        const nextKeyframes = (nextItem.keyframes ?? []).map((kf) =>
          kf.position ? { ...kf, position: shiftPos(kf.position) } : kf
        );
        const nextLayers = nextItem.animationLayers
          ? nextItem.animationLayers.map((layer) =>
              layer.isBase
                ? {
                    ...layer,
                    keyframes: (layer.keyframes ?? []).map((kf) =>
                      kf.position ? { ...kf, position: shiftPos(kf.position) } : kf
                    ),
                  }
                : layer
            )
          : nextItem.animationLayers;

        nextItem = {
          ...nextItem,
          position: shiftPos(nextItem.position),
          keyframes: nextKeyframes,
          ...(nextLayers ? { animationLayers: nextLayers } : {}),
          lastWorldTerrainY: newTerrainY,
        };
        itemModified = true;
        syncedWorldTerrain = true;
      } else if (nextItem.lastWorldTerrainY !== newTerrainY) {
        nextItem = {
          ...nextItem,
          lastWorldTerrainY: newTerrainY,
        };
        itemModified = true;
      }
    }

    if (itemModified) {
      changed = true;
      syncedItemNames.push(nextItem.name);
      if (nextItem.kind === 'character') updatedCharacterCount++;
      else updatedPropCount++;
    }

    return nextItem;
  });

  if (!changed) {
    return {
      nextScene: scene,
      changed: false,
      updatedCharacterCount: 0,
      updatedPropCount: 0,
      syncedWorldTerrain: false,
      syncedItemNames: [],
    };
  }

  return {
    nextScene: {
      ...scene,
      items: nextItems,
    },
    changed: true,
    updatedCharacterCount,
    updatedPropCount,
    syncedWorldTerrain,
    syncedItemNames,
  };
}
