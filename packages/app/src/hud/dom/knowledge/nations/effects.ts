import { formatMessage, messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import type { KnowledgeBase, KnowledgeGood } from '@open-northland/world-view/knowledge/model';
import {
  equipDurability,
  goodEffectClauses,
  weaponEffectClauses,
} from '../../../details-panel/model/good-effect.js';
import { weaponOf } from '../../../knowledge/combat.js';
import { amountText, wholeText } from '../../../knowledge/entry-format.js';
import { goodSubject } from '../../../knowledge/nation-differences/subjects.js';

/** What a good does for its bearer or its keeper, one clause a line. */
export function goodEffects(base: KnowledgeBase, good: KnowledgeGood): readonly string[] {
  const { equip, slaughterYield } = good;
  const text = messages().knowledge.entry.nation;
  const thrown = equip?.thrown?.damage[String(systems.ARMOR_MATERIAL.NONE)];
  const [weapon] = base.tribes.flatMap(({ typeId }) => weaponOf(base, good, typeId) ?? []);
  const lasts = equip === null ? null : equipDurability(equip);
  const yielded = slaughterYield.map(
    ({ goodType, amount }) => `${goodSubject(base, goodType).text} ${amountText(amount)}`,
  );
  return [
    ...(equip === null ? [] : goodEffectClauses(equip)),
    ...(thrown === undefined ? [] : [formatMessage(text.thrownDamage, { damage: wholeText(thrown) })]),
    ...(weapon === undefined ? [] : weaponEffectClauses(weapon)),
    ...(lasts === null ? [] : [lasts]),
    ...(yielded.length === 0 ? [] : [formatMessage(text.slaughter, { goods: yielded.join(', ') })]),
  ];
}
