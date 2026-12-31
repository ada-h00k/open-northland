/** The yeses it takes to put out a player the room waits for: a strict majority of `others`, the connected
 *  members other than its target. With nobody else connected it needs one yes nobody can cast. */
export function kickVotesNeeded(others: number): number {
  return Math.floor(others / 2) + 1;
}

/** The yeses it takes to put out a player who is there: a strict majority of all the seated `players`, the
 *  target among them, so its own seat stands as a no. One side of two equal teams never gets there alone. */
export function expulsionVotesNeeded(players: number): number {
  return Math.floor(players / 2) + 1;
}

/** Whether `players` are enough to put one of them out while it is there; two are not. */
export function canExpel(players: number): boolean {
  return expulsionVotesNeeded(players) < players;
}
