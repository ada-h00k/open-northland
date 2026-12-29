import { JOB_CIVILIST } from '@open-northland/content/catalog/jobs';
import type { EquipCategory } from '@open-northland/data';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import type { SeatPerson } from '../../../../../src/hud/statistics/seat-people.js';
import { type GearRow, gearRows } from '../../../../../src/hud/statistics/tabs/people/equipment.js';
import { peopleIndex } from '../../../../../src/hud/statistics/tabs/people/jobs.js';
import { seatPerson } from '../../../../support/statistics.js';

const content = sandboxContent();
const index = peopleIndex(content);
const idOf = (rows: readonly { readonly typeId: number; readonly id: string }[], id: string): number => {
  const found = rows.find((r) => r.id === id);
  if (found === undefined) throw new Error(`no '${id}'`);
  return found.typeId;
};
const good = (id: string): number => idOf(content.goods, id);
const job = (id: string): number => idOf(content.jobs, id);

let nextId = 1;
const person = (
  kind: SeatPerson['kind'],
  jobType: number | null,
  held: readonly [EquipCategory, string][] = [],
): SeatPerson =>
  seatPerson(nextId++, { kind, jobType, held: held.map(([slot, id]) => ({ goodType: good(id), slot })) });

const rowOf = (rows: readonly GearRow[], key: string): GearRow | undefined => rows.find((r) => r.key === key);

describe('gearRows', () => {
  it('counts a slot by its goods and its lacks only among the people it serves', () => {
    const toolHolder = person('worker', job('joiner'), [['tool', 'tool_iron']]);
    const joiner = person('worker', job('joiner'));
    const builder = person('worker', job('builder'));
    const scout = person('worker', job('scout'));
    const soldier = person('soldier', job('soldier_spear'), [['weapon', 'spear_iron']]);
    const woman = person('woman', null);
    const rows = gearRows(content, index, [toolHolder, joiner, builder, scout, soldier, woman], () => false);

    const tools = rowOf(rows, 'tool');
    expect(tools?.holders).toEqual([toolHolder.id]);
    expect(tools?.goods).toEqual([{ goodType: good('tool_iron'), holders: 1 }]);
    // The assistant hands no tool to a scout or a soldier, and a woman wears no gear.
    expect(tools?.lacking).toEqual([joiner.id, builder.id]);
    expect(rowOf(rows, 'boots')?.lacking).toEqual([
      toolHolder.id,
      joiner.id,
      builder.id,
      scout.id,
      soldier.id,
    ]);
    expect(rowOf(rows, 'weapon')?.lacking).toEqual([]);
    expect(rowOf(rows, 'armor')?.lacking).toEqual([soldier.id]);
  });

  it("keeps a soldier's food to soldiers and takes his provisions for the food and mead they hold", () => {
    const worker = person('worker', job('joiner'));
    const fed = person('soldier', job('soldier_spear'), [['misc', 'provisions']]);
    const hungry = person('soldier', job('soldier_spear'));
    const stock = new Set([good('mead'), good('food_simple')]);
    const rows = gearRows(content, index, [worker, fed, hungry], (goodType) => stock.has(goodType));

    expect(rowOf(rows, `misc:${good('food_simple')}`)?.lacking).toEqual([hungry.id]);
    expect(rowOf(rows, `misc:${good('mead')}`)?.lacking).toEqual([worker.id, hungry.id]);
  });

  it('counts a carried good missing only where its effect helps', () => {
    const collector = person('worker', job('collector'));
    const carrier = person('worker', job('carrier'));
    const idle = person('civilian', JOB_CIVILIST);
    const spearman = person('soldier', job('soldier_spear'), [['weapon', 'spear_iron']]);
    const archer = person('soldier', job('soldier_bow'), [['weapon', 'bow_long']]);
    const hero = person('hero', null);
    const men = [collector, carrier, idle, spearman, archer];
    const rows = gearRows(content, index, [...men, hero], () => true);
    const lacking = (id: string): readonly number[] | undefined => rowOf(rows, `misc:${good(id)}`)?.lacking;
    const ids = (people: readonly SeatPerson[]): number[] => people.map(({ id }) => id);

    expect(lacking('beer')).toEqual(ids([collector, carrier, idle]));
    expect(lacking('spice')).toEqual(ids(men));
    expect(lacking('balm_heal')).toEqual(ids([...men, hero]));
    expect(lacking('parchment')).toEqual(ids([collector, idle, spearman, archer]));
    expect(lacking('poison')).toEqual(ids([spearman, archer, hero]));
    expect(lacking('potion_agility')).toEqual(ids([spearman]));
    expect(lacking('potion_berserker')).toEqual(ids([spearman]));
    expect(lacking('greek_fire')).toEqual(ids([archer]));
    expect(lacking('javelin')).toEqual(ids([spearman]));
  });

  it('counts nobody past the experience limit as lacking a parchment', () => {
    const novice = person('worker', job('collector'));
    const skilled = { ...person('worker', job('collector')), underExperienceLimit: false };
    const rows = gearRows(content, index, [novice, skilled], () => true);
    expect(rowOf(rows, `misc:${good('parchment')}`)?.lacking).toEqual([novice.id]);
  });

  it('takes one bottle size for the other, and no thrown good for another', () => {
    const healed = person('worker', job('joiner'), [['misc', 'potion_heal_small']]);
    const thrower = person('soldier', job('soldier_spear'), [
      ['weapon', 'spear_iron'],
      ['misc', 'javelin'],
    ]);
    const rows = gearRows(content, index, [healed, thrower], () => true);

    expect(rowOf(rows, `misc:${good('potion_heal_big')}`)?.lacking).toEqual([thrower.id]);
    expect(rowOf(rows, `misc:${good('throwing_axe')}`)?.lacking).toEqual([thrower.id]);
  });
});
