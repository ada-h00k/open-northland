import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  noteSettlerProgress,
  Owner,
  Settler,
  SettlerProgress,
  setCustomRules,
  setMapPermission,
  setSettlerJob,
  TechnologyDiscoveries,
  technologyDiscovered,
} from '../../../src/components/index.js';
import { EventBuffer } from '../../../src/core/events.js';
import type { Entity, World } from '../../../src/ecs/world.js';
import { exportSaveGame, restoreSimulation, Simulation } from '../../../src/index.js';
import { technologySystem } from '../../../src/systems/progression/discoveries.js';
import {
  buildingEnabled,
  FIGHT_EXPERIENCE_FULL,
  FIGHT_EXPERIENCE_TYPE,
  fightUnitsOfPoints,
  goodEnabled,
  grantWorkExperience,
  jobEnabled,
  rawXpForRepeats,
  startingExperience,
  startingProgress,
  unlockStatus,
} from '../../../src/systems/progression/index.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { settlerAt } from '../../fixtures/settler.js';

const PLAYER = 0;
const RIVAL = 1;
const TRIBE = 1;
const WOODCUTTER = 1;
const CARPENTER = 2;
/** A trade no edge of the tribe starts from. */
const FARMER = 18;
const PLANK = 2;
const SMITHY = 4;
const SAWMILL = 1;
/** The fixture's wood good, whose extraction feeds the wood track. */
const WOOD = 1;
const WOOD_TRACK = 1;
/** A newborn's life stage, a job row the tribe's tech tree never gates. */
const BABY_MALE = 90;
/** The fixture hero, whom a map's starting experience never reaches. */
const HERO = 45;

function setup(
  houseRequirements: {
    readonly jobs: readonly number[];
    readonly goods: readonly number[];
    readonly works?: readonly { readonly amount: number; readonly experienceTypes: readonly number[] }[];
  } = {
    jobs: [WOODCUTTER, CARPENTER],
    goods: [PLANK],
  },
  opener?: { readonly house: number; readonly jobs: readonly number[] },
) {
  const base = testContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      jobs: [...base.jobs, { typeId: BABY_MALE, id: 'baby_male' }],
      tribes: base.tribes.map((t) =>
        t.typeId !== TRIBE
          ? t
          : {
              ...t,
              technology: {
                houses: [
                  {
                    house: SMITHY,
                    ...houseRequirements,
                    ...(opener === undefined ? {} : { openedBy: [opener.house] }),
                  },
                  ...(opener === undefined ? [] : [{ ...opener, goods: [] }]),
                ],
              },
              jobRequirements: [
                {
                  requirement: 'need',
                  target: 'job',
                  targetId: CARPENTER,
                  amount: 3,
                  experienceTypes: [WOOD_TRACK],
                },
              ],
              jobEnables: [
                { jobType: WOODCUTTER, kind: 'job', targetId: CARPENTER },
                { jobType: CARPENTER, kind: 'good', targetId: PLANK },
              ],
            },
      ),
    }),
  );
  const sim = new Simulation({ seed: 5, content });
  const worker = settlerAt(sim, { tribe: TRIBE, jobType: WOODCUTTER });
  sim.world.add(worker, Owner, { player: PLAYER });
  return { sim, worker, ctx: ctxOf(sim) };
}

