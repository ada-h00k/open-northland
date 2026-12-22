# Asset pipeline contract

The pipeline converts an unpacked [source data pack](../../docs/DATA-PACK.md) into the local runtime content.

- The output is served as static files. Name a served directory once, after the URL root the app fetches it at
  (`stages/content-tree.ts` or the stage that owns it), write referenced files lower-cased like the
  references, and write only what the app fetches.
- Report a missing output with `reportMissing` and any other warning with `reportNote` (`src/report.ts`), not
  `console.warn`: the CLI fails on a missing output, so a partial tree never passes for a whole one.
- The decoders in `packages/formats` and the map conversion in `packages/map-import` also run in browsers.
  They take bytes and import no `node:` module.
- A claim about a binary format needs byte-level evidence from an owned copy. Write small fixtures for this
  repository instead of cutting them from game files.
- A `[StaticObjects]` verb the decoder does not know fails the run: decode it, or add it to the skipped verbs
  when the original ignores it too.
- Record provenance only in the fields the schema has.

## Threads and kept results

- Convert many independent items with `inOrder` (`src/work/task.ts`): results, reports and the first error keep
  the items' order. CPU-bound work goes to a `Task`, a function of its plain-data input alone, exported by
  its module so a worker thread can load it. An error's class does not cross threads.
- A task with `kept` is stored between builds under a digest of its input and its module's bundled code
  (`src/work/results.ts`). It reads nothing else, not even a file beside its code, and answers `false` for a
  result that carries a failure, so the next build tries again.
- The module of a kept task imports no value from `@open-northland/data` or `@open-northland/map-format`:
  those change with the rules, and every kept result would be made again. Decide what is drawn, heard or
  named in the stage and pass the task pixels, samples and numbers.

## Corrections

A correction fixes an authoring error in the pack that no data rule can express. Every one names the text or
object it replaces and applies only while the pack still holds it. One the run did not apply fails the
pipeline: check whether the data now fixes it, then delete the correction or pin it again.

- `corrections/<id>.json` edits one map file pinned by its SHA-256: whole lines, `"format": "cif"`
  properties of an encrypted map script by line number, or `"format": "mapdat"` objects. The types in
  `src/corrections.ts` document the fields. Read the file through `readSourceFile`, or the correction counts
  as never applied.
- The rule files under `rules/`, `Data/logic/` and `Data/engine2d/inis/` take no correction: the pack holds them
  as they should read, so a balance change there never meets a pinned hash.
- `corrections/strings/tables.json` edits display strings and help texts by id, `strings/maps.json` a map's
  own strings (`src/string-corrections.ts`). In a help text, quote the shortest phrase that occurs once.
  `"from": null` adds an id the table lacks.
- Write `reason` in Polish for the maintainer who reviews the list.
- The run that applies a correction proves it. Do not test it against a file built from its own `from` lines.
- Our departures from the original's behavior belong in code, not here.

Text of a community map is edited by an overlay in [`translations/`](../../translations/AGENTS.md). It stays a
correction when:

- the text is the original's: a campaign map, `tutorial_001` to `tutorial_007`, or a map whose
  `opennorthland.json` names its original `game`. `stages/maps/provenance.ts` decides;
- it repairs the structure of a `briefings.txt`, such as a broken `[blockstart:...]` marker or picture tag.
  Edits to the prose of the same file still go to the overlay;
- another map folder shares the map's `map.dat` and text, since an overlay would apply to both;
- it adds a string id the map lacks, which the translations check would report in an overlay.
