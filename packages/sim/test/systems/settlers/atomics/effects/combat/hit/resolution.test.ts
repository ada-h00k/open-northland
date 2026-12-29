import { expect, it } from 'vitest';
import { Garrison, Health, Position, Resting } from '../../../../../../../src/components/index.js';
import { Simulation } from '../../../../../../../src/index.js';
import { WHOLE_CLIP } from '../../../../../../../src/systems/progression/index.js';
import {
  MELEE_FOLLOW_NODES,
  resolveAttackHit,
} from '../../../../../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import {
  ATTACK_ATOMIC,
  combatCadenceContent,
  ctxOf,
  fighterAtNode,
  grass,
  OTHER,
  SOLDIER_SWORD_SHORT,
  VIKING,
} from '../../../../../conflict/combat-cadence/support.js';

const HERE = { hx: 4, hy: 4 } as const;
const REACH = 1;
const BLOW = 5;
const SWING_TICKS = 12;

/** The hitpoints a sword swing begun in reach takes off a target who stands `away` nodes off as it lands,
 *  in the open or `under` cover there. */
function takenAt(away: number, under?: 'roof' | 'post'): number {
  const sim = new Simulation({ seed: 1, content: combatCadenceContent(), map: grass(8, 6) });
  const striker = fighterAtNode(sim, HERE.hx, HERE.hy, VIKING, SOLDIER_SWORD_SHORT);
  const target = fighterAtNode(sim, HERE.hx + away, HERE.hy, OTHER, null);
  const house = sim.world.create();
  const at = { ...sim.world.get(target, Position) };
  sim.world.add(house, Position, at);
  if (under === 'roof') sim.world.add(target, Resting, { at: house });
  if (under === 'post') sim.world.add(target, Garrison, { post: house, returnTo: { ...at } });
  const before = sim.world.get(target, Health).hitpoints;
  const effect = { kind: 'attack', target, damage: BLOW, maxRange: REACH } as const;
  const swing = { atomicId: ATTACK_ATOMIC, duration: SWING_TICKS, effect };
  resolveAttackHit(sim.world, ctxOf(sim), striker, swing, effect, [], WHOLE_CLIP);
  return before - sim.world.get(target, Health).hitpoints;
}

it('a swing lands on a target who took one step out of its reach, and misses one who went farther', () => {
  expect(takenAt(REACH + MELEE_FOLLOW_NODES)).toBeGreaterThan(0);
  expect(takenAt(REACH + MELEE_FOLLOW_NODES + 1)).toBe(0);
});

it('a swing misses a man who went indoors or up his tower before it lands, however near', () => {
  expect(takenAt(REACH, 'roof')).toBe(0);
  expect(takenAt(REACH, 'post')).toBe(0);
});
