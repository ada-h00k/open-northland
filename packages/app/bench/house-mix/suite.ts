import { VIKING } from '@open-northland/content/catalog/buildings';
import { CIVILIZATIONS } from '@open-northland/content/catalog/civilizations';
import { OBSERVER_SEAT, type PeaceMinutes } from '@open-northland/lockstep';

/** A match of the suite, every listed seat played by the computer. */
export interface SuiteMatch {
  readonly mapId: string;
  /** The nation each seat plays, by seat. */
  readonly nations: ReadonlyMap<number, number>;
  /** The `?map=` search the match boots from. */
  readonly search: string;
}

/** The seats settle in peace up to here and are counted as it ends, so no war has razed a town yet. */
export const MEASURED_MINUTE: PeaceMinutes = 90;
const SEED = 7;

/**
 * Maps of two to eight towns with their seats, the largest first so the last matches to finish are short ones.
 * A map fits when every listed seat settles under a peace. One with attackers of its own does not, since no
 * peace binds them, nor one that hands out its towns by a fight.
 */
const MAPS: readonly (readonly [mapId: string, seats: readonly number[]])[] = [
  ['diamentowa_dolina', [0, 1, 2, 3, 4, 5, 6, 7]],
  ['piramida_skarbow', [0, 2, 3, 4, 5, 6, 7, 8]],
  ['magiczny_las', [0, 1, 2, 3, 4, 5]],
  ['walhalla', [0, 1, 2, 3, 4, 5]],
  ['wyspy_polnocy', [0, 1, 2, 3, 4, 5]],
  ['krwawa_rzeka', [0, 1, 2, 3, 4, 5]],
  ['arabskie_wyspy_wolna_gra_mieszana', [0, 1, 2, 3, 4]],
  ['flagomania_1_0_01', [0, 1, 2, 3]],
  ['multiplayer_001_militar', [0, 1, 2, 3]],
  ['multiplayer_002_ressourcen', [0, 1, 2, 3]],
  ['multiplayer_008_militar', [0, 1, 2, 3]],
  ['specjalna_forteca', [0, 1, 2, 3]],
  ['specjalna_mosty_na_rzece', [0, 1, 2, 3]],
  ['w_oku_niepewnosci', [0, 1, 2, 3]],
  ['walka_niekonczace', [0, 1, 2, 3]],
  ['ciezka_wspolpraca', [0, 1, 2, 3]],
  ['battle_for_the_four_hills_multiplayer', [0, 1, 2, 3]],
  ['kraina_tysisca_jezior_1_1', [0, 1, 2]],
  ['the_lake_of_the_mists', [0, 1, 2]],
  ['oczy_weza', [0, 1]],
  ['burza_przybzezna_1_2', [0, 1]],
  ['krol_przeleczy', [0, 1]],
  ['plytkie_brody_1_1', [0, 1]],
  ['samotna_gora', [0, 1]],
  ['wody_nilu', [0, 1]],
];

/** Every map once, the nations going round the seats from one map to the next, so each gets as many towns and
 *  no fixed seat. */
export function suiteMatches(): readonly SuiteMatch[] {
  let dealt = 0;
  return MAPS.map(([mapId, seats]) => {
    const nations = new Map(
      seats.map((seat) => [seat, CIVILIZATIONS[dealt++ % CIVILIZATIONS.length] ?? VIKING]),
    );
    const search = new URLSearchParams({
      map: mapId,
      player: OBSERVER_SEAT,
      computer: seats.join(','),
      tribes: [...nations].map(([seat, nation]) => `${seat}:${nation}`).join(','),
      peace: `${MEASURED_MINUTE}`,
      seed: `${SEED}`,
    });
    return { mapId, nations, search: search.toString() };
  });
}
