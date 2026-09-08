// Public AI surface. UI/bots import policies from here; sim stays authoritative.
export * from './policy.js';
export { easyPolicy } from './easy.js';
export {
  makePolicy, normalPolicy, hardPolicy, NORMAL_OPTS, HARD_OPTS,
} from './normal.js';
export type { NormalOpts } from './normal.js';
export { estimateLeg, estimateRace } from './rollout.js';
export type { LegOdds } from './rollout.js';
