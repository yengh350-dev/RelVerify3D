import { readFile } from 'node:fs/promises';
import { createSceneResources } from '../dist/scene-resources.js';

export const sceneResources = createSceneResources(async file =>
  JSON.parse(await readFile(new URL('../dist/data/' + file, import.meta.url), 'utf8'))
);
