import { formatMessage, messages } from '@open-northland/i18n';
import { button, element, setHidden, write } from '@open-northland/ui/parts/dom';
import { type DropdownEntry, dropdownControl } from '@open-northland/ui/parts/dropdown';
import { createSegmented } from '@open-northland/ui/parts/segmented';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import type { KnowledgeWeapon } from '@open-northland/world-view/knowledge/model';
import {
  type BlowResult,
  type CalculatorState,
  HIT_SIDES,
  type HitSide,
  type TargetKind,
  weaponFor,
} from '../../../../knowledge/calculator.js';
import { isCatapult } from '../../../../knowledge/combat.js';
import { formatFactNumber } from '../../../../knowledge/facts/reader.js';
import {
  armourDropdown,
  checkbox,
  experienceSlider,
  field,
  SELECT_SKIN,
  sideTitle,
  tribeDropdown,
  type Update,
  weaponDropdown,
} from './controls.js';

const TARGET_KINDS: readonly TargetKind[] = ['person', 'animal', 'building', 'vehicle'];

/** A row a person holds: neither a building's shot, which has no clip, nor a war vehicle's. */
const carried = (weapon: KnowledgeWeapon): boolean => weapon.clipTicks !== null && !isCatapult(weapon);

export function targetPanel(
  context: KnowledgeContext,
  read: () => CalculatorState,
  update: Update,
): { readonly element: HTMLElement; refresh(result: BlowResult | undefined): void } {
  const { base } = context;
  const copy = messages().knowledge.mechanics;
  const host = element('section', 'kn-calc__side');
  const pickers = element('div', 'kn-calc__pickers');
  const setTarget = (change: Partial<CalculatorState['target']>): void => {
    const state = read();
    update({ ...state, target: { ...state.target, ...change } });
  };
  const activeWeapon = (): string => {
    const { target } = read();
    return weaponFor(base, target.tribe, target.weapon)?.id ?? '';
  };
  const kinds = createSegmented(TARGET_KINDS, copy.targetKind, (kind) => {
    setTarget({ kind, health: null });
    paintKinds();
    fillPickers();
  });
  function paintKinds(): void {
    const names = copy.targetKinds;
    kinds.update(
      {
        person: { label: names.person },
        animal: { label: names.animal },
        building: { label: names.building },
        vehicle: { label: names.vehicle },
      },
      read().target.kind,
    );
  }
  function fillPickers(): void {
    const { target } = read();
    const list = <T extends string>(
      label: string,
      entries: readonly DropdownEntry<T>[],
      active: T,
      pick: (id: T) => void,
    ): HTMLElement => {
      const control = dropdownControl<T>({
        label,
        className: SELECT_SKIN,
        entries,
        active,
        onPick: (id) => {
          control.setActive(id);
          pick(id);
        },
      });
      return field(label, control.root);
    };
    if (target.kind === 'person') {
      const armour = field(
        copy.armourLabel,
        armourDropdown(context, copy.armourLabel, target.armour, (id) => setTarget({ armour: id })).root,
      );
      const pair = element('div', 'kn-calc__pair kn-calc__pair--check');
      pair.append(
        armour,
        checkbox(copy.defenseAmulet, target.defense, (defense) => setTarget({ defense })).host,
      );
      const experience = experienceSlider(
        target.points,
        (points) => setTarget({ points }),
        'taken',
        copy.targetPointsLabel,
      );
      const held = element('div', 'kn-calc__pair');
      held.append(
        field(
          copy.targetTribe,
          tribeDropdown(context, copy.targetTribe, target.tribe, (tribe) => {
            setTarget({ tribe });
            fillPickers();
          }).root,
        ),
        field(
          copy.targetWeapon,
          weaponDropdown(context, target.tribe, activeWeapon(), (weapon) => setTarget({ weapon }), carried)
            .root,
        ),
      );
      pickers.replaceChildren(held, pair, field(copy.targetPointsLabel, experience.host));
    } else if (target.kind === 'animal') {
      pickers.replaceChildren(
        list(
          copy.targetKinds.animal,
          base.animals.map((a) => ({ id: String(a.tribe), label: a.name })),
          String(target.animal),
          (id) => setTarget({ animal: Number(id), health: null }),
        ),
      );
    } else if (target.kind === 'building') {
      const pair = element('div', 'kn-calc__pair');
      pair.append(
        list(
          copy.targetKinds.building,
          base.buildings.filter((b) => b.canFall).map((b) => ({ id: b.id, label: b.name })),
          target.building,
          (building) => setTarget({ building, health: null }),
        ),
        field(
          copy.buildingTribe,
          tribeDropdown(context, copy.buildingTribe, target.tribe, (tribe) =>
            setTarget({ tribe, health: null }),
          ).root,
        ),
      );
      pickers.replaceChildren(pair);
    } else {
      const pair = element('div', 'kn-calc__pair');
      pair.append(
        list(
          copy.targetKinds.vehicle,
          base.vehicles.map((v) => ({ id: v.id, label: v.name })),
          target.vehicle,
          (vehicle) => setTarget({ vehicle, health: null }),
        ),
        field(
          copy.vehicleTribe,
          tribeDropdown(context, copy.vehicleTribe, target.vehicleTribe, (vehicleTribe) =>
            setTarget({ vehicleTribe, health: null }),
          ).root,
        ),
      );
      pickers.replaceChildren(pair);
    }
  }
  const sides = createSegmented(HIT_SIDES, copy.dialLabel, (side) => {
    const state = read();
    update({ ...state, attacker: { ...state.attacker, side } });
  });
  const sideNote = element('small', 'kn-calc__note');
  const paintSides = (enabled: boolean): void => {
    const option = (side: HitSide) => ({ label: copy.directions[side], enabled });
    sides.update(
      { front: option('front'), backSide: option('backSide'), behind: option('behind') },
      read().attacker.side,
    );
    write(sideNote, enabled ? '' : copy.dialOff);
    setHidden(sideNote, enabled);
  };
  const health = element('input', 'kn-calc__health');
  health.type = 'number';
  health.min = '1';
  health.setAttribute('aria-label', copy.healthLabel);
  health.addEventListener('input', () => {
    const typed = health.valueAsNumber;
    setTarget({ health: Number.isFinite(typed) ? typed : null });
  });
  const full = element('span', 'kn-calc__full');
  const reset = button('on-button');
  write(reset, copy.healthFull);
  reset.addEventListener('click', () => setTarget({ health: null }));
  const healthRow = element('div', 'kn-calc__healthrow');
  healthRow.append(health, full, reset);
  paintKinds();
  fillPickers();
  const sideBox = element('div', 'kn-calc__sidebox');
  sideBox.append(sides.element, sideNote);
  const lower = element('div', 'kn-calc__pair');
  lower.append(field(copy.dialLabel, sideBox), field(copy.healthLabel, healthRow));
  host.append(sideTitle(copy.targetTitle), kinds.element, pickers, lower);
  return {
    element: host,
    refresh(result): void {
      const { target } = read();
      const fullHealth = result?.target.fullHealth ?? 0;
      health.max = String(fullHealth);
      if (document.activeElement !== health || target.health === null) {
        health.value = String(target.health ?? fullHealth);
      }
      write(full, formatMessage(copy.healthOf, { full: formatFactNumber(fullHealth) }));
      setHidden(reset, target.health === null);
      paintSides(result?.target.combat.person ?? true);
    },
  };
}
