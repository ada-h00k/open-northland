import type {
  BuildingFootprint,
  BuildingType,
  ContentSet,
  EquipClass,
  GoodFarming,
  GoodGathering,
  GoodQuantity,
  HomeQuality,
  JobEnablesKind,
  SoldierTraits,
  WeaponType,
} from '@open-northland/data';

/** The tech edges a reference entry lists; a vehicle edge opens no entry of its own. */
export type EnabledKind = Exclude<JobEnablesKind, 'vehicle'>;

export type EntryKind = 'animal' | 'building' | 'good' | 'job' | 'tribe' | 'vehicle';

/** One entry of the reference. An animal's and a tribe's `id` are the decimal tribe id. */
export interface EntryRef {
  readonly kind: EntryKind;
  readonly id: string;
}

/** What one meal is worth, in percent of a bar. */
export interface KnowledgeMeal {
  readonly hungerPct: number;
  readonly homeHungerPct: number;
  readonly leisurePct: number;
}

export interface KnowledgeGood {
  readonly typeId: number;
  readonly id: string;
  readonly name: string;
  readonly help: string | null;
  readonly producedOnMap: boolean;
  readonly gathering: GoodGathering | null;
  readonly farming: GoodFarming | null;
  readonly homeQuality: HomeQuality | null;
  readonly vehicleHouse: number | null;
  /** What the farm's slaughter takes for a good no recipe makes. */
  readonly slaughterInputs: readonly GoodQuantity[];
  /** The animal tribe a livestock good breeds and walks as. */
  readonly animalTribe: number | null;
  /** What one slaughter of this animal lands in the farm; empty for anything but livestock. */
  readonly slaughterYield: readonly GoodQuantity[];
  /** The edible's good id a dish becomes when it leaves its producer. */
  readonly edibleForm: string | null;
  readonly equip: EquipClass | null;
  readonly meal: KnowledgeMeal | null;
}

export interface KnowledgeWorkerName {
  readonly jobType: number;
  readonly name: string;
}

export interface KnowledgeWorkerSlot extends KnowledgeWorkerName {
  readonly count: number;
  /** Everyone who takes the seats: the slot's own trade, or the bowmen who share a tower's posts. */
  readonly takers: readonly KnowledgeWorkerName[];
}

export interface KnowledgeNamedId {
  readonly id: number;
  readonly name: string;
}

export interface KnowledgeTech {
  readonly jobs: readonly KnowledgeNamedId[];
  readonly goods: readonly KnowledgeNamedId[];
  /** Works one person must have done. */
  readonly works: readonly KnowledgeRequirement[];
  /** The buildings whose discovery opens this one too, whatever of the above is missing. */
  readonly houses: readonly KnowledgeHouseOpener[];
}

/** A building that opens another one, and the nations it does that for. */
export interface KnowledgeHouseOpener {
  readonly house: number;
  readonly tribes: readonly KnowledgeNamedId[];
}

export interface KnowledgeRecipe {
  /** A meal folded into its dish, so the goods graph runs through the bakery. */
  readonly inputs: readonly GoodQuantity[];
  /** The inputs as the recipe names them, a meal as itself. */
  readonly namedInputs: readonly GoodQuantity[];
  readonly outputs: readonly GoodQuantity[];
  /** The good the batch's produce clip is bound to, before a meal folds into its dish. */
  readonly madeGood: number | null;
  /** The batch's length when no produce clip times it. */
  readonly fallbackTicks: number;
}

/** A recipe some nations' houses run in place of the shared one for its product. */
export interface KnowledgeNationRecipe {
  readonly nations: readonly number[];
  readonly recipe: KnowledgeRecipe;
}

/** What a nation's look of a building type stands on, holds, costs and posts. */
export interface KnowledgeHouse {
  readonly footprint: BuildingFootprint | undefined;
  readonly hitpoints: number | null;
  /** Its own level's cost. */
  readonly cost: readonly GoodQuantity[];
  /** What it costs from the ground up, every level below it included. */
  readonly totalCost: readonly GoodQuantity[];
  /** The posts as the nation's house has them. */
  readonly workers: readonly KnowledgeWorkerSlot[];
}

