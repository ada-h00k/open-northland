import type { EquipFire } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { type Child, dataTable, paragraph, type TableRow } from './parts.js';

type Burns = Pick<EquipFire, 'small' | 'big'>;

/** What `fire` lights, by what chance, and what each size of it takes; empty for none. */
export function fireFacts(fire: EquipFire | undefined): readonly Child[] {
  if (fire === undefined) return [];
  const text = messages().knowledge.entry.fire;
  const row = (label: string, chance: number, { small, big }: Burns): TableRow => ({
    label,
    cells: [
      { text: `${chance}%` },
      { text: formatMessage(text.amount, small) },
      { text: formatMessage(text.amount, big) },
    ],
  });
  const { bare, metal, structure } = fire.ignite;
  return [
    dataTable(
      [{ title: text.title }, { title: text.chance }, { title: text.small }, { title: text.big }],
      [
        row(text.bare, bare, fire),
        row(text.metal, metal, fire),
        row(text.house, structure, fire.house),
        row(text.vehicle, structure, fire.vehicle),
      ],
    ),
    paragraph(text.note),
  ];
}
