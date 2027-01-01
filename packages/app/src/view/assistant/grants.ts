import { type AssistantGrantGroup, components, type PlayerCommand } from '@open-northland/sim';
import {
  type AssistantGrantId,
  GIVE_SWITCH_GOODS,
  GIVE_SWITCH_IDS,
  type GiveSwitchId,
  GRANT_IDS,
} from '@open-northland/world/game/assistant-grant-ids';
import type { SessionHost } from '@open-northland/world/session/index';
import type { AssistantSwitchesSeam } from '../../hud/dom/assistant-window/index.js';

/** The switches that map to no good: each flips one sim assistant switch. */
type SimSwitchId = Exclude<AssistantGrantId, GiveSwitchId>;
const SIM_SWITCH_COMMANDS: Readonly<
  Record<
    SimSwitchId,
    | 'setAssistantUpgradeTools'
    | 'setAssistantPostGraduates'
    | 'setAssistantMoveFlags'
    | 'setAssistantFoundFamilies'
    | 'setAssistantPractice'
  >
> = {
  upgradeTools: 'setAssistantUpgradeTools',
  postGraduates: 'setAssistantPostGraduates',
  moveFlags: 'setAssistantMoveFlags',
  foundFamilies: 'setAssistantFoundFamilies',
  practiseTrades: 'setAssistantPractice',
};
const isSimSwitch = (id: AssistantGrantId): id is SimSwitchId => id in SIM_SWITCH_COMMANDS;

interface GrantGoodsContent {
  readonly goods: ReadonlyArray<{
    readonly typeId: number;
    readonly id: string;
    readonly equip?: { readonly companyHoldSeconds?: number | undefined } | undefined;
  }>;
}

interface GrantContent extends GrantGoodsContent {
  readonly tribes: ReadonlyArray<{ readonly typeId: number; readonly practiceHouses: readonly number[] }>;
}

/** A give switch's goods the content has, in switch order; a switch with none reads OFF and writes nothing. */
function resolveGrantGoods(content: GrantGoodsContent): ReadonlyMap<GiveSwitchId, readonly number[]> {
  const byId = new Map(content.goods.map((g) => [g.id, g.typeId]));
  const give = new Map<GiveSwitchId, readonly number[]>();
  for (const id of GIVE_SWITCH_IDS) {
    const goods = GIVE_SWITCH_GOODS[id].flatMap((slug) => {
      const typeId = byId.get(slug);
      return typeId === undefined ? [] : [typeId];
    });
    if (goods.length > 0) give.set(id, goods);
  }
  return give;
}

interface MakerContent extends GrantGoodsContent {
  readonly tribes: ReadonlyArray<{
    readonly typeId: number;
    readonly jobEnables: ReadonlyArray<{ readonly kind: string; readonly targetId: number }>;
  }>;
}

/** Whether a seat building as `buildTribes` makes one of `goods`: whether one of those nations has a job
 *  that enables it. Goods no job enables, such as food, are every nation's. */
export function goodsMadeBy(
  content: MakerContent,
  buildTribes: () => readonly number[],
): (goods: readonly number[]) => boolean {
  const makers = new Map<number, Set<number>>();
  for (const tribe of content.tribes) {
    for (const edge of tribe.jobEnables) {
      if (edge.kind !== 'good') continue;
      makers.set(edge.targetId, (makers.get(edge.targetId) ?? new Set()).add(tribe.typeId));
    }
  }
  return (goods) => {
    const tribes = goods.flatMap((good) => [...(makers.get(good) ?? [])]);
    return tribes.length === 0 || buildTribes().some((tribe) => tribes.includes(tribe));
  };
}

/** The ids of every good a seat building as `buildTribes` makes; the same set until those nations change. */
export function madeGoodsOf(
  content: MakerContent,
  buildTribes: () => readonly number[],
): () => ReadonlySet<string> {
  const made = goodsMadeBy(content, buildTribes);
  let key: string | null = null;
  let ids: ReadonlySet<string> = new Set();
  return () => {
    const tribes = buildTribes().join();
    if (tribes !== key) {
      key = tribes;
      ids = new Set(content.goods.filter(({ typeId }) => made([typeId])).map(({ id }) => id));
    }
    return ids;
  };
}

/** {@link goodsMadeBy} for the goods of a give switch. */
export function giveSwitchMadeBy(
  content: MakerContent,
  buildTribes: () => readonly number[],
): (id: GiveSwitchId) => boolean {
  const goodsOf = resolveGrantGoods(content);
  const made = goodsMadeBy(content, buildTribes);
  return (id) => made(goodsOf.get(id) ?? []);
}

