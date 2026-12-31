import {
  BUILDING_BAKERY,
  BUILDING_JOINERY,
  BUILDING_WAREHOUSE_00,
  GOOD_BREAD,
  GOOD_FLOUR,
  GOOD_GOLD,
  GOOD_LEATHER,
  GOOD_MUD,
  GOOD_MUSHROOM,
  GOOD_STONE,
  GOOD_WATER,
  GOOD_WOOD,
} from '@open-northland/content/catalog/ids/index';
import { JOB_CIVILIST, JOB_COLLECTOR, JOB_JOINER } from '@open-northland/content/catalog/jobs';
import { playerSwatchHex } from '@open-northland/content/catalog/roster';
import { DEFENCE_TRACK } from '@open-northland/data';
import { ONE, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import { HUMAN_PLAYER, PRIMARY_TRIBE } from '@open-northland/world/game/rules';
import {
  fixedViewerSeat,
  switchableViewerSeat,
  type ViewerSeat,
} from '@open-northland/world/game/viewer-seat';
import { describe, expect, it } from 'vitest';
import { type BuildingHoverContext, buildingHoverModel } from '../../../src/hud/hover-card/building.js';
import { palisadeHoverModel } from '../../../src/hud/hover-card/palisade.js';
import { type SettlerHoverContext, settlerHoverModel } from '../../../src/hud/hover-card/settler.js';
import { buildingEntity, sandboxCtx, snapshotOf } from '../../support/sandbox.js';

/** A store holding these amounts, as the snapshot carries them. */
function stockpile(amounts: readonly (readonly [number, number])[]): Record<string, unknown> {
  return { Stockpile: { amounts: amounts.map(([goodType, amount]) => [goodType, amount]) } };
}

/** Another seat than the viewer's. */
const OTHER_PLAYER = HUMAN_PLAYER + 1;

/** The card's content, read by the human seat unless another viewer is given, at war with everyone. */
function hoverCtx(
  viewer: ViewerSeat = fixedViewerSeat(HUMAN_PLAYER),
): BuildingHoverContext & SettlerHoverContext {
  return { ...sandboxCtx(), viewer, diplomacyStance: () => 'enemy' };
}

describe('building hover card model', () => {
  it('lists what a workshop uses before what it makes, each by good name, even with one side empty', () => {
    const ctx = hoverCtx();
    const snapshot = snapshotOf([
      buildingEntity(1, BUILDING_BAKERY, {
        components: stockpile([
          [GOOD_BREAD, 2],
          [GOOD_WATER, 3],
          [GOOD_FLOUR, 4],
        ]),
      }),
      buildingEntity(2, BUILDING_BAKERY, { components: stockpile([[GOOD_BREAD, 2]]) }),
    ]);

    const sides = (id: number) =>
      buildingHoverModel(snapshot, id, ctx)?.rows.map((row) => [row.goodId, row.craft]);

    expect(sides(1)).toEqual([
      ['flour', 'uses'],
      ['water', 'uses'],
      ['bread', 'makes'],
    ]);
    expect(sides(2)).toEqual([['bread', 'makes']]);
  });

  it("shows another seat's building by its owner and health, keeping its store and bill to the owner", () => {
    const ctx = hoverCtx();
    const foreign = { Owner: { player: OTHER_PLAYER }, Health: { hitpoints: 30, max: 120 } };
    const snapshot = snapshotOf([
      buildingEntity(6, BUILDING_WAREHOUSE_00, {
        components: { ...foreign, ...stockpile([[GOOD_WOOD, 4]]) },
      }),
      buildingEntity(7, BUILDING_JOINERY, {
        built: ONE / 2,
        components: { ...foreign, UnderConstruction: { labor: 0 }, ...stockpile([[GOOD_WOOD, 2]]) },
      }),
    ]);

    const store = buildingHoverModel(snapshot, 6, ctx);
    const site = buildingHoverModel(snapshot, 7, ctx);

    expect(store?.rows).toEqual([]);
    expect(store?.owner).toEqual({
      player: OTHER_PLAYER,
      stance: 'enemy',
      colour: playerSwatchHex(OTHER_PLAYER),
    });
    expect(store?.health).toEqual({ label: 'Zdrowie', pct: 25, hover: '30/120' });
    expect(site?.rows).toEqual([]);
    expect(site?.state).toEqual({ kind: 'construction', pct: 50 });
  });

  it('lists the own store beside its health, and every store with its owner on the whole map', () => {
    const snapshot = snapshotOf([
      buildingEntity(8, BUILDING_WAREHOUSE_00, {
        components: { Health: { hitpoints: 30, max: 120 }, ...stockpile([[GOOD_WOOD, 4]]) },
      }),
      buildingEntity(9, BUILDING_WAREHOUSE_00, {
        components: {
          Owner: { player: OTHER_PLAYER },
          Health: { hitpoints: 60, max: 120 },
          ...stockpile([[GOOD_STONE, 1]]),
        },
      }),
    ]);

    const own = buildingHoverModel(snapshot, 8, hoverCtx());
    const watched = buildingHoverModel(snapshot, 9, hoverCtx(switchableViewerSeat(null)));

    expect(own?.owner).toBeNull();
    expect(own?.health).toEqual({ label: 'Zdrowie', pct: 25, hover: '30/120' });
    expect(own?.rows).toEqual([{ goodId: 'wood', label: 'Drewno', amount: 4 }]);
    expect(watched?.owner).toEqual({
      player: OTHER_PLAYER,
      stance: null,
      colour: playerSwatchHex(OTHER_PLAYER),
    });
    expect(watched?.health).toEqual({ label: 'Zdrowie', pct: 50, hover: '60/120' });
    expect(watched?.rows).toEqual([{ goodId: 'stone', label: 'Kamień', amount: 1 }]);
  });

  it('lists the store of a storehouse its owner opened to the viewer, and of no other player', () => {
    const shared = { Owner: { player: OTHER_PLAYER }, ...stockpile([[GOOD_WOOD, 4]]) };
    const snapshot = snapshotOf([
      buildingEntity(6, BUILDING_WAREHOUSE_00, {
        components: { ...shared, StoreSharing: { by: OTHER_PLAYER, players: 1 << HUMAN_PLAYER } },
      }),
      buildingEntity(7, BUILDING_WAREHOUSE_00, {
        components: { ...shared, StoreSharing: { by: OTHER_PLAYER, players: 1 << (OTHER_PLAYER + 1) } },
      }),
    ]);

    const open = buildingHoverModel(snapshot, 6, hoverCtx());

    expect(open?.owner?.sharesStore).toBe(true);
    expect(open?.rows.map((row) => row.amount)).toEqual([4]);
    expect(buildingHoverModel(snapshot, 7, hoverCtx())?.rows).toEqual([]);
  });

  it("lists the store of an ownerless building, which is nobody else's", () => {
    const ownerless = buildingEntity(10, BUILDING_WAREHOUSE_00, { components: stockpile([[GOOD_WOOD, 3]]) });
    const { Owner: _owner, ...components } = ownerless.components;
    const snapshot = snapshotOf([{ ...ownerless, components }]);

    const model = buildingHoverModel(snapshot, 10, hoverCtx());

    expect(model?.owner).toBeNull();
    expect(model?.rows).toEqual([{ goodId: 'wood', label: 'Drewno', amount: 3 }]);
  });

  it("follows a spectator's seat switch: another seat's store hides, the watched seat's shows, both named", () => {
    const viewer = switchableViewerSeat(OTHER_PLAYER);
    const snapshot = snapshotOf([
      buildingEntity(11, BUILDING_WAREHOUSE_00, { components: stockpile([[GOOD_WOOD, 2]]) }),
    ]);

    const ctx = { ...hoverCtx(viewer), watching: () => true };
    const watchingOther = buildingHoverModel(snapshot, 11, ctx);
    viewer.watch(HUMAN_PLAYER);
    const watchingOwner = buildingHoverModel(snapshot, 11, ctx);

    expect(watchingOther?.owner?.stance).toBe('enemy');
    expect(watchingOwner?.owner).toMatchObject({ player: HUMAN_PLAYER, stance: null });
    expect(watchingOther?.rows).toEqual([]);
    expect(watchingOwner?.rows).toEqual([{ goodId: 'wood', label: 'Drewno', amount: 2 }]);
  });
});

/** A person as the snapshot carries one: the `Settler` + `Person` preamble a name and a trade hang off. */
function settlerEntity(id: number, jobType: number, components: Record<string, unknown> = {}) {
  return {
    id,
    components: {
      Settler: { jobType, tribe: PRIMARY_TRIBE },
      Person: { person: true },
      NameIdentity: { pool: 'viking-male', name: 'Erik' },
      Owner: { player: HUMAN_PLAYER },
      ...components,
    },
  };
}

describe('settler hover card model', () => {
  it("names the goods the own worker is set to make, or everything, and nothing for another seat's", () => {
    const ctx = hoverCtx();
    const stopped = [GOOD_WOOD, GOOD_STONE, GOOD_MUD, GOOD_GOLD, GOOD_MUSHROOM].map((good) => [good, 0]);
    const narrowed = {
      WorkFlag: { flag: 9, radius: 24 },
      ProductionCounters: { counters: stopped, cursor: 0 },
    };
    const snapshot = snapshotOf([
      settlerEntity(6, JOB_COLLECTOR, narrowed),
      settlerEntity(7, JOB_COLLECTOR, { WorkFlag: { flag: 9, radius: 24 } }),
      settlerEntity(8, JOB_COLLECTOR, { ...narrowed, Owner: { player: OTHER_PLAYER } }),
    ]);

    expect(settlerHoverModel(snapshot, 6, ctx)?.products).toBe('Żelazo');
    expect(settlerHoverModel(snapshot, 7, ctx)?.products).toBe('wszystko');
    expect(settlerHoverModel(snapshot, 8, ctx)?.products).toBeNull();
  });

  it('names the lesson of a pupil and of one waiting for a seat, a good with the trade that makes it', () => {
    const lessonOf = (lesson: Record<string, unknown>, seated: boolean) => ({
      TrainingOrder: { house: 9, drillTicksLeft: 10 * TICKS_PER_SECOND, enrolled: 0, seated, lesson },
    });
    const snapshot = snapshotOf([
      settlerEntity(1, JOB_COLLECTOR, lessonOf({ kind: 'job', typeId: JOB_JOINER }, true)),
      settlerEntity(2, JOB_COLLECTOR, lessonOf({ kind: 'good', typeId: GOOD_LEATHER }, false)),
      settlerEntity(3, JOB_JOINER, lessonOf({ kind: 'practice', typeId: JOB_JOINER }, true)),
    ]);
    const lessonFact = (id: number) => settlerHoverModel(snapshot, id, hoverCtx())?.facts[0];

    expect(lessonFact(1)).toEqual({ label: 'Nauka', value: 'Cieśla · 10 s' });
    expect(lessonFact(2)).toEqual({ label: 'Nauka', value: 'Skóra (Myśliwy) · 10 s' });
    expect(lessonFact(3)).toEqual({ label: 'Kurs mistrzowski', value: 'Cieśla · 10 s' });
  });

  it('shows how far a woman of the viewer learned to defend, and nothing of another seat', () => {
    const half = systems.fightUnitsOfPoints(systems.DEFENCE_EXPERIENCE_FULL / 2);
    const trained = { Female: { female: true }, SettlerProgress: { experience: [[DEFENCE_TRACK, half]] } };
    const snapshot = snapshotOf([
      settlerEntity(1, JOB_CIVILIST, trained),
      settlerEntity(2, JOB_CIVILIST, { ...trained, Owner: { player: OTHER_PLAYER } }),
    ]);

    expect(settlerHoverModel(snapshot, 1, hoverCtx())?.facts.map((fact) => fact.value)).toEqual(['50%']);
    expect(settlerHoverModel(snapshot, 2, hoverCtx())?.facts).toEqual([]);
  });
});

describe('palisade hover card model', () => {
  /** A finished wall or gate of `owner` at `hitpoints` of `max`. */
  function wall(
    id: number,
    owner: number,
    hitpoints: number,
    max: number,
    extra: Readonly<Record<string, unknown>> = {},
  ) {
    return {
      id,
      components: {
        Palisade: { gfxIndex: 0, tribe: PRIMARY_TRIBE, built: ONE, gate: null },
        Health: { hitpoints, max },
        Owner: { player: owner },
        ...extra,
      },
    };
  }

  it("opens no card over the viewer's own wall, and every card for the whole map", () => {
    const snapshot = snapshotOf([wall(1, HUMAN_PLAYER, 150, 150)]);

    expect(palisadeHoverModel(snapshot, 1, hoverCtx())).toBeNull();
    expect(palisadeHoverModel(snapshot, 1, hoverCtx(switchableViewerSeat(null)))?.title).toBe('Palisada');
  });
});
