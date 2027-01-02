import { basename } from 'node:path';
import {
  type ContentSet,
  emptySoundBank,
  IR_VERSION,
  PERSONAL_NAMES,
  parseContentSet,
} from '@open-northland/data';
import {
  extractAnimalCalls,
  extractHumanVoices,
  extractLandscapeGfx,
  extractLandscapeGroups,
  extractPaletteIndex,
  extractParticles,
  extractPatternPointTypes,
  extractPatterns,
  extractPatternTransitions,
  extractSounds,
  extractTrianglePatternTypes,
} from '@open-northland/formats/ini';
import type { SourceRoots } from '../../roots.js';
import { writeJsonFile } from '../content-tree.js';
import { decodeMapTree } from '../maps/index.js';
import { addAttackAlerts } from './attack-alerts.js';
import { applyBuildingGraphicsOverlays } from './building-overlays.js';
import { fillBuildingRecipes, pairVehicleGoods } from './building-recipes.js';
import { loadBuildingSets } from './building-sets.js';
import { loadCifTable, loadIniTable } from './cif-tables.js';
import { withEngineAmulets } from './engine-amulets.js';
import { withEngineVehicles } from './engine-vehicles.js';
import { buildGatheringPipeline } from './gathering-pipeline.js';
import { loadHumanPalettes } from './human-palettes.js';
import { assertJobExperienceConsistent } from './job-experience.js';
import { loadJobGraphics } from './job-graphics.js';
import { resolveLandscapeGroups } from './landscape-groups.js';
import { loadMunitionSprites, withMunitionSprites } from './munition-sprites.js';
import { loadNightLights } from './night-lights.js';
import { withPersonLanes } from './people.js';
import { withoutUnpermittedJobs } from './permitted-jobs.js';
import { resolveIniSources } from './sources.js';
import { extractIniTables } from './tables.js';
import { buildTerrainPatterns } from './terrain-patterns.js';
import { withEngineThrowClips } from './throw-clips.js';
import { buildVehicleGraphics, loadVehicleGraphicsBindings } from './vehicle-graphics.js';
import { loadVertexPalette } from './vertex-palette.js';

/** The palette `editname` index the vehicle player-colour families are read from. */
const PALETTES_INI = 'Data/engine2d/inis/palettes/palettes.ini';

export { type IniSource, resolveIniSources } from './sources.js';

