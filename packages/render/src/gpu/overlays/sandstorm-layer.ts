import { TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import { Container, Mesh, MeshGeometry, Shader, UniformGroup } from 'pixi.js';
import type { Viewport } from '../../data/projection/index.js';
import { type DrawnSandstorm, sandstormsOf, stormEllipse } from '../../data/scene/sandstorm.js';
import type { ElevationField } from '../../data/terrain/index.js';
import { type GlslProgramSource, glProgramFor } from '../shaders/program-source.js';
import { WeatherReach } from '../weather/weather-reach.js';
import type { FogWashMask } from './fog-layer.js';
import { SANDSTORM_AIR_SOURCE, SANDSTORM_GROUND_SOURCE } from './sandstorm-shader.js';

export interface SandstormFrame {
  readonly snapshot: WorldSnapshot;
  readonly elevation: ElevationField;
  readonly viewport: Viewport;
  /** Interpolated render clock (`tick + alpha`), so a pause holds the storm. */
  readonly renderTime: number;
  /** Whether the weather is drawn, whose blown sand then fills the air over the storm. */
  readonly weather: boolean;
}

/** The two quads' strength at a full storm. The air's falls where the weather's own sand blows. Tuned by eye. */
const GROUND_ALPHA = 0.75;
const AIR_ALPHA = 0.55;
const AIR_ALPHA_UNDER_WEATHER = 0.2;
/** Radians a second the arms turn and the streaks drift by. Tuned by eye. */
const TURN_SPEED = 1.1;
const DRIFT_SPEED = 5;
const TAU = 2 * Math.PI;

const QUAD_CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];
const QUAD_INDICES = [0, 1, 2, 0, 2, 3];

interface Sand {
  readonly mesh: Mesh<MeshGeometry, Shader>;
  readonly uniforms: UniformGroup;
  readonly values: Float32Array;
}

interface StormQuads {
  readonly ground: Sand;
  readonly air: Sand;
}

/**
 * The sandstorms houses call up: turning sand with a clear rim on the ground under everyone, and driven
 * dust in the air over them. Drawn whether or not the player draws weather, since the storm decides a
 * battle; with weather on, its blown sand joins (`WeatherFeed.setStorms`). Two quads a storm in view.
 */
export class SandstormLayer {
  readonly ground = new Container();
  readonly air = new Container();
  private readonly storms = new Map<number, StormQuads>();
  private readonly reach = new WeatherReach();
  private readonly geometry = new MeshGeometry({
    positions: new Float32Array(QUAD_CORNERS),
    uvs: new Float32Array(QUAD_CORNERS),
    indices: new Uint32Array(QUAD_INDICES),
  });

  /** The map's size in cells. */
  setMap(cellsWide: number, cellsHigh: number): void {
    this.reach.setMap(cellsWide, cellsHigh);
  }

  /** The fog wash the sand keeps off. */
  watchFog(mask: FogWashMask): void {
    this.reach.watchFog(mask);
  }

  /** Once a frame, after the fog drew its own. */
  draw(frame: SandstormFrame): void {
    const drawn = sandstormsOf(frame.snapshot, frame.renderTime);
    if (drawn.length === 0 && this.storms.size === 0) return;
    if (this.reach.update()) {
      for (const { ground, air } of this.storms.values()) {
        bindFog(ground, this.reach);
        bindFog(air, this.reach);
      }
    }
    const standing = new Set<number>();
    for (const storm of drawn) {
      standing.add(storm.id);
      this.pose(this.quadsOf(storm.id), storm, frame);
    }
    for (const [id, quads] of this.storms) {
      if (standing.has(id)) continue;
      retire(quads.ground);
      retire(quads.air);
      this.storms.delete(id);
    }
  }

  private pose(quads: StormQuads, storm: DrawnSandstorm, frame: SandstormFrame): void {
    const at = stormEllipse(storm);
    const y = at.y - frame.elevation.liftAtNode(storm.hx, storm.hy);
    const { viewport } = frame;
    const seen =
      storm.strength > 0 &&
      at.x + at.radiusX >= viewport.minX &&
      at.x - at.radiusX <= viewport.maxX &&
      y + at.radiusY >= viewport.minY &&
      y - at.radiusY <= viewport.maxY;
    const seconds = frame.renderTime / TICKS_PER_SECOND;
    const air = frame.weather ? AIR_ALPHA_UNDER_WEATHER : AIR_ALPHA;
    for (const [sand, alpha] of [
      [quads.ground, GROUND_ALPHA],
      [quads.air, air],
    ] as const) {
      sand.mesh.visible = seen;
      if (!seen) continue;
      sand.mesh.position.set(at.x, y);
      sand.mesh.scale.set(at.radiusX, at.radiusY);
      sand.mesh.alpha = alpha * storm.strength;
      sand.values[0] = (seconds * TURN_SPEED) % TAU;
      sand.values[1] = (seconds * DRIFT_SPEED) % TAU;
      sand.uniforms.update();
    }
  }

  private quadsOf(id: number): StormQuads {
    let quads = this.storms.get(id);
    if (quads === undefined) {
      quads = { ground: this.mint(SANDSTORM_GROUND_SOURCE), air: this.mint(SANDSTORM_AIR_SOURCE) };
      this.ground.addChild(quads.ground.mesh);
      this.air.addChild(quads.air.mesh);
      this.storms.set(id, quads);
    }
    return quads;
  }

  private mint(source: GlslProgramSource): Sand {
    const { uniforms, values } = stormUniforms();
    const shader = new Shader({
      glProgram: glProgramFor(source),
      resources: {
        storm: uniforms,
        weatherReach: this.reach.uniforms,
        uReachFog: this.reach.fogSource,
      },
    });
    return { mesh: new Mesh({ geometry: this.geometry, shader }), uniforms, values };
  }

  destroy(): void {
    for (const quads of this.storms.values()) {
      retire(quads.ground);
      retire(quads.air);
    }
    this.storms.clear();
    this.ground.destroy({ children: true });
    this.air.destroy({ children: true });
    this.geometry.destroy(true);
  }
}

function stormUniforms(): Pick<Sand, 'uniforms' | 'values'> {
  const values = new Float32Array(2);
  return { values, uniforms: new UniformGroup({ uStorm: { value: values, type: 'vec2<f32>' } }) };
}

function bindFog(sand: Sand, reach: WeatherReach): void {
  if (sand.mesh.shader !== null) sand.mesh.shader.resources.uReachFog = reach.fogSource;
}

function retire(sand: Sand): void {
  sand.mesh.shader?.destroy();
  sand.mesh.destroy();
}
