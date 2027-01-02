import { SHOCK_UNIT } from '../../data/effects/body-coat.js';
import { BURN_STEPS } from '../../data/effects/burning-bodies.js';
import { SHOCK_COAT } from '../../data/effects/shock.js';

/**
 * The light of its own flames on a burning body, by the steps packed past a shock's coats
 * (`data/effects/body-coat.ts`): warm, strongest on the lit parts, with the cold colours scorched. An
 * authored look, with no texture taps.
 */
export const BURN_COAT_GLSL = /* glsl */ `
float burnSteps(float packed) {
  return max(0.0, floor(packed / ${SHOCK_UNIT}.0) - ${SHOCK_COAT.bones}.0);
}
vec3 coatBurn(vec3 colour, float steps) {
  float light = dot(colour, vec3(0.25, 0.6, 0.15));
  vec3 lit = colour * vec3(0.96, 0.8, 0.64) + vec3(0.28, 0.1, 0.015) * (0.25 + 0.75 * light);
  return mix(colour, lit, steps / ${BURN_STEPS}.0);
}
`;
