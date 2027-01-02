import { JobAssignment, Settler } from '../../components/index.js';
import type { ChangeFeed, Entity, World } from '../../ecs/world.js';

/** Names the workplaces whose crew changed since the last {@link drain}: a worker bound or let go, or one
 *  there written in place, as when his nation changes. */
export class CrewChanges {
  private readonly workers: ChangeFeed;
  /** Where each bound settler stood at the last drain, so the post he left is named too. */
  private readonly postOf = new Map<Entity, Entity>();

  constructor(private readonly world: World) {
    this.workers = world.watchChanges([JobAssignment], [Settler]);
    for (const e of world.query(JobAssignment)) this.follow(e);
  }

  drain(visit: (workplace: Entity) => void): void {
    if (!this.workers.pending) return;
    const lost = this.workers.drain((e) => {
      const left = this.postOf.get(e);
      const joined = this.follow(e);
      if (left !== undefined) visit(left);
      if (joined !== undefined && joined !== left) visit(joined);
    });
    if (!lost) return;
    this.postOf.forEach(visit);
    this.postOf.clear();
    for (const e of this.world.query(JobAssignment)) this.follow(e);
    this.postOf.forEach(visit);
  }

  /** Note where `e` is bound now, and say where. */
  private follow(e: Entity): Entity | undefined {
    const post = this.world.tryGet(e, JobAssignment)?.workplace;
    if (post === undefined) this.postOf.delete(e);
    else this.postOf.set(e, post);
    return post;
  }
}
