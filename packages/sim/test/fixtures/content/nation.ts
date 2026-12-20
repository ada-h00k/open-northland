import { type ContentSet, type NationTraits, parseContentSet } from '@open-northland/data';

/** `content` with tribe `tribe` carrying the given nation traits, the rest of the record at its defaults. */
export function withNationTraits(
  content: ContentSet,
  tribe: number,
  traits: Partial<NationTraits>,
): ContentSet {
  return parseContentSet({
    ...content,
    tribes: content.tribes.map((t) => (t.typeId === tribe ? { ...t, nation: traits } : t)),
  });
}
