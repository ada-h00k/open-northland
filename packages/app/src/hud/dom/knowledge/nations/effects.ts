import { formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type { KnowledgeBase, KnowledgeGood } from '@open-northland/world-view/knowledge/model';
import { SECONDS_PER_TICK } from '../../../knowledge/base.js';
import { amountText, equipDurability, equipEffects, wholeText } from '../../../knowledge/entry-format.js';
import { goodSubject } from '../../../knowledge/nation-differences/subjects.js';

/** What a good does for its bearer or its keeper, one clause a line. */
export function goodEffects(
  base: KnowledgeBase,
  { equip, slaughterYield }: KnowledgeGood,
): readonly string[] {
  const text = messages().knowledge.entry.nation;
  const thrown = equip?.thrown?.damage[String(systems.ARMOR_MATERIAL.NONE)];
  const lasts = equip === null ? null : equipDurability(equip);
  const yielded = slaughterYield.map(
    ({ goodType, amount }) => `${goodSubject(base, goodType).text} ${amountText(amount)}`,
  );
  return [
    ...(thrown === undefined
      ? []
      : [messages().hud.goodEffect.thrown, formatMessage(text.thrownDamage, { damage: wholeText(thrown) })]),
    ...(equip === null ? [] : equipEffects(equip, (ticks) => ticks * SECONDS_PER_TICK)),
    ...(lasts === null ? [] : [lasts]),
    ...(yielded.length === 0 ? [] : [formatMessage(text.slaughter, { goods: yielded.join(', ') })]),
  ];
}
