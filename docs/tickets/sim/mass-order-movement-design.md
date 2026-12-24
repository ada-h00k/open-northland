# Design responsive movement for a mass order

**Area:** sim · **Focus:** movement, orders · **Priority:** P2

The owner's requirement: a player order to a large army starts every member moving at once and the army
stays responsive to the next order, at hundreds of fighters per side. The original's staggered start,
where a group trickles into motion, is a defect this implementation must not reproduce
(`packages/sim/AGENTS.md`: a group order starts every member moving in the tick it applies, cut its path
cost with cheaper searches, never by rationing its requests).

What exists: the men one order sends off together are planned as one march in the order's tick
(`movement/march/`): a guide route, the way of the man in the middle of the band, then one search per file
of men over the open ground round the guide. Men the guide leaves behind, on the other bank of a river say,
get a guide of their own. `drainPathRequests` (`movement/routing.ts`) exempts `PlayerOrder` holders from
the per-tick node budget (`PATHFINDING_NODE_BUDGET_PER_TICK`, 16384), so a member outside a band pays his
own search there too. Every other requester (chase, flight, work) queues behind the budget in ascending
entity id, so under load the lowest ids route every tick and the highest ids wait, which shows as part of a
group frozen while the rest moves.

Measured so far, without a battle (`docs/perf/heavy-load-magiczny-las-6ai.md`): pathfinding 6% of the
tick at 1000 fighters with a 100 ms per-tick max, `findPath.advance` and `stepsInto` most of it. A
mass order into contact, hundreds of chase repaths per tick and the wall and seal searches outside the
budget are predicted, not measured; a deterministic mass-battle scenario would measure them.

Measured on the order tick itself, on a loaded machine: from one base to another on `magiczny_las` 60 men
take 3-20 ms, 300 men 15-35 and 600 men 20-50, the first order of a match 60, 110 and 160. On a synthetic
field 1000 men through one gap take 100 ms for the first order and 20-60 ms for the next ones, and 400 men
on the two banks of a river, all sent to one bank, 120 and 20-40. An attack order on a building at the other
base takes 60 men 10-20 ms, 300 men 30-85 and 600 men 60-150: on top of the lanes, each man looks for a free
place beside the target, which he asks for again once he comes in sight of it.

## Scope

- Bound the order tick of the largest armies: a thousand men still take one long frame.
- Serve the chase and flight repaths without starving anyone (a fair schedule or a field shared per
  target), with a stated budget per tick and what happens when it is exceeded. Determinism is a hard
  requirement: same seed and input, same state, independent of member count order.
- Measure on the 00 battle checkpoint at 100, 400 and 1000 fighters: order-tick cost, ticks until the last
  member moves, and pathfinding share under sustained contact.
- Out of scope: target selection and the vehicle engagement's search
  (`combat-route-searches-outside-budget.md`), though the field design may retire both.

## Verify

- On the 00 battle checkpoint: every member of a 400-man order has a route in the order's tick, the
  order tick's cost is within the stated budget, and pathfinding share under contact falls against the
  00 report.
- Goldens and hashes move only where the design names a behaviour change; `npm test`, `npm run check`,
  `npm run build`.
