import type { GameSession, SessionDriver } from '@open-northland/lockstep';
import {
  type ClockState,
  type LobbyAction,
  type RankedSession,
  type RelayClientView,
  type RelayLobby,
  RelayState,
} from '@open-northland/net-client';
import type {
  ChatLine,
  GovernedClock,
  HallChatLine,
  OnlinePlayer,
  RecentPlayer,
  RemoteRoom,
  ResponsivenessMode,
  ResponsivenessState,
  RoomSummary,
  RoomView,
  ServerMessage,
  WaitedMember,
} from '@open-northland/net-protocol';
import { TICK_MS } from '@open-northland/net-protocol';
import type { CommandEnvelope } from '@open-northland/sim';
import type { RelayFacts, ToNetWorker } from './net-protocol.js';

/** The relay's last tally of the vote to kick a seat. */
export interface KickTally
  extends Pick<Extract<ServerMessage, { kind: 'kickVote' }>, 'player' | 'nick' | 'yes' | 'needed'> {
  /** When a vote on a player who is there closes, on the mirror's clock; null for a vote on one
   *  the room waits for. */
  readonly closesAt: number | null;
}

const NO_FACTS: RelayFacts = {
  tick: null,
  paused: false,
  speed: 1,
  bufferedTicks: 0,
  droppedTicks: 0,
  clickToApplyMs: null,
  resultTick: null,
  endedTick: null,
  isOutOfSync: false,
  worldId: null,
};

/**
 * The relay client as this thread sees it while the real one runs in the network worker: the lobby and
 * session state from the relay messages the worker forwards, applied in the order the worker's client
 * applied them, and the clock and world figures from the worker's facts. Requests post to the worker.
 */
export class RelayClientMirror implements RelayClientView {
  private readonly state: RelayState;
  private facts: RelayFacts = NO_FACTS;
  /** By seat, the votes on players who are there and those on players the room waits for: a player who drops
   *  during the first can come to have both. Kept here rather than in a HUD, which a world rebuild replaces: the
   *  relay replays the open tallies once to a member whose world loaded, maybe before the new HUD mounts, and
   *  otherwise sends a tally only when it moves. */
  private readonly expulsions = new Map<number, KickTally>();
  private readonly absences = new Map<number, KickTally>();
  private tallies: ReadonlyMap<number, KickTally> = new Map();

  constructor(
    nick: string,
    private readonly post: (message: ToNetWorker<never>) => void,
    /** Monotonic milliseconds. */
    private readonly now: () => number = () => performance.now(),
  ) {
    this.state = new RelayState(nick, now);
  }

  /** A relay message the worker's client acted on. */
  apply(message: ServerMessage): void {
    this.state.apply(message);
    switch (message.kind) {
      case 'kickVote': {
        const { player, nick, yes, needed, closesInMs } = message;
        const closesAt = closesInMs === undefined ? null : this.now() + closesInMs;
        const kind = closesAt === null ? this.absences : this.expulsions;
        kind.set(player, { player, nick, yes, needed, closesAt });
        this.mergeTallies();
        break;
      }
      case 'kickVoteClosed':
        this.expulsions.delete(message.player);
        this.mergeTallies();
        break;
      case 'waiting':
      case 'room':
      case 'left':
        this.dropTallies();
        break;
      default:
        break;
    }
  }

  /** Drop the tallies on members who are out of their seat, or whom the room waits for no longer. */
  private dropTallies(): void {
    const waited = new Set(this.state.waitingFor.map((member) => member.nick));
    const seated = new Map(this.state.room?.members.map(({ seat, nick }) => [seat, nick]));
    for (const [seat, { nick }] of this.expulsions)
      if (seated.get(seat) !== nick) this.expulsions.delete(seat);
    for (const [seat, { nick }] of this.absences)
      if (seated.get(seat) !== nick || !waited.has(nick)) this.absences.delete(seat);
    this.mergeTallies();
  }

  private mergeTallies(): void {
    this.tallies = new Map([...this.absences, ...this.expulsions]);
  }

  follow(facts: RelayFacts): void {
    this.facts = facts;
  }

  /** The link dropped: not welcomed until the relay says so again, and out of a lobby room if `left`. A vote may
   *  end meanwhile, and the relay tells of the open ones again. */
  reset(left: boolean): void {
    this.expulsions.clear();
    this.absences.clear();
    this.mergeTallies();
    this.state.linkLost();
    if (left) this.state.apply({ kind: 'left' });
  }

