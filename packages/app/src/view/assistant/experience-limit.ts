import { components, type PlayerCommand } from '@open-northland/sim';
import type { SessionHost } from '@open-northland/world/session/index';
import type { AssistantLimitSeam } from '../../hud/dom/assistant-window/index.js';

/** Live experience-limit seam for the seat `player` names, read on every call so a spectator's window follows
 *  its watched seat; no seat reads the default. A read-only session rejects every write. */
export function assistantExperienceLimitSeam(
  host: Pick<SessionHost, 'assistantExperienceLimit'>,
  player: () => number | null,
  enqueue: (command: PlayerCommand) => void,
  writable: () => boolean = () => true,
): AssistantLimitSeam {
  return {
    read: () => {
      const seat = player();
      return seat === null
        ? components.DEFAULT_ASSISTANT_EXPERIENCE_LIMIT
        : host.assistantExperienceLimit(seat);
    },
    set: (percent) => {
      const seat = player();
      if (!writable() || seat === null) return false;
      enqueue({ kind: 'setAssistantExperienceLimit', player: seat, percent });
      return true;
    },
  };
}
