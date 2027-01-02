import { SHOCK_UNIT } from '../../data/effects/body-coat.js';
import { SHOCK_COAT } from '../../data/effects/shock.js';

/**
 * A body lightning holds, by the coat packed above the rage (`data/effects/body-coat.ts`), where a fire's
 * light takes the values past it. An authored look, with no texture taps.
 */
export const SHOCK_COAT_GLSL = /* glsl */ `
float shockCoatOf(float packed) {
  float coat = floor(packed / ${SHOCK_UNIT}.0);
  return coat > ${SHOCK_COAT.bones}.5 ? 0.0 : coat;
}
float belowShock(float packed) {
  return mod(packed, ${SHOCK_UNIT}.0);
}
vec3 coatShock(vec3 colour, float coat) {
  float light = dot(colour, vec3(0.25, 0.6, 0.15));
  if (coat > ${SHOCK_COAT.dark}.5) {
    return mix(vec3(0.1, 0.1, 0.42), vec3(0.94, 0.97, 1.0), smoothstep(0.1, 0.42, light));
  }
  if (coat > ${SHOCK_COAT.lit}.5) return vec3(0.05, 0.05, 0.2) + light * vec3(0.1, 0.12, 0.34);
  return mix(vec3(0.5, 0.56, 1.0), vec3(1.0), smoothstep(0.05, 0.75, light));
}
`;
