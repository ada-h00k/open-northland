# Have a carrier on foot clear a blocking output before fetching inputs

**Area:** sim · **Priority:** P3

`planWorkshopSupplier` (`packages/sim/src/systems/settlers/drives/economy/workshop/index.ts`) has a carrier
with a cart take output along before it fetches an input, and clear a full shelf (`outputBeforeFetch`,
`shelvesToClear` in `cart-supply.ts`). A carrier on foot still tops up inputs first. With a full output shelf
and an under-capacity input it can make an input trip that leaves production blocked. Craftsmen can haul
their own blocked output, but this does not help while they are absent or seated.

The supplier rung also always claims the carrier. With no work it waits at its pickup flag or loiters, so it
never reaches the wider settlement's hauling.

Original behavior: the workshop's carrier fetches a missing input before it carries any output out, but
looks for inputs only within about 20 nodes of its work centre (unconfirmed in a running game). Ours
searches the whole goods search limit.

## Scope

- When the workshop of a carrier on foot has shelf-blocking output that can be delivered, haul it through
  the existing `walkPickupBatch`/delivery path before searching for missing inputs, choosing among several
  blocked outputs as the craftsman drive's `blockedOutputToHaul` does. Preserve ordinary supply and
  pickup-flag source preference.
- Keep the bound carrier available to the wider settlement when its workshop has no blocking work.
  Let it take useful general hauling rather than always claiming the planner rung and idling locally;
  reuse the existing hauling fallback. Cover any operator-presence and pickup-flag constraints.

## Verify

- Planner test: a blocked workshop with no craftsman and an under-capacity input makes its bound carrier on
  foot lift the blocking output before fetching input. No available output destination leaves ordinary input
  supply working.
- With no blocking workshop work and a useful settlement haul waiting, the bound carrier takes that
  haul. Cover pickup-flag and carrier-as-operator cases so general work respects their constraints.
- Compare shelf levels and blocked-production duration on a comparable real-map run; the former
  supplier-drive frequency observation does not describe the current ladder.
- `npm test`, `npm run check`, and `npm run build`; name any intentional golden movement.
