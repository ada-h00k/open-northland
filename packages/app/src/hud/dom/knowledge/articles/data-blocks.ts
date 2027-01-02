import { isMilitaryJob } from '@open-northland/content/catalog/jobs';
import { bcp47Tag, formatMessage, messages } from '@open-northland/i18n';
import type { ArticleDataBlock } from '@open-northland/i18n/knowledge/article';
import { systems } from '@open-northland/sim';
import { element, setStyleVar, write } from '@open-northland/ui/parts/dom';
import { goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { createSegmented } from '@open-northland/ui/parts/segmented';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeGood, KnowledgeWeapon } from '@open-northland/world-view/knowledge/model';
import { buildingHitpoints } from '../../../knowledge/base.js';
import { weaponGroups, weaponLabel } from '../../../knowledge/calculator.js';
import {
  type BlowModifiers,
  type CombatTarget,
  HIT_DIRECTION,
  HUMAN_HITPOINTS,
  hitsToKill,
  landed,
  NO_MODIFIERS,
  perSecond,
  targetName,
  WEAPON_TABLE_TARGETS,
} from '../../../knowledge/combat.js';
import { cadenceText, rangeText, requirementText, secondsText } from '../../../knowledge/entry-format.js';
import { formatFactNumber, lessonSeconds } from '../../../knowledge/facts/reader.js';
import { mostShared } from '../../../knowledge/nation-differences/model.js';
import { nationsBlock } from '../nations/comparison.js';
import { towersTable } from '../nations/houses.js';
import { goLink, goodCell, goodMark, listBlock, NO_VALUE, plainTable, tableBlock } from './blocks.js';
import { checkbox } from './calculator/controls.js';

const SECONDS_DIGITS = 1;
const MATRIX_ICON_PX = 24;
const HEAT_DIGITS = 2;

type Metric = 'damage' | 'dps' | 'hits';
const METRICS: readonly Metric[] = ['damage', 'hits', 'dps'];
const DIRECTIONS = ['front', 'backSide', 'behind'] as const;
type Direction = (typeof DIRECTIONS)[number];
const POINT_STOPS = ['0', '50', '100'] as const;
type PointStop = (typeof POINT_STOPS)[number];

interface MatrixState {
  metric: Metric;
  direction: Direction;
  points: PointStop;
  strength: boolean;
  defense: boolean;
  heroes: boolean;
}

/** Per window, so the table's settings survive leaving the article and coming back. */
const matrices = new WeakMap<KnowledgeContext, MatrixState>();

function matrixState(context: KnowledgeContext): MatrixState {
  const held = matrices.get(context);
  if (held !== undefined) return held;
  const fresh: MatrixState = {
    metric: 'damage',
    direction: 'front',
    points: '0',
    strength: false,
    defense: false,
    heroes: false,
  };
  matrices.set(context, fresh);
  return fresh;
}

const blowOf = (state: MatrixState): BlowModifiers => ({
  ...NO_MODIFIERS,
  direction: HIT_DIRECTION[state.direction],
  points: Number(state.points),
  strength: state.strength,
  defense: state.defense,
});

function cellValue(
  weapon: KnowledgeWeapon,
  target: CombatTarget,
  state: MatrixState,
): { readonly value: number | null; readonly text: string } {
  const damage = landed(weapon, target, blowOf(state));
  if (state.metric === 'damage') return { value: damage, text: formatFactNumber(damage) };
  if (state.metric === 'hits') {
    const hits = target.person ? hitsToKill(damage) : null;
    return hits === null ? { value: null, text: '-' } : { value: 1 / hits, text: formatFactNumber(hits) };
  }
  const rate = perSecond(damage, weapon);
  return rate === null ? { value: 0, text: '-' } : { value: rate, text: formatFactNumber(Math.round(rate)) };
}

