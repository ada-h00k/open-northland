import { type Command, MAX_UNIT_MEMBER_ACTIONS, MAX_UNIT_ORDER_MEMBERS } from '../../core/commands/index.js';

/** A group order that stands for one ordinary order to each of its members. */
export type MemberwiseOrder = Extract<
  Command,
  {
    kind:
      | 'setVehicleStanceGroup'
      | 'moveVehicleGroup'
      | 'attackWithVehicleGroup'
      | 'unitActionGroup'
      | 'unitOrdersGroup'
      | 'moveUnitGroup'
      | 'attackMoveUnitGroup'
      | 'attackUnitGroup'
      | 'setStanceGroup'
      | 'setRegenerationGroup';
  }
>;

/** The orders `command` gives its members, in their order; none when it names more members, or more
 *  actions for one of them, than an order may. */
export function memberOrders(command: MemberwiseOrder): readonly Command[] {
  if (command.members.length > MAX_UNIT_ORDER_MEMBERS) return [];
  switch (command.kind) {
    case 'setVehicleStanceGroup': {
      const { stance } = command;
      return command.members.map(({ entity }) => ({ kind: 'setVehicleStance', vehicle: entity, stance }));
    }
    case 'moveVehicleGroup': {
      const how = {
        ...(command.attackMove ? { attackMove: true } : {}),
        ...(command.patrol ? { patrol: true } : {}),
        ...queuedLike(command),
      };
      return command.members.map(({ entity, x, y }) => ({
        kind: 'moveVehicle',
        vehicle: entity,
        x,
        y,
        ...how,
      }));
    }
    case 'attackWithVehicleGroup': {
      const how = { target: command.target, ...queuedLike(command) };
      return command.members.map(({ entity }) => ({ kind: 'attackWithVehicle', vehicle: entity, ...how }));
    }
    case 'unitActionGroup':
      return command.members.map(({ entity }) => ({ ...command.action, entity }));
    case 'unitOrdersGroup':
      if (command.members.some(({ actions }) => actions.length > MAX_UNIT_MEMBER_ACTIONS)) return [];
      return command.members.flatMap(({ entity, actions }) =>
        actions.map((action) => ({ ...action, entity })),
      );
    case 'moveUnitGroup':
    case 'attackMoveUnitGroup': {
      const kind = command.kind === 'moveUnitGroup' ? 'moveUnit' : 'attackMoveUnit';
      const how = {
        ...('patrol' in command && command.patrol ? { patrol: true } : {}),
        ...queuedLike(command),
      };
      return command.members.map((member) => ({ kind, ...member, ...how }));
    }
    case 'attackUnitGroup': {
      const how = {
        target: command.target,
        ...queuedLike(command),
        ...(command.assault ? { assault: true } : {}),
      };
      return command.members.map(({ entity }) => ({ kind: 'attackUnit', entity, ...how }));
    }
    case 'setStanceGroup':
      return command.members.map(({ entity }) => ({ kind: 'setStance', entity, mode: command.mode }));
    case 'setRegenerationGroup':
      return command.members.map(({ entity }) => ({
        kind: 'setRegeneration',
        entity,
        enabled: command.enabled,
      }));
  }
}

/** The `queued` mark of a Shift-clicked group order, absent on any other. */
function queuedLike(command: { readonly queued?: boolean }): { readonly queued?: true } {
  return command.queued ? { queued: true } : {};
}
