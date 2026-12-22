import type { CampaignIndex } from '@open-northland/data';
import { conversionTables } from '@open-northland/map-import';
import { CONVERSION_VIEW } from '../../../../packages/map-import/test/support/maps.js';
import type { CampaignSource } from '../../../../scripts/data-pack.mjs';
import type { SourceRoots } from '../../src/roots.js';
import { convertCampaignMaps, writeCampaignIndex } from '../../src/stages/campaigns.js';
import {
  convertMapDatTree,
  type MapContent,
  type MapDatConversion,
  summarizeConversion,
} from '../../src/stages/maps/index.js';
import { writeShippedMaps } from '../../src/stages/sub-maps.js';

const MAP_CONTENT: MapContent = { view: CONVERSION_VIEW };

/** The base maps of `roots` as the pipeline ships them without a campaign: converted, joined and
 *  written into `outDir`; one summary per shipped map. */
export async function shipBaseMaps(
  roots: SourceRoots,
  outDir: string,
  content = MAP_CONTENT,
): Promise<MapDatConversion[]> {
  const shipped = await writeShippedMaps(
    outDir,
    await convertMapDatTree(roots, content),
    [],
    [],
    conversionTables(content.view),
  );
  return shipped.maps.map(summarizeConversion);
}

/** The pack's campaigns as the pipeline ships them beside no base map: their maps written into
 *  `outDir` and their index; one summary per shipped map. */
export async function shipCampaigns(
  roots: SourceRoots,
  packRoot: string,
  campaigns: readonly CampaignSource[],
  outDir: string,
  baseMapIds: ReadonlySet<string>,
  content = MAP_CONTENT,
): Promise<{ readonly maps: readonly MapDatConversion[]; readonly index: CampaignIndex }> {
  const converted = await convertCampaignMaps(roots, packRoot, campaigns, baseMapIds, content);
  const shipped = await writeShippedMaps(outDir, [], converted, [], conversionTables(content.view));
  const index = await writeCampaignIndex(roots, packRoot, outDir, converted, shipped.joined);
  return { maps: shipped.maps.map(summarizeConversion), index };
}
