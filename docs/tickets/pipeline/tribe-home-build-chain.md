# Find out whether Saracen and Egyptian homes are upgraded in place

**Area:** pipeline, data, sim · **Priority:** P2
**Needs user:** observe Saracen and Egyptian home construction in the running original.

Every civilization upgrades its homes along one chain, the one the lowest `LogicTribeType` authors
(`extractUpgradeTargets` in `packages/formats/src/ini/buildings-gfx/structure.ts`). The authored records
may mean something else for two civilizations. Viking, Frankish and Byzantine homes are one `[GfxHouse]`
record chaining `LogicType 0 2` to `4 6`, each level costing its step. The original's Saracen and Egyptian
homes are a record per level with no chain, and each stated the cost of the whole house, as a separate
building would; our pack states their steps instead.

Today a Saracen home is placed at any level or upgraded along the shared chain, and its footprint is
widened over that chain so the growth has room.

## Investigate

In the running original, as Saracens or Egyptians: can a home be upgraded in place, or does the build menu
offer the higher residences only as separate buildings?

## Scope

- If each level is its own build: key the upgrade chain per tribe and drop the footprint's chain widening
  for tribes without a chain.
- If they upgrade like the others: record the observation next to `extractUpgradeTargets` as the source
  basis for the shared chain, and delete this ticket.

## Verify

- Extraction tests over a synthetic fixture with one chained tribe and one unchained.
- A Saracen seat builds and grows its homes on `?map=wielka_inwazja`.
