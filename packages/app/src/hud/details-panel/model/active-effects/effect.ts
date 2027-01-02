import type { EffectIcon } from '@open-northland/ui/parts/effect-icon';

export const PERCENT = 100;

/** The states the panel shows acting on a person, in the strip's fixed order: the harmful ones first, the
 *  gravest ahead, then the helpful ones, then what the map set on the person. */
export const ACTIVE_EFFECT_ORDER = [
  'frozen',
  'shocked',
  'stunned',
  'poisoned',
  'ablaze',
  'burning',
  'starving',
  'spent',
  'weakened',
  'tired',
  'chilled',
  'sandBlown',
  'faithless',
  'hidden',
  'ambush',
  'blessed',
  'cared',
  'raging',
  'agile',
  'hastened',
  'potionMending',
  'mending',
  'relief',
  'merry',
  'practised',
  'frostBlows',
  'needsNothing',
  'unharmable',
  'slow',
  'fast',
  'noExperience',
  'shoesLast',
  'ageless',
] as const satisfies readonly EffectIcon[];

export type ActiveEffectKind = (typeof ACTIVE_EFFECT_ORDER)[number];

/** One state acting on a person now. */
export interface ActiveEffect {
  readonly kind: ActiveEffectKind;
  readonly title: string;
  /** What it changes, with its size, in one or a few sentences. */
  readonly text: string;
  /** Game seconds it still lasts; null for one that holds as long as its cause. */
  readonly secondsLeft: number | null;
  /** What ends it or where it holds; null for a timed one and for what the map set. */
  readonly until: string | null;
}

/** One state built of its texts and of what ends it. */
export function effect(
  kind: ActiveEffectKind,
  copy: { readonly title: string; readonly text: string },
  ends: { readonly secondsLeft: number } | { readonly until: string } | null,
): ActiveEffect {
  return {
    kind,
    title: copy.title,
    text: copy.text,
    secondsLeft: null,
    until: null,
    ...ends,
  };
}
