import type { GlslProgramSource } from '../shaders/program-source.js';
import { WEATHER_REACH_GLSL } from '../weather/weather-reach.js';

/** How far past the storm's ellipse its quads reach, as a share of its radii: room for the sand's ragged
 *  end, which wavers about the edge. */
export const STORM_QUAD_REACH = 1.25;
/** How far the end of the sand wavers in and out, as a share of the storm's radii. */
const EDGE_WAVER = 0.14;
/** World px across one drift of the ground's sand. The map is seen from above at an angle, so it lies flat. */
const DRIFT_PX = [330, 170] as const;
/** World px between two rows of driven grains, and the length of a row's cells, a grain in some of them. */
const GRAIN_ROW_PX = 9;
const GRAIN_CELL_PX = 150;
/** The share of the cells that carry a grain. */
const GRAIN_SHARE = 0.42;
/** World px a second the grains fly by, the slowest and the fastest row. */
const GRAIN_SPEED = [420, 780] as const;
const SAND_LIGHT = 'vec3(0.93, 0.78, 0.50)';
const SAND_DARK = 'vec3(0.72, 0.54, 0.30)';

const float = (value: number): string => value.toFixed(3);

/** The quad spans the storm's ellipse with `aUV` in -1..1; `vWorld` is the point in world px. */
const STORM_VERTEX = `#version 300 es
precision highp float;
in vec2 aPosition;
in vec2 aUV;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform vec4 uColor;
out vec2 vUV;
out vec2 vWorld;
out vec4 vColour;
void main() {
  vec3 world = uTransformMatrix * vec3(aPosition, 1.0);
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * world).xy, 0.0, 1.0);
  vUV = aUV;
  vWorld = world.xy;
  vColour = uColor * uWorldColorAlpha;
}`;

const FRAGMENT_HEAD = `#version 300 es
precision highp float;
in vec2 vUV;
in vec2 vWorld;
in vec4 vColour;
// Game seconds its wind has blown at full speed, the share of its radius it holds in full, and the side the
// wind blows to: 1 east, -1 west.
uniform vec3 uStorm;
out vec4 finalColor;
${WEATHER_REACH_GLSL}
// Drifts of sand as -1..1, sines bent by sines, carried along by the wind.
float drifts(vec2 world, float seconds) {
  vec2 p = world / vec2(${DRIFT_PX.map(float).join(', ')}) - vec2(seconds * 0.55, 0.0);
  float broad = sin(p.x * 2.1 + 1.6 * sin(p.y * 1.7 + seconds * 0.23)) * sin(p.y * 2.3 + 1.4 * sin(p.x * 1.3 - seconds * 0.31));
  vec2 q = p * 2.9 + vec2(broad, 4.0);
  float fine = sin(q.x * 1.9 + 1.5 * sin(q.y * 1.3)) * sin(q.y * 2.1 + 1.2 * sin(q.x * 1.1));
  return 0.68 * broad + 0.32 * fine;
}
// The point as the pattern is laid out, down the wind.
vec2 downwind() {
  return vec2(vWorld.x * uStorm.z, vWorld.y);
}
// The share of the storm that holds here: all of it in the core, none past a ragged edge.
float held(float drift) {
  return (1.0 - smoothstep(uStorm.y, 1.0, length(vUV) + ${float(EDGE_WAVER)} * drift)) * sightReach(vWorld);
}`;

/**
 * A sandstorm's sand along the ground: uneven drifts that thin out toward its edge as its hold on the
 * fighters does. Both sand shaders have to read by themselves, since a player may draw no weather, and to
 * stay cheap for the weak machine that turned it off: a few sines, no texture noise and no loop. Both keep
 * to the ground the viewer sees, so a storm in the fog gives no fight away. Our own look, tuned by eye.
 */
export const SANDSTORM_GROUND_SOURCE: GlslProgramSource = {
  name: 'sandstorm-ground',
  vertex: STORM_VERTEX,
  fragment: `${FRAGMENT_HEAD}
void main() {
  float drift = drifts(downwind(), uStorm.x);
  float alpha = (0.52 + 0.26 * drift) * held(drift);
  vec3 colour = mix(${SAND_DARK}, ${SAND_LIGHT}, 0.55 + 0.4 * drift);
  finalColor = vec4(colour * alpha, alpha) * vColour;
}`,
};

/** A sandstorm's air: grains flying past in rows and thin veils of dust between them. */
export const SANDSTORM_AIR_SOURCE: GlslProgramSource = {
  name: 'sandstorm-air',
  vertex: STORM_VERTEX,
  fragment: `${FRAGMENT_HEAD}
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// One grain's streak: a sharp head down the wind, a tail behind it.
float grains(vec2 world, float rowPx, float cellPx, float seconds) {
  float across = world.y / rowPx + 0.8 * sin(world.x / 210.0 + seconds * 2.0);
  float row = floor(across);
  float speed = mix(${GRAIN_SPEED.map(float).join(', ')}, hash(vec2(row, 7.0)));
  float along = (world.x - seconds * speed) / cellPx + hash(vec2(row, 3.0)) * 17.0;
  float draw = hash(vec2(floor(along), row));
  float at = fract(along);
  float streak = smoothstep(0.25, 0.8, at) * (1.0 - smoothstep(0.8, 0.86, at));
  float body = 1.0 - smoothstep(0.1, 0.42, abs(fract(across) - 0.5));
  return step(1.0 - ${float(GRAIN_SHARE)}, draw) * streak * body * (0.45 + 0.55 * hash(vec2(row, draw * 91.0)));
}
void main() {
  vec2 world = downwind();
  float drift = drifts(world * 1.4 + 900.0, uStorm.x * 2.6);
  float grain = grains(world, ${float(GRAIN_ROW_PX)}, ${float(GRAIN_CELL_PX)}, uStorm.x);
  float veil = 0.16 + 0.2 * max(drift, 0.0);
  float alpha = min(veil + 0.62 * grain, 1.0) * held(drift);
  vec3 colour = mix(${SAND_DARK}, ${SAND_LIGHT}, min(0.6 + grain, 1.0));
  finalColor = vec4(colour * alpha, alpha) * vColour;
}`,
};
