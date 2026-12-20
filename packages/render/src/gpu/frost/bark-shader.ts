import { BARK_SHEEN_STEPS, BARK_UNIT } from '../../data/effects/bark.js';

/**
 * A bark skin on a warded body, by the level `packedBark` packs above the frost and rage in `aFrost`:
 * the body turns to furrowed wood that keeps its shading, under a pale wood sheen that breathes with the
 * level. Furrows sit in layer-local UVs and share the blood coat's noise. An authored look, with no
 * texture taps.
 */
export const BARK_COAT_GLSL = /* glsl */ `
float barkLevel(float packed) {
  return floor(packed / ${BARK_UNIT}.0);
}
float underBark(float packed) {
  return packed - barkLevel(packed) * ${BARK_UNIT}.0;
}
vec3 coatBark(vec3 colour, vec2 uv, float level) {
  float light = dot(colour, vec3(0.25, 0.6, 0.15));
  vec2 p = uv * vec2(9.0, 2.2);
  float furrow = bloodNoise(p) * 0.6 + bloodNoise(p * vec2(2.1, 1.3) + 7.0) * 0.4;
  vec3 wood = mix(vec3(0.17, 0.12, 0.08), vec3(0.52, 0.41, 0.29), smoothstep(0.05, 0.75, light));
  wood *= 0.62 + 0.76 * furrow;
  float sheen = level / ${BARK_SHEEN_STEPS}.0;
  vec3 glint = vec3(0.2, 0.15, 0.08) * smoothstep(0.15, 0.75, light);
  return mix(colour, wood, 0.6) + glint * sheen;
}
`;
