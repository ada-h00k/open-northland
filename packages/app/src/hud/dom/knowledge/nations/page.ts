import { formatMessage, messages } from '@open-northland/i18n';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { SECONDS_PER_TICK } from '../../../knowledge/base.js';
import { combatTargets, landed, perSecond } from '../../../knowledge/combat.js';
import { tribeHeroes, tribeWeapons } from '../../../knowledge/entry-blocks.js';
import { cadenceText, equipEffects, perSecondText, wholeText } from '../../../knowledge/entry-format.js';
import {
  DIFFERENCE_GROUPS,
  housesByHealth,
  nationDifferences,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { nationHoldings, type ScopedEntry } from '../../../knowledge/nations.js';
import {
  type Child,
  dataTable,
  type EntryBlock,
  entryPage,
  fold,
  jobLink,
  links,
  node,
  paragraph,
  section,
  textLink,
  weaponLink,
} from '../entries/parts.js';
import { entryLink, groupRow, healthTable, legend, ruleCell, tableOf, valueCell } from './table.js';

const TABLE_COLUMNS = 3;

const copy = () => messages().knowledge.entry;

/** The nation's character in a few words; none for a nation the texts do not know. */
export function nationTagline({ base }: KnowledgeContext, tribe: number): string | null {
  const slug = base.content.tribes.find((row) => row.typeId === tribe)?.id;
  const lines: Readonly<Record<string, string | undefined>> = copy().nation.taglines;
  return slug === undefined ? null : (lines[slug] ?? null);
}

function differencesBlock(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock {
  const text = copy().nation;
  const rows = nationDifferences(context.base).filter((row) => verdictOf(row, tribe.typeId) !== 'same');
  if (rows.length === 0) return { node: section(text.differences, paragraph(text.none)) };
  const body = DIFFERENCE_GROUPS.flatMap((group) => {
    const held = rows.filter((row) => row.group === group);
    if (held.length === 0) return [];
    return [
      groupRow(text.groups[group], TABLE_COLUMNS),
      ...held.map((row, index) =>
        node(
          'tr',
          '',
          ruleCell(context, row, { note: row.notes.get(tribe.typeId), above: held[index - 1] }),
          node('td', 'kn-num kn-nation-same', row.standard.text),
          valueCell(row.values.get(tribe.typeId), verdictOf(row, tribe.typeId)),
        ),
      ),
    ];
  });
  const head = [
    node('th', '', text.rule),
    node('th', 'kn-num', text.standard),
    node('th', 'kn-num', tribe.name),
  ];
  return { node: section(text.differences, legend(), tableOf('kn-nations--page', head, body)) };
}

/** What a good does for its bearer, then who else has the entry. */
function holdingNotes({ base }: KnowledgeContext, { ref, nations }: ScopedEntry, tribe: number): string[] {
  const equip = ref.kind === 'good' ? base.goodById.get(ref.id)?.equip : null;
  const effects = equip == null ? [] : equipEffects(equip, (ticks) => ticks * SECONDS_PER_TICK);
  const others = nations.filter((nation) => nation.typeId !== tribe).map((nation) => nation.name);
  return [
    ...(equip?.thrown === undefined ? [] : [messages().hud.goodEffect.thrown]),
    ...effects,
    ...(others.length === 0 ? [] : [formatMessage(copy().nation.ownAlso, { names: others.join(', ') })]),
  ];
}

function holdingsBlocks(context: KnowledgeContext, tribe: KnowledgeTribe): readonly (EntryBlock | null)[] {
  const text = copy().nation;
  const { own, lacks } = nationHoldings(context.base, tribe.typeId);
  const list = (title: string, entries: readonly ScopedEntry[], told: boolean): EntryBlock | null => {
    if (entries.length === 0) return null;
    const items: readonly Child[] = entries.map((entry) => {
      const notes = told ? holdingNotes(context, entry, tribe.typeId) : [];
      return node(
        'li',
        '',
        entryLink(context, entry.ref),
        ...notes.map((note) => node('p', 'kn-nation-note', note)),
      );
    });
    return { node: section(title, node('ul', 'kn-nation-list', ...items)), side: true };
  };
  return [list(text.own, own, true), list(text.lacks, lacks, false)];
}

function heroesBlock(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock | null {
  const heroes = tribeHeroes(context.base, tribe.typeId).flatMap((row) =>
    row.jobType === null || row.jobName === null ? [] : [jobLink(context, row.jobType, row.jobName)],
  );
  if (heroes.length === 0) return null;
  return { node: section(copy().nation.heroes, links(heroes)), side: true };
}

function weaponFold(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock | null {
  const text = copy();
  const targets = combatTargets(context.base);
  const bare = targets[0];
  const plate = targets.find((target) => target.id === 'plate');
  if (bare === undefined || plate === undefined) return null;
  const rows = tribeWeapons(context.base, tribe.typeId).map((weapon) => {
    const open = landed(weapon, bare);
    const armoured = landed(weapon, plate);
    return {
      label: weaponLink(context, weapon),
      cells: [
        { text: wholeText(open), heat: open },
        { text: wholeText(armoured), heat: armoured },
        { text: cadenceText(weapon) },
        { text: perSecondText(open, weapon), heat: perSecond(open, weapon) ?? 0 },
      ],
    };
  });
  const table = dataTable(
    [
      { title: text.table.weapon },
      { title: text.weapon.noArmour },
      { title: text.nation.plate },
      { title: text.strip.cadence, extra: true },
      { title: text.strip.perSecond, extra: true },
    ],
    rows,
  );
  return { node: fold(text.nation.fullTable, table) };
}

function healthFold(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock | null {
  const count = housesByHealth(context.base).length;
  if (count === 0) return null;
  const title = formatMessage(copy().nation.buildingHealth, { count });
  return { node: fold(title, healthTable(context, tribe.typeId)) };
}

/** One nation: every rule it plays otherwise with both numbers, and what only it has. */
export function renderNation(context: KnowledgeContext, tribe: KnowledgeTribe): HTMLElement {
  const text = copy();
  return entryPage(
    {
      picture: tribeEmblem(tribe.typeId, 'kn-nation-emblem'),
      title: tribe.name,
      kicker: nationTagline(context, tribe.typeId) ?? text.kicker.tribe,
    },
    [
      ...holdingsBlocks(context, tribe),
      differencesBlock(context, tribe),
      healthFold(context, tribe),
      weaponFold(context, tribe),
      heroesBlock(context, tribe),
      {
        node: section(
          text.good.seeAlso,
          links([
            textLink('article:nations', text.nation.compare),
            textLink('article:heroes', text.articles.heroes),
          ]),
        ),
        side: true,
      },
    ],
  );
}