function matrixTable(context: KnowledgeContext, state: MatrixState): HTMLElement {
  const { base, art } = context;
  const copy = messages().knowledge.mechanics;
  const targets = WEAPON_TABLE_TARGETS;
  const groups = weaponGroups(base, context.tribe(), state.heroes);
  const peak = new Map(
    targets.map((target) => [
      target.id,
      Math.max(0, ...groups.flatMap((g) => g.weapons.map((w) => cellValue(w, target, state).value ?? 0))),
    ]),
  );
  const table = element('table', 'kn-table kn-table--matrix');
  const head = element('tr', '');
  const heading = (label: string, className: string): HTMLTableCellElement => {
    const cell = element('th', className);
    write(cell, label);
    return cell;
  };
  head.append(
    heading(copy.matrixWeapon, ''),
    heading(copy.matrixRange, 'kn-num kn-matrix__aux'),
    heading(copy.matrixCadence, 'kn-num kn-matrix__aux'),
  );
  for (const target of targets) {
    const cell = element('th', 'kn-num', target.good === null ? '' : goodIconMarkup(MATRIX_ICON_PX));
    const frame = cell.querySelector<HTMLElement>('.on-good__frame');
    if (frame !== null && target.good !== null) art.goodIcon(frame, target.good, MATRIX_ICON_PX);
    const name = element('span', '');
    write(name, targetName(target));
    cell.append(name);
    head.append(cell);
  }
  const thead = element('thead', '');
  thead.append(head);
  const body = element('tbody', '');
  for (const group of groups) {
    const title = element('tr', 'kn-table__group');
    const titleCell = element('th', '');
    titleCell.colSpan = targets.length + 3;
    write(titleCell, copy.weaponGroups[group.id]);
    title.append(titleCell);
    body.append(title);
    for (const weapon of group.weapons) {
      const row = element('tr', '');
      const name = heading(weaponLabel(weapon), '');
      name.scope = 'row';
      row.append(name, cellOf(rangeText(weapon)), cellOf(cadenceText(weapon)));
      for (const target of targets) {
        const { value, text } = cellValue(weapon, target, state);
        const top = peak.get(target.id) ?? 0;
        const cell = element('td', 'kn-num kn-heat');
        setStyleVar(cell, '--heat', (value === null || top === 0 ? 0 : value / top).toFixed(HEAT_DIGITS));
        write(cell, text);
        row.append(cell);
      }
      body.append(row);
    }
  }
  table.append(thead, body);
  return table;
}

function cellOf(text: string): HTMLElement {
  const cell = element('td', 'kn-num kn-dim kn-matrix__aux');
  write(cell, text);
  return cell;
}

function matrix(context: KnowledgeContext): HTMLElement {
  const copy = messages().knowledge.mechanics;
  const state = matrixState(context);
  const host = element('div', 'kn-block');
  const slot = element('div', 'kn-matrix');
  const refresh = (): void => slot.replaceChildren(matrixTable(context, state));

  const metric = createSegmented(METRICS, copy.matrixShow, (key) => {
    state.metric = key;
    paint();
    refresh();
  });
  const direction = createSegmented(DIRECTIONS, copy.dialLabel, (key) => {
    state.direction = key;
    paint();
    refresh();
  });
  const points = createSegmented(POINT_STOPS, copy.pointsLabel, (key) => {
    state.points = key;
    paint();
    refresh();
  });
  function paint(): void {
    metric.update(
      {
        damage: { label: copy.matrixMetric.damage },
        hits: { label: copy.matrixMetric.hits },
        dps: { label: copy.matrixMetric.dps },
      },
      state.metric,
    );
    direction.update(
      {
        front: { label: copy.directions.front },
        backSide: { label: copy.directions.backSide },
        behind: { label: copy.directions.behind },
      },
      state.direction,
    );
    points.update({ '0': { label: '0' }, '50': { label: '50' }, '100': { label: '100' } }, state.points);
  }
  paint();
  const field = (label: string, control: HTMLElement): HTMLElement => {
    const row = element('div', 'kn-controls__field');
    row.append(label, control);
    return row;
  };
  const controls = element('div', 'kn-controls');
  controls.append(
    field(copy.matrixShow, metric.element),
    field(copy.dialLabel, direction.element),
    field(copy.pointsLabel, points.element),
    checkbox(copy.strengthAmulet, state.strength, (on) => {
      state.strength = on;
      refresh();
    }).host,
    checkbox(copy.defenseAmulet, state.defense, (on) => {
      state.defense = on;
      refresh();
    }).host,
    checkbox(copy.heroes, state.heroes, (on) => {
      state.heroes = on;
      refresh();
    }).host,
  );
  const foot = element('p', 'kn-foot');
  write(foot, formatMessage(copy.matrixFoot, { hitpoints: formatFactNumber(HUMAN_HITPOINTS) }));
  host.append(controls, slot, foot);
  refresh();
  return host;
}

