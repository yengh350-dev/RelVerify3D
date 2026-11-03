type DraftStorage = Pick<Storage, "getItem" | "setItem">;
export type SimulationDraft = {
  version: 1;
  config: Record<string, any>;
  name: string;
  projectId: string;
  source: any | null;
  updatedAt: string;
};
export const simulationDraftKey = (userId: string) =>
  `rv.simulation-draft.v1.${userId}`;
export function readSimulationDraft(
  storage: DraftStorage,
  key: string,
): SimulationDraft | null {
  try {
    const value = JSON.parse(storage.getItem(key) || "null");
    if (
      !value ||
      value.version !== 1 ||
      !value.config ||
      typeof value.config.domain !== "string" ||
      typeof value.config.device !== "string" ||
      typeof value.name !== "string" ||
      typeof value.projectId !== "string"
    )
      return null;
    return value;
  } catch {
    return null;
  }
}
export function writeSimulationDraft(
  storage: DraftStorage,
  key: string,
  value: Omit<SimulationDraft, "version" | "updatedAt">,
) {
  const draft: SimulationDraft = {
    ...value,
    version: 1,
    updatedAt: new Date().toISOString(),
  };
  try {
    storage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}
export function simulationConfigSnapshot(config: Record<string, any>) {
  const { reset, ...value } = config;
  return value;
}
