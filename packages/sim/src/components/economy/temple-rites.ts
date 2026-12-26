import { insertSortedById } from '../../core/sorted-id.js';
import { defineComponent, type World } from '../../ecs/world.js';
import { defineWorldSingleton } from '../../ecs/world-singleton.js';

/** The rites a seat may call down for its grace (`TribeType.templeRites`): one saves each soldier from one
 *  deadly blow, the other makes every workshop yield more. Our rule. */
export const RITES = ['divineCare', 'goldenAge'] as const;
export type Rite = (typeof RITES)[number];

/** A finished temple of a seat whose nation holds rites. */
export const TempleRites = defineComponent<Record<string, never>>('TempleRites', 'economy');

/** What a priest of a temple with rites can do, in the order he takes it up: bless soldiers, and burn the
 *  rites' good for grace while none wants a blessing. */
export const PRIEST_TASKS = ['bless', 'grace'] as const;
export type PriestTask = (typeof PRIEST_TASKS)[number];
export type PriestTaskSet = Record<PriestTask, boolean>;

/** An order on one task: do it, leave it, or do it and leave every other. */
export const PRIEST_TASK_ORDERS = ['on', 'off', 'only'] as const;
export type PriestTaskOrder = (typeof PRIEST_TASK_ORDERS)[number];

/** The tasks a priest's owner set him to at his post; one without the component does them all, as a newly
 *  posted one. A temple without rites ignores it. */
export const PriestTasks = defineComponent<PriestTaskSet>('PriestTasks', 'economy');

/** The grace a player's temples have gathered, one pool for them all. */
export interface SeatGrace {
  readonly player: number;
  amount: number;
  /** What each rite takes out of it for the player's people as they are now. */
  costs: Record<Rite, number>;
}

const seatGrace = defineWorldSingleton<{ seats: SeatGrace[] }>('SeatGrace', 'players', () => ({ seats: [] }));
export const SeatGraces = seatGrace.component;

/** `player`'s grace, or undefined for one who never had a temple with rites. */
export function seatGraceOf(world: World, player: number): Readonly<SeatGrace> | undefined {
  const { seats } = seatGrace.read(world);
  for (let i = 0; i < seats.length; i++) if (seats[i]?.player === player) return seats[i];
  return undefined;
}

/** Write `player`'s grace, from nothing for one who had none. */
export function setSeatGrace(world: World, next: SeatGrace): void {
  seatGrace.write(world, ({ seats }) => {
    const at = seats.findIndex((seat) => seat.player === next.player);
    if (at < 0) insertSortedById(seats, next, (seat) => seat.player);
    else seats[at] = next;
  });
}

/** A rite at work for a player's people, wherever they are. */
export interface RunningRite {
  readonly player: number;
  readonly rite: Rite;
  /** The nation whose temple called it, whose record holds what it gives. */
  readonly nation: number;
  /** The tick it ends at. */
  readonly until: number;
}

const runningRites = defineWorldSingleton<{ runs: RunningRite[] }>('RunningRites', 'players', () => ({
  runs: [],
}));
export const RunningRites = runningRites.component;

/** `player`'s `rite` at work at `tick`, or undefined. */
export function runningRite(world: World, player: number, rite: Rite, tick: number): RunningRite | undefined {
  // Indexed: every finished craft cycle asks.
  const { runs } = runningRites.read(world);
  for (let i = 0; i < runs.length; i++) {
    const run = runs[i] as RunningRite;
    if (run.player === player && run.rite === rite && run.until > tick) return run;
  }
  return undefined;
}

export function startRite(world: World, run: RunningRite): void {
  runningRites.write(world, (state) => {
    state.runs.push(run);
  });
}

const NO_RUNS: readonly RunningRite[] = [];

/** Drop the rites that ended by `tick` and return them; writes nothing while none did. */
export function dropEndedRites(world: World, tick: number): readonly RunningRite[] {
  const { runs } = runningRites.read(world);
  if (runs.every((run) => run.until > tick)) return NO_RUNS;
  const ended = runs.filter((run) => run.until <= tick);
  runningRites.write(world, (state) => {
    state.runs = state.runs.filter((run) => run.until > tick);
  });
  return ended;
}
