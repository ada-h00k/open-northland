import { formatMessage, messages } from '@open-northland/i18n';
import { type BannerContent, createRankedBanner } from '../../hud/dom/ranked/banner.js';
import type { NetPlayerRow, NetPlayerVote } from '../../hud/network/model.js';
import { isolated } from '../../hud/ranked/words.js';

interface OpenVote {
  readonly row: NetPlayerRow & { readonly seat: number };
  readonly vote: NetPlayerVote & { readonly closesInSeconds: number };
}

/** The open votes on players who are there. */
function openVotes(players: readonly NetPlayerRow[]): readonly OpenVote[] {
  return players.flatMap((row) => {
    const { seat, vote } = row;
    const closesInSeconds = vote?.closesInSeconds ?? null;
    if (seat === null || vote === null || closesInSeconds === null) return [];
    return [{ row: { ...row, seat }, vote: { ...vote, closesInSeconds } }];
  });
}

export interface ExpulsionBannerDeps {
  readonly plane: HTMLElement;
  readonly kick: (seat: number) => void;
  readonly onPress: () => void;
}

/** Asks this player for their vote on a player who is there, under the top bar, until they answer or the vote
 *  closes; and tells the player the vote is on. */
export function createExpulsionBanner({ plane, kick, onPress }: ExpulsionBannerDeps) {
  const banner = createRankedBanner(plane, 'is-ballot');
  /** The votes this player said no to, by seat, for as long as they are open. */
  const refused = new Set<number>();
  let shownPlayers: readonly NetPlayerRow[] | null = null;

  function contentOf({ row, vote }: OpenVote): BannerContent {
    const copy = messages().hud.network.ballot;
    const { yes, needed, closesInSeconds } = vote;
    const { seat } = row;
    return {
      key: `${seat} ${row.nick}`,
      title: row.self ? copy.self : formatMessage(copy.title, { nick: isolated(row.nick) }),
      detail: formatMessage(copy.tally, { yes, needed }),
      seconds: closesInSeconds,
      actions: row.self
        ? []
        : [
            {
              label: copy.yes,
              primary: true,
              run() {
                onPress();
                kick(seat);
              },
            },
            {
              label: copy.no,
              primary: false,
              run() {
                onPress();
                refused.add(seat);
                shownPlayers = null;
              },
            },
          ],
    };
  }
  return {
    /** Once a frame. */
    refresh(players: readonly NetPlayerRow[]): void {
      if (players === shownPlayers) return;
      shownPlayers = players;
      const open = openVotes(players);
      for (const seat of refused) if (!open.some(({ row }) => row.seat === seat)) refused.delete(seat);
      const asked =
        open.find(({ row }) => row.self) ??
        open.find(({ row, vote }) => vote.ballot === 'open' && !refused.has(row.seat));
      banner.show(asked === undefined ? null : contentOf(asked));
    },
    dispose: banner.dispose,
  };
}
