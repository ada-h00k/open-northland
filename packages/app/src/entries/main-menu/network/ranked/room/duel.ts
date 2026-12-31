import { formatMessage, messages, tribeName } from '@open-northland/i18n';
import type {
  PlayerFlag,
  RankedColorChoice,
  RankedPhase,
  RankedPlayerView,
} from '@open-northland/net-protocol';
import { tribeEmblem } from '@open-northland/world-view/art/tribe-emblems';
import type { RankedResultRow } from '../../../../../hud/ranked/result.js';
import { node, textButton } from '../../../dom.js';
import { formatChange, formatPoints, formatRecord } from '../../../ranking/format.js';
import { playerLabel } from '../../../ranking/player.js';
import { flagBadge } from '../../flags/catalog.js';
import { withIcon } from '../../icons.js';
import { paintSwatch, playerColorName } from '../colors.js';

export interface DuelSide {
  readonly player: RankedPlayerView;
  /** The player is the one who looks at the room. */
  readonly own: boolean;
  readonly flag: PlayerFlag | undefined;
  readonly host: boolean;
  /** In the season's table; null while there is none or it is not known. */
  readonly place: number | null;
  /** The nation drawn for the match, once the start revealed it. */
  readonly nation: number | null;
  /** What the player chose to wear, then what they wear in the match. */
  readonly color: RankedColorChoice;
  /** What a decided match did to the points. */
  readonly result: RankedResultRow | null;
}

interface DuelView {
  readonly phase: RankedPhase;
  /** The player who looks at the room first, or for an observer in the order they came. */
  readonly first: DuelSide;
  readonly second: DuelSide | null;
  readonly locked: boolean;
}

/** Who plays whom, and which of them is ready. */
export function duelCard(openProfile: (account: string) => void) {
  const copy = messages().networkRanked;
  const root = node('section', 'menu-panel network-duel');
  const left = side(openProfile);
  const right = side(openProfile);
  const empty = node('div', 'network-duel__side network-duel__free');
  const waiting = node('strong', '', copy.room.waiting);
  waiting.setAttribute('role', 'status');
  const invite = node('p', 'network-muted');
  empty.append(waiting, invite);
  const versus = node('span', 'network-duel__versus', 'VS');
  versus.setAttribute('aria-hidden', 'true');
  root.append(left.root, versus, right.root, empty);

  return {
    root,
    update({ phase, first, second, locked }: DuelView): void {
      left.update(first, phase);
      right.root.hidden = second === null;
      empty.hidden = second !== null;
      invite.textContent = !first.own ? '' : locked ? copy.room.waitingLocked : copy.room.waitingHint;
      if (second !== null) right.update(second, phase);
    },
  };
}

function side(openProfile: (account: string) => void) {
  const copy = messages().networkRanked;
  const ordinary = messages().networkRoom;
  const root = node('div', 'network-duel__side');
  const heading = node('h3', 'network-duel__name');
  /** Each part is made anew only for other words, for the room is shown again for whatever changes in it. */
  let shown = { account: '', name: '', state: '' };
  const profile = textButton('network-link', '', () => openProfile(shown.account));
  const swatch = node('span', 'network-swatch');
  swatch.setAttribute('role', 'img');
  heading.append(swatch, profile);
  const points = node('strong', 'network-duel__points');
  const about = node('span', 'network-muted');
  const change = node('strong', 'network-duel__change');
  const line = node('p', 'network-duel__line');
  line.append(points, about, change);
  const status = node('p', 'network-duel__status');
  status.setAttribute('role', 'status');
  root.append(heading, line, status);

  function showState(parts: readonly HTMLElement[], key: string): void {
    if (key === shown.state) return;
    shown = { ...shown, state: key };
    status.replaceChildren(...parts);
  }
  return {
    root,
    update({ player, own, flag, host, place, nation, color, result }: DuelSide, phase: RankedPhase): void {
      root.classList.toggle('is-own', own);
      paintSwatch(swatch, color);
      swatch.title = color === null ? copy.colors.randomColor : playerColorName(color);
      swatch.setAttribute('aria-label', swatch.title);
      const { account, name } = player;
      if (shown.account !== account || shown.name !== name) {
        shown = { ...shown, account, name };
        const badge = flagBadge(flag);
        profile.replaceChildren(
          ...(badge === null ? [] : [badge]),
          playerLabel({ id: account, name, banned: false }, null),
        );
        const label = formatMessage(copy.room.profileOf, { nick: name });
        profile.title = label;
        profile.setAttribute('aria-label', label);
      }
      const after = result?.after ?? null;
      const rating = formatPoints(after?.points ?? player.rating);
      points.textContent = rating;
      points.setAttribute('aria-label', formatMessage(copy.points, { points: rating }));
      const at = after?.place ?? place;
      about.textContent = [
        ...(at === null ? [] : [formatMessage(copy.own.place, { place: at })]),
        ...(phase === 'decided'
          ? []
          : [player.games === 0 ? copy.room.newcomer : formatRecord(player.won, player.lost)]),
      ].join(' · ');
      const moved = result === null || after === null ? 0 : after.points - result.before.points;
      change.hidden = result === null || after === null;
      if (result !== null && after !== null)
        change.textContent = formatChange(result.before.points, after.points);
      change.classList.toggle('is-gain', moved > 0);
      change.classList.toggle('is-loss', moved < 0);
      if (nation !== null) {
        const plays = node('span');
        plays.append(tribeEmblem(nation, 'network-duel__emblem'), tribeName(nation));
        showState([plays], `nation ${nation}`);
      } else if (phase === 'open' || phase === 'setup') {
        const ready = player.ready
          ? withIcon(node('span', 'network-ok', ordinary.ready), 'check')
          : node('span', 'network-muted', ordinary.notReady);
        const roles = [...(own ? [ordinary.you] : []), ...(host ? [ordinary.host] : [])];
        const who = roles.length === 0 ? [] : [node('span', 'network-muted', `${roles.join(' · ')} ·`)];
        showState([...who, ready], `${own} ${host} ${player.ready}`);
      } else showState([], '');
    },
  };
}
