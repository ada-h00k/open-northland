import { halfCellToScreen } from '@open-northland/render';
import { components, positionOfNode } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { type Ent, snapshotOf } from '../../../../../world/test/support/snapshot.js';
import {
  createOrderPaths,
  type OrderPathDeps,
} from '../../../../src/view/unit-controls/orders/order-paths.js';

const NODE_WIDTH = 200;
const OWN_SEAT = 0;
const OTHER_SEAT = 1;
const DEPS = { content: sandboxContent(), nodeWidth: NODE_WIDTH };

const node = (hx: number, hy: number): number => hy * NODE_WIDTH + hx;
const move = (x: number, y: number) => ({ kind: 'moveUnit', x, y });
const strike = (target: number) => ({ kind: 'attackUnit', target });

/** A settler walking to `goal` with `orders` waiting behind the walk. */
const walker = (id: number, goal: number, orders: readonly unknown[], owner = OWN_SEAT): Ent => ({
  id,
  components: {
    Settler: { jobType: 1 },
    Owner: { player: owner },
    Position: positionOfNode(id, 0),
    PlayerOrder: {},
    MoveGoal: { cell: goal },
    ...(orders.length > 0 ? { OrderQueue: { orders, owner } } : {}),
  },
});
const enemy = (id: number, hx: number, hy: number): Ent => ({
  id,
  components: { Settler: { jobType: 1 }, Owner: { player: OTHER_SEAT }, Position: positionOfNode(hx, hy) },
});

const pathsOf = (entities: readonly Ent[], ids: readonly number[], deps: OrderPathDeps = DEPS) =>
  createOrderPaths(deps)(snapshotOf(entities), new Set(ids), OWN_SEAT);

