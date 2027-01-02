import { RAGE_UNIT } from '../../data/effects/body-coat.js';
import { RAGE_GLOW_STEPS } from '../../data/effects/rage.js';

/**
 * A rage draught on a body, by the level packed above the frost (`data/effects/body-coat.ts`): a raging
 * body glows a hot red, brightest at its lit parts, a spent one loses colour and light. An authored look,
 * with no texture taps.
 */
export const RAGE_COAT_GLSL = /* glsl */ `
float rageLevel(float packed) {
  return floor(packed / ${RAGE_UNIT}.0);
}
float frostOf(float packed) {
  return packed - rageLevel(packed) * ${RAGE_UNIT}.0;
}
vec3 coatRage(vec3 colour, float level) {
  float light = dot(colour, vec3(0.25, 0.6, 0.15));
  if (level > ${RAGE_GLOW_STEPS}.5) {
    return mix(colour, vec3(light) * vec3(0.78, 0.8, 0.86), 0.55);
  }
  float glow = level / ${RAGE_GLOW_STEPS}.0;
  // Added light, brightest on the lit parts, so the glow parts from the dark red of a blood coat.
  vec3 ember = vec3(0.62, 0.13, 0.03) * (0.4 + 0.6 * smoothstep(0.1, 0.8, light));
  return colour * vec3(1.0, 0.9, 0.86) + ember * glow;
}
`;
