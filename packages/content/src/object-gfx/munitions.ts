import type { MunitionBinding, ParticleRef, ShotShape, ShotShapeLookup } from '@open-northland/render';
import {
  arrowShapeById,
  BOLT_ARROW_SHAPE,
  BOLT_SHAPE,
  DEFAULT_ARROW_SHAPE,
  JAVELIN_ARROW_SHAPE,
  JAVELIN_SHAPE,
  THROWING_AXE_ARROW_SHAPE,
  THROWING_AXE_SHAPE,
} from '../catalog/arrow-shapes.js';
import {
  MUNITION_ARROW,
  MUNITION_BOLT,
  MUNITION_JAVELIN,
  MUNITION_THROWING_AXE,
} from '../catalog/ids/weapons.js';
import type { ContentIr } from '../ir/rows.js';
import { particleRef } from './particles.js';

/** The shapes of each munition that draws alike whoever looses it: `drawn` with a sprite of its own in the
 *  pack, and `arrow` where the pack has none and its arrow stands in. */
const MUNITION_SHAPES: ReadonlyMap<number, { readonly drawn: ShotShape; readonly arrow: ShotShape }> =
  new Map([
    [MUNITION_JAVELIN, { drawn: JAVELIN_SHAPE, arrow: JAVELIN_ARROW_SHAPE }],
    [MUNITION_THROWING_AXE, { drawn: THROWING_AXE_SHAPE, arrow: THROWING_AXE_ARROW_SHAPE }],
    [MUNITION_BOLT, { drawn: BOLT_SHAPE, arrow: BOLT_ARROW_SHAPE }],
  ]);

/** The particle the engine raises where a `createsmoke` weapon's shot lands: it names this record
 *  itself rather than through any table (original behavior). */
export const IMPACT_SMOKE_PARTICLE = 'Smoke.org';

/** The shot sprite of every munition, the puff it leaves behind (its `spawnParticle`, when that is not
 *  the shot itself), and the landing smoke, before the atlas load decides which ones bind. */
export function resolveMunitionRefs(ir: ContentIr | null): MunitionBinding {
  const particles = ir?.particles ?? [];
  const byIndex = new Map(particles.map((p) => [p.index, p] as const));
  const byMunition: Record<number, ParticleRef> = {};
  const trailByMunition: Record<number, ParticleRef> = {};
  for (const record of particles) {
    if (record.munitionType === undefined) continue;
    const shot = particleRef(record);
    if (shot === undefined) continue;
    byMunition[record.munitionType] ??= shot;
    const spawned = record.spawnParticle === undefined ? undefined : byIndex.get(record.spawnParticle);
    const trail = spawned === undefined || spawned === record ? undefined : particleRef(spawned);
    if (trail !== undefined) trailByMunition[record.munitionType] ??= trail;
  }
  // A pack without a thrown good's or the bolt's particle draws it with its arrow.
  const arrow = byMunition[MUNITION_ARROW];
  if (arrow !== undefined) for (const munition of MUNITION_SHAPES.keys()) byMunition[munition] ??= arrow;
  const smokeRecord = particles.find((p) => p.name === IMPACT_SMOKE_PARTICLE);
  const impactSmoke = smokeRecord === undefined ? undefined : particleRef(smokeRecord);
  return { byMunition, trailByMunition, ...(impactSmoke !== undefined ? { impactSmoke } : {}) };
}

export function munitionAtlasStems(refs: MunitionBinding): Set<string> {
  const stems = new Set<string>();
  for (const ref of Object.values(refs.byMunition)) stems.add(ref.layer);
  for (const ref of Object.values(refs.trailByMunition)) stems.add(ref.layer);
  if (refs.impactSmoke !== undefined) stems.add(refs.impactSmoke.layer);
  return stems;
}

/** The binding over exactly the sprites whose atlas loaded; `undefined` when no shot sprite did, so a
 *  shot draws the placeholder marker. */
export function buildMunitionBinding(
  refs: MunitionBinding,
  loaded: ReadonlySet<string>,
): MunitionBinding | undefined {
  const keep = (byType: Readonly<Record<number, ParticleRef>>): Record<number, ParticleRef> =>
    Object.fromEntries(Object.entries(byType).filter(([, ref]) => loaded.has(ref.layer)));
  const byMunition = keep(refs.byMunition);
  if (Object.keys(byMunition).length === 0) return undefined;
  const impactSmoke =
    refs.impactSmoke !== undefined && loaded.has(refs.impactSmoke.layer) ? refs.impactSmoke : undefined;
  return {
    byMunition,
    trailByMunition: keep(refs.trailByMunition),
    ...(impactSmoke !== undefined ? { impactSmoke } : {}),
  };
}

/** The drawn missile: a munition's own shape, else the arrow of each `(tribe, job)` whose weapon row draws
 *  one of its own. */
export function shotShapeLookup(ir: ContentIr | null): ShotShapeLookup {
  const shapes = new Map<string, ShotShape>();
  for (const { tribeType, jobType, id } of ir?.weapons ?? []) {
    const shape = id === undefined ? undefined : arrowShapeById(id);
    if (shape !== undefined) shapes.set(`${tribeType}:${jobType}`, shape);
  }
  const drawn = new Set((ir?.particles ?? []).map((p) => p.munitionType));
  return (tribe, job, munition) => {
    const own = munition === undefined ? undefined : MUNITION_SHAPES.get(munition);
    if (own !== undefined) return drawn.has(munition) ? own.drawn : own.arrow;
    return shapes.get(`${tribe}:${job}`) ?? DEFAULT_ARROW_SHAPE;
  };
}
