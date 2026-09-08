// Public sim surface. Renderer/UI/AI may import ONLY from here (plus types).
export * from './types.js';
export * from './config.js';
export { createRng, fork } from './rng.js';
export { createGame } from './setup.js';
export { dispatch, tryDispatch, legalIntents, legalTileSpaces, applyTileTrigger } from './actions.js';
export { rankRacing, activePlayer, standings, intentsFor, publicView, playerView } from './selectors.js';
export { save, load, hashState, replay } from './serialize.js';
export { scoreLeg, scoreOverall, doLegReset, finishRace } from './scoring.js';
export { stackAt, locateCamel, moveCamelUnit, resolveGreyMover, forwardDir } from './movement.js';
