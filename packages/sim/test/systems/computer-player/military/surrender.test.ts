import { describe, expect, it } from 'vitest';
import {
  AiControl,
  aiControlEntity,
  Building,
  ComputerIntel,
  ComputerStrategy,
  computerModuleEnables,
  Owner,
  Position,
  recordBuildingRazed,
  setDiplomacyStance,
  setMatchParticipants,
} from '../../../../src/components/index.js';
import { ONE } from '../../../../src/core/fixed.js';
import type { Simulation } from '../../../../src/index.js';
import { positionOfNode } from '../../../../src/nav/halfcell.js';
import {
  COMPUTER_DECISION_INTERVAL_TICKS,
  militaryModule,
} from '../../../../src/systems/computer-player/index.js';
import {
  givesUp,
  LOST_CAUSE_ENEMIES,
  LOST_CAUSE_RAZED,
  LOST_CAUSE_SOLDIERS,
  SURRENDER_LOOK_EVERY_DECISIONS,
} from '../../../../src/systems/computer-player/military/surrender.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { aiSim, ctxOf, HOME_TYPE, makeAiSeat, SEAT, SPEARMAN, VIKING } from '../support.js';

const ENEMY = 3;
const ALLY = 4;
/** The houses a beaten town has standing, as many as were razed. */
const STANDING = LOST_CAUSE_RAZED;

interface Town {
  readonly soldiers: number;
  readonly razed: number;
  /** The enemy fighters the seat remembers. */
  readonly enemies: number;
}

const BEATEN: Town = {
  soldiers: LOST_CAUSE_SOLDIERS,
  razed: LOST_CAUSE_RAZED,
  enemies: 3 * LOST_CAUSE_ENEMIES,
};

function addTown(sim: Simulation, player: number, { soldiers, razed, enemies }: Town): void {
  makeAiSeat(sim, player);
  for (let i = 0; i < STANDING; i++) {
    const house = sim.world.create();
    sim.world.add(house, Position, positionOfNode(10 + 6 * i, 4 * player + 20));
    sim.world.add(house, Building, {
      ...standingHouse(sim.content, HOME_TYPE, VIKING),
      built: ONE,
      level: 0,
    });
    sim.world.add(house, Owner, { player });
  }
  for (let i = 0; i < soldiers; i++) {
    const e = settlerAt(sim, { jobType: SPEARMAN, position: positionOfNode(10 + 2 * i, 4 * player) });
    sim.world.add(e, Owner, { player });
  }
  for (let i = 0; i < razed; i++) recordBuildingRazed(sim.world, player, HOME_TYPE, ENEMY);
  const carrier = aiControlEntity(sim.world, player);
  if (carrier === null) throw new Error('setup: no computer carrier');
  sim.world.add(carrier, ComputerStrategy, {
    economy: { archetype: 'standard', sides: [], evidence: [], decidedAt: 0 },
    military: {
      posture: 'defend',
      evidence: ['underAttack'],
      ownPoints: 0,
      targetOwner: null,
      targetPoints: null,
      strongestPoints: null,
      threatInTicks: null,
      plan: 'balanced',
      decidedAt: 0,
      challenger: null,
    },
  });
  sim.world.add(carrier, ComputerIntel, {
    buildings: [],
    forces: [
      {
        player: ENEMY,
        peak: enemies,
        peakAt: sim.tick,
        peakArchers: 0,
        peakPoints: 0,
        peakPointsAt: sim.tick,
        mostPoints: 0,
        ownPointsAtMost: 0,
        lands: [],
        lastSeenAt: sim.tick,
        lastZone: 0,
      },
    ],
    zoneSeenAt: [],
    scout: null,
    scoutLostAt: [],
    scoutTurnedBackAt: [],
  });
}

function match(town: Town, players: readonly number[] = [SEAT, ENEMY]): Simulation {
  const sim = aiSim();
  setMatchParticipants(sim.world, players);
  addTown(sim, SEAT, town);
  return sim;
}

const asks = (sim: Simulation): boolean => givesUp(sim.world, ctxOf(sim, sim.tick), SEAT);

describe('a computer seat gives the match up', () => {
  it('once its army is gone and half its town razed by an enemy who still has his', () => {
    const sim = match(BEATEN);
    expect(asks(sim)).toBe(true);
    const looks = Array.from({ length: SURRENDER_LOOK_EVERY_DECISIONS }, (_, i) =>
      militaryModule.run(sim.world, ctxOf(sim, i * COMPUTER_DECISION_INTERVAL_TICKS), SEAT),
    );
    expect(looks.flat().filter((c) => c.kind === 'surrender')).toEqual([{ kind: 'surrender', player: SEAT }]);
  });

  it('but not with an army left, a town hardly touched, or an enemy as ruined as itself', () => {
    expect(asks(match({ ...BEATEN, soldiers: LOST_CAUSE_SOLDIERS + 1 }))).toBe(false);
    expect(asks(match({ ...BEATEN, razed: LOST_CAUSE_RAZED - 1 }))).toBe(false);
    expect(asks(match({ ...BEATEN, enemies: LOST_CAUSE_SOLDIERS }))).toBe(false);
  });

  it('not while nobody is at its town', () => {
    const sim = match(BEATEN);
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no computer carrier');
    sim.world.mut(carrier, ComputerStrategy).military.evidence = [];
    expect(asks(sim)).toBe(false);
  });

  it('never to the army of the map itself', () => {
    const sim = match(BEATEN);
    sim.world.add(sim.world.create(), AiControl, {
      player: ENEMY,
      computerEnabled: true,
      modules: computerModuleEnables({ collectResources: false }),
      mapAiEnabled: true,
      difficulty: 'hard',
    });
    expect(asks(sim)).toBe(false);
  });

  it('never where a map script decides the match, or outside one', () => {
    const scripted = match(BEATEN);
    setMatchParticipants(scripted.world, [SEAT, ENEMY], 'script');
    expect(asks(scripted)).toBe(false);
    expect(asks(match(BEATEN, [ALLY, ENEMY]))).toBe(false);
  });

  it('together with its ally, and never while he fights on or a person plays him', () => {
    const allied = (addAlly: (sim: Simulation) => void): Simulation => {
      const sim = match(BEATEN, [SEAT, ENEMY, ALLY]);
      setDiplomacyStance(sim.world, SEAT, ALLY, 'friend');
      setDiplomacyStance(sim.world, ALLY, SEAT, 'friend');
      addAlly(sim);
      return sim;
    };
    expect(asks(allied((sim) => addTown(sim, ALLY, BEATEN)))).toBe(true);
    expect(asks(allied((sim) => addTown(sim, ALLY, { ...BEATEN, razed: 0 })))).toBe(false);
    expect(asks(allied(() => {}))).toBe(false);
  });
});