  get nick(): string {
    return this.state.nick;
  }
  get welcomed(): boolean {
    return this.state.welcomed;
  }
  get rooms(): readonly RoomSummary[] {
    return this.state.rooms;
  }
  get remoteRooms(): readonly RemoteRoom[] {
    return this.state.remoteRooms;
  }
  get offersRanked(): boolean {
    return this.state.offersRanked;
  }
  get room(): RoomView | null {
    return this.state.room;
  }
  get ranked(): RankedSession {
    return this.state.ranked;
  }
  get chat(): readonly ChatLine[] {
    return this.state.chat;
  }
  get online(): readonly OnlinePlayer[] {
    return this.state.online;
  }
  get recent(): readonly RecentPlayer[] {
    return this.state.recent;
  }
  get hallChat(): readonly HallChatLine[] {
    return this.state.hallChat;
  }
  get relayBuild(): string | null {
    return this.state.relayBuild;
  }
  get officialRelay(): string | null {
    return this.state.officialRelay;
  }
  get session(): GameSession | null {
    return this.state.session;
  }
  get clockState(): ClockState | null {
    return this.state.clockState;
  }
  get responsiveness(): ResponsivenessState {
    return this.state.responsiveness;
  }
  get waitingFor(): readonly WaitedMember[] {
    return this.state.waitingFor;
  }
  /** The open votes to kick a member, by seat; of two on one player that on a player who is there. */
  get kickTallies(): ReadonlyMap<number, KickTally> {
    return this.tallies;
  }
  get delayTicks(): number | null {
    return this.state.delayTicks;
  }
  get roundTripMs(): number | null {
    return this.state.roundTripMs;
  }
  get isOutOfSync(): boolean {
    return this.facts.isOutOfSync;
  }
  get tick(): number | null {
    return this.facts.tick;
  }
  get paused(): boolean {
    return this.facts.paused;
  }
  get speed(): number {
    return this.facts.speed;
  }
  get governed(): GovernedClock | null {
    return this.state.clockState?.governed ?? null;
  }
  get bufferedTicks(): number {
    return this.facts.bufferedTicks;
  }
  get droppedTicks(): number {
    return this.facts.droppedTicks;
  }
  get latency(): { readonly clickToApplyMs: number | null } {
    return { clickToApplyMs: this.facts.clickToApplyMs };
  }
  get resultTick(): number | null {
    return this.facts.resultTick;
  }
  get endedTick(): number | null {
    return this.facts.endedTick;
  }
  get worldId(): number | null {
    return this.facts.worldId;
  }

  setPaused(paused: boolean): void {
    this.post({ kind: 'clock', paused });
  }
  setSpeed(speed: number): void {
    this.post({ kind: 'clock', speed });
  }
  setResponsiveness(mode: ResponsivenessMode): void {
    this.post({ kind: 'responsiveness', mode });
  }
  submit(envelope: CommandEnvelope): void {
    this.post({ kind: 'submit', envelope });
  }
  listRooms(): void {
    this.lobby('listRooms', []);
  }
  createRoom(...args: Parameters<RelayLobby['createRoom']>): void {
    this.lobby('createRoom', args);
  }
  changeMap(...args: Parameters<RelayLobby['changeMap']>): void {
    this.lobby('changeMap', args);
  }
  joinRoom(...args: Parameters<RelayLobby['joinRoom']>): void {
    this.lobby('joinRoom', args);
  }

  observeRoom(...args: Parameters<RelayLobby['observeRoom']>): void {
    this.lobby('observeRoom', args);
  }
  createRankedRoom(...args: Parameters<RelayLobby['createRankedRoom']>): void {
    this.lobby('createRankedRoom', args);
  }
  leaveRoom(): void {
    this.lobby('leaveRoom', []);
  }
  claimSeat(...args: Parameters<RelayLobby['claimSeat']>): void {
    this.lobby('claimSeat', args);
  }
  setSeat(...args: Parameters<RelayLobby['setSeat']>): void {
    this.lobby('setSeat', args);
  }

