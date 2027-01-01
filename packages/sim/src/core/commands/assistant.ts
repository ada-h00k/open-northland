import type {
  AssistantArmingIntent,
  AssistantCounterKind,
  AssistantGrantGroup,
} from '../../components/assistant.js';

/** Commands that configure the per-player settlement assistant. */
export type AssistantCommand =
  | AssistantGrantCommand
  | AssistantGrantAudienceCommand
  | AssistantExperienceLimitCommand
  | AssistantWeaponVetoCommand
  | AssistantArmorOrderCommand
  | AssistantWeaponOrderCommand
  | AssistantDraughtOrderCommand
  | AssistantCounterCommand
  | AssistantPostGraduatesCommand
  | AssistantMoveFlagsCommand
  | AssistantUpgradeToolsCommand
  | AssistantFoundFamiliesCommand
  | AssistantPracticeCommand;

type AssistantGrantCommand = {
  /**
   * Grant or revoke one wearable good type in `player`'s assistant hand-out list, held on the
   * per-player `AssistantGrants` carrier. While granted, the auto-equip pass sends settlers with a
   * matching free slot to fetch the good from a reachable store or pile.
   */
  readonly kind: 'setAssistantGrant';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  /** The content good type id; a good with no `equip` class is skipped (only wearables are grantable). */
  readonly goodType: number;
  readonly enabled: boolean;
  /** The units one man is handed: `PAIR_GRANT_UNITS` of a good a bundle has room for two of (a soldier's
   *  food), held on the per-player `AssistantPairGrants` carrier, else one. Left out, what was chosen before
   *  stands, one at first. */
  readonly units?: number;
};

type AssistantGrantAudienceCommand = {
  /**
   * Choose which groups of men receive one carried good (a drink or an amulet) of `player`'s assistant
   * hand-out; every other group is withheld from it on the per-player `AssistantWithheldFrom*` carriers.
   * Independent of the grant itself: the limit waits for the good to be granted and survives its
   * revocation.
   */
  readonly kind: 'setAssistantGrantAudience';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  /** The content good type id; a good outside the `misc` equip class is skipped, since boots and tools
   *  have no audience. */
  readonly goodType: number;
  /** The receiving groups, in any order; an empty list withholds the good from everyone. */
  readonly groups: readonly AssistantGrantGroup[];
};

type AssistantExperienceLimitCommand = {
  /**
   * Set the experience percent from which `player`'s assistant hands a man no more goods that raise
   * experience, held on the per-player `AssistantExperienceLimit` carrier. Clamped into
   * `[ASSISTANT_EXPERIENCE_LIMIT_MIN, ASSISTANT_EXPERIENCE_LIMIT_MAX]`.
   */
  readonly kind: 'setAssistantExperienceLimit';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly percent: number;
};

type AssistantWeaponVetoCommand = {
  /**
   * Veto or allow one weapon good in `player`'s recruit arming, held on the per-player
   * `AssistantWeaponVetoes` carrier. A vetoed good is never handed to a recruit; his class takes the next
   * allowed weapon or waits for one.
   */
  readonly kind: 'setAssistantWeaponVeto';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  /** The content good type id; a good that arms no class is skipped. */
  readonly goodType: number;
  readonly vetoed: boolean;
};

type AssistantArmorOrderCommand = {
  /**
   * Set the armor choice of one weapon class in `player`'s recruit arming, held on the per-player
   * `AssistantArmorOrders` carrier: the order its recruits shop the armor goods in, and the goods they are
   * never handed. A recruit takes the first `order` good a reachable store holds that is not `off`, and
   * goes without armor when none is.
   */
  readonly kind: 'setAssistantArmorOrder';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly intent: AssistantArmingIntent;
  /** Every armor good of the content, once each; any other list skips the command. */
  readonly order: readonly number[];
  /** Goods of `order`; any other good skips the command. */
  readonly off: readonly number[];
};

type AssistantWeaponOrderCommand = {
  /**
   * Set the order one weapon class's recruits shop its weapon goods in, held on the per-player
   * `AssistantWeaponOrders` carrier. Which of them a recruit never takes stays `setAssistantWeaponVeto`'s.
   */
  readonly kind: 'setAssistantWeaponOrder';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly intent: AssistantArmingIntent;
  /** Every weapon good of the class, once each; any other list skips the command. */
  readonly order: readonly number[];
};

type AssistantDraughtOrderCommand = {
  /**
   * Set the weapon line of one battle draught or thrown good in `player`'s assistant hand-out, held on the
   * per-player `AssistantDraughtOrders` carrier: a fighter holding an earlier weapon of `order` is served
   * before one holding a later, and one holding an `off` weapon never takes the good.
   */
  readonly kind: 'setAssistantDraughtOrder';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  /** The content good type id; a good of neither kind is skipped. */
  readonly goodType: number;
  /** Every weapon good of the good's default line, once each; any other list skips the command. */
  readonly order: readonly number[];
  /** Goods of `order`; any other good skips the command. */
  readonly off: readonly number[];
};

/**
 * Set one assistant production counter to an absolute state, absolute rather than a delta so a replayed
 * or re-sent command cannot drift the value. The handler clamps `value` into
 * `[ASSISTANT_COUNTER_MIN, ASSISTANT_COUNTER_MAX]` and drops `infinite` on a kind outside
 * `INFINITE_COUNTER_KINDS`.
 */
type AssistantCounterCommand = {
  readonly kind: 'setAssistantCounter';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly counter: AssistantCounterKind;
  readonly value: number;
  readonly infinite: boolean;
};

type AssistantPostGraduatesCommand = {
  /**
   * Switch `player`'s "send graduates to work" on or off, held on the per-player `AssistantPostsGraduates`
   * carrier. While on, a settler finishing a school course is bound to a free workplace slot in its trade.
   */
  readonly kind: 'setAssistantPostGraduates';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly enabled: boolean;
};

type AssistantMoveFlagsCommand = {
  /**
   * Switch `player`'s "gatherers move their flags" on or off, held on the per-player `AssistantMovesFlags`
   * carrier. While on, a flag gatherer's flag is kept within 3-5 tiles of a resource he can work.
   */
  readonly kind: 'setAssistantMoveFlags';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly enabled: boolean;
};

type AssistantUpgradeToolsCommand = {
  /**
   * Switch `player`'s "upgrade to better tools" on or off, held on the per-player `AssistantUpgradesTools`
   * carrier. While on, a worker holding a tool swaps it for a granted tool with a higher production bonus.
   */
  readonly kind: 'setAssistantUpgradeTools';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly enabled: boolean;
};

type AssistantPracticeCommand = {
  /**
   * Switch `player`'s "send workers to practise" on or off, held on the per-player
   * `AssistantPractisesTrades` carrier. While on, workers who know little of their trade yet are sent to its
   * practice course at an own practice house with a seat to spare, idle ones first, and a graduate stays for
   * it after his own course.
   */
  readonly kind: 'setAssistantPractice';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly enabled: boolean;
};

type AssistantFoundFamiliesCommand = {
  /**
   * Switch `player`'s "found families" on or off, held on the per-player `AssistantFoundsFamilies`
   * carrier. While on, a homeless grown woman takes a home with a free family slot and a housed single
   * woman is wed while a man is free to marry.
   */
  readonly kind: 'setAssistantFoundFamilies';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  readonly enabled: boolean;
};
