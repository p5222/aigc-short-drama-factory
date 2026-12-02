import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Columns2 } from "lucide-react";
import type { AssetItem } from "@aifilm/shared";
import { Dialog } from "../../design-system/ui";
import "./image-compare.css";

const imageTypes = new Set(["image", "role", "role_derivative", "role_reference", "scene", "prop"]);
type CompareMode = "side" | "split" | "overlay" | "toggle";
const compareModes: Array<[CompareMode, string]> = [["side", "并排"], ["split", "滑动"], ["overlay", "叠加"], ["toggle", "切换"]];
// Interaction adapted from TapCanvas (MIT); source revision and license:
// apps/web/public/licenses/TapCanvas-MIT.txt and docs/operations/2026-12-01-iteration.md.

/** A read-only view of persisted project assets. Comparing never promotes a
 * historical asset or changes a reference, generation input, or billing state. */
export function ImageCompare({ assets, initialAssetId }: { assets: AssetItem[]; initialAssetId?: string }) {
  const images = useMemo(() => assets.filter(asset => imageTypes.has(asset.type) && Boolean(asset.referenceUrl)), [assets]);
  const [open, setOpen] = useState(false);
  if (images.length < 2) return null;
  return <>
    <button className="wb-secondary-button" type="button" onClick={() => setOpen(true)}><Columns2 aria-hidden="true" />图片对比</button>
    <Dialog open={open} title="图片对比" onClose={() => setOpen(false)} className="wb-image-compare-dialog">
      {open ? <CompareContent images={images} initialAssetId={initialAssetId} /> : null}
    </Dialog>
  </>;
}

function CompareContent({ images, initialAssetId }: { images: AssetItem[]; initialAssetId?: string }) {
  const [leftId, setLeftId] = useState(initialAssetId ?? images[0]?.id ?? "");
  const [rightId, setRightId] = useState(images.find(asset => asset.id !== leftId)?.id ?? "");
  const [mode, setMode] = useState<CompareMode>("side");
  const [position, setPosition] = useState(50);
  const [showRight, setShowRight] = useState(false);
  useEffect(() => {
    const reset = () => setShowRight(false);
    window.addEventListener("blur", reset);
    document.addEventListener("visibilitychange", reset);
    return () => {
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", reset);
    };
  }, []);
  const left = images.find(asset => asset.id === leftId) ?? images[0];
  const right = images.find(asset => asset.id === rightId && asset.id !== left?.id) ?? images.find(asset => asset.id !== left?.id);
  if (!left || !right) return <p role="status">可对比的图片已变化，请重新选择素材。</p>;
  const label = (asset: AssetItem) => `${asset.name}${asset.isHistorical ? " · 历史版本" : ""}`;
  return <div className="wb-image-compare">
    <div className="wb-image-compare__selects">
      <label>左图<select aria-label="左图" value={left.id} onChange={event => { setLeftId(event.target.value); setShowRight(false); }}>
        {images.map(asset => <option key={asset.id} value={asset.id}>{label(asset)}</option>)}
      </select></label>
      <label>右图<select aria-label="右图" value={right.id} onChange={event => { setRightId(event.target.value); setShowRight(false); }}>
        {images.filter(asset => asset.id !== left.id).map(asset => <option key={asset.id} value={asset.id}>{label(asset)}</option>)}
      </select></label>
    </div>
    <div className="wb-image-compare__modes" role="group" aria-label="对比方式">
      {compareModes.map(([value, title]) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => { setMode(value); setShowRight(false); }}>{title}</button>)}
      <button type="button" className="wb-image-compare__swap" aria-label="交换左右图片" onClick={() => { setLeftId(right.id); setRightId(left.id); setShowRight(false); }}><ArrowLeftRight aria-hidden="true" /></button>
    </div>
    <div className={`wb-image-compare__images wb-image-compare__images--${mode}`}>
      <div className="wb-image-compare__image" aria-hidden={mode === "toggle" && showRight ? true : undefined} style={mode === "toggle" && showRight ? { visibility: "hidden" } : undefined}>
        <ComparisonImage key={left.referenceUrl} url={left.referenceUrl!} title={label(left)} />
      </div>
      <div className="wb-image-compare__image" aria-hidden={mode === "toggle" && !showRight ? true : undefined} style={
        mode === "split" ? { clipPath: `inset(0 0 0 ${position}%)` }
          : mode === "overlay" ? { opacity: position / 100 }
          : mode === "toggle" && !showRight ? { visibility: "hidden" }
          : undefined
      }>
        <ComparisonImage key={right.referenceUrl} url={right.referenceUrl!} title={label(right)} />
      </div>
      {mode === "split" ? <span className="wb-image-compare__divider" style={{ left: `${position}%` }} aria-hidden="true" /> : null}
    </div>
    {mode === "split" || mode === "overlay" ? <label className="wb-image-compare__slider">{mode === "split" ? "分割位置" : "右图不透明度"}
      <input type="range" min="0" max="100" value={position} aria-label={mode === "split" ? "图片分割位置" : "右图不透明度"} aria-valuetext={mode === "split" ? `左图 ${position}%，右图 ${100 - position}%` : `${position}%`} onChange={event => setPosition(Math.max(0, Math.min(100, Number(event.target.value))))} />
    </label> : null}
    {mode === "toggle" ? <button type="button" className="wb-image-compare__hold" aria-pressed={showRight}
      onPointerDown={event => { if (event.button !== 0) return; event.preventDefault(); event.currentTarget.focus(); event.currentTarget.setPointerCapture(event.pointerId); setShowRight(true); }}
      onPointerUp={() => setShowRight(false)}
      onPointerCancel={() => setShowRight(false)}
      onLostPointerCapture={() => setShowRight(false)}
      onKeyDown={event => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); setShowRight(true); } }}
      onKeyUp={event => { if (event.key === " " || event.key === "Enter") { event.preventDefault(); setShowRight(false); } }}
      onBlur={() => setShowRight(false)}
    >按住查看右图</button> : null}
  </div>;
}

function ComparisonImage({ url, title }: { url: string; title: string }) {
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  if (failed) return <div className="wb-image-compare__error" role="alert"><span>{title}加载失败</span>
    <button type="button" onClick={() => { setAttempt(value => value + 1); setFailed(false); }}>重新加载</button>
  </div>;
  return <img key={attempt} src={url} alt={title} decoding="async" onError={() => setFailed(true)} />;
}