describe('player technology discoveries', () => {
  it('does not discover an authored current profession before that worker qualifies for it', () => {
    const { sim, worker, ctx } = setup({ jobs: [CARPENTER], goods: [] });
    setSettlerJob(sim.world, worker, CARPENTER);

    technologySystem(sim.world, ctx);
    expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, CARPENTER)).toBe(false);
    expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(false);

    const track = sim.content.jobExperience.find((candidate) => candidate.typeId === WOOD_TRACK);
    sim.world.mut(worker, SettlerProgress).experience.set(WOOD_TRACK, rawXpForRepeats(track, 3));
    noteSettlerProgress(sim.world, worker);
    technologySystem(sim.world, ctx);
    expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, CARPENTER)).toBe(true);
    expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
  });

  describe('of a house that waits for works', () => {
    const WORKS = 5;
    const SLOW_LEARNING = 3;
    /** Past the setup tick, whose discoveries are no news. */
    const LATE_TICK = 10;
    type ContextOf = ReturnType<typeof setup>['ctx'];
    const works = [{ amount: WORKS, experienceTypes: [WOOD_TRACK] }];
    /** Give `worker` `repeats` works on the wood track and let the seat discover. */
    const practise = ({ sim, ctx }: ReturnType<typeof setup>, worker: Entity, repeats: number): void => {
      const track = sim.content.jobExperience.find((candidate) => candidate.typeId === WOOD_TRACK);
      sim.world.mut(worker, SettlerProgress).experience.set(WOOD_TRACK, rawXpForRepeats(track, repeats));
      noteSettlerProgress(sim.world, worker);
      technologySystem(sim.world, ctx);
    };

    it('opens it once one person has done them all, and says how far the best one is', () => {
      const seat = setup({ jobs: [], goods: [], works });
      const { sim, worker, ctx } = seat;
      const second = settlerAt(sim, { tribe: TRIBE, jobType: WOODCUTTER });
      sim.world.add(second, Owner, { player: PLAYER });
      const status = () => unlockStatus(sim.world, ctx, PLAYER, TRIBE, 'house', SMITHY);

      practise(seat, worker, WORKS - 1);
      practise(seat, second, WORKS - 2);
      expect(status()).toMatchObject({
        enabled: false,
        requiredWorks: [{ jobs: [WOODCUTTER], current: WORKS - 1, required: WORKS }],
      });

      practise(seat, worker, WORKS);
      expect(status()).toMatchObject({ enabled: true, requiredWorks: [] });
      expect(buildingEnabled(sim.world, ctx, RIVAL, TRIBE, SMITHY)).toBe(false);
    });

    it('opens it for the works of a man of any trade, done before another discovered the rest', () => {
      const seat = setup({ jobs: [CARPENTER], goods: [], works });
      const { sim, worker, ctx } = seat;
      setSettlerJob(sim.world, worker, FARMER);
      practise(seat, worker, WORKS);
      expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(false);

      const discoverer = settlerAt(sim, { tribe: TRIBE, jobType: WOODCUTTER });
      sim.world.add(discoverer, Owner, { player: PLAYER });
      practise(seat, discoverer, WORKS - 1);
      expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, CARPENTER)).toBe(true);
      expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
    });

    it('names the one who did the works, not whom the pass walked when the rest was discovered', () => {
      const seat = setup({ jobs: [CARPENTER], goods: [], works });
      const { sim, worker: discoverer, ctx } = seat;
      const master = settlerAt(sim, { tribe: TRIBE, jobType: FARMER });
      sim.world.add(master, Owner, { player: PLAYER });
      practise(seat, master, WORKS);
      const track = sim.content.jobExperience.find((candidate) => candidate.typeId === WOOD_TRACK);
      sim.world
        .mut(discoverer, SettlerProgress)
        .experience.set(WOOD_TRACK, rawXpForRepeats(track, WORKS - 1));
      noteSettlerProgress(sim.world, discoverer);
      const events = new EventBuffer();
      technologySystem(sim.world, { ...ctx, tick: LATE_TICK, events });
      expect(events.current()).toContainEqual(
        expect.objectContaining({ kind: 'technologyDiscovered', technology: 'house', entity: master }),
      );
    });

    it('discovers the same in the same order in a restored save, when a master changes hands', () => {
      const seat = setup({ jobs: [], goods: [], works });
      const { sim } = seat;
      const master = settlerAt(sim, { tribe: TRIBE, jobType: WOODCUTTER });
      const track = sim.content.jobExperience.find((candidate) => candidate.typeId === WOOD_TRACK);
      sim.world.mut(master, SettlerProgress).experience.set(WOOD_TRACK, rawXpForRepeats(track, WORKS));
      noteSettlerProgress(sim.world, master);
      sim.world.add(master, Owner, { player: RIVAL });
      technologySystem(sim.world, seat.ctx);

      const restored = restoreSimulation(exportSaveGame(sim), { content: sim.content });
      const handOver = (world: World, ctx: ContextOf): string => {
        world.remove(master, Owner);
        world.add(master, Owner, { player: PLAYER });
        technologySystem(world, ctx);
        const [held] = world.query(TechnologyDiscoveries);
        return JSON.stringify(held === undefined ? [] : world.get(held, TechnologyDiscoveries).rows);
      };
      const live = handOver(sim.world, seat.ctx);
      expect(buildingEnabled(sim.world, seat.ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
      expect(handOver(restored.world, ctxOf(restored))).toBe(live);
    });

    it('asks for as many more works as the match slows learning, and reads a change of it at once', () => {
      const seat = setup({ jobs: [], goods: [], works });
      const { sim, worker, ctx } = seat;
      setCustomRules(sim.world, { learningSlowdownFactor: SLOW_LEARNING });
      practise(seat, worker, WORKS);
      expect(unlockStatus(sim.world, ctx, PLAYER, TRIBE, 'house', SMITHY)).toMatchObject({
        enabled: false,
        requiredWorks: [{ current: WORKS, required: WORKS * SLOW_LEARNING }],
      });
      setCustomRules(sim.world, { learningSlowdownFactor: 1 });
      technologySystem(sim.world, ctx);
      expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
    });
  });

  it("opens a trade at setup from a map's starting experience on the worker its edge reads", () => {
    const { sim, ctx } = setup({ jobs: [CARPENTER], goods: [] });
    const experience = startingExperience(sim.content, WOODCUTTER, [{ track: WOOD_TRACK, amount: 3 }]);
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: WOODCUTTER,
      x: 2,
      y: 2,
      tribe: TRIBE,
      owner: PLAYER,
      experience,
    });
    sim.step();
    expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, CARPENTER)).toBe(true);
    expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
  });

  it("reads a map's starting experience in requirement units, summed per track and never for a hero", () => {
    const { sim } = setup();
    const track = sim.content.jobExperience.find((candidate) => candidate.typeId === WOOD_TRACK);
    const lines = [
      { track: WOOD_TRACK, amount: 2 },
      { track: WOOD_TRACK, amount: 1 },
    ];
    expect(startingExperience(sim.content, WOODCUTTER, lines)).toEqual([
      [WOOD_TRACK, rawXpForRepeats(track, 3)],
    ]);
    expect(startingExperience(sim.content, HERO, lines)).toEqual([]);
  });

  it('starts a placed veteran with his starting work experience as skill too, the fight counter apart', () => {
    const { sim } = setup();
    const experience = startingExperience(sim.content, WOODCUTTER, [
      { track: WOOD_TRACK, amount: 3 },
      { track: FIGHT_EXPERIENCE_TYPE.PERSONAL, amount: 30 },
    ]);
    const progress = startingProgress(sim.content, experience);
    expect(progress.experience).toEqual(new Map(experience));
    expect(progress.skill).toEqual(new Map(experience.filter(([track]) => track === WOOD_TRACK)));
  });

  it("counts a map's fight lines in points of the personal counter, summed and capped at full", () => {
    const { sim } = setup();
    const FIRST_POINTS = 30;
    const MORE_POINTS = 150;
    const lines = [{ track: FIGHT_EXPERIENCE_TYPE.PERSONAL, amount: FIRST_POINTS }];
    expect(startingExperience(sim.content, WOODCUTTER, lines)).toEqual([
      [FIGHT_EXPERIENCE_TYPE.PERSONAL, fightUnitsOfPoints(FIRST_POINTS)],
    ]);
    const capped = [...lines, { track: FIGHT_EXPERIENCE_TYPE.PERSONAL, amount: MORE_POINTS }];
    expect(startingExperience(sim.content, WOODCUTTER, capped)).toEqual([
      [FIGHT_EXPERIENCE_TYPE.PERSONAL, fightUnitsOfPoints(FIGHT_EXPERIENCE_FULL)],
    ]);
  });

  it('work discovers a profession and its basic product, opening a house before that profession is staffed', () => {
    const { sim, worker, ctx } = setup();
    technologySystem(sim.world, ctx);
    expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(false);
    grantWorkExperience(sim.world, ctx, worker, WOOD, 2);
    technologySystem(sim.world, ctx);
    expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, CARPENTER)).toBe(false);
    grantWorkExperience(sim.world, ctx, worker, WOOD, 1);
    technologySystem(sim.world, ctx);
    expect(sim.world.get(worker, Settler).jobType).toBe(WOODCUTTER);
    expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, CARPENTER)).toBe(true);
    expect(goodEnabled(sim.world, ctx, PLAYER, TRIBE, PLANK)).toBe(true);
    expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
    expect(buildingEnabled(sim.world, ctx, RIVAL, TRIBE, SMITHY)).toBe(false);
  });

  it('opens a house with the discovery of the one that opens it, and not while the map bans that one', () => {
    const { sim, ctx } = setup(undefined, { house: SAWMILL, jobs: [WOODCUTTER] });
    technologySystem(sim.world, ctx);
    expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, CARPENTER)).toBe(false);
    expect(technologyDiscovered(sim.world, PLAYER, TRIBE, 'house', SMITHY)).toBe(true);
    expect(unlockStatus(sim.world, ctx, PLAYER, TRIBE, 'house', SMITHY)).toMatchObject({
      enabled: true,
      openedBy: [SAWMILL],
    });

    const banned = setup(undefined, { house: SAWMILL, jobs: [WOODCUTTER] });
    const ban = { player: PLAYER, tribe: TRIBE, kind: 'house', typeId: SAWMILL, allowed: false } as const;
    setMapPermission(banned.sim.world, ban);
    technologySystem(banned.sim.world, banned.ctx);
    expect(buildingEnabled(banned.sim.world, banned.ctx, PLAYER, TRIBE, SMITHY)).toBe(false);
    expect(
      unlockStatus(banned.sim.world, banned.ctx, PLAYER, TRIBE, 'house', SMITHY).openedBy,
    ).toBeUndefined();
    // Its own requirement still opens it.
    grantWorkExperience(banned.sim.world, banned.ctx, banned.worker, WOOD, 3);
    technologySystem(banned.sim.world, banned.ctx);
    expect(buildingEnabled(banned.sim.world, banned.ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
  });

  it('opens a house that waits for works with the discovery of the one that opens it', () => {
    const works = [{ amount: 9, experienceTypes: [WOOD_TRACK] }];
    const { sim, ctx } = setup({ jobs: [], goods: [], works }, { house: SAWMILL, jobs: [WOODCUTTER] });
    technologySystem(sim.world, ctx);
    expect(technologyDiscovered(sim.world, PLAYER, TRIBE, 'house', SMITHY)).toBe(true);
  });

  it('attributes every discovery notification to the worker who earned it', () => {
    const { sim, worker } = setup();
    const ctx = { ...ctxOf(sim), tick: 2 };
    technologySystem(sim.world, ctx);
    sim.events.clear();

    grantWorkExperience(sim.world, ctx, worker, WOOD, 3);
    technologySystem(sim.world, ctx);

    expect(sim.events.current().filter((event) => event.kind === 'technologyDiscovered')).toEqual([
      {
        kind: 'technologyDiscovered',
        entity: worker,
        player: PLAYER,
        tribe: TRIBE,
        technology: 'job',
        typeId: CARPENTER,
      },
      {
        kind: 'technologyDiscovered',
        entity: worker,
        player: PLAYER,
        tribe: TRIBE,
        technology: 'good',
        typeId: PLANK,
      },
      {
        kind: 'technologyDiscovered',
        entity: worker,
        player: PLAYER,
        tribe: TRIBE,
        technology: 'house',
        typeId: SMITHY,
      },
    ]);
  });

  it('attributes a house cascade to the qualifying worker when another settler also discovers in the tick', () => {
    const { sim, worker } = setup();
    const ctx = { ...ctxOf(sim), tick: 2 };
    technologySystem(sim.world, ctx);
    sim.events.clear();
    const other = settlerAt(sim, { tribe: TRIBE, jobType: 3 });
    sim.world.add(other, Owner, { player: PLAYER });

    grantWorkExperience(sim.world, ctx, worker, WOOD, 3);
    technologySystem(sim.world, ctx);

    expect(
      sim.events
        .current()
        .filter((event) => event.kind === 'technologyDiscovered' && event.technology === 'house'),
    ).toEqual([
      {
        kind: 'technologyDiscovered',
        entity: worker,
        player: PLAYER,
        tribe: TRIBE,
        technology: 'house',
        typeId: SMITHY,
      },
    ]);
  });

  it('attributes a permission-gated house to a qualified worker when permission arrives', () => {
    const { sim, worker } = setup();
    const ctx = { ...ctxOf(sim), tick: 2 };
    setMapPermission(sim.world, {
      player: PLAYER,
      tribe: TRIBE,
      kind: 'house',
      typeId: SMITHY,
      allowed: false,
    });
    technologySystem(sim.world, ctx);
    grantWorkExperience(sim.world, ctx, worker, WOOD, 3);
    technologySystem(sim.world, ctx);
    sim.events.clear();

    setMapPermission(sim.world, {
      player: PLAYER,
      tribe: TRIBE,
      kind: 'house',
      typeId: SMITHY,
      allowed: true,
    });
    technologySystem(sim.world, ctx);

    expect(sim.events.current().filter((event) => event.kind === 'technologyDiscovered')).toEqual([
      {
        kind: 'technologyDiscovered',
        entity: worker,
        player: PLAYER,
        tribe: TRIBE,
        technology: 'house',
        typeId: SMITHY,
      },
    ]);
  });

  it('records no job the tech tree leaves open, such as a newborn or a gatherer', () => {
    const { sim, worker } = setup();
    const ctx = { ...ctxOf(sim), tick: 2 };
    technologySystem(sim.world, ctx);
    const baby = settlerAt(sim, { tribe: TRIBE, jobType: BABY_MALE });
    sim.world.add(baby, Owner, { player: PLAYER });
    sim.events.clear();

    technologySystem(sim.world, ctx);

    expect(sim.events.current().filter((event) => event.kind === 'technologyDiscovered')).toEqual([]);
    expect(technologyDiscovered(sim.world, PLAYER, TRIBE, 'job', BABY_MALE)).toBe(false);
    expect(technologyDiscovered(sim.world, PLAYER, TRIBE, 'job', WOODCUTTER)).toBe(false);
    expect(jobEnabled(sim.world, ctx, PLAYER, TRIBE, BABY_MALE)).toBe(true);

    // A gated trade still is news: the worker's experience opens the carpenter.
    grantWorkExperience(sim.world, ctx, worker, WOOD, 3);
    technologySystem(sim.world, ctx);
    expect(technologyDiscovered(sim.world, PLAYER, TRIBE, 'job', CARPENTER)).toBe(true);
  });

  it('discoveries survive retraining, death and save restoration', () => {
    const { sim, worker, ctx } = setup();
    grantWorkExperience(sim.world, ctx, worker, WOOD, 3);
    technologySystem(sim.world, ctx);
    setSettlerJob(sim.world, worker, null);
    technologySystem(sim.world, ctx);
    sim.world.destroy(worker);
    expect(buildingEnabled(sim.world, ctx, PLAYER, TRIBE, SMITHY)).toBe(true);
    const restored = restoreSimulation(exportSaveGame(sim), { content: sim.content });
    expect(buildingEnabled(restored.world, ctxOf(restored), PLAYER, TRIBE, SMITHY)).toBe(true);
  });
});
