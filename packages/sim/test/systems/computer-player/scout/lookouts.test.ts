import { describe, expect, it } from 'vitest';
import { FOG_MODE, mapBriefOf, Settler } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { type HalfCellNode, hexDistance } from '../../../../src/nav/halfcell.js';
import { ROADS_SURVEYED_TICKS } from '../../../../src/systems/ai-shared/military/approach/enemy-roads.js';
import { ownedSettlers } from '../../../../src/systems/ai-shared/seat-roster.js';
import { lookoutPosts, lookoutsWanted } from '../../../../src/systems/computer-player/index.js';
import { keepWatch } from '../../../../src/systems/computer-player/scout/lookouts.js';
import type { SystemContext } from '../../../../src/systems/index.js';
import { VISION_CADENCE_TICKS } from '../../../../src/systems/vision/system.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import {
  ctxOf,
  HQ_TYPE,
  makeAiSeat,
  placeAt,
  placeHq,
  SCOUT,
  SEAT,
  SPEARMAN,
  spawnMen,
  VIKING,
} from '../support.js';

const MAP_W = 320;
const MAP_H = 128;
const RIVAL = 1;
const HOME = { x: 40, y: 64 };
const RIVAL_START = { x: 280, y: 64 };
/** What a fighter sees, in hex nodes: a lookout stands farther off the road than this. */
const FIGHTER_SIGHT_NODES = 18;

/** A computer seat with two scouts by its headquarters, a rival's headquarters far along the row, and `men` more. */
function watchSim(men: number): { sim: Simulation; ctx: SystemContext } {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(MAP_W, MAP_H) });
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  makeAiSeat(sim, SEAT);
  placeHq(sim, HOME.x, HOME.y);
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: RIVAL, tribes: [VIKING] });
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, HQ_TYPE, VIKING),
    ...RIVAL_START,
    owner: RIVAL,
  });
  for (const dx of [6, 8])
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: SCOUT,
      x: HOME.x + dx,
      y: HOME.y,
      tribe: VIKING,
      owner: SEAT,
    });
  spawnMen(sim, men);
  sim.enqueueSetup({ kind: 'setFogMode', mode: FOG_MODE.CLASSIC_FOG_OF_WAR });
  sim.step();
  sim.step();
  return { sim, ctx: ctxNow(sim) };
}

function ctxNow(sim: Simulation): SystemContext {
  const { fog } = sim;
  if (fog === undefined) throw new Error('setup: a mapped sim has fog');
  return { ...ctxOf(sim, ROADS_SURVEYED_TICKS + sim.tick), fog };
}

/** Play until every eye's sight is drawn anew. */
function look(sim: Simulation): void {
  for (let i = 0; i < VISION_CADENCE_TICKS; i++) sim.step();
}

function scoutsOf(sim: Simulation): Entity[] {
  return ownedSettlers(sim.world, SEAT).filter((e) => sim.world.get(e, Settler).jobType === SCOUT);
}

function postOf(sim: Simulation, ctx: SystemContext): HalfCellNode {
  const { terrain } = ctx;
  const post = terrain && lookoutPosts(sim.world, ctx, terrain, SEAT, scoutsOf(sim))[0];
  if (post === undefined) throw new Error('setup: the rival has a road to the seat');
  return post;
}

