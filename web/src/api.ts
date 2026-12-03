import axios from "axios";
export const http = axios.create({
  baseURL: "/api/v1",
  timeout: 20000,
  withCredentials: true,
  headers: { "X-RV-Client": "web" },
});
export const authHttp = axios.create({
  baseURL: "/api/auth",
  timeout: 20000,
  withCredentials: true,
});
export const errorText = (e: any) => {
  if (e.code === "ECONNABORTED")
    return "请求等待超时，请稍后重试。已提交的后台实验会继续运行。";
  if (e.code === "ERR_NETWORK")
    return "暂时无法连接本地服务，请确认启动窗口仍在运行，然后重试。";
  const payload = e.response?.data?.error;
  if (payload?.details?.length)
    return (
      payload.message +
      "：" +
      payload.details
        .map((d: any) => `${d.field || "输入"} ${d.message}`)
        .join("；")
    );
  return (
    payload?.message ||
    e.response?.data?.message ||
    e.message ||
    "请求未完成，请重试"
  );
};
export async function get(path: string) {
  return (await http.get(path)).data.data;
}
export async function post(path: string, body?: any) {
  return (await http.post(path, body)).data.data;
}
export async function download(path: string, name: string) {
  const r = await http.get(path, { responseType: "blob" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(r.data);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export function downloadJSON(data: any, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function requestKey() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
    "",
  );
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join("-");
}