  moveMember(...args: Parameters<RelayLobby['moveMember']>): void {
    this.lobby('moveMember', args);
  }
  banMember(...args: Parameters<RelayLobby['banMember']>): void {
    this.lobby('banMember', args);
  }
  setSettings(...args: Parameters<RelayLobby['setSettings']>): void {
    this.lobby('setSettings', args);
  }
  requestInitialSave(): void {
    this.lobby('requestInitialSave', []);
  }
  requestMap(): void {
    this.lobby('requestMap', []);
  }
  setCompatibility(...args: Parameters<RelayLobby['setCompatibility']>): void {
    this.lobby('setCompatibility', args);
  }
  setReady(...args: Parameters<RelayLobby['setReady']>): void {
    this.lobby('setReady', args);
  }
  start(): void {
    this.lobby('start', []);
  }
  setNations(...args: Parameters<RelayLobby['setNations']>): void {
    this.lobby('setNations', args);
  }
  setColor(...args: Parameters<RelayLobby['setColor']>): void {
    this.lobby('setColor', args);
  }
  setRankedRules(...args: Parameters<RelayLobby['setRankedRules']>): void {
    this.lobby('setRankedRules', args);
  }
  veto(...args: Parameters<RelayLobby['veto']>): void {
    this.lobby('veto', args);
  }
  sendRankedSetup(...args: Parameters<RelayLobby['sendRankedSetup']>): void {
    this.lobby('sendRankedSetup', args);
  }
  resign(): void {
    this.lobby('resign', []);
  }
  claimWin(): void {
    this.lobby('claimWin', []);
  }
  keepWaiting(): void {
    this.lobby('keepWaiting', []);
  }
  reportLoading(...args: Parameters<RelayLobby['reportLoading']>): void {
    this.lobby('reportLoading', args);
  }
  say(...args: Parameters<RelayLobby['say']>): void {
    this.lobby('say', args);
  }
  signal(...args: Parameters<RelayLobby['signal']>): void {
    this.lobby('signal', args);
  }
  sayInHall(...args: Parameters<RelayLobby['sayInHall']>): void {
    this.lobby('sayInHall', args);
  }
  kick(...args: Parameters<RelayLobby['kick']>): void {
    this.lobby('kick', args);
  }
  sendBlob(...args: Parameters<RelayLobby['sendBlob']>): void {
    this.lobby('sendBlob', args);
  }

  private lobby<K extends LobbyAction>(name: K, args: Parameters<RelayLobby[K]>): void {
    this.post({ kind: 'lobby', name, args });
  }
}

/** The speed the relay's clock runs at: governed down to the slowest member's pace, else as requested. */
export function runningSpeed(client: Pick<RelayClientView, 'speed' | 'governed'>): number {
  return client.governed?.speed ?? client.speed;
}

/** The assigned input delay in wall time at the speed the clock runs at. */
export function inputDelayMs(
  client: Pick<RelayClientView, 'delayTicks' | 'speed' | 'governed'>,
): number | null {
  return client.delayTicks === null ? null : (client.delayTicks * TICK_MS) / runningSpeed(client);
}

/**
 * The driver the runtime runs a relayed world through: the worker session's delivery, with the relay's
 * clock. Tempo and pause read as the relay last broadcast them and change by request; the session's
 * own speed follows the speed the relay's clock runs at, governed or requested, so its interpolation
 * keeps pace.
 */
export function relayedSessionDriver(
  session: SessionDriver,
  client: Pick<RelayClientView, 'paused' | 'speed' | 'governed' | 'setPaused' | 'setSpeed'>,
): SessionDriver {
  return {
    get paused() {
      return client.paused;
    },
    get speed() {
      return client.speed;
    },
    get droppedTicks() {
      return session.droppedTicks;
    },
    maxStepsPerFrame: session.maxStepsPerFrame,
    setPaused: (paused) => client.setPaused(paused),
    setSpeed: (speed) => client.setSpeed(speed),
    advance: (elapsedMs, onTick) => {
      const running = runningSpeed(client);
      if (session.speed !== running) session.setSpeed(running);
      return session.advance(elapsedMs, onTick);
    },
    submit: (envelope) => session.submit(envelope),
    captureSave: (options) => session.captureSave(options),
  };
}

/**
 * The tick the relay confirmed the match ended at, once the runtime delivered it: the facts arrive
 * ahead of the ticks a frame delivers, and the outcome is read off the delivered world with them.
 */
export function deliveredMatchEnd(
  client: Pick<RelayClientView, 'endedTick'>,
  delivered: { readonly tick: number },
): number | null {
  const ended = client.endedTick;
  return ended !== null && delivered.tick >= ended ? ended : null;
}
