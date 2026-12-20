import { describe, expect, it } from 'vitest';
import { VehicleType } from '../../src/schema/actors/vehicles.js';

const CATAPULT = { typeId: 5, id: 'catapult', jobId: 54, hitpoints: 3600 } as const;
const FASTER_PCT = 115;

describe('VehicleType', () => {
  it('reads a vehicle Open Northland adds: burning shots and a drive pace', () => {
    const parsed = VehicleType.parse({ ...CATAPULT, burningShots: true, drivePct: FASTER_PCT });
    expect(parsed.burningShots).toBe(true);
    expect(parsed.drivePct).toBe(FASTER_PCT);
  });

  it('leaves both absent for a shipped vehicle', () => {
    const parsed = VehicleType.parse(CATAPULT);
    expect(parsed.burningShots).toBeUndefined();
    expect(parsed.drivePct).toBeUndefined();
  });

  it('rejects a pace that is not a positive whole percent, and burning shots turned off', () => {
    expect(() => VehicleType.parse({ ...CATAPULT, drivePct: 0 })).toThrow();
    expect(() => VehicleType.parse({ ...CATAPULT, drivePct: 112.5 })).toThrow();
    expect(() => VehicleType.parse({ ...CATAPULT, burningShots: false })).toThrow();
  });
});
