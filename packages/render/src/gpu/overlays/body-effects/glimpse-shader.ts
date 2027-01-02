import type { GlslProgramSource } from '../../shaders/program-source.js';

/** World px round the figure its quad and the copy of the ground under it add: what the bent light reaches. */
export const GLIMPSE_MARGIN_PX = 5;

/** World px the light is thrown off by, at most; kept under {@link GLIMPSE_MARGIN_PX}. */
const BEND_PX = 4;
/** World px in from his outline over which the bend comes up, so that no edge gives his shape away. */
const SOFT_EDGE_PX = 1.5;
/** The least share of the bend left at the low of its slow swell. */
const SWELL_LOW = 0.5;

const float = (value: number): string => value.toFixed(3);

/**
 * The air over a man hidden from the viewer: nothing of him is drawn, only what lies behind him, thrown a
 * little off its place by waves that run through him and die away towards his outline. Our own look, tuned
 * by eye to be missed by whoever is not looking.
 */
export const GLIMPSE_SOURCE: GlslProgramSource = {
  name: 'glimpse',
  vertex: `#version 300 es
precision highp float;
in vec2 aPosition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
// The feet in world px, and the quad from them: its corner and its size.
uniform vec2 uFeet;
uniform vec4 uBox;
out vec2 vLocal;
void main() {
  vLocal = uBox.xy + aPosition * uBox.zw;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * vec3(uFeet + vLocal, 1.0)).xy, 0.0, 1.0);
}`,
  fragment: `#version 300 es
precision highp float;
in vec2 vLocal;
uniform sampler2D uBody;
uniform sampler2D uHead;
// What the target held under the quad, and where that lies in it: corner and size in target px.
uniform sampler2D uBehind;
uniform vec4 uBehindRect;
// Target px per world px.
uniform vec2 uPxPerWorld;
// A part's frame on its page (corner and size in texels; no size, no part), and its place: the corner in px
// from the feet, its scale, and 1 where its page holds the coverage in green, 0 in alpha.
uniform vec4 uBodyFrame;
uniform vec4 uBodyPlace;
uniform vec4 uHeadFrame;
uniform vec4 uHeadPlace;
// Seconds of game time, the man's own phase and the share of the bend the crowd round him leaves him.
uniform vec3 uClock;
out vec4 finalColor;
const float EDGE = ${float(SOFT_EDGE_PX)};
float texelOf(sampler2D page, vec4 frame, float green, vec2 at) {
  if (at.x < 0.0 || at.y < 0.0 || at.x >= frame.z || at.y >= frame.w) return 0.0;
  vec4 texel = texelFetch(page, ivec2(frame.xy + at), 0);
  return mix(texel.a, texel.g, green);
}
float partOf(sampler2D page, vec4 frame, vec4 place, vec2 local) {
  if (frame.z <= 0.0) return 0.0;
  vec2 at = (local - place.xy) / place.z - 0.5;
  vec2 base = floor(at);
  vec2 f = at - base;
  return mix(
    mix(texelOf(page, frame, place.w, base), texelOf(page, frame, place.w, base + vec2(1.0, 0.0)), f.x),
    mix(texelOf(page, frame, place.w, base + vec2(0.0, 1.0)), texelOf(page, frame, place.w, base + vec2(1.0)), f.x),
    f.y);
}
float figure(vec2 local) {
  return max(partOf(uBody, uBodyFrame, uBodyPlace, local), partOf(uHead, uHeadFrame, uHeadPlace, local));
}
// How much of the figure still covers the pixel when it is drawn in by this many world px.
float within(float inset) {
  vec2 x = vec2(inset, 0.0);
  vec2 y = vec2(0.0, inset);
  return min(
    min(figure(vLocal + x), figure(vLocal - x)),
    min(figure(vLocal + y), figure(vLocal - y)));
}
void main() {
  float cover = figure(vLocal);
  if (cover <= 0.0) discard;
  float t = uClock.x + uClock.y;
  float swell = mix(${float(SWELL_LOW)}, 1.0, 0.5 + 0.5 * sin(t * 1.1));
  float depth = 0.5 * (within(EDGE) + within(0.5 * EDGE));
  vec2 bend = ${float(BEND_PX)} * uClock.z * swell * depth * vec2(
    sin(vLocal.y * 0.5 + t * 2.3) * cos(vLocal.x * 0.21 - t * 0.9),
    sin(vLocal.x * 0.43 - t * 1.7) * cos(vLocal.y * 0.27 + t * 1.3));
  vec2 from = gl_FragCoord.xy + bend * uPxPerWorld - uBehindRect.xy;
  from = clamp(from, vec2(0.5), uBehindRect.zw - 0.5) / vec2(textureSize(uBehind, 0));
  finalColor = vec4(texture(uBehind, from).rgb * cover, cover);
}`,
};
