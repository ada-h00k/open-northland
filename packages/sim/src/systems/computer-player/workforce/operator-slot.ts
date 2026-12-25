import type { BuildingType } from '@open-northland/data';
import { contentIndex } from '../../../core/content-index.js';
import type { SystemContext } from '../../context.js';
import { isHunterJob } from '../../readviews/index.js';
import { isCarrierJob } from '../../stores/index.js';

/** Whether a man of `job` at a building of `type` works its recipes: neither a transport carrier nor a flag
 *  gatherer, whom the building only lodges. The hunters of a hunters' house dress its game themselves. */
export function isOperatorSlot(ctx: SystemContext, type: BuildingType, job: number): boolean {
  if (isCarrierJob(ctx, job)) return false;
  if (type.game !== undefined && isHunterJob(ctx.content, job)) return true;
  return !contentIndex(ctx.content).harvestJobs.has(job);
}
