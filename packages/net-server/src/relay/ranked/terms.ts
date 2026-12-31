import {
  type OfficialMap,
  type OfficialSettings,
  type RelayReason,
  type RoomSettings,
  rankedRules,
  UNDRAWN_MAP_ID,
} from '@open-northland/net-protocol';
import type { OfficialHost } from '../official-host.js';

/** The seed a ranked room shows until its start draws one. */
const UNDRAWN_SEED = 0;

/** The settings of a ranked room on `map`, or on none yet. */
export function rankedRoomSettings(name: string, speed: number, map: OfficialMap | null): RoomSettings {
  return {
    name,
    world: { kind: 'map', mapId: map?.mapId ?? UNDRAWN_MAP_ID },
    seed: UNDRAWN_SEED,
    rules: rankedRules(map?.peace ?? null),
    speed,
    kickedSeatMode: 'idle',
  };
}

/** The settings a match may be prepared under at `wallMs`, or why none may. */
export function openTerms(
  host: Pick<OfficialHost, 'settings' | 'reachable'>,
  wallMs: number,
): OfficialSettings | RelayReason {
  if (!host.reachable()) return { code: 'rankedUnreachable' };
  const settings = host.settings();
  const open = settings?.accepting === true && (settings.closesAt === null || wallMs < settings.closesAt);
  return open ? settings : { code: 'rankedClosed' };
}

export function poolMap({ pool }: Pick<OfficialSettings, 'pool'>, mapId: string): OfficialMap | null {
  return pool.find((map) => map.mapId === mapId) ?? null;
}

/** The maps one player may strike, so that both together always leave one to draw. */
export function mostVetoes({ vetoes, pool }: Pick<OfficialSettings, 'vetoes' | 'pool'>): number {
  return Math.min(vetoes, Math.floor((pool.length - 1) / 2));
}

/** Whether two settings ask the same of a waiting room: all of them but when new matches stop. */
export function sameTerms(a: OfficialSettings, b: OfficialSettings): boolean {
  const terms = ({ pool, nations, vetoes, speeds }: OfficialSettings) =>
    JSON.stringify([pool, nations, vetoes, speeds]);
  return terms(a) === terms(b);
}