/** Extracts the `.ini` and `.cif` tables, resolves the cross-table joins, then validates the set. */
export async function buildIr(roots: SourceRoots): Promise<ContentSet> {
  const extracted = await extractIniTables(roots, await resolveIniSources(roots));
  const {
    jobs,
    jobExperience,
    tribes,
    vehicles,
    gfxAtomics,
    gfxWalkAtomics,
    gfxInHousePrograms,
    jobGraphics,
    jobChanges,
  } = withoutUnpermittedJobs({ ...extracted, ...(await loadJobGraphics(roots)) });
  const {
    goods,
    buildings,
    landscape,
    atomicAnimations,
    weapons,
    armor,
    animals,
    bobSequences,
    rawFrameAtomics,
    rawFrameGaits,
    buildingBobs,
    constructionLayers,
    buildingOverlays,
    buildingDoors,
    buildingFronts,
    buildingLandscapeOverlays,
    buildingFlagPoints,
    buildingSoldierFlagPoints,
    buildingHolyFirePoints,
    buildingChimneyPoints,
    buildingGraphicsOverlays,
    houseRecords,
  } = extracted;
  const humanPalettes = await loadHumanPalettes(roots, jobGraphics, jobChanges, goods);
  const vertexPalette = await loadVertexPalette(roots);
  const vehicleGraphics = buildVehicleGraphics({
    bindings: await loadVehicleGraphicsBindings(roots),
    vehicles,
    bobSequences,
    gfxAtomics,
    gfxWalkAtomics,
    rawAtomics: rawFrameAtomics,
    rawGaits: rawFrameGaits,
    palettes: await loadIniTable(roots, PALETTES_INI, extractPaletteIndex, []),
  });
  const maps = await decodeMapTree(roots);
  const patternFile = 'Data/engine2d/inis/patterns/pattern.cif';
  const gfxPatterns = await loadCifTable(roots, patternFile, extractPatterns, []);
  const triangleFile = 'Data/logic/trianglepatterntypes.cif';
  const triangleTypes = await loadCifTable(roots, triangleFile, extractTrianglePatternTypes, []);
  const terrainPatterns = buildTerrainPatterns(landscape, gfxPatterns, triangleTypes, {
    file: patternFile,
    layer: 'base',
  });
  const transitionFile = 'Data/engine2d/inis/patterntransitions/transitions.cif';
  const { gfxPatternTransitions, gfxPatternPointTypes } = await loadCifTable(
    roots,
    transitionFile,
    (sections, src) => ({
      gfxPatternTransitions: extractPatternTransitions(sections, src),
      gfxPatternPointTypes: extractPatternPointTypes(sections, src),
    }),
    { gfxPatternTransitions: [], gfxPatternPointTypes: [] },
  );
  const landscapeFile = 'Data/engine2d/inis/landscapes/landscapes.cif';
  const landscapeGfx = await loadCifTable(roots, landscapeFile, extractLandscapeGfx, []);
  const gatheringPipeline = buildGatheringPipeline(goods, landscapeGfx);
  // The original editor's list, then the community editor's the pack may add, which the map editor
  // offers beside it.
  const groupsFile = 'Data/edit/randomgroups/random_groups_landscapes_edit_external.cif';
  const communityGroupsFile = 'rules/editor/landscape-groups.ini';
  const landscapeGroups = resolveLandscapeGroups(
    [
      ...(await loadCifTable(roots, groupsFile, extractLandscapeGroups, [])),
      ...(await loadIniTable(roots, communityGroupsFile, extractLandscapeGroups, [])),
    ],
    landscapeGfx,
  );
  const particleFile = 'Data/engine2d/inis/particel/particel.cif';
  const particles = withMunitionSprites(
    await loadCifTable(roots, particleFile, extractParticles, []),
    await loadMunitionSprites(roots),
  );
  const humanVoices = await loadCifTable(
    roots,
    'Data/engine2d/inis/humans/sounds.cif',
    extractHumanVoices,
    [],
  );
  const animalCalls = await loadIniTable(
    roots,
    'Data/engine2d/inis/animals/sounds.ini',
    extractAnimalCalls,
    [],
  );
  const soundFile = 'Data/engine2d/inis/soundfx/soundfx.cif';
  const soundBank = await loadCifTable(
    roots,
    soundFile,
    (sections) => extractSounds(sections, { humanVoices, animalCalls }),
    emptySoundBank(),
  );
  const sounds = await addAttackAlerts(roots, soundBank, tribes, animals);
  const buildingsWithCosts = applyBuildingGraphicsOverlays(buildings, buildingGraphicsOverlays);
  const amulets = withEngineAmulets({
    goods: pairVehicleGoods(goods, buildingsWithCosts),
    buildings: buildingsWithCosts,
    vehicles,
    landscape,
    landscapeGfx,
    landscapeGroups,
  });
  assertJobExperienceConsistent(jobExperience, tribes);
  const added = withEngineVehicles({
    goods: amulets.goods,
    buildings: amulets.buildings,
    vehicles: amulets.vehicles,
    tribes,
    jobExperience,
    vehicleGraphics,
    houseRecords,
    buildingBobs,
    constructionLayers,
    buildingOverlays,
    buildingDoors,
    buildingFronts,
    buildingLandscapeOverlays,
    buildingFlagPoints,
    buildingSoldierFlagPoints,
    buildingHolyFirePoints,
  });
  const buildingsWithRecipes = fillBuildingRecipes(added.buildings, added.goods, added.tribes);
  const {
    buildingSets,
    buildingLooks,
    tribes: tribesWithSets,
  } = await loadBuildingSets(roots, {
    buildings: buildingsWithRecipes,
    tribes: added.tribes,
    buildingBobs: added.buildingBobs,
    houseRecords: added.houseRecords,
    twinLooks: added.twinLooks,
  });
  const people = withPersonLanes({
    jobs,
    tribes: tribesWithSets,
    goods: added.goods,
    weapons,
    animals,
    vehicles: added.vehicles,
    buildings: buildingsWithRecipes,
    buildingLooks,
  });
  const throwClips = withEngineThrowClips({
    tribes: people.tribes,
    jobs: people.jobs,
    jobGraphics,
    bobSequences,
    gfxAtomics,
    atomicAnimations,
  });
  return parseContentSet({
    manifest: { version: IR_VERSION, generatedFrom: { data: basename(roots.data) } },
    // The nations' own inputs stand in the houses' `nationRecipes` from here on.
    goods: added.goods.map(({ tribeProductionInputs: _inputs, ...good }) => good),
    jobs: people.jobs,
    jobExperience: added.jobExperience,
    buildings: people.buildings,
    weapons,
    armor,
    animals,
    vehicles: added.vehicles,
    landscape: amulets.landscape,
    landscapeGfx: amulets.landscapeGfx,
    landscapeGroups: amulets.landscapeGroups,
    gatheringPipeline,
    gfxPatterns,
    gfxPatternTransitions,
    gfxPatternPointTypes,
    terrainPatterns,
    trianglePatternTypes: triangleTypes,
    bobSequences,
    jobGraphics,
    humanPalettes,
    vertexPalette,
    gfxAtomics: throwClips.gfxAtomics,
    gfxWalkAtomics,
    gfxInHousePrograms,
    particles,
    vehicleGraphics: added.vehicleGraphics,
    buildingBobs: added.buildingBobs,
    constructionLayers: added.constructionLayers,
    buildingOverlays: added.buildingOverlays,
    buildingDoors: added.buildingDoors,
    buildingFronts: added.buildingFronts,
    buildingLandscapeOverlays: added.buildingLandscapeOverlays,
    buildingFlagPoints: added.buildingFlagPoints,
    buildingSoldierFlagPoints: added.buildingSoldierFlagPoints,
    buildingHolyFirePoints: added.buildingHolyFirePoints,
    buildingChimneyPoints,
    ...(await loadNightLights(roots)),
    buildingSets,
    buildingLooks: people.buildingLooks,
    tribes: throwClips.tribes,
    heroes: people.heroes,
    species: people.species,
    personalNames: PERSONAL_NAMES.filter((pool) => tribes.some((tribe) => tribe.typeId === pool.tribe)),
    atomicAnimations: throwClips.atomicAnimations,
    maps,
    sounds,
  });
}

/**
 * Builds the validated IR and writes it to `<out>/ir.json`. The output tree is gitignored, so no
 * content decoded from the mod enters the repository.
 */
export async function writeIr(roots: SourceRoots, out: string): Promise<ContentSet> {
  const set = await buildIr(roots);
  await writeJsonFile(out, 'ir.json', set);
  return set;
}
