export type {
  AssistantArmingIntent,
  AssistantArmorOrder,
  AssistantCounterValues,
  AssistantDraughtOrder,
  AssistantGrantGroup,
} from './components/assistant.js';
export {
  PRODUCTION_COUNT_MAX,
  PRODUCTION_UNLIMITED,
  productionCountOf,
} from './components/economy/production.js';
export * as components from './components/index.js';
export type {
  DuelCause,
  MatchGoal,
  MatchOutcome,
  MatchRank,
  MatchRulesView,
  MatchVictory,
} from './components/match.js';
export type { ContestStanding } from './components/missions/contest.js';
export { BRIEFING_HISTORY_LIMIT } from './components/missions/mission.js';
export {
  cameraFixAt,
  type HighlightTarget,
  type MissionPresentationView,
  type ScriptHighlight,
  type ScriptMusicChoice,
} from './components/missions/presentation.js';
// Fog mode ids, their two settings and the diplomacy stance union, flattened to the package root for
// render and app consumers.
/** The four need bars, the vocabulary the `orderNeed` command addresses one by. */
export type { NeedKind } from './components/needs.js';
export {
  FORBIDDEN_ZONE_SHAPES,
  FORBIDDEN_ZONE_STROKE_MAX,
  type ForbiddenZoneShape,
} from './components/players/forbidden-zone.js';
export {
  PAPER_KINDS,
  PAPER_SLOTS,
  type Paper,
  type PaperKind,
  PLACING_PAPER_KINDS,
} from './components/players/papers.js';
export { buildTribes } from './components/players/placement.js';
export { FOOD_USES, type FoodUse } from './components/players/statistics/food.js';
export { HUNGER_CAUSES, type HungerCause } from './components/players/statistics/hunger.js';
export type { PlayerLedger } from './components/players/statistics/ledger.js';
export type { UnlockKind } from './components/players/unlocks.js';
export { roadShardKey } from './components/roads.js';
export {
  type DiplomacyState,
  FOG_MODE,
  type FogMode,
  type FogSettings,
  fogModeOf,
  fogSettings,
} from './components/rules.js';
export {
  NEED_DRAINS,
  type NeedLevels,
  type SettlerIdentity,
  type SettlerNeedsView,
} from './components/settler.js';
export {
  CARRIER_WALK_RANGE_NODES,
  SIGNPOST_LINK_RANGE_NODES,
  WALK_RANGE_NODES,
} from './components/signpost.js';
export {
  type PlayerTradeOffer,
  TRADE_LIMIT_NONE,
  TRADE_ROUTE_HOUSES,
  type TradeImportMark,
  type TradeOfferChoice,
} from './components/trade.js';
export type { AtomicEffect } from './core/atomic-effect.js';
export type { LoggedCommand } from './core/command-queue.js';
export {
  adminCommand,
  aiCommand,
  COMMAND_ENVELOPE_VERSION,
  type Command,
  type CommandEnvelope,
  type GroupActions,
  type GroupDestination,
  type GroupMember,
  type GroupWorker,
  MAX_UNIT_MEMBER_ACTIONS,
  MAX_UNIT_ORDER_MEMBERS,
  orderedSettlers,
  ownedEnvelope,
  type PlayerCommand,
  playerCommand,
  type SettlerEquipment,
  setupCommand,
  type UnitSelectionAction,
  type UnitSelectionCommand,
  type UnitSelfAction,
} from './core/commands/index.js';
export { parseCommandEnvelope, parseCommandLog } from './core/commands/parse.js';
export { cadaverGoodCycle } from './core/content-index/cadaver.js';
export {
  buildingLevelForType,
  jobAllowsAtomic,
  stockSlotsForType,
} from './core/content-index.js';
export {
  EventBuffer,
  eventNode,
  type MapNotice,
  type ScriptCameraHold,
  type SimEvent,
  type SimEventKind,
  type StuckArrow,
  type SubMissionTransition,
  type WorkerRefusalReason,
} from './core/events.js';
export { type Fixed, fx, ONE } from './core/fixed.js';
export { FixedTimestep, MS_PER_TICK, TICKS_PER_MINUTE, TICKS_PER_SECOND } from './core/loop.js';
export { Rng } from './core/rng.js';
export { codePointLength, hasControlCharacter } from './core/untrusted.js';
export { releaseStepCaches } from './ecs/step-caches.js';
export type { Component, Entity, SyncDomain } from './ecs/world.js';
export { SYNC_DOMAINS, World } from './ecs/world.js';
export { CORE_INVARIANTS, checkInvariants, type Invariant } from './harness/invariants.js';
export { scenario } from './harness/scenario.js';
export { diffDigestInputs } from './inspect/digest-inputs-diff.js';
export {
  digestInputsFromJson,
  digestInputsToJson,
  type SyncDigestInputsJson,
} from './inspect/digest-inputs-json.js';
export { MirrorTruth } from './inspect/entity-digest.js';
export { forbiddenZoneView } from './inspect/forbidden-zone.js';
export { HashTrace } from './inspect/hashtrace.js';
export { homeFamilyCapacityView, homeWareStock, lodgingPiecesView } from './inspect/home-capacity.js';
export { householdGoodPolicyView } from './inspect/household-policy.js';
export {
  type MarketGlutsView,
  type MarketTradeView,
  type MarketTurnoverView,
  marketGlutsView,
  marketTradeView,
  marketTurnoverView,
  type WarSpoilsView,
  warSpoilsView,
} from './inspect/market.js';
export { cloneReadView } from './inspect/plain-clone.js';
export {
  type DeathLogEntry,
  type PlayerCombatSummary,
  playerCombat,
  playerDeathLog,
} from './inspect/player-casualties.js';
export {
  type GoodRates,
  goodRates,
  type PlayerHistoryView,
  playerHistory,
} from './inspect/player-history.js';
export {
  ECONOMY_WINDOW_TICKS,
  playerScore,
  type ScoreSample,
  scoreSeries,
} from './inspect/score/series.js';
export { scoreWeights } from './inspect/score/weights.js';
export {
  type EntitySnapshot,
  entityById,
  homeQualityView,
  indexOfEntity,
  indexOfEntityFrom,
  takeSnapshot,
  type WorldSnapshot,
} from './inspect/snapshot.js';
export {
  cloneEvents,
  SnapshotDeltaStream,
} from './inspect/snapshot-clones.js';
export {
  deltaChanges,
  type EntityDelta,
  type EntitySnapshotDelta,
  entityDeltas,
  packSnapshotDelta,
  type SnapshotDelta,
} from './inspect/snapshot-delta.js';
export { diffSnapshots } from './inspect/snapshot-diff.js';
export {
  bucketedWhere,
  collectPositioned,
  countedBy,
  type EntityGroups,
  entitiesWith,
  firstDifference,
  groupedBy,
  indexesOf,
  isPositioned,
  listedWhere,
  positionedWithin,
  type SnapshotIndexReads,
  type SnapshotIndexSpec,
  withComponent,
} from './inspect/snapshot-indexes.js';
export { SnapshotMirror } from './inspect/snapshot-mirror.js';
export { storageMinimumsView } from './inspect/storage-minimums.js';
export { bucketsReach, TILE_BUCKET_SIZE, type TileBox, TileBuckets } from './inspect/tile-buckets.js';
export {
  componentsAtTick,
  positionAt,
  walkLegReach,
} from './inspect/walk-legs.js';
export { ClearanceField, MAX_CLEARANCE_CLASS } from './nav/clearance.js';
export { COMPASS_POINTS } from './nav/compass.js';
export { formationNodes, pairBySpace } from './nav/formation.js';
export {
  cellAnchorNode,
  cellOfNode,
  type HalfCellNode,
  HEX_HEADING_COUNT,
  hexNeighboursOf,
  type NodeArea,
  nodeHxOfPosition,
  nodeHyOfPosition,
  nodeOfPosition,
  positionOfNode,
  positionXOfNode,
  positionYOfNode,
  rowReachLeft,
  rowReachRight,
} from './nav/halfcell.js';
export { findPath } from './nav/pathfinding/index.js';
export { type ReachArea, reachContains, unionReachAreas } from './nav/range-search.js';
export {
  buildTerrainGraph,
  type CellTerrainMap,
  DEFAULT_NODE_ROUGHNESS,
  DEFAULT_WATER_ROUGHNESS,
  halfCellMapFromCells,
  NO_COMPONENT,
  type NodeId,
  nodeLatticeDistance,
  TerrainGraph,
  type TerrainMap,
} from './nav/terrain/index.js';
export {
  LandscapePlacements,
  type LandscapeRemovalGroup,
  type ScriptLandscapePlacement,
  type ScriptLandscapeType,
} from './nav/terrain/landscapes.js';
export { HALF_COLUMN, worldDistance } from './nav/world-metric.js';
export { localizeDivergence } from './replay/localize-divergence.js';
export { type RunReplay, replay, stepReplaying } from './replay/replay.js';
export { scrubWindow } from './replay/scrub-window.js';
export {
  type CommandsSection,
  type ComponentSection,
  type ExportSaveOptions,
  exportSaveGame,
  parseSaveGame,
  restoreSimulation,
  SAVE_FORMAT_VERSION,
  SAVE_KIND,
  SAVE_MAP_KEY,
  type SavedCommand,
  type SaveGame,
  type SaveGameHeader,
  type SaveGameSection,
  savedMissionCounters,
  savedOnOtherMapRules,
  saveFingerprint,
  serializeSaveGame,
  serializeSaveGameParts,
  warmWorldIndexes,
  withMissionCounters,
  withSaveContinuation,
} from './save/index.js';
export { scanChangedBytes } from './simulation/changed-bytes.js';
// The idle-adult job key of the HUD population tally: a façade read view, not a system.
export { IDLE_JOB } from './simulation/hud.js';
export {
  GROUND_FACT,
  NO_TAKER,
  NODE_FACT,
  type NodeFactsAnswer,
  releaseNodeFactsScratch,
} from './simulation/node-facts.js';
export {
  type MooringAnswer,
  NODE_SET_STRIDE,
  type NodeGridAnswer,
  type NodeSetAnswer,
  nodeGridAccepts,
  nodeGridUpgradeReserve,
  nodeSetHas,
  nodeSetIndexOf,
  shipWaterWorkshopsOf,
} from './simulation/probe-answers.js';
export { fogViewOfMask, SHARED_SIGHT_VIEWER } from './simulation/read-seams.js';
export {
  type FogMaskAnswer,
  type FogView,
  type PlacementAsk,
  type SimOptions,
  Simulation,
  type SyncDigest,
  type SyncDigestInputs,
  type SystemInstrument,
} from './simulation.js';
export type { GatheringTrade } from './systems/economy/gather-goods.js';
export {
  buildingWalkBodyOf,
  type ConstructionPlot,
  dynamicBlockOverlay,
  type ResourceNodeSpec,
} from './systems/footprint/index.js';
export { stampBrush, type ZoneBrush } from './systems/forbidden-zone/brush.js';
export { nodesOfRuns } from './systems/forbidden-zone/view.js';
export {
  createLandscapeCountsCache,
  type LandscapeCountsCache,
  type LandscapeEditView,
} from './systems/landscape/view.js';
export { RUIN_COLLAPSE_TICKS } from './systems/lifecycle/ruins.js';
export type { MatchGoalProgress } from './systems/match/index.js';
export type {
  InfoLineView,
  MissionDefinition,
  MissionGoalOp,
  MissionGroupKind,
  MissionHouseRef,
  MissionResultOp,
  MissionScript,
  MissionSeatTribe,
  MissionStatus,
  OpenQuestion,
  OpenTribute,
  ResolvedOp,
  ShownButton,
} from './systems/missions/index.js';
export {
  MISSION_HOUSE_NAME_FIELD,
  MISSION_LANDSCAPE_NAME_FIELD,
  missionResultsRun,
  SUCCESSFUL_IF,
} from './systems/missions/index.js';
export type { FormationOrder, FormationSlotGroup } from './systems/orders/formation-slots.js';
// The walk cadence (ticks per visual cell at cruise), exposed so render can tune animation cadence
// independently without restating the sim's travel time.
export type { PalisadeGateProbeResult } from './systems/palisades/index.js';
export type { UnlockStatus } from './systems/progression/index.js';
export * as systems from './systems/public.js';
export type { ConstructionSupply } from './systems/readviews/construction-supply.js';
export type { HerdWait } from './systems/readviews/herd-hold.js';
export type { EquipPickEntry, EquipSelectionPick, MilitaryMode } from './systems/readviews/index.js';
export type { WorkStatus } from './systems/readviews/work-status.js';
export type { SignpostReachPost, SignpostReachView } from './systems/signposts/reach.js';
export type {
  BuildingIdleHint,
  BuildingReport,
  BuildingStage,
  PlayerBuildingsView,
} from './systems/statistics/buildings.js';
export { heapReach } from './systems/stores/seat-stock.js';
export type { TradeOffer, TraderShipState, TraderView, TradeStopView } from './systems/trade/index.js';
export type { MooringProbe, VehicleView } from './systems/vehicles/index.js';
export { HULL_GAP_NODES } from './systems/vehicles/resting-hulls.js';
export { FOG_STATE } from './systems/vision/index.js';