export interface KnowledgeBuilding {
  readonly typeId: number;
  readonly id: string;
  readonly name: string;
  readonly kind: BuildingType['kind'];
  readonly row: BuildingType;
  readonly help: string | null;
  readonly homeSize: number;
  /** The families a home takes on top of `homeSize` while it has furniture. */
  readonly furnishedFamilies: number;
  readonly schoolSize: number;
  readonly shelterCapacity: number;
  /** Whether the type's looks carry hit points, so a blow can bring it down. */
  readonly canFall: boolean;
  /** The look each nation builds the type as, by tribe type id. */
  readonly houses: ReadonlyMap<number, KnowledgeHouse>;
  readonly upgradeTarget: number | null;
  readonly workers: readonly KnowledgeWorkerSlot[];
  readonly cost: readonly GoodQuantity[];
  readonly produces: readonly number[];
  readonly recipes: readonly KnowledgeRecipe[];
  readonly nationRecipes: readonly KnowledgeNationRecipe[];
  /** The house's shelves as decoded: a hidden good keeps its row, so `stock[0]` stays the larder. */
  readonly stock: readonly { readonly goodType: number; readonly capacity: number }[];
  /** The discoveries the house waits for, by tribe type id; a tribe without any builds it from the start. */
  readonly tech: ReadonlyMap<number, KnowledgeTech>;
}

export interface KnowledgeRequirement {
  readonly route: 'need' | 'train';
  readonly amount: number;
  readonly experience: readonly string[];
  /** The jobs whose practice counts toward this requirement. */
  readonly fromJobs: readonly number[];
}

export interface KnowledgeJob {
  readonly typeId: number;
  readonly id: string;
  readonly name: string;
  readonly baseJob: number | null;
  readonly needsReligion: boolean;
  readonly requirements: readonly KnowledgeRequirement[];
  readonly enables: Readonly<Partial<Record<EnabledKind, readonly KnowledgeNamedId[]>>>;
}

export interface KnowledgeWeapon {
  readonly typeId: number;
  readonly id: string;
  readonly jobType: number | null;
  readonly jobName: string | null;
  readonly goodType: number | null;
  readonly goodName: string | null;
  readonly mainType: number | null;
  readonly weight: number;
  readonly minRange: number;
  readonly maxRange: number;
  readonly damage: WeaponType['damage'];
  /** One attack clip's length at the row's own swing pace; null where the tribe binds no clip to the
   *  row's job. */
  readonly clipTicks: number | null;
  /** Blows one clip lands. */
  readonly blows: number;
  /** Whether the tribe's permissions admit the row's job. */
  readonly usable: boolean;
  /** Percent of arrows from the front or a side its bearer's shield stops; null without a shield. */
  readonly arrowBlockPct: number | null;
  /** Percent of a blow from the front or a side its bearer's shield lets through; null without a shield. */
  readonly damageTakenPct: number | null;
  /** Percentage points of true shots it adds to its bearer's aim; null for a weapon that adds none. */
  readonly aimBonusPct: number | null;
}

export interface KnowledgeArmor {
  readonly typeId: number;
  readonly goodType: number | null;
  readonly name: string;
  readonly material: number | null;
  readonly weight: number;
}

export type KnowledgeVehicleClass = 'cart' | 'ship' | 'siege';

/** The numbers of a vehicle as one tribe builds it. */
export interface KnowledgeVehicleNumbers {
  readonly passengerSlots: number;
  readonly hitpoints: number;
  /** Ticks to cross one map point on its usual ground, unladen. */
  readonly moveTicks: number;
}

/** A vehicle with its type's own numbers. */
export interface KnowledgeVehicle extends KnowledgeVehicleNumbers {
  readonly id: string;
  readonly name: string;
  readonly vehicleClass: KnowledgeVehicleClass;
  /** The job the tribe's weapon rows key this vehicle's own shot on. */
  readonly jobType: number;
  readonly stockSlots: number;
  readonly commander: string | null;
  readonly commanderJob: number | null;
  /** Its shot's damage in percent of its weapon row's; null strikes at full. */
  readonly shotDamagePct: number | null;
  /** The numbers of each tribe that builds it otherwise, keyed by tribe type in string form. */
  readonly tribes: Readonly<Record<string, KnowledgeVehicleNumbers>>;
}

export interface KnowledgeAnimalWeapon {
  readonly damage: WeaponType['damage'];
  readonly minRange: number;
  readonly maxRange: number;
}

