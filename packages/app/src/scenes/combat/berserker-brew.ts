import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, type SandboxPerson, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

const { Equipment, Health, Rage, Stance, writeEquipSlot } = components;
const BREW = 'potion_berserker';
const BREW_SLOT = 0;
const VIEW = { focus: { x: 9, y: 7 }, zoom: 1.5 };
/** Long enough for the first blows to land, so the scene opens on bodies already in a rage. */
const RUN_TICKS = 60;
/** Three pairs in a column: a drinker against a plain swordsman, two plain ones to compare, and a
 *  bowman who carries the brew under a swordsman's blows. */
const DRINKER = { x: 6, y: 4 };
const PLAIN = { x: 6, y: 7 };
const BOWMAN = { x: 6, y: 10 };
/** The far duel has the brew on both sides, so its two red bodies stand beside the plain pair. */
const BOTH = { x: 12, y: 4 };
/** Hit points that outlast every duel, so the rage and the spent spell after it can be watched. */
const ENDURANCE = 1_000_000;

interface Cast {
  readonly drinker: Entity;
  readonly bowman: Entity;
}
const casts = new WeakMap<Simulation, Cast>();

function fighter(
  sim: Simulation,
  person: SandboxPerson,
  at: { readonly x: number; readonly y: number },
  dx: number,
  player: number,
  brew: boolean,
): Entity {
  const node = cellAnchorNode(at.x, at.y);
  const e = spawnSettlerAtNode(sim, person, { hx: node.hx + dx, hy: node.hy }, player);
  sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.ATTACK;
  const health = sim.world.mut(e, Health);
  health.hitpoints = ENDURANCE;
  health.max = ENDURANCE;
  const good = sim.content.goods.find((g) => g.id === BREW);
  if (brew && good !== undefined) {
    writeEquipSlot(sim.world, e, 'misc', BREW_SLOT, { goodType: good.typeId, degreeOfUse: fx.fromInt(0) });
  }
  return e;
}

function build(sim: Simulation): void {
  const drinker = fighter(sim, ARMED.shortSword, DRINKER, 0, HUMAN_PLAYER, true);
  fighter(sim, ARMED.shortSword, DRINKER, 1, ENEMY_PLAYER, false);
  fighter(sim, ARMED.shortSword, PLAIN, 0, HUMAN_PLAYER, false);
  fighter(sim, ARMED.shortSword, PLAIN, 1, ENEMY_PLAYER, false);
  fighter(sim, ARMED.shortSword, BOTH, 0, HUMAN_PLAYER, true);
  fighter(sim, ARMED.shortSword, BOTH, 1, ENEMY_PLAYER, true);
  const bowman = fighter(sim, ARMED.longBow, BOWMAN, 0, HUMAN_PLAYER, true);
  // He stands his ground, so the blows reach him.
  sim.world.mut(bowman, Stance).mode = systems.MILITARY_MODE.IGNORE;
  components.setMissionBehaviour(sim.world, bowman, MISSION_BEHAVIOUR.PASSIVE, true);
  const striker = fighter(sim, ARMED.shortSword, BOWMAN, 1, ENEMY_PLAYER, false);
  sim.enqueueSetup({ kind: 'attackUnit', entity: striker, target: bowman });
  casts.set(sim, { drinker, bowman });
}

function brewDegree(sim: Simulation, e: Entity): number | null {
  const held = sim.world.tryGet(e, Equipment)?.misc[BREW_SLOT];
  return held == null ? null : held.degreeOfUse;
}

export const berserkerBrewScene: SceneDefinition = {
  id: 'berserker-brew',
  seed: 31,
  terrain: grassTerrain(20, 14),
  build,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [{ id: 'duels', focus: VIEW.focus, zoom: VIEW.zoom, actions: [] }],
  checks: [
    {
      label: 'a swordsman drinks the brew when the blows start and rages',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const degree = brewDegree(sim, cast.drinker);
        const drunk = degree === null || degree > fx.fromInt(0);
        return drunk && sim.world.tryGet(cast.drinker, Rage)?.phase === 'raging';
      },
    },
    {
      label: 'a bowman under blows never drinks his brew',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const struck = sim.world.get(cast.bowman, Health).hitpoints < ENDURANCE;
        return struck && brewDegree(sim, cast.bowman) === fx.fromInt(0);
      },
    },
  ],
};
