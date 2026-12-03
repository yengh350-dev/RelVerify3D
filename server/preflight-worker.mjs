import { parentPort, workerData } from 'node:worker_threads';
import { sceneResources } from './scene-resources.mjs';
import { configuredWorld } from '../dist/scenario-config.js';
import { inspectScene } from '../dist/scene-preflight.js';
import { inspectItinerary } from '../dist/itinerary-audit.js';
const config = workerData.config ?? workerData;
try {
  const { map } = await sceneResources.load(config, { geometryOnly: true });
  const world=configuredWorld(config,map);
  const options={margin:config.margin,extraRadius_mm:workerData.extraRadius_mm ?? 0};
  const result=workerData.mode==='itinerary' ? {mode:'itinerary', itinerary:inspectItinerary(world,options)}
    : inspectScene(world,options);
  parentPort.postMessage({ result: { ...result, config, checkedAt: new Date().toISOString(), source: 'server-preflight-worker' } });
} catch (error) { parentPort.postMessage({ error: error.message }); }
