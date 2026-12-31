// The seat defending itself. The autonomous HAI exposes only `HAI_Disable*`, so the shape and the radii
// here are approximations.

export { alarmOrders, LIGHT_RAID_MEN } from './alarm.js';
export { unitDanger } from './danger.js';
export { armiesComing, type EnemyArmy, takeWholeArmy } from './enemy-army.js';
export {
  answerableRaid,
  type EnemyGround,
  enemyGroundOf,
  NO_ENEMY_GROUND,
  raidersOffEnemyGround,
} from './enemy-ground.js';
export { enlistOrders } from './enlist.js';
export { SCOUT_CHASE_HOLD_TICKS, SCOUT_CHASERS_PER_SCOUT } from './militia.js';
export { keepsMobileGarrison, mobileGarrisonOrders } from './mobile-garrison.js';
export {
  builtTowers,
  MAP_AI_DEFENCE_REACH_POINTS,
  MAP_AI_PEACE_ARCHERS_PER_POST,
  mannedTowers,
  TOWER_GARRISON_ARCHERS,
  type TowerCrewRule,
  towerPostOrders,
} from './posts.js';
export { sortieOrders } from './sortie.js';
export {
  ALARM_MARGIN_NODES,
  ALARM_STAND_DOWN_MARGIN_NODES,
  type EnemyFire,
  enemyFire,
  enemyPosts,
  type Raider,
  raidOnTheSettlement,
  seatRaiders,
  seatVehicleThreats,
  THREAT_STAND_DOWN_MARGIN_NODES,
  threatWatchNodes,
  watchBandOf,
} from './threat.js';
export { wallSpanOf } from './walls.js';
