import type { Entity, SimEvent } from '@open-northland/sim';
import { Container, Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { BURST_TICKS } from '../../../../src/data/effects/index.js';
import { LightSiteList } from '../../../../src/data/lighting/light-sites.js';
import { ONE } from '../../../../src/data/projection/index.js';
import { VIEW_DETAILS } from '../../../../src/data/view-detail.js';
import type { DamageEffectTextures } from '../../../../src/gpu/building-damage/effect-textures.js';
import type { BakedFireArt } from '../../../../src/gpu/overlays/burning-shots/baked-fire-art.js';
import { BurningShotLayer } from '../../../../src/gpu/overlays/burning-shots/burning-shot-layer.js';
import type { BurningShotFrame } from '../../../../src/gpu/overlays/burning-shots/frame.js';
import { drawnGeometry, snapshotOf } from '../../../support/fixtures.js';

const ARROW = 7;
const STONE = 8;
const FIRE = 9;
const HOUSE = 20;
const MAN = 30;
const HOUSE_DEPTH = 5000;
const TICK = 10;
const FEET = { x: 300, y: 200 };
const art = { flames: [Texture.EMPTY], smoke: [Texture.EMPTY] } as unknown as DamageEffectTextures;
const bodyArt = {
  ready: () => true,
  cell: () => Texture.EMPTY,
  destroy: () => {},
} as unknown as BakedFireArt;

const shot = (id: number, fields: Record<string, unknown> = {}) => ({
  id,
  components: {
    Projectile: {
      originX: 2 * ONE,
      originY: 4 * ONE,
      aimX: 10 * ONE,
      aimY: 4 * ONE,
      launchTick: 0,
      landTick: 2 * TICK,
      munitionType: 1,
      burning: true,
      ...fields,
    },
  },
});
const groundFire = {
  id: FIRE,
  components: { GroundFire: { hx: 6, hy: 6, litTick: 0, outTick: 10 * TICK } },
};
const landing = {
  projectile: STONE as Entity,
  munitionType: 2,
  burning: true as const,
  at: { hx: 6, hy: 6 },
};

function fire() {
  const parent = new Container();
  const layer = new BurningShotLayer(parent, () => art, bodyArt, bodyArt);
  const draw = (entities: Parameters<typeof snapshotOf>[0], over: Partial<BurningShotFrame> = {}) => {
    layer.draw({
      snapshot: snapshotOf(entities, TICK),
      drawn: drawnGeometry({
        anchorOf: () => FEET,
        depthOf: (ref) => (ref === HOUSE ? HOUSE_DEPTH : undefined),
      }),
      elevation: { maxLift: 0, liftAt: () => 0, liftAtNode: () => 0 },
      viewport: { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 },
      detail: VIEW_DETAILS.minimal,
      renderTime: TICK,
      ...over,
    });
    const lights = new LightSiteList();
    layer.collectLights(lights);
    return {
      shown: parent.children.filter((node) => node.visible),
      lights: lights.sites.map(({ kind, seed }) => [kind, seed]),
    };
  };
  return { layer, parent, draw };
}

describe('BurningShotLayer', () => {
  it('burns and lights a burning shot the pool drew, and none it culled or one that is not alight', () => {
    const { draw } = fire();
    const stone = shot(STONE, { munitionType: 2, impact: {} });
    expect(draw([shot(ARROW), stone]).lights).toEqual([
      ['burningArrow', ARROW],
      ['fire', STONE],
    ]);
    // Alight in the spoon too, before the drawn flight begins.
    expect(
      draw([shot(STONE, { munitionType: 2, impact: {}, launchTick: TICK, landTick: 3 * TICK })]).lights,
    ).toEqual([['fire', STONE]]);
    const culled = draw([shot(ARROW), stone], { drawn: drawnGeometry() });
    expect(culled).toMatchObject({ shown: [], lights: [] });
    expect(draw([shot(ARROW, { burning: false })]).shown).toEqual([]);
  });

  it('puts the fire out with the shot or the ground fire that leaves the snapshot, keeping its sprites', () => {
    const { draw, parent } = fire();
    expect(draw([shot(ARROW), groundFire]).shown.length).toBeGreaterThan(0);
    const kept = parent.children.length;
    expect(draw([])).toMatchObject({ shown: [], lights: [] });
    draw([shot(ARROW), groundFire]);
    expect(parent.children.length).toBe(kept);
  });

  it('shows no ground fire or landing the fog hides', () => {
    const { layer, draw } = fire();
    layer.ingest([{ kind: 'groundBurst', ...landing }], TICK);
    expect(draw([groundFire], { fogVisible: () => false })).toMatchObject({ shown: [], lights: [] });
    expect(draw([groundFire], { fogVisible: () => true }).lights).toEqual([
      ['fire', FIRE],
      ['fire', STONE],
    ]);
  });

  it('draws a burst and the fire it leaves in front of the house the stone struck', () => {
    const { layer, draw } = fire();
    const struck: SimEvent = {
      kind: 'projectileHit',
      ...landing,
      shooter: 1 as Entity,
      target: HOUSE as Entity,
      structure: true,
      damage: 1,
      targetMaxHealth: 10,
    };
    layer.ingest([struck, { kind: 'groundBurst', ...landing }], TICK);
    const { shown } = draw([groundFire]);
    expect(shown.length).toBeGreaterThan(0);
    for (const sprite of shown) expect(sprite.zIndex).toBeGreaterThan(HOUSE_DEPTH);
  });

  it('forgets a burst once it has burned down', () => {
    const { layer, draw } = fire();
    layer.ingest([{ kind: 'groundBurst', ...landing }], TICK);
    expect(draw([], { renderTime: TICK + BURST_TICKS - 1 }).lights).toEqual([['fire', STONE]]);
    expect(draw([], { renderTime: TICK + BURST_TICKS })).toMatchObject({ shown: [], lights: [] });
  });

  it('burns on a body alight as long as the pool draws it, wrapped round it, and dies down after', () => {
    const { draw } = fire();
    const man = { id: MAN, components: { Ablaze: { size: 'big', pending: 100, perSecond: 25 } } };
    const standing = drawnGeometry({
      anchorOf: () => FEET,
      boundsOf: () => ({ minX: FEET.x - 10, maxX: FEET.x + 10, minY: FEET.y - 38, maxY: FEET.y }),
      depthOf: () => HOUSE_DEPTH,
    });
    draw([man], { drawn: standing });
    const { shown, lights } = draw([man], { drawn: standing, renderTime: 2 * TICK });
    expect(lights).toEqual([['burningArrow', MAN]]);
    expect(shown.some((sprite) => sprite.zIndex > HOUSE_DEPTH)).toBe(true);
    expect(shown.some((sprite) => sprite.zIndex < HOUSE_DEPTH)).toBe(true);
    expect(draw([], { drawn: standing, renderTime: 2 * TICK + 1 }).shown.length).toBeGreaterThan(0);
    expect(draw([], { drawn: standing, renderTime: 4 * TICK })).toMatchObject({ shown: [], lights: [] });
    expect(draw([man], { drawn: drawnGeometry() })).toMatchObject({ shown: [], lights: [] });
  });

  it('stands straight on a body that walked on unseen and stopped', () => {
    const { draw } = fire();
    const man = { id: MAN, components: { Ablaze: { size: 'big', pending: 100, perSecond: 25 } } };
    const at = (x: number) =>
      drawnGeometry({
        anchorOf: () => ({ x, y: FEET.y }),
        boundsOf: () => ({ minX: x - 10, maxX: x + 10, minY: FEET.y - 38, maxY: FEET.y }),
        depthOf: () => HOUSE_DEPTH,
      });
    draw([man], { drawn: at(FEET.x) });
    draw([man], { drawn: drawnGeometry(), renderTime: 2 * TICK });
    draw([man], { drawn: at(2 * FEET.x), renderTime: 2 * TICK + 1 });
    const { shown } = draw([man], { drawn: at(2 * FEET.x), renderTime: 2 * TICK + 2 });
    expect(shown.length).toBeGreaterThan(0);
    for (const sprite of shown) expect(sprite.skew.x).toBe(0);
  });

  describe('on a building or a vehicle alight', () => {
    const LONG = 20 * TICK;
    const house = {
      id: HOUSE,
      components: { Building: {}, Ablaze: { size: 'big', pending: 100, perSecond: 25 } },
    };
    const standing = drawnGeometry({
      burnSiteOf: () => ({
        ...FEET,
        depth: HOUSE_DEPTH,
        bounds: { minX: FEET.x - 60, maxX: FEET.x + 60, minY: FEET.y - 90, maxY: FEET.y },
        picture: undefined,
        keel: undefined,
      }),
    });

    it('burns before and behind it, lights the ground and dies down once the fire is out', () => {
      const { draw } = fire();
      const { shown, lights } = draw([house], { drawn: standing });
      expect(lights).toEqual([['fire', HOUSE]]);
      expect(shown.some((sprite) => sprite.zIndex > HOUSE_DEPTH)).toBe(true);
      expect(shown.some((sprite) => sprite.zIndex < HOUSE_DEPTH)).toBe(true);
      const spared = { id: HOUSE, components: { Building: {} } };
      expect(draw([spared], { drawn: standing, renderTime: TICK + 1 }).lights).toEqual([['fire', HOUSE]]);
      const out = draw([spared], { drawn: standing, renderTime: TICK + LONG });
      expect(out.lights).toEqual([]);
      expect(draw([spared], { drawn: standing, renderTime: TICK + 3 * LONG }).shown).toEqual([]);
    });

    it('spreads from its first flame while the game is watched', () => {
      const { draw } = fire();
      draw([], { drawn: standing });
      draw([house], { drawn: standing, renderTime: TICK + 1 });
      const caught = draw([house], { drawn: standing, renderTime: TICK + 4 }).shown.length;
      expect(caught).toBeGreaterThan(0);
      let spread = caught;
      for (let time = TICK + 8; time < TICK + LONG; time += 4)
        spread = draw([house], { drawn: standing, renderTime: time }).shown.length;
      expect(spread).toBeGreaterThan(caught);
    });

    describe('among as many others as burn with light and smoke at once', () => {
      const OTHERS = Array.from({ length: 14 }, (_, i) => 50 + i);
      const NEWCOMER = 50 + OTHERS.length;
      const DEPTH_APART = 1000;
      const FAR_PX = 5000;
      const screen = { minX: 0, maxX: 2 * FEET.x, minY: 0, maxY: 2 * FEET.y };
      const alight = (id: number) => ({ id, components: house.components });
      const spared = (id: number) => ({ id, components: { Building: {} } });
      const site = (x: number, depth: number) => ({
        x,
        y: FEET.y,
        depth,
        bounds: { minX: x - 60, maxX: x + 60, minY: FEET.y - 90, maxY: FEET.y },
        picture: undefined,
        keel: undefined,
      });
      const row = (othersX: number) =>
        drawnGeometry({
          burnSiteOf: (ref) => site(ref === NEWCOMER ? FEET.x : othersX, ref * DEPTH_APART),
        });
      const near = { drawn: row(FEET.x), screenViewport: screen };
      const partsOf = (id: number, shown: readonly Container[]): number =>
        shown.filter((sprite) => Math.abs(sprite.zIndex - id * DEPTH_APART) < DEPTH_APART / 2).length;
      const whole = partsOf(NEWCOMER, fire().draw([alight(NEWCOMER)], near).shown);

      it('burns with its flames alone', () => {
        const { shown } = fire().draw([...OTHERS, NEWCOMER].map(alight), near);
        expect(partsOf(NEWCOMER, shown)).toBeGreaterThan(0);
        expect(partsOf(NEWCOMER, shown)).toBeLessThan(whole);
      });

      it('burns whole when they have burned out and are only black', () => {
        const { draw } = fire();
        draw(OTHERS.map(alight), near);
        draw(OTHERS.map(spared), { ...near, renderTime: 5 * TICK });
        const { shown } = draw([...OTHERS.map(spared), alight(NEWCOMER)], { ...near, renderTime: 7 * TICK });
        for (const id of OTHERS) expect(partsOf(id, shown)).toBeGreaterThan(0);
        expect(partsOf(NEWCOMER, shown)).toBe(whole);
      });

      it('burns whole when they burn off screen, though the pool draws them', () => {
        const over = { drawn: row(FAR_PX), screenViewport: screen };
        const { shown } = fire().draw([...OTHERS, NEWCOMER].map(alight), over);
        expect(partsOf(NEWCOMER, shown)).toBe(whole);
      });
    });

    it('goes down over the ruins of one that fell, and shows none the pool does not draw', () => {
      const { draw } = fire();
      draw([house], { drawn: standing });
      const lowest = (nodes: readonly Container[]): number => Math.min(...nodes.map((node) => node.y));
      const stood = lowest(draw([house], { drawn: standing }).shown);
      draw([], { renderTime: TICK + 1 });
      const fallen = draw([], { renderTime: TICK + 20 });
      expect(fallen.shown.length).toBeGreaterThan(0);
      expect(lowest(fallen.shown)).toBeGreaterThan(stood);
      expect(draw([], { renderTime: TICK + LONG }).shown).toEqual([]);
      expect(draw([house], { renderTime: TICK + LONG })).toMatchObject({ shown: [], lights: [] });
    });
  });
});
