import { AGILITY_SHEEN_STEPS, AGILITY_UNIT } from '../../data/effects/agility.js';

/**
 * An agile body, by the level `packedAgility` packs above the frost and rage in `aFrost`: a light turquoise
 * air lies over its own colours, with wisps that drift and a sheen that breathes with the level. The wisps
 * sit in layer-local UVs and share the blood coat's noise. An authored look, with no texture taps.
 */
export const AGILITY_COAT_GLSL = /* glsl */ `
float agilityLevel(float packed) {
  return floor(packed / ${AGILITY_UNIT}.0);
}
float underAgility(float packed) {
  return packed - agilityLevel(packed) * ${AGILITY_UNIT}.0;
}
vec3 coatAgility(vec3 colour, vec2 uv, float level) {
  float light = dot(colour, vec3(0.25, 0.6, 0.15));
  float lit = smoothstep(0.05, 0.75, light);
  float sheen = level / ${AGILITY_SHEEN_STEPS}.0;
  float wisp = smoothstep(0.4, 0.8, bloodNoise(uv * vec2(2.6, 6.0) + vec2(0.0, sheen * 1.6)));
  vec3 air = mix(vec3(0.12, 0.38, 0.4), vec3(0.74, 1.0, 0.97), lit);
  return mix(colour, air, 0.32 + 0.16 * wisp) + vec3(0.08, 0.26, 0.25) * sheen * lit * (0.45 + wisp);
}
`;