describe('createOrderPaths', () => {
  it('runs from the order under way down the queue, passing over an order without a place', () => {
    const world = [
      walker(1, node(20, 10), [move(40, 10), { kind: 'orderNeed', need: 'hunger' }, strike(9)]),
      enemy(9, 60, 30),
    ];
    expect(pathsOf(world, [1])).toMatchObject([
      {
        unit: 1,
        stops: [
          { ...halfCellToScreen(20, 10), kind: 'move' },
          { ...halfCellToScreen(40, 10), kind: 'move' },
          { ...halfCellToScreen(60, 30), kind: 'attack' },
        ],
      },
    ]);
  });

  it('draws nothing for a lone order or for the units of another seat', () => {
    const world = [walker(1, node(20, 10), []), walker(2, node(20, 10), [move(40, 10)], OTHER_SEAT)];
    expect(pathsOf(world, [1, 2])).toEqual([]);
  });

  it('keeps the last leg until its order is done, and drops it for a new lone order', () => {
    const paths = createOrderPaths(DEPS);
    const stopsNow = (unit: Ent) =>
      paths(snapshotOf([unit]), new Set([1]), OWN_SEAT).map((path) => path.stops);
    stopsNow(walker(1, node(20, 10), [move(40, 10)]));
    expect(stopsNow(walker(1, node(40, 10), []))).toEqual([[{ ...halfCellToScreen(40, 10), kind: 'move' }]]);
    expect(stopsNow(walker(1, node(90, 60), []))).toEqual([]);
    expect(stopsNow(walker(1, node(40, 10), []))).toEqual([]);
  });

  it('forgets a finished queue, so a later lone order beside its end draws nothing', () => {
    const paths = createOrderPaths(DEPS);
    const stopsNow = (unit: Ent) => paths(snapshotOf([unit]), new Set([1]), OWN_SEAT);
    const idle: Ent = { id: 1, components: { Settler: { jobType: 1 }, Position: positionOfNode(40, 10) } };
    stopsNow(walker(1, node(20, 10), [move(40, 10)]));
    expect(stopsNow(idle)).toEqual([]);
    expect(stopsNow(walker(1, node(42, 10), []))).toEqual([]);
  });

  it('takes the last strike up again once the fog lifts off its target', () => {
    let visible = false;
    const paths = createOrderPaths({ ...DEPS, visibleTile: () => visible });
    const stopsNow = (unit: Ent) =>
      paths(snapshotOf([unit, enemy(9, 60, 30)]), new Set([1]), OWN_SEAT).flatMap((path) => path.stops);
    const striking: Ent = {
      id: 1,
      components: {
        Settler: { jobType: 1 },
        Owner: { player: OWN_SEAT },
        Position: positionOfNode(20, 10),
        AttackOrder: { target: 9 },
      },
    };
    stopsNow(walker(1, node(20, 10), [strike(9)]));
    expect(stopsNow(striking)).toEqual([]);
    visible = true;
    expect(stopsNow(striking)).toEqual([{ ...halfCellToScreen(60, 30), kind: 'attack' }]);
  });

  it('marks what is done to a target apart from walks and strikes, up to a fetch that names no place', () => {
    const COW = 9;
    const cow: Ent = { id: COW, components: { Livestock: {}, Position: positionOfNode(60, 30) } };
    const claim = { kind: 'claimAnimal', animal: COW };
    const equip = { kind: 'equipGood' };
    const paths = createOrderPaths(DEPS);
    const stopsNow = (unit: Ent) =>
      paths(snapshotOf([unit, cow]), new Set([1]), OWN_SEAT).flatMap((path) => path.stops);
    expect(stopsNow(walker(1, node(20, 10), [claim, equip]))).toEqual([
      { ...halfCellToScreen(20, 10), kind: 'move' },
      { ...halfCellToScreen(60, 30), kind: 'task' },
    ]);
    const fetching: Ent = {
      id: 1,
      components: {
        Settler: { jobType: 1 },
        Owner: { player: OWN_SEAT },
        Position: positionOfNode(60, 30),
        EquipOrder: { issuer: 'player' },
        MoveGoal: { cell: node(80, 30) },
      },
    };
    expect(stopsNow(fetching)).toEqual([{ ...halfCellToScreen(80, 30), kind: 'task' }]);
  });

  it('gives units sent by the same clicks one path through the middle of their places', () => {
    const world = [
      walker(1, node(19, 10), [move(39, 10), move(39, 60)]),
      walker(2, node(21, 10), [move(41, 10), move(41, 60)]),
      // Already past the first point.
      walker(3, node(40, 10), [move(40, 60)]),
    ];
    const paths = pathsOf(world, [1, 2, 3]);
    expect(paths).toHaveLength(1);
    expect(paths[0]?.stops).toEqual([
      { ...halfCellToScreen(20, 10), kind: 'move' },
      { ...halfCellToScreen(40, 10), kind: 'move' },
      { ...halfCellToScreen(40, 60), kind: 'move' },
    ]);
  });

  it('counts civilians who took no attack to the band they march with', () => {
    const attack = { kind: 'attackMoveUnit', x: 40, y: 60 };
    const world = [walker(1, node(19, 10), [move(39, 10)]), walker(2, node(21, 10), [move(41, 10), attack])];
    expect(pathsOf(world, [1, 2]).map((path) => path.stops)).toEqual([
      [
        { ...halfCellToScreen(20, 10), kind: 'move' },
        { ...halfCellToScreen(40, 10), kind: 'move' },
        { ...halfCellToScreen(40, 60), kind: 'attack' },
      ],
    ]);
  });

  it('leaves a march a map script ordered undrawn', () => {
    const march = { points: [20, 40].map((hx) => ({ hx, hy: 10 })) };
    const unit = walker(1, node(20, 10), []);
    expect(pathsOf([{ ...unit, components: { ...unit.components, RouteMarch: march } }], [1])).toEqual([]);
  });

  it('keeps units on different routes apart', () => {
    const world = [walker(1, node(20, 10), [move(40, 60)]), walker(2, node(120, 10), [move(40, 60)])];
    expect(pathsOf(world, [1, 2]).map((path) => path.unit)).toEqual([1, 2]);
  });

  it('follows a docking ship from its shore point to its queued strike', () => {
    const ship: Ent = {
      id: 3,
      components: {
        Vehicle: { task: 'docks', mooring: { hx: 20, hy: 10 }, heldGoal: null, attack: null, march: null },
        VehicleDrive: { from: null, progress: 0 },
        VehicleRoute: { nodes: [{ hx: 16, hy: 10 }] },
        Owner: { player: OWN_SEAT },
        Position: positionOfNode(4, 4),
        VehicleOrderQueue: {
          orders: [
            { kind: 'unloadPeople' },
            { kind: 'attackWithVehicle', target: { kind: 'ground', hx: 40, hy: 10 } },
          ],
          owner: OWN_SEAT,
        },
      },
    };
    expect(pathsOf([ship], [3])[0]?.stops).toEqual([
      { ...halfCellToScreen(20, 10), kind: 'move' },
      { ...halfCellToScreen(40, 10), kind: 'attack' },
    ]);
  });

  it('does not point at a moving target the fog hides', () => {
    const world = [walker(1, node(20, 10), [strike(9)]), enemy(9, 60, 30)];
    const hidden = pathsOf(world, [1], { ...DEPS, visibleTile: () => false });
    expect(hidden[0]?.stops).toEqual([{ ...halfCellToScreen(20, 10), kind: 'move' }]);
  });

  it('does not point at a target who hides', () => {
    const target = enemy(9, 60, 30);
    const hiding = {
      ...target,
      components: { ...target.components, Hiding: { seenBy: components.playerBit(OTHER_SEAT) } },
    };
    const stops = pathsOf([walker(1, node(20, 10), [strike(9)]), hiding], [1])[0]?.stops;
    expect(stops).toEqual([{ ...halfCellToScreen(20, 10), kind: 'move' }]);
  });
});
