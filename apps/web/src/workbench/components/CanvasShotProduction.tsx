import { useEffect, useRef, useState } from "react";
import type { ShotProductionQuote } from "@aifilm/shared";
import { api } from "../../lib/api";
import { HttpError } from "../../lib/httpClient";

export function CanvasShotProduction({ projectId, shotId, label, disabled, setWriting, refresh }: {
  projectId: string; shotId: string; label: string; disabled: boolean;
  setWriting: (busy: boolean) => void; refresh: () => Promise<unknown>;
}) {
  const [quote, setQuote] = useState<ShotProductionQuote>();
  const [notice, setNotice] = useState("");
  const [next, setNext] = useState("制作这一镜");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const alive = useRef(true);
  const panel = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLElement>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    if (quote?.state !== "ready") return;
    summary.current?.focus({ preventScroll: true });
    panel.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [quote]);
  async function read() {
    if (lock.current || disabled) return;
    lock.current = true; setBusy(true); setNotice(""); setQuote(undefined);
    try {
      const q = await api.quoteShotProduction(projectId, shotId);
      if (!alive.current) return;
      if (q?.projectId !== projectId || q.shotId !== shotId || !["ready", "waiting", "blocked", "complete"].includes(q.state)
        || (q.state === "ready" && (!/^[a-f0-9]{64}$/.test(q.revision) || !Number.isSafeInteger(q.maximumCredits) || q.maximumCredits < 0))) throw new Error("报价数据无效，请重新读取。");
      setQuote(q); setNext(q.state === "ready" ? "重新报价" : "查看进度");
      if (q.state === "complete") await refresh();
    } catch (e) { if (alive.current) { setNotice(e instanceof Error ? e.message : "报价暂不可用。"); setNext("重新读取"); } }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  async function submit() {
    if (!quote || quote.state !== "ready" || disabled || lock.current || quote.maximumCredits > quote.availableCredits) return;
    lock.current = true; setBusy(true); setWriting(true); setNotice("");
    try {
      const { kind, revision, maximumCredits } = quote;
      const task = await api.submitShotProduction(projectId, shotId, { kind, revision, maximumCredits });
      if (!alive.current) return;
      setQuote(undefined); setNext("查看进度");
      const result = task.reviewRequired ? "任务结果待核对。" : task.status === "succeeded" ? "该任务已完成。" : task.status === "pending" || task.status === "running" ? "任务已提交。" : "该任务已结束，请查看进度。";
      setNotice(result);
      try { await refresh(); } catch { if (alive.current) setNotice(`${result} 画布尚未刷新，可查看进度。`); }
    } catch (e) {
      if (alive.current) {
        setQuote(undefined);
        const unknown = !(e instanceof HttpError) || e.code === "operation_result_unknown" || e.status >= 500;
        setNext(unknown ? "核对任务状态" : "重新报价");
        setNotice(unknown ? "暂时无法确认是否已受理，请先核对任务状态。" : e.message);
      }
    } finally { lock.current = false; setWriting(false); if (alive.current) setBusy(false); }
  }
  const ready = quote?.state === "ready" ? quote : undefined;
  return <div ref={panel} className="wb-canvas-production" aria-label={`${label}制作`} role="group">
    {ready ? <>
      <div className="wb-canvas-production__summary">
        {ready.kind === "video" && ready.firstFrameUrl ? <img className="wb-canvas-production__frame" src={ready.firstFrameUrl} alt="本次视频使用的首帧" /> : null}
        <div><strong ref={summary} tabIndex={-1}>{ready.kind === "image" ? "首帧" : "视频"} · 最多 {ready.maximumCredits} 积分</strong>
          <span>{ready.provider} / {ready.model} · {ready.specification}</span></div>
      </div>
      {ready.maximumCredits > ready.availableCredits ? <span>可用 {ready.availableCredits} 积分，余额不足。</span> : null}
      <div><button type="button" className="wb-primary-button" disabled={busy || disabled || ready.maximumCredits > ready.availableCredits} onClick={() => void submit()}>确认生成{ready.kind === "image" ? "首帧" : "视频"}</button>
        <button type="button" className="wb-secondary-button" disabled={busy} onClick={() => { setQuote(undefined); setNext("制作这一镜"); }}>取消</button></div>
    </> : <>
      {quote && quote.state !== "ready" ? <span role="status">{quote.message}</span> : null}
      <button type="button" className="wb-secondary-button" disabled={busy || disabled} onClick={() => void read()}>{busy ? "读取中…" : next}</button>
    </>}
    {notice ? <span role="status">{notice}</span> : null}
  </div>;
}
