import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { isAxiosError } from "axios";
import { errorText, http } from "../api";

type ReadResult<T> = { data: T; meta?: { pages: number; total: number; serverNow?: string; asOf?: string; snapshot?: string; corrections?: {revisedTrials:number;entries:number;upgraded:number;downgraded:number} } };

// Keep earlier page or project responses from ever appearing under a new selector.
export function useRead<T>(url: string, revision = 0) {
  const [attempt, setAttempt] = useState(0);
  const key = [url, revision, attempt].join("|");
  const [state, setState] = useState<{ key: string; result?: ReadResult<T>; error?: string; errorCode?: string; clock?: {ms:number; received:number} }>({key:""});
  useEffect(() => {
    if (!url) return;
    const ctrl = new AbortController();
    http.get<ReadResult<T>>(url, {signal: ctrl.signal}).then(({data, headers}) => {
      if (ctrl.signal.aborted) return;
      const ms = Date.parse(data.meta?.serverNow || headers.date || "");
      setState({key, result: data, clock: Number.isFinite(ms) ? {ms, received: performance.now()} : undefined});
    }).catch(e => {
      if (!ctrl.signal.aborted) setState({key, error: errorText(e), errorCode:isAxiosError(e) ? e.response?.data?.error?.code : undefined});
    });
    return () => ctrl.abort();
  }, [key]);
  return {errorCode: state.key === key ? state.errorCode : undefined, clock: state.key === key ? state.clock : undefined, result: state.key === key ? state.result : undefined, error: state.key === key ? state.error : undefined,
    retry: () => setAttempt(n => n + 1)};
}

export function ReadState({error, retry, label}: {error?: string; retry: () => void; label: string}) {
  return error ? <p role="alert" className="st-error">{error} <button type="button" className="st-text" onClick={retry}>重新读取</button></p> :
    <p className="st-muted" role="status">{label}</p>;
}

export function Pager({page, pages = 0, setPage, label}: {page: number; pages?: number; setPage: (n: number) => void; label: string}) {
  if (pages <= 1) return null;
  return <nav className="st-pager" aria-label={label + "分页"}>
    <button type="button" aria-label={label + "上一页"} onClick={() => setPage(page - 1)} disabled={page <= 1}><ChevronLeft size={16}/></button>
    <span>{page} / {pages}</span>
    <button type="button" aria-label={label + "下一页"} onClick={() => setPage(page + 1)} disabled={page >= pages}><ChevronRight size={16}/></button>
  </nav>;
}

