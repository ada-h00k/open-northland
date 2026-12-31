import type { WielderSounds } from '@open-northland/audio';
import { BYZANTINE, CIVILIZATIONS } from '../catalog/civilizations.js';
import { JOB_SOLDIER_BROADSWORD, JOB_SOLDIER_CROSSBOW, JOB_SOLDIER_SWORD } from '../catalog/jobs.js';

/** The swing groups the sword soldiers' attack clips cue before the blow. */
const GROUP_SWORD_SHORT_SWING = 'Weapon Sword Short';
const GROUP_SWORD_LONG_SWING = 'Weapon Sword Long';

/** A mace blow, one of four CC0 clips per hit (notice in public/licenses). */
const MACE_BLOW = [
  '/audio/mace-hit-1.ogg',
  '/audio/mace-hit-2.ogg',
  '/audio/mace-hit-3.ogg',
  '/audio/mace-hit-4.ogg',
];
/** A mace's heavy swing, CC0 (notice in public/licenses). */
const MACE_SWING = ['/audio/mace-swing.ogg'];

/** The long bow's string and arrow groups, which the crossbow's attack clips cue: the arrow as the bolt
 *  leaves, the string twice while the bow is drawn again. */
const GROUP_BOW_LONG_STRING = 'Weapon Bow Long';
const GROUP_BOW_LONG_ARROW = 'Weapon Bow Long Arrow';

/** A crossbow's shot and the latch of its loading, CC0 (notice in public/licenses). */
const CROSSBOW_SHOT = [
  '/audio/crossbow-shot-1.flac',
  '/audio/crossbow-shot-2.flac',
  '/audio/crossbow-shot-3.flac',
];
const CROSSBOW_LOAD = ['/audio/crossbow-load-1.flac', '/audio/crossbow-load-2.flac'];

/**
 * Settlers that sound with app clips instead of the bank's. Project choice, not the original's: both
 * Byzantine sword soldiers swing a mace, so they swing and strike as steel on a body rather than with
 * the sword their weapon row and clip name, and every nation's crossbowman sounds a crossbow rather than
 * the long bow his clip names.
 */
export const WIELDER_SOUNDS: readonly WielderSounds[] = [
  {
    tribe: BYZANTINE,
    job: JOB_SOLDIER_SWORD,
    blow: MACE_BLOW,
    cues: { [GROUP_SWORD_SHORT_SWING]: MACE_SWING },
  },
  {
    tribe: BYZANTINE,
    job: JOB_SOLDIER_BROADSWORD,
    blow: MACE_BLOW,
    cues: { [GROUP_SWORD_LONG_SWING]: MACE_SWING },
  },
  ...CIVILIZATIONS.map((tribe) => ({
    tribe,
    job: JOB_SOLDIER_CROSSBOW,
    cues: { [GROUP_BOW_LONG_ARROW]: CROSSBOW_SHOT, [GROUP_BOW_LONG_STRING]: CROSSBOW_LOAD },
  })),
];
