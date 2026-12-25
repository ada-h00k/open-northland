import { PRAYER_SITE } from '@open-northland/data';
import { houseRoster } from '../../readviews/finished-houses.js';
import { isFinishedPrayerSite } from '../../readviews/index.js';

/** Every player's finished temples in ascending id. Shared: never mutate it. */
export const finishedTemples = houseRoster('finishedTemples', (world, ctx, e) =>
  isFinishedPrayerSite(world, ctx, e, PRAYER_SITE.temple),
);