function armour(context: KnowledgeContext): HTMLElement {
  const { base } = context;
  const copy = messages().knowledge.mechanics;
  const rows = base.armor.flatMap((row) => {
    const good = row.goodType === null ? undefined : base.goodByType.get(row.goodType);
    return good === undefined ? [] : [[goodCell(context, good.id), row.weight]];
  });
  return plainTable([copy.armourName, copy.armourWeight], rows);
}

/** Links to `goods` as a list in the reader's language. */
const goodList = (goods: readonly KnowledgeGood[]): string =>
  new Intl.ListFormat(bcp47Tag(), { type: 'conjunction', style: 'narrow' }).format(goods.map(goodMark));

/** Every good a hero may put in his bag, in one sentence. */
function heroBag(context: KnowledgeContext): HTMLElement {
  const { base } = context;
  const goods = base.goods.filter((good) => systems.heroMayCarry(base.content, good.typeId));
  const text = formatMessage(messages().knowledge.mechanics.heroBag, { goods: goodList(goods) });
  return listBlock('ul', 'kn-steps', [text], { context });
}

function jobs({ base }: KnowledgeContext): HTMLElement {
  const copy = messages().knowledge.mechanics;
  // A soldier's kind follows the weapon he takes and a hero is found, never taught, so neither shows one.
  const rows = base.jobs.filter((j) => j.requirements.length > 0 && !isMilitaryJob(j.typeId));
  const course = mostShared(
    rows.flatMap((j) =>
      j.requirements.flatMap((r) => (r.route === 'train' ? (lessonSeconds(base, r.amount) ?? []) : [])),
    ),
  );
  return plainTable(
    [copy.jobName, copy.jobRequirement],
    rows.map((job) => {
      const need = job.requirements.find((r) => r.route === 'need');
      return [goLink(`job:${job.id}`, job.name), need === undefined ? '-' : requirementText(need)];
    }),
    course === undefined
      ? ''
      : formatMessage(copy.jobSchoolFoot, { seconds: formatFactNumber(course, SECONDS_DIGITS) }),
  );
}

function homes(context: KnowledgeContext): HTMLElement {
  const copy = messages().knowledge.mechanics;
  return plainTable(
    [copy.homeLevel, copy.homeFamilies, copy.homeFurnished, copy.homeLarder, copy.health],
    context.base.buildings
      .filter((b) => b.kind === 'home')
      .map((b) => [
        goLink(`building:${b.id}`, b.name),
        b.homeSize,
        b.furnishedFamilies > 0
          ? formatMessage(copy.homeFurnishedExtra, { count: b.furnishedFamilies })
          : '-',
        b.stock[0]?.capacity ?? NO_VALUE,
        buildingHitpoints(b, context.tribe()) ?? NO_VALUE,
      ]),
  );
}

/** How long the school's courses take, shortest first, each with the goods it teaches; those that take no longer
 *  than their trade alone stand under one name. */