export interface KnowledgeAnimal {
  readonly tribe: number;
  readonly name: string;
  readonly hitpoints: number;
  readonly hitpointsYoung: number;
  readonly aggressive: boolean;
  readonly getAngry: boolean;
  readonly angryTicks: number;
  readonly catchable: boolean;
  readonly huntable: boolean;
  readonly moveSpeed: number;
  readonly runSpeed: number;
  readonly groupSize: number;
  readonly leash: number;
  readonly weapon: KnowledgeAnimalWeapon | null;
  /** What a hunter's kill lays, in pluck order: `maximumCadaverSize` plucks across the cadaver stages. */
  readonly carcass: readonly GoodQuantity[];
}

export interface KnowledgeTribe {
  readonly typeId: number;
  readonly name: string;
  /** What its trained soldiers have by nature; null where they have nothing. */
  readonly soldier: SoldierTraits | null;
}

export interface KnowledgeBase {
  /** The content this reference reads, for an article fact no row above carries. */
  readonly content: ContentSet;
  readonly tribes: readonly KnowledgeTribe[];
  readonly goods: readonly KnowledgeGood[];
  readonly buildings: readonly KnowledgeBuilding[];
  readonly jobs: readonly KnowledgeJob[];
  readonly weapons: ReadonlyMap<number, readonly KnowledgeWeapon[]>;
  readonly armor: readonly KnowledgeArmor[];
  readonly vehicles: readonly KnowledgeVehicle[];
  readonly animals: readonly KnowledgeAnimal[];
  readonly goodRequirements: ReadonlyMap<number, readonly KnowledgeRequirement[]>;
  /** The trades the nations' rows name for a good: who makes it or gathers it. */
  readonly goodTrades: ReadonlyMap<number, readonly KnowledgeWorkerName[]>;
  /** The playable nations allowed a house-made good, for each good not all of them may make. */
  readonly goodMakers: ReadonlyMap<number, ReadonlySet<number>>;
  /** Also holds the meals `goods` leaves out. */
  readonly goodById: ReadonlyMap<string, KnowledgeGood>;
  /** Also answers a meal's type id with its dish. */
  readonly goodByType: ReadonlyMap<number, KnowledgeGood>;
  /** The meals by type: a recipe input or a bag form naming one takes any dish of its kind. */
  readonly mealByType: ReadonlyMap<number, KnowledgeGood>;
  readonly buildingById: ReadonlyMap<string, KnowledgeBuilding>;
  readonly buildingByType: ReadonlyMap<number, KnowledgeBuilding>;
  readonly jobById: ReadonlyMap<string, KnowledgeJob>;
  readonly jobByType: ReadonlyMap<number, KnowledgeJob>;
}

export type KnowledgeTab = 'goods' | 'buildings' | 'encyclopedia' | 'mechanics';
export type KnowledgeTree = Extract<KnowledgeTab, 'goods' | 'buildings'>;

/** A house, good or trade as the seat stands now; a map's ban is told apart from an unmet requirement. */
export type KnowledgeStatus =
  | { readonly kind: 'available' }
  | {
      readonly kind: 'locked';
      /** What it waits on, worded for the player. */
      readonly missing: readonly string[];
      /** The same for a building, by type id. */
      readonly jobs: readonly number[];
      readonly goods: readonly number[];
      /** The buildings this seat may have whose discovery opens it instead. */
      readonly houses: readonly KnowledgeNamedId[];
      /** Nobody has done the works a house asks for. */
      readonly lacksWorks: boolean;
    }
  | { readonly kind: 'mapForbidden' }
  /** A trade only other nations take up. */
  | { readonly kind: 'foreign' };

/** The running game, read when a tab renders, never per tick. Absent in the main menu. */
export interface KnowledgeSettlement {
  readonly tribe: number;
  status(kind: 'building' | 'good' | 'job', typeId: number): KnowledgeStatus;
}

/** One looping preview: a fighter's blow or march, a worker at his trade, an animal. */
export type KnowledgeClip =
  | {
      readonly kind: 'job';
      readonly jobType: number;
      readonly tribe: number;
      readonly action: 'attack' | 'walk' | 'work';
    }
  | { readonly kind: 'animal'; readonly animalTribe: number; readonly action: 'attack' | 'walk' };
