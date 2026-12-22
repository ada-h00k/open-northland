import { formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { SECONDS_PER_TICK } from '../../../knowledge/base.js';
import { clipSeconds, combatTargets, landed, perSecond } from '../../../knowledge/combat.js';
import { tribeWeapons } from '../../../knowledge/entry-blocks.js';
import {
  amountText,
  equipDurability,
  equipEffects,
  perSecondText,
  preciseSecondsText,
  wholeText,
} from '../../../knowledge/entry-format.js';
import {
  DIFFERENCE_GROUPS,
  type HouseMeasure,
  type NationDifference,
  nationDifferences,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { armourSubject, goodSubject } from '../../../knowledge/nation-differences/subjects.js';
import { nationHoldings, type ScopedEntry } from '../../../knowledge/nations.js';
import {
  type Child,
  dataTable,
  type EntryBlock,
  entryPage,
  fold,
  links,
  node,
  paragraph,
  section,
  textLink,
  weaponLink,
} from '../entries/parts.js';
import { entryLink, groupRow, houseFold, legend, ruleRows, tableOf, valueCell } from './table.js';

const TABLE_COLUMNS = 3;

const copy = () => messages().knowledge.entry;

/** `lines`' own text for the nation; null for one the texts do not know. */
function nationText(
  { base }: KnowledgeContext,
  tribe: number,
  lines: Readonly<Record<string, string | undefined>>,
): string | null {
  const slug = base.content.tribes.find((row) => row.typeId === tribe)?.id;
  return slug === undefined ? null : (lines[slug] ?? null);
}

/** The nation's character in a few words. */
export const nationTagline = (context: KnowledgeContext, tribe: number): string | null =>
  nationText(context, tribe, copy().nation.taglines);

/** How the nation plays, over the way to the other four. */
function leadBlock(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock {
  const text = copy().nation;
  const lead = nationText(context, tribe.typeId, text.leads);
  return {
    node: section(
      null,
      lead === null ? null : paragraph(lead),
      paragraph(textLink('article:nations', text.compare)),
    ),
  };
}

/** The other targets the nation's blow differs on, each with the standard blow and its own. */
function targetsFold(row: NationDifference, tribe: number): HTMLElement | null {
  const lines = row.folded.flatMap((target) => {
    const own = target.values.get(tribe);
    const verdict = verdictOf(target, tribe);
    if (own === undefined || verdict === 'same') return [];
    const change = own.change === undefined ? '' : ` (${own.change})`;
    return [
      node('dt', '', target.label),
      node('dd', '', `${target.standard.text} → `, node('b', `kn-nation-${verdict}`, own.text + change)),
    ];
  });
  if (lines.length === 0) return null;
  return fold(copy().nation.otherTargets, node('dl', 'kn-nation-targets', ...lines));
}

function differencesBlock(context: KnowledgeContext, { name, typeId }: KnowledgeTribe): EntryBlock {
  const text = copy().nation;
  const rows = nationDifferences(context.base).filter((row) => verdictOf(row, typeId) !== 'same');
  if (rows.length === 0) return { node: section(text.differences, paragraph(text.none)) };
  const table = {
    columns: TABLE_COLUMNS,
    cells: (row: NationDifference) => [
      node('td', 'kn-num kn-nation-same', row.standard.text),
      valueCell(row.values.get(typeId), verdictOf(row, typeId)),
    ],
    note: (row: NationDifference) => row.notes.get(typeId),
    folded: (row: NationDifference) => targetsFold(row, typeId),
  };
  const body = DIFFERENCE_GROUPS.flatMap((group) => {
    const held = rows.filter((row) => row.group === group);
    return held.length === 0
      ? []
      : [groupRow(text.groups[group], TABLE_COLUMNS), ...ruleRows(context, held, table)];
  });
  const head = [node('th', '', text.rule), node('th', 'kn-num', text.standard), node('th', 'kn-num', name)];
  return {
    node: section(text.differences, legend(text.restForNation), tableOf('kn-nations--page', head, body)),
  };
}

/** What a good does for its bearer or its keeper, then who else has the entry. */
function holdingNotes({ base }: KnowledgeContext, { ref, nations }: ScopedEntry, tribe: number): string[] {
  const text = copy().nation;
  const good = ref.kind === 'good' ? base.goodById.get(ref.id) : undefined;
  const equip = good?.equip ?? null;
  const thrown = equip?.thrown?.damage[String(systems.ARMOR_MATERIAL.NONE)];
  const lasts = equip === null ? null : equipDurability(equip);
  const effects = [
    ...(thrown === undefined
      ? []
      : [messages().hud.goodEffect.thrown, formatMessage(text.thrownDamage, { damage: wholeText(thrown) })]),
    ...(equip === null ? [] : equipEffects(equip, (ticks) => ticks * SECONDS_PER_TICK)),
    ...(lasts === null ? [] : [lasts]),
  ];
  const yielded = (good?.slaughterYield ?? []).map(
    ({ goodType, amount }) => `${goodSubject(base, goodType).text} ${amountText(amount)}`,
  );
  const others = nations.filter((nation) => nation.typeId !== tribe).map((nation) => nation.name);
  return [
    ...(effects.length === 0 ? [] : [effects.join(' · ')]),
    ...(yielded.length === 0 ? [] : [formatMessage(text.slaughter, { goods: yielded.join(', ') })]),
    ...(others.length === 0 ? [] : [formatMessage(text.ownAlso, { names: others.join(', ') })]),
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

function weaponFold(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock | null {
  const text = copy();
  const targets = combatTargets(context.base);
  const bare = targets[0];
  const plate = targets.find((target) => target.id === 'plate');
  if (bare === undefined || plate === undefined) return null;
  const rows = tribeWeapons(context.base, tribe.typeId).map((weapon) => {
    const open = landed(weapon, bare);
    const armoured = landed(weapon, plate);
    const seconds = clipSeconds(weapon);
    return {
      label: weaponLink(context, weapon),
      cells: [
        { text: wholeText(open), heat: open },
        { text: wholeText(armoured), heat: armoured },
        { text: seconds === null ? '-' : preciseSecondsText(seconds) },
        { text: perSecondText(open, weapon), heat: perSecond(open, weapon) ?? 0 },
      ],
    };
  });
  const table = dataTable(
    [
      { title: text.table.weapon },
      { title: text.nation.rows.bareDamage },
      { title: formatMessage(text.nation.rows.damage, { target: armourSubject(context.base, plate).text }) },
      { title: text.strip.cadence, extra: true },
      { title: text.strip.perSecond, extra: true },
    ],
    rows,
  );
  const folded = fold(text.nation.fullTable, table);
  folded.classList.add('kn-nation-weapons');
  return { node: folded };
}

function housesBlock(
  context: KnowledgeContext,
  measure: HouseMeasure,
  { typeId }: KnowledgeTribe,
): EntryBlock | null {
  const houses = houseFold(context, measure, typeId);
  return houses === null ? null : { node: houses };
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
      leadBlock(context, tribe),
      ...holdingsBlocks(context, tribe),
      differencesBlock(context, tribe),
      housesBlock(context, 'health', tribe),
      housesBlock(context, 'ground', tribe),
      weaponFold(context, tribe),
      {
        node: section(
          text.good.seeAlso,
          links([
            textLink('article:heroes', text.articles.heroes),
            textLink('article:damage', text.articles.damage),
            textLink('article:trades', text.articles.trades),
          ]),
        ),
        side: true,
      },
    ],
  );
}
