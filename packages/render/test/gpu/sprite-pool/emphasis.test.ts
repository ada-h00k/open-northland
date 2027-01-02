import { describe, expect, it } from 'vitest';
import {
  DRIVERLESS_OUTLINE,
  TARGET_MARK_LIFT,
  TARGET_MARK_STYLE,
  type TargetFlash,
  type TargetTone,
  targetMarkBreath,
} from '../../../src/gpu/selection/style.js';
import { type Emphasis, type EmphasisFrame, emphasisOf } from '../../../src/gpu/sprite-pool/emphasis.js';
import { drawItem } from '../../support/fixtures.js';

const REF = 7;
const OTHER = 8;
const SEAT = 1;
const SECONDS = 0.3;
const AMBER = 0xffc020;

const man = drawItem('settler', { ref: REF });
const cart = drawItem('vehicle', { ref: REF, player: SEAT });
const driverless = drawItem('vehicle', { ref: REF, player: SEAT, driverless: true });

const only = new Set([REF]);
const marked = (tone: TargetTone) => new Map([[REF, tone]]);
const flash: TargetFlash = { tone: 'order', progress: 0.5 };
const seeThrough = { fadeOccluders: true, viewerSeat: SEAT };
const { candidate, doomed } = TARGET_MARK_STYLE;

const PLAIN: Partial<Emphasis> = { style: undefined };
const IVORY: Partial<Emphasis> = { style: 'outline' };
const FLAG: Partial<Emphasis> = { style: 'outline', outline: AMBER };
const OWNER: Partial<Emphasis> = { style: 'outline', outline: 'owner' };

const CASES: readonly (readonly [string, typeof man, EmphasisFrame, Partial<Emphasis>])[] = [
  ['nothing names it', man, {}, PLAIN],
  ['it is selected', man, { selection: only, selectionStyle: 'pulse' }, { style: 'pulse' }],
  ['the cursor rests over it', man, { hovered: REF }, IVORY],
  ['the cursor rests over another', man, { hovered: OTHER }, PLAIN],
  ['its flag is selected', man, { flagged: only }, FLAG],
  ['flag over selection', man, { flagged: only, selection: only, selectionStyle: 'ring-white' }, FLAG],
  ['flag over mark', man, { flagged: only, marks: marked('doomed') }, FLAG],
  [
    'selection over mark',
    man,
    { selection: only, selectionStyle: 'pulse', marks: marked('doomed') },
    { style: 'pulse' },
  ],
  ['a flash alone', man, { flashes: new Map([[REF, flash]]) }, { style: undefined, flash }],
  [
    'a candidate waits',
    man,
    { marks: marked('candidate') },
    { style: 'outline', ...candidate, lift: targetMarkBreath(SECONDS) },
  ],
  [
    'a candidate is aimed at',
    man,
    { marks: marked('candidate'), hovered: REF },
    { style: 'outline', ...candidate, lift: TARGET_MARK_LIFT },
  ],
  [
    'a doomed target',
    man,
    { marks: marked('doomed') },
    { style: 'outline', ...doomed, lift: TARGET_MARK_LIFT },
  ],
  ['a refused target under the cursor', man, { marks: marked('refused'), hovered: REF }, PLAIN],
  [
    'the cursor while another is marked',
    man,
    { marks: new Map([[OTHER, 'candidate']]), hovered: REF },
    PLAIN,
  ],
  ['a man in the see-through view', man, seeThrough, PLAIN],
  ['a vehicle in the see-through view', cart, seeThrough, OWNER],
  [
    'a driverless one of the viewer',
    driverless,
    seeThrough,
    { style: 'outline', outline: DRIVERLESS_OUTLINE, lift: 0 },
  ],
  ["another seat's driverless one", driverless, { ...seeThrough, viewerSeat: SEAT + 1 }, OWNER],
  ['a vehicle there under the cursor', cart, { ...seeThrough, hovered: REF }, IVORY],
  [
    'a vehicle there with a selection ring',
    cart,
    { ...seeThrough, selection: only, selectionStyle: 'ring-green' },
    OWNER,
  ],
  [
    'a vehicle there with a selection pulse',
    cart,
    { ...seeThrough, selection: only, selectionStyle: 'pulse' },
    { style: 'pulse' },
  ],
  ['a vehicle there while a pick is armed', cart, { ...seeThrough, marks: new Map() }, PLAIN],
];

describe('emphasisOf', () => {
  it.each(CASES)('%s', (_, item, frame, expected) => {
    expect(emphasisOf(item, { selectionTime: SECONDS, ...frame })).toEqual(expected);
  });

  it('leaves a fog ghost and a portrait-only body plain whatever names them', () => {
    const frame: EmphasisFrame = {
      ...seeThrough,
      flagged: only,
      hovered: REF,
      flashes: new Map([[REF, flash]]),
    };
    for (const hidden of [{ ghost: true }, { portraitOnly: true }]) {
      expect(emphasisOf({ ...cart, ...hidden }, frame)).toEqual(PLAIN);
    }
  });
});