describe('lookouts', () => {
  it('have no post while the roads are still surveyed', () => {
    const { sim, ctx } = watchSim(0);
    const { terrain } = ctx;
    if (terrain === undefined) throw new Error('setup: no terrain');
    const early = { ...ctx, tick: ROADS_SURVEYED_TICKS - 1 };
    expect(lookoutPosts(sim.world, early, terrain, SEAT, scoutsOf(sim))).toEqual([]);
  });

  it('stand between the towns, beside the road by more than a fighter sees', () => {
    const { sim, ctx } = watchSim(0);
    const post = postOf(sim, ctx);
    expect(post.hx).toBeGreaterThan(HOME.x + FIGHTER_SIGHT_NODES);
    expect(post.hx).toBeLessThan((HOME.x + RIVAL_START.x) / 2 + FIGHTER_SIGHT_NODES);
    // The road runs along the row both starts are measured at.
    const row = mapBriefOf(sim.world)?.seats[0]?.hy ?? HOME.y;
    for (let hx = HOME.x; hx <= RIVAL_START.x; hx++)
      expect(hexDistance(post, { hx, hy: row })).toBeGreaterThan(FIGHTER_SIGHT_NODES);
  });

  it('are posted by a seat with the people for them only', () => {
    const few = watchSim(10);
    expect(lookoutsWanted(few.sim.world, few.ctx, SEAT, [])).toBe(0);
    const many = watchSim(100);
    expect(lookoutsWanted(many.sim.world, many.ctx, SEAT, scoutsOf(many.sim).slice(0, 1))).toBe(1);
  });

  it('walk out once, stand without an order while another runs the errands, and step away from a fighter', () => {
    const { sim, ctx } = watchSim(100);
    const post = postOf(sim, ctx);
    const [first, second] = scoutsOf(sim);
    if (first === undefined || second === undefined) throw new Error('setup: two scouts');
    const home = { hx: HOME.x, hy: HOME.y };
    const watch = (at = ctx) => keepWatch(sim.world, at, SEAT, [first, second], home, () => true);
    // He who is out farthest goes on with the errands.
    placeAt(sim, first, { hx: HOME.x - 2 * FIGHTER_SIGHT_NODES, hy: HOME.y });
    expect(watch()).toEqual({
      errands: first,
      commands: [{ kind: 'moveUnit', entity: second, x: post.hx, y: post.hy }],
    });
    // Who holds the post stands watch, whichever of them it is.
    placeAt(sim, first, post);
    expect(watch()).toEqual({ errands: second, commands: [] });
    const near = { hx: post.hx + FIGHTER_SIGHT_NODES, hy: post.hy };
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: SPEARMAN,
      x: near.hx,
      y: near.hy,
      tribe: VIKING,
      owner: RIVAL,
    });
    look(sim);
    const [away] = watch(ctxNow(sim)).commands;
    if (away?.kind !== 'moveUnit') throw new Error('expected a step away');
    expect(away.entity).toBe(first);
    expect(hexDistance({ hx: away.x, hy: away.y }, near)).toBeGreaterThan(hexDistance(post, near));
  });

  it('keep their posts while they eat or an enemy passes by, and nobody takes them meanwhile', () => {
    const { sim, ctx } = watchSim(100);
    const post = postOf(sim, ctx);
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: SCOUT,
      x: HOME.x,
      y: HOME.y + 8,
      tribe: VIKING,
      owner: SEAT,
    });
    sim.step();
    const scouts = scoutsOf(sim);
    const [posted, away, spare] = scouts;
    if (posted === undefined || away === undefined || spare === undefined)
      throw new Error('setup: three scouts');
    placeAt(sim, posted, post);
    placeAt(sim, away, { hx: HOME.x - 2 * FIGHTER_SIGHT_NODES, hy: HOME.y });
    const sent = (at: SystemContext, eats: boolean) => {
      const home = { hx: HOME.x, hy: HOME.y };
      const { commands } = keepWatch(sim.world, at, SEAT, scouts, home, (e) => !(eats && e === posted));
      return commands.flatMap((c) => ('entity' in c ? [c.entity] : []));
    };
    expect(sent(ctx, true)).not.toContain(spare);
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: SPEARMAN,
      x: post.hx + FIGHTER_SIGHT_NODES + 6,
      y: post.hy,
      tribe: VIKING,
      owner: RIVAL,
    });
    look(sim);
    expect(sent(ctxNow(sim), false)).not.toContain(spare);
  });

  it('leave a man for the errands however few the scouts are and however near a post they stand', () => {
    const { sim, ctx } = watchSim(100);
    const post = postOf(sim, ctx);
    const [first, second] = scoutsOf(sim);
    if (first === undefined || second === undefined) throw new Error('setup: two scouts');
    const watch = (scouts: readonly Entity[]) =>
      keepWatch(sim.world, ctx, SEAT, scouts, { hx: HOME.x, hy: HOME.y }, () => true);
    placeAt(sim, first, post);
    expect(watch([first])).toEqual({ errands: first, commands: [] });
    placeAt(sim, second, { hx: post.hx - FIGHTER_SIGHT_NODES, hy: post.hy });
    expect(watch([first, second])).toEqual({ errands: second, commands: [] });
  });
});
