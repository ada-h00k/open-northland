import { VIKING } from '@open-northland/content/catalog/buildings';
import { formatMessage, messages } from '@open-northland/i18n';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeTribe } from '@open-northland/world-view/knowledge/model';
import { parseInline } from '../../../knowledge/articles.js';
import { COMBAT_TARGETS, clipSeconds, landed, perSecond } from '../../../knowledge/combat.js';
import { tribeWeapons } from '../../../knowledge/entry-blocks.js';
import { perSecondText, preciseSecondsText, wholeText } from '../../../knowledge/entry-format.js';
import {
  DIFFERENCE_GROUPS,
  type HouseMeasure,
  type NationDifference,
  nationDifferences,
  verdictOf,
} from '../../../knowledge/nation-differences/index.js';
import { armourSubject } from '../../../knowledge/nation-differences/subjects.js';
import { mechanicsOf } from '../../../knowledge/nation-mechanics.js';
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
import { goodEffects } from './effects.js';
import { houseFold, towersSection } from './houses.js';
import { entryLink, groupRow, mechanicLink, plainCell, ruleRows, tableOf, valueCell } from './table.js';

const TABLE_COLUMNS = 3;

const copy = () => messages().knowledge.entry;

interface NationStory {
  readonly lead: string;
  readonly lines: readonly string[];
}

const nationSlug = ({ base }: KnowledgeContext, tribe: number): string | undefined =>
  base.content.tribes.find((row) => row.typeId === tribe)?.id;

/** What the nation is made to be good at; null for one the texts do not know. */
export function nationDomains(context: KnowledgeContext, tribe: number): string | null {
  const domains: Readonly<Record<string, string | undefined>> = copy().nation.domains;
  return domains[nationSlug(context, tribe) ?? ''] ?? null;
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
  const { base } = context;
  const text = copy().nation;
  const rows = nationDifferences(base).filter((row) => verdictOf(row, typeId) !== 'same');
  if (rows.length === 0) return { node: section(text.differences, paragraph(text.none)) };
  // The Vikings are the measure of the others; their own page sets them against the rest.
  const viking = base.tribes.find((tribe) => tribe.typeId === VIKING && typeId !== VIKING);
  const table = {
    columns: TABLE_COLUMNS,
    cells: (row: NationDifference) => [
      plainCell(viking === undefined ? row.standard : row.values.get(VIKING)),
      valueCell(context, row, typeId),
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
  const head = [
    node('th', '', text.rule),
    node('th', 'kn-num', viking?.name ?? text.others),
    node('th', 'kn-num', name),
  ];
  return {
    node: section(text.differences, tableOf('kn-nations--page', head, body)),
  };
}

/** Who the nation is, where its traits come from and what they mean in play. */
function storyBlock(context: KnowledgeContext, tribe: number): EntryBlock | null {
  const text = copy().nation;
  const stories: Readonly<Record<string, NationStory | undefined>> = text.stories;
  const story = stories[nationSlug(context, tribe) ?? ''];
  if (story === undefined) return null;
  const linked = (line: string): readonly Child[] =>
    parseInline(line).map((part) =>
      'text' in part ? part.text : textLink(`${part.kind}:${part.id}`, part.label),
    );
  const lines = story.lines.map((line) => node('li', '', ...linked(line)));
  return { node: section(null, paragraph(story.lead), node('ul', 'kn-nation-story', ...lines)) };
}

/** What a good does, then who else has the entry. */
function holdingNotes({ base }: KnowledgeContext, { ref, nations }: ScopedEntry, tribe: number): string[] {
  const text = copy().nation;
  const good = ref.kind === 'good' ? base.goodById.get(ref.id) : undefined;
  const effects = good === undefined ? [] : goodEffects(base, good);
  const others = nations.filter((nation) => nation.typeId !== tribe).map((nation) => nation.name);
  const shared =
    nations.length === base.tribes.length
      ? text.forAll
      : formatMessage(text.ownAlso, { names: others.join(', ') });
  return [...(effects.length === 0 ? [] : [effects.join(' · ')]), ...(others.length === 0 ? [] : [shared])];
}

function holdingsBlocks(context: KnowledgeContext, tribe: KnowledgeTribe): readonly (EntryBlock | null)[] {
  const text = copy().nation;
  const { goods, own, lacks } = nationHoldings(context.base, tribe.typeId);
  const list = (title: string, entries: readonly ScopedEntry[], told: boolean): EntryBlock | null => {
    if (entries.length === 0) return null;
    const items: readonly Child[] = entries.map((entry) => {
      const notes = told ? holdingNotes(context, entry, tribe.typeId) : [];
      return node(
        'li',
        '',
        entryLink(context, entry.ref),
        told ? mechanicLink(context, entry.ref) : null,
        ...notes.map((note) => node('p', 'kn-nation-note', note)),
      );
    });
    return { node: section(title, node('ul', 'kn-nation-list', ...items)), side: true };
  };
  return [list(text.unique.goods, goods, true), list(text.own, own, true), list(text.lacks, lacks, false)];
}

function weaponFold(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock | null {
  const text = copy();
  const targets = COMBAT_TARGETS;
  const bare = targets[0];
  const plate = targets.find((target) => target.id === 'plate');
  if (bare === undefined || plate === undefined) return null;
  const rows = tribeWeapons(context.base, tribe.typeId).map((weapon) => {
    const open = landed(weapon, bare);
    const armoured = landed(weapon, plate);
    const seconds = clipSeconds(weapon);
    return {
      label: weaponLink(context, weapon, tribe.typeId),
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
      { title: text.nation.rows.cadence, extra: true },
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
  tribe: KnowledgeTribe,
): EntryBlock | null {
  const houses = houseFold(context, measure, tribe);
  return houses === null ? null : { node: houses };
}

function towersBlock(context: KnowledgeContext, tribe: KnowledgeTribe): EntryBlock | null {
  const towers = towersSection(context, [tribe]);
  return towers === null ? null : { node: towers };
}

/** One nation: every rule it plays otherwise with both numbers, and what only it has. */
export function renderNation(context: KnowledgeContext, tribe: KnowledgeTribe): HTMLElement {
  const text = copy();
  return entryPage(
    {
      picture: tribeEmblem(tribe.typeId, 'kn-nation-emblem'),
      title: tribe.name,
      kicker: nationDomains(context, tribe.typeId) ?? text.kicker.tribe,
    },
    [
      storyBlock(context, tribe.typeId),
      { node: section(null, paragraph(textLink('article:nations', text.nation.compare))) },
      ...holdingsBlocks(context, tribe),
      differencesBlock(context, tribe),
      towersBlock(context, tribe),
      housesBlock(context, 'cost', tribe),
      housesBlock(context, 'health', tribe),
      housesBlock(context, 'ground', tribe),
      weaponFold(context, tribe),
      {
        node: section(
          text.good.seeAlso,
          links([
            ...mechanicsOf(context.base, context.base.buildings, tribe.typeId).map((id) =>
              textLink(`article:${id}`, text.articles[id]),
            ),
            textLink('article:damage', text.articles.damage),
            textLink('article:trades', text.articles.trades),
          ]),
        ),
        side: true,
      },
    ],
  );
}
