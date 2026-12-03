const sceneDirectory = "/assets/engineering/scenes/";
const basicScenes = new Set(["warehouse", "factory", "workcell", "campus", "solar", "barn"]);
const relationScenes = new Set(["receiving", "coldstore", "assembly", "pumpbay", "concourse", "baggage", "metrology"]);

// Standard environment views illustrate a domain. The adjacent plan uses the selected task's geometry.
export function missionSceneReference(domain: string, layout?: string) {
  if (!basicScenes.has(domain)) return undefined;
  const industrial = domain === "workcell" || (["warehouse", "factory"].includes(domain) && layout !== "legacy");
  return sceneDirectory + (industrial ? "industrial-" + domain + ".webp" : domain + ".jpg");
}

export function relationSceneReference(scene: string) {
  return relationScenes.has(scene) ? sceneDirectory + "relation-" + scene + ".webp" : undefined;
}
