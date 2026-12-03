import { http } from "./api";

// Keep an unacknowledged intent across a reload of this tab. Different requests
// can remain unresolved independently, including a single run and a batch.
const pending = new Map<string, string>();
export const stableJSON = (value: unknown) => JSON.stringify(value, (_key, item) =>
  item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    : item,
);

function newKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

export async function submitExperiment(userId: string, path: string, body: unknown) {
  const slot = "rv.pending-run.v1." + stableJSON([userId, path, body]);
  let key = pending.get(slot);
  let fresh = false;
  if (!key) {
    try { key = sessionStorage.getItem(slot) || undefined; } catch {}
    if (!key) { key = newKey(); fresh = true; }
    pending.set(slot, key);
    try { sessionStorage.setItem(slot, key); } catch {}
  }
  const acknowledge = () => {
    if (pending.get(slot) === key) pending.delete(slot);
    try { if (sessionStorage.getItem(slot) === key) sessionStorage.removeItem(slot); } catch {}
  };
  try {
    const response = await http.post(path, body, { headers: { "Idempotency-Key": key } });
    acknowledge();
    return response.data.data;
  } catch (error: any) {
    if (!error.response || error.response.status >= 500) {
      throw new Error("尚未收到提交回执。请保留当前配置，再点一次同一提交按钮，系统会核对原请求。");
    }
    // A 401/403/429 on a retry can precede the receipt lookup. Keep the old
    // key if an earlier attempt had an unknown outcome.
    if (error.response.data?.error?.code === "IDEMPOTENCY_CONFLICT" ||
        (fresh && [400, 401, 403, 404, 413, 422, 429].includes(error.response.status))) {
      acknowledge();
    }
    throw error;
  }
}
