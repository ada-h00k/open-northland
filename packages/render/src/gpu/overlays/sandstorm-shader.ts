import type { GlslProgramSource } from '../shaders/program-source.js';
import { WEATHER_REACH_GLSL } from '../weather/weather-reach.js';

/** The rim's band of driven sand: where it lies and how wide it is, as shares of the storm's radius. */
const RIM_AT = 0.9;
const RIM_WIDTH = 0.1;
/** The arms the sand turns in: how many, and how far each winds from the centre to the rim, in radians. */
const ARMS = 5;
const ARM_WIND = 7;
const FINE_ARMS = 13;
const FINE_WIND = 11;
/** How far the arms bend from a true spiral, in radians. */
const ARM_BEND = 0.9;
/** The storm's calm eye, a share of the radius over which the arms fade in, so they never meet in a point. */
const EYE = 0.45;
/** The dust driven through the air over the storm: streaks across the wind and waves along it. */
const STREAK_ROWS = 46;
const STREAK_WAVES = 5;
const SAND_LIGHT = 'vec3(0.93, 0.78, 0.50)';
const SAND_DARK = 'vec3(0.66, 0.47, 0.24)';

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
// The turn of the arms and the drift of the streaks, both in radians.
uniform vec2 uStorm;
out vec4 finalColor;`;

/**
 * A sandstorm's sand on the ground: turning arms, and a rim that shows where the storm ends. Both sand
 * shaders have to read by themselves, since a player may draw no weather, and to stay cheap for the weak
 * machine that turned it off: no noise and no loop. Both keep to the ground the viewer sees, so a storm in
 * the fog gives no fight away. Our own look, tuned by eye.
 */
export const SANDSTORM_GROUND_SOURCE: GlslProgramSource = {
  name: 'sandstorm-ground',
  vertex: STORM_VERTEX,
  fragment: `${FRAGMENT_HEAD}
${WEATHER_REACH_GLSL}
void main() {
  float radius = length(vUV);
  float bend = ${float(ARM_BEND)} * sin(vUV.x * 3.7 + uStorm.x) * sin(vUV.y * 4.3 - uStorm.x);
  float angle = atan(vUV.y, vUV.x);
  float arms = 0.5 + 0.5 * sin(angle * ${float(ARMS)} + radius * ${float(ARM_WIND)} - uStorm.x + bend);
  float fine = 0.5 + 0.5 * sin(angle * ${float(FINE_ARMS)} + radius * ${float(FINE_WIND)} - uStorm.y + bend);
  float off = (radius - ${float(RIM_AT)}) / ${float(RIM_WIDTH)};
  float rim = exp(-off * off * 2.0) * (0.55 + 0.45 * fine);
  float light = arms * arms * (0.6 + 0.4 * fine) * smoothstep(0.0, ${float(EYE)}, radius);
  float alpha = min(0.34 + 0.30 * light + 0.5 * rim, 1.0) * (1.0 - smoothstep(${float(1 - RIM_WIDTH / 2)}, 1.0, radius)) * sightReach(vWorld);
  vec3 colour = mix(${SAND_DARK}, ${SAND_LIGHT}, min(0.35 + light, 1.0));
  finalColor = vec4(colour * alpha, alpha) * vColour;
}`,
};

/** A sandstorm's dust in the air over it, driven sideways in streaks. */
export const SANDSTORM_AIR_SOURCE: GlslProgramSource = {
  name: 'sandstorm-air',
  vertex: STORM_VERTEX,
  fragment: `${FRAGMENT_HEAD}
${WEATHER_REACH_GLSL}
void main() {
  float row = vUV.y * ${float(STREAK_ROWS)};
  float sway = sin(vUV.x * 3.1 + uStorm.x) * 1.7;
  float streak = max(sin(row + sway) * sin(row * 0.37 - sway * 2.3 + 1.3), 0.0);
  float light = streak * (0.5 + 0.5 * sin(vUV.x * ${float(STREAK_WAVES)} - uStorm.y + row * 0.53));
  float alpha = (0.22 + 0.55 * light) * (1.0 - smoothstep(0.7, 1.0, length(vUV))) * sightReach(vWorld);
  vec3 colour = mix(${SAND_DARK}, ${SAND_LIGHT}, min(0.35 + light, 1.0));
  finalColor = vec4(colour * alpha, alpha) * vColour;
}`,
};