function courses(context: KnowledgeContext): HTMLElement {
  const { content, goods, tribes } = context.base;
  const copy = messages().knowledge.mechanics;
  const pointsOf = (tribe: number, target: 'good' | 'job', type: number | undefined): number | undefined =>
    type === undefined ? undefined : systems.schoolCoursePoints(content, tribe, target, type, null);
  // A course costs the same in every nation that holds it.
  const taught = goods.flatMap((good) => {
    const nation = tribes.find(({ typeId }) => pointsOf(typeId, 'good', good.typeId) !== undefined)?.typeId;
    if (nation === undefined) return [];
    const points = pointsOf(nation, 'good', good.typeId) ?? 0;
    const trade = systems.schoolMethodJob(content, nation, good.typeId, null);
    return [{ good, points, basic: points === pointsOf(nation, 'job', trade) }];
  });
  const lengths = [...new Set(taught.map(({ points }) => points))].sort((a, b) => a - b);
  const rows = lengths.flatMap((points) => {
    const time = secondsText(lessonSeconds(context.base, points) ?? 0);
    const course = taught.filter((row) => row.points === points);
    const named = course.filter(({ basic }) => !basic);
    return [
      ...(course.some(({ basic }) => basic) ? [[copy.courseBasic, time]] : []),
      ...(named.length === 0 ? [] : [[goodList(named.map(({ good }) => good)), time]]),
    ];
  });
  return tableBlock({ head: [copy.courseName, copy.courseTime], rows, num: [1] }, { context });
}

/** What a bazaar at rest pays for a unit and asks for one, and how fast sales wear the price down. */
function market(context: KnowledgeContext): HTMLElement {
  const { base } = context;
  const copy = messages().knowledge.mechanics;
  const rules = base.buildings.find((house) => house.row.market !== undefined)?.row.market;
  if (rules === undefined) return element('div', 'kn-block');
  return plainTable(
    [copy.marketGood, copy.marketSale, copy.marketPurchase, copy.marketDepth],
    rules.goods.flatMap((row) => {
      const good = base.goodByType.get(row.goodType);
      if (good === undefined) return [];
      return [
        [
          goodCell(context, good.id),
          row.sellable ? systems.marketSellPrice(row, 0) : NO_VALUE,
          systems.marketBuyPrice(rules, row, 0),
          row.sellable ? row.depth : NO_VALUE,
        ],
      ];
    }),
    copy.marketFoot,
  );
}

const PERCENT = 100;

/** The table's rows: round work counts up to full experience. */
const EXPERIENCE_ROWS = 10;
const EXPERIENCE_WORKS: readonly number[] = Array.from(
  { length: EXPERIENCE_ROWS },
  (_, row) => ((row + 1) * systems.EXPERIENCE_MASTERY_WORKS) / EXPERIENCE_ROWS,
);

function experience(): HTMLElement {
  const copy = messages().knowledge.mechanics;
  return plainTable(
    [copy.expPoints, copy.expPercent, copy.expPace, copy.expExtra],
    EXPERIENCE_WORKS.map((works) => {
      const percent = systems.experiencePercent(works * systems.EXPERIENCE_XP_PER_WORK);
      const extra = systems.experienceBonusTenths(percent) / systems.OUTPUT_TENTHS_PER_UNIT;
      return [
        works,
        `${percent}%`,
        formatMessage(copy.expTimes, { times: formatFactNumber(1 + percent / PERCENT) }),
        formatMessage(copy.expPieces, { amount: formatFactNumber(extra) }),
      ];
    }),
  );
}

const DATA_BLOCKS: Readonly<Record<ArticleDataBlock, (context: KnowledgeContext) => HTMLElement>> = {
  armour,
  courses,
  experience,
  heroBag,
  homes,
  jobs,
  market,
  matrix,
  nations: nationsBlock,
  towers: (context) => towersTable(context) ?? element('div', 'kn-block'),
};

export function renderDataBlock(context: KnowledgeContext, name: ArticleDataBlock): HTMLElement {
  return DATA_BLOCKS[name](context);
}
