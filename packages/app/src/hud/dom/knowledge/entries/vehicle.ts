import { formatMessage, messages } from '@open-northland/i18n';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeVehicle, KnowledgeVehicleClass } from '@open-northland/world-view/knowledge/model';
import { buildingCost, SECONDS_PER_TICK } from '../../../knowledge/base.js';
import { COMBAT_TARGETS, landed, stepSeconds } from '../../../knowledge/combat.js';
import {
  VEHICLE_BLOCKS,
  type VehicleBlock,
  vehicleHolds,
  vehicleWeapon,
} from '../../../knowledge/entry-blocks.js';
import { cadenceText, rangeText, speedText, wholeText } from '../../../knowledge/entry-format.js';
import { fireFacts } from './fire-table.js';
import { makingFacts } from './good.js';
import {
  articleLinks,
  buildingPicture,
  type Child,
  chipBlock,
  type EntryBlock,
  entryPage,
  factList,
  filledFacts,
  goodHead,
  goodLinks,
  jobLink,
  links,
  nationChip,
  originBlock,
  paragraph,
  section,
} from './parts.js';

const copy = () => messages().knowledge.entry;

/** `passengers` ride beside the commander. */
function purposeOf(vehicleClass: KnowledgeVehicleClass, passengers: number): string {
  const text = copy().vehicle;
  if (vehicleClass === 'ship') return text.purposeShip;
  return vehicleClass === 'siege'
    ? formatMessage(text.purposeSiege, { crew: passengers + 1 })
    : text.purposeCart;
}

/** The fire the shots of `vehicle` strike with, if they fly alight. */
const burningShotsOf = ({ base }: KnowledgeContext, { id }: KnowledgeVehicle) =>
  base.content.vehicles.find((row) => row.id === id)?.burningShots;

function numbersBlock(context: KnowledgeContext, vehicle: KnowledgeVehicle): EntryBlock {
  const text = copy();
  const row = text.vehicle;
  const tribe = context.tribe();
  const numbers = vehicle.tribes[String(tribe)] ?? vehicle;
  const humanTicks = stepSeconds(0) / SECONDS_PER_TICK;
  const holds = vehicleHolds(vehicle);
  const weapon = vehicleWeapon(context.base, vehicle, tribe);
  const building = COMBAT_TARGETS.find((target) => target.id === 'building');
  const commander: Child =
    vehicle.commanderJob === null || vehicle.commander === null
      ? null
      : jobLink(context, vehicle.commanderJob, vehicle.commander);
  const rows: (readonly [string, Child])[] = [
    ...(holds.cargo ? ([[row.cargo, String(vehicle.stockSlots)]] as const) : []),
    ...(holds.passengers ? ([[row.passengers, String(numbers.passengerSlots)]] as const) : []),
    [row.health, wholeText(numbers.hitpoints)],
    ...(commander === null ? [] : ([[row.commander, commander]] as const)),
    [row.speed, speedText(numbers.moveTicks, humanTicks)],
    ...(weapon === undefined || building === undefined
      ? []
      : ([
          [row.damage, wholeText(landed(weapon, building))],
          [text.strip.cadence, cadenceText(weapon)],
          [text.strip.range, rangeText(weapon)],
        ] as const)),
  ];
  return { node: section(row.numbers, factList(rows)), side: true };
}

function buildBlock(context: KnowledgeContext, vehicle: KnowledgeVehicle): EntryBlock | null {
  const text = copy().vehicle;
  const yard = context.base.buildingById.get(vehicle.id);
  const good = context.base.goodById.get(vehicle.id);
  if (yard === undefined) return null;
  return {
    node: section(
      text.build,
      links(goodLinks(context, buildingCost(yard, context.tribe()))),
      good === undefined ? null : makingFacts(context, good),
    ),
  };
}

export function renderVehicle(context: KnowledgeContext, vehicle: KnowledgeVehicle): HTMLElement {
  const text = copy();
  const good = context.base.goodById.get(vehicle.id);
  const yard = context.base.buildingById.get(vehicle.id);
  const help = good?.help ?? yard?.help ?? null;
  const burning = burningShotsOf(context, vehicle);
  const render = (block: VehicleBlock): EntryBlock | null => {
    switch (block) {
      case 'status':
        return chipBlock(nationChip(context, { kind: 'vehicle', id: vehicle.id }));
      case 'purpose':
        return {
          node: section(
            text.vehicle.purpose,
            paragraph(purposeOf(vehicle.vehicleClass, vehicle.passengerSlots)),
            burning === undefined ? null : paragraph(filledFacts(context, text.vehicle.purposeFire)),
            ...fireFacts(burning),
          ),
        };
      case 'numbers':
        return numbersBlock(context, vehicle);
      case 'build':
        return buildBlock(context, vehicle);
      case 'links':
        return articleLinks(context, null, [
          'vehicles',
          ...(vehicle.vehicleClass === 'siege' ? (['catapult'] as const) : []),
        ]);
      case 'origin':
        return originBlock(help);
    }
  };
  // The yard's picture is the vehicle as the shown tribe draws it; the good's icon is one tribe's.
  const picture = yard === undefined ? null : buildingPicture(context, yard);
  const head =
    good === undefined || picture !== null
      ? { picture, title: good?.name ?? vehicle.name, kicker: text.kicker.vehicle }
      : goodHead(context, good, text.kicker.vehicle);
  return entryPage(head, VEHICLE_BLOCKS.map(render));
}