/** Live assistant switch seam for the seat `player` names, read on every call so a spectator's
 *  window follows its watched seat; no seat (null, the whole map) reads every switch OFF. The practice
 *  switch is offered only while that seat's nation (`tribeOf`) has a practice house. A read-only
 *  spectator session (`writable: false`) rejects every write, so the window never echoes a command
 *  the sim would drop. A give switch reads ON while every good it grants is granted, and a group as
 *  receiving it while none of those goods is withheld from that group. */
export function assistantGrantsSeam(
  host: Pick<
    SessionHost,
    | 'assistantGrants'
    | 'assistantPairGrants'
    | 'assistantWithheldGrants'
    | 'assistantUpgradesTools'
    | 'assistantPostsGraduates'
    | 'assistantMovesFlags'
    | 'assistantFoundsFamilies'
    | 'assistantPractisesTrades'
  >,
  content: GrantContent,
  player: () => number | null,
  tribeOf: (player: number) => number,
  enqueue: (command: PlayerCommand) => void,
  writable: () => boolean = () => true,
): AssistantSwitchesSeam {
  const grantGoods = resolveGrantGoods(content);
  const companyDraughts = new Set(
    content.goods.filter((g) => g.equip?.companyHoldSeconds !== undefined).map((g) => g.typeId),
  );
  return {
    servesSoldiers: (id) => !(grantGoods.get(id) ?? []).some((goodType) => companyDraughts.has(goodType)),
    read: () => {
      const seat = player();
      const granted = new Set(seat === null ? [] : host.assistantGrants(seat));
      const on = (id: AssistantGrantId): boolean => {
        if (seat === null) return false;
        if (id === 'upgradeTools') return host.assistantUpgradesTools(seat);
        if (id === 'postGraduates') return host.assistantPostsGraduates(seat);
        if (id === 'moveFlags') return host.assistantMovesFlags(seat);
        if (id === 'foundFamilies') return host.assistantFoundsFamilies(seat);
        if (id === 'practiseTrades') return host.assistantPractisesTrades(seat);
        const goods = grantGoods.get(id);
        return goods?.every((goodType) => granted.has(goodType)) ?? false;
      };
      return Object.fromEntries(GRANT_IDS.map((id) => [id, on(id)])) as Record<AssistantGrantId, boolean>;
    },
    set: (id, enabled) => {
      const seat = player();
      if (!writable() || seat === null) return false;
      if (isSimSwitch(id)) {
        enqueue({ kind: SIM_SWITCH_COMMANDS[id], player: seat, enabled });
        return true;
      }
      const goods = grantGoods.get(id);
      if (goods === undefined) return false;
      for (const goodType of goods) enqueue({ kind: 'setAssistantGrant', player: seat, goodType, enabled });
      return true;
    },
    readUnits: (id) => {
      const seat = player();
      const pairs = seat === null ? [] : host.assistantPairGrants(seat);
      return grantGoods.get(id)?.every((goodType) => pairs.includes(goodType)) === true
        ? components.PAIR_GRANT_UNITS
        : 1;
    },
    setUnits: (id, units) => {
      const seat = player();
      if (!writable() || seat === null) return false;
      const goods = grantGoods.get(id);
      if (goods === undefined) return false;
      const enabled = units > 0;
      for (const goodType of goods) {
        enqueue({
          kind: 'setAssistantGrant',
          player: seat,
          goodType,
          enabled,
          ...(enabled ? { units } : {}),
        });
      }
      return true;
    },
    offered: (id) => {
      if (id !== 'practiseTrades') return true;
      const seat = player();
      if (seat === null) return false;
      const tribe = tribeOf(seat);
      return content.tribes.some((row) => row.typeId === tribe && row.practiceHouses.length > 0);
    },
    readAudiences: () => {
      const seat = player();
      const withheld = seat === null ? null : host.assistantWithheldGrants(seat);
      const audienceOf = (id: GiveSwitchId): readonly AssistantGrantGroup[] => {
        const goods = grantGoods.get(id) ?? [];
        return components.ASSISTANT_GRANT_GROUPS.filter(
          (group) => !goods.some((goodType) => withheld?.[group].includes(goodType) === true),
        );
      };
      return Object.fromEntries(GIVE_SWITCH_IDS.map((id) => [id, audienceOf(id)])) as Record<
        GiveSwitchId,
        readonly AssistantGrantGroup[]
      >;
    },
    setAudience: (id, groups) => {
      const seat = player();
      if (!writable() || seat === null) return false;
      const goods = grantGoods.get(id);
      if (goods === undefined) return false;
      for (const goodType of goods) {
        enqueue({ kind: 'setAssistantGrantAudience', player: seat, goodType, groups: [...groups] });
      }
      return true;
    },
  };
}
