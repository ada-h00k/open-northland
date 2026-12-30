import { TERRAIN_OPEN } from '@open-northland/content/catalog/terrain';
import { footprintCellDx } from '@open-northland/data';
import { cellAnchorNode, components, Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { describe, expect, it } from 'vitest';
import { hasRealIr, loadContentUnderTest, uniformMap } from '../helpers.js';

const { Building, RoadSite } = components;
const MAP_CELLS = 40;
const AT = cellAnchorNode(20, 20);

describe.runIf(hasRealIr())('a road to the door of a home over real content', () => {
  it('is laid at the top level as it is, and at every level over the ground kept for its upgrades', async () => {
    const { content } = (await loadContentUnderTest()).merge;
    const homes = content.buildings.filter((type) => type.homeSize > 0).map((type) => type.typeId);
    const topHomes = content.buildings.filter(
      (type) => type.homeSize > 0 && type.upgradeTarget === undefined && homes.includes(type.typeId),
    );
    const refused: string[] = [];
    for (const [look, { typeId, footprint, record }] of content.buildingLooks.entries()) {
      const door = footprint?.door;
      if (!homes.includes(typeId) || door === undefined) continue;
      const overUpgradeGround = !topHomes.some((type) => type.typeId === typeId);
      const sim = new Simulation({ seed: 1, content, map: uniformMap(MAP_CELLS, TERRAIN_OPEN) });
      sim.enqueueSetup({
        kind: 'placeBuilding',
        look,
        x: AT.hx,
        y: AT.hy,
        owner: HUMAN_PLAYER,
        force: true,
      });
      sim.step();
      if ([...sim.world.query(Building)].length === 0) continue;
      sim.enqueueSetup({
        kind: 'placeRoadSite',
        x: AT.hx + footprintCellDx(AT.hy, door),
        y: AT.hy + door.dy,
        owner: HUMAN_PLAYER,
        tribe: record.tribeId,
        ...(overUpgradeGround ? { overUpgradeGround } : {}),
      });
      sim.step();
      if ([...sim.world.query(RoadSite)].length === 0) refused.push(record.editName);
    }
    expect(refused).toEqual([]);
  });
});
