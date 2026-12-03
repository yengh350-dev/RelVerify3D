import { compareObservationStrategies } from "../../../dist/relation-strategy-comparison.js";
self.onmessage = ({data}) => {
  try { self.postMessage({result:compareObservationStrategies(data)}); }
  catch(e) { self.postMessage({error:e instanceof Error ? e.message : "策略对照未完成"}); }
};
