import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { ChevronLeft, ChevronRight, Focus, Minus, Plus, Save, Unlink } from "lucide-react";
import { Background, Handle, Position, ReactFlow, type Connection, type Node, type NodeProps, type ReactFlowInstance, type Viewport } from "@xyflow/react";
import { canvasReferenceTypes, type CanvasLayout, type CanvasReferenceEdit, type ProjectCanvas } from "@aifilm/shared";
import { api } from "../../lib/api";
import { HttpError } from "../../lib/httpClient";
import { buildAssetGraph, graphNodeSize, type AssetGraphNode } from "./assetGraphModel";
import type { AssetGraphProps } from "./AssetGraph";
import { CanvasShotProduction } from "./CanvasShotProduction";
import "@xyflow/react/dist/style.css";

type FlowNode = Node<{ node: AssetGraphNode; editable: boolean }, "asset">;
function AssetNode({ data, selected }: NodeProps<FlowNode>) {
  const { node, editable } = data;
  return <div className={`wb-asset-graph__node${selected ? " is-selected" : ""}${node.missing ? " is-missing" : ""}`}>
    {node.kind !== "reference" ? <Handle type="target" position={Position.Left} isConnectable={editable && node.kind === "shot"} aria-label="镜头参考输入" /> : null}
    <strong>{node.title}</strong><span>{node.detail}</span>
    {node.kind !== "output" ? <Handle type="source" position={Position.Right} isConnectable={editable && node.kind === "reference" && usableReference(node.asset)} aria-label="连接参考素材" /> : null}
  </div>;
}
const nodeTypes = { asset: AssetNode };
const usableReference = (asset: AssetGraphNode["asset"]) => Boolean(asset && !asset.isHistorical && asset.status === "succeeded" && asset.referenceUrl && (canvasReferenceTypes as readonly string[]).includes(asset.type));
const message = (error: unknown) => error instanceof Error ? error.message : "画布操作失败，请重试。";

export default function AssetGraphEditor({ workflow, disabled, hasReferenceDraft, canOpen, onOpen, onRefresh, guard }: AssetGraphProps & {
  guard: RefObject<{ dirty: boolean; busy: boolean }>;
}) {
  const [page, setPage] = useState(0);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [saved, setSaved] = useState<ProjectCanvas | null>(null);
  const [layout, setLayout] = useState<CanvasLayout>({ positions: {} });
  const [edits, setEdits] = useState<Record<string, CanvasReferenceEdit>>({});
  const [dirty, setDirty] = useState(false);
  const [saving, setBusy] = useState(false);
  const [writing, setWriting] = useState(false);
  const busy = saving || writing;
  const [blocked, setBlocked] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [viewport, setViewport] = useState<Viewport>({ x: 0, y: 0, zoom: 0.8 });
  const flow = useRef<ReactFlowInstance<FlowNode>>(null);
  const frame = useRef<HTMLDivElement>(null);
  guard.current = { dirty, busy };
  const editable = Boolean(saved) && !busy && !disabled && !blocked;
  const draft = useMemo(() => ({ ...workflow, storyboards: workflow.storyboards.map(shot =>
    edits[shot.id] ? { ...shot, referenceAssetIds: edits[shot.id].referenceAssetIds, referenceMode: "manual" as const } : shot) }), [workflow, edits]);
  const graph = useMemo(() => buildAssetGraph(draft, page, query), [draft, page, query]);
  const selected = graph.nodes.find(node => node.id === selectedId) ?? graph.nodes.find(node => node.kind === "shot");
  const nodes: FlowNode[] = useMemo(() => graph.nodes.map(node => ({
    id: node.id, type: "asset", position: layout.positions[node.id] ?? { x: node.x, y: node.y },
    data: { node, editable }, selected: node.id === selected?.id, width: graphNodeSize.width, height: graphNodeSize.height,
    ariaLabel: `${node.title}，${node.detail}`, ariaRole: "button", domAttributes: { "aria-pressed": node.id === selected?.id },
    deletable: false
  })), [graph, layout.positions, editable, selected?.id]);
  const edges = useMemo(() => graph.edges.map(edge => ({
    ...edge, id: JSON.stringify([edge.source, edge.target]), deletable: false, focusable: false,
    className: edge.source === selected?.id || edge.target === selected?.id ? "is-linked" : ""
  })), [graph, selected?.id]);
  const linked = graph.edges.flatMap(edge => edge.source === selected?.id ? [edge.target] : edge.target === selected?.id ? [edge.source] : []);
  const referenceEdits = Object.values(edits).filter(edit => edit.expectedReferenceMode !== edit.referenceMode || JSON.stringify(edit.referenceAssetIds) !== JSON.stringify(edit.expectedReferenceAssetIds));

  useEffect(() => {
    let canceled = false;
    void api.getProjectCanvas(workflow.project.id).then(result => {
      if (canceled) return;
      if (result.projectId !== workflow.project.id || !Number.isInteger(result.revision) || !result.layout?.positions) throw new Error("画布数据无效，请重新读取。");
      setSaved(result); setLayout(result.layout);
      if (result.layout.viewport) setViewport(result.layout.viewport);
    }).catch(reason => { if (!canceled) setError(message(reason)); });
    return () => { canceled = true; guard.current = { busy: false, dirty: false }; };
  }, [workflow.project.id, guard]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);

  function changeReferences(shotId: string, referenceAssetIds: string[]) {
    if (!editable) return;
    const shot = workflow.storyboards.find(shot => shot.id === shotId);
    if (!shot || referenceAssetIds.length > 100) return;
    if (!edits[shotId] && Object.keys(edits).length >= 100) { setError("请先保存当前修改，再继续编辑其他镜头。"); return; }
    setEdits(current => ({ ...current, [shotId]: { shotId, expectedReferenceAssetIds: current[shotId]?.expectedReferenceAssetIds ?? [...shot.referenceAssetIds],
      expectedReferenceMode: current[shotId]?.expectedReferenceMode ?? shot.referenceMode ?? "auto", referenceMode: "manual", referenceAssetIds } }));
    setDirty(true); setNotice("");
  }
  function validConnection(connection: Pick<Connection, "source" | "target">) {
    const source = graph.nodes.find(node => node.id === connection.source);
    const target = graph.nodes.find(node => node.id === connection.target);
    return Boolean(editable && source?.kind === "reference" && usableReference(source.asset) && target?.kind === "shot" && source.asset && !target.shot!.referenceAssetIds.includes(source.asset.id) && target.shot!.referenceAssetIds.length < 100);
  }
  async function save() {
    if (!editable || !saved || guard.current.busy) return;
    if (referenceEdits.length && !window.confirm("保存引用修改后，相关镜头及衔接镜头的生成结果将保留为历史版本，需要重新生成。确认保存？")) return;
    guard.current.busy = true; setBusy(true); setError(""); setNotice("");
    try {
      const result = await api.saveProjectCanvas(workflow.project.id, { expectedRevision: saved.revision, layout: { ...layout, viewport }, referenceEdits });
      setSaved(result); setLayout(result.layout); setEdits({}); setDirty(false);
      if (referenceEdits.length) {
        try { await onRefresh(workflow.project.id); }
        catch { setBlocked(true); throw new Error("画布已保存，素材刷新失败。请重新读取后继续。"); }
      }
      setNotice("已保存");
    } catch (reason) {
      if (reason instanceof HttpError && (reason.code === "operation_result_unknown" || reason.status === 409)) setBlocked(true);
      setError(message(reason));
    } finally { guard.current.busy = false; setBusy(false); }
  }
  async function reload() {
    if (guard.current.busy || (dirty && !window.confirm("重新读取会替换当前画布草稿。可先下载草稿留存，确认继续？"))) return;
    guard.current.busy = true; setBusy(true); setError("");
    try {
      const result = await api.getProjectCanvas(workflow.project.id);
      if (result.projectId !== workflow.project.id || !result.layout?.positions) throw new Error("画布数据无效。");
      await onRefresh(workflow.project.id);
      setSaved(result); setLayout(result.layout); setEdits({}); setDirty(false); setBlocked(false);
      if (result.layout.viewport) setViewport(result.layout.viewport);
      setNotice("已读取最新画布");
    } catch (reason) { setError(message(reason)); }
    finally { guard.current.busy = false; setBusy(false); }
  }
  function downloadDraft() {
    const url = URL.createObjectURL(new Blob([JSON.stringify({ projectId: workflow.project.id, expectedRevision: saved?.revision, layout: { ...layout, viewport }, referenceEdits }, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "漫角-画布草稿.json"; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function zoom(value: number) { setViewport(current => ({ ...current, zoom: Math.max(0.1, Math.min(2, Math.round(value * 100) / 100)) })); }
  return <div className="wb-asset-graph" aria-busy={busy}>
    <div className="wb-asset-graph__toolbar">
      <input type="search" aria-label="搜索镜头或参考素材" placeholder="搜索镜头或参考素材" disabled={writing} value={query} onChange={event => { setQuery(event.target.value); setPage(0); setSelectedId(""); }} />
      <div className="wb-asset-graph__controls" role="group" aria-label="画布缩放">
        <button type="button" aria-label="缩小画布" disabled={viewport.zoom <= 0.1} onClick={() => zoom(viewport.zoom - 0.1)}><Minus aria-hidden="true" /></button>
        <output aria-label="画布缩放比例">{Math.round(viewport.zoom * 100)}%</output>
        <button type="button" aria-label="放大画布" disabled={viewport.zoom >= 2} onClick={() => zoom(viewport.zoom + 0.1)}><Plus aria-hidden="true" /></button>
        <button type="button" aria-label="适应画布宽度" onClick={() => void flow.current?.fitView({ padding: 0.12, maxZoom: 1 })}><Focus aria-hidden="true" /></button>
      </div>
      <button type="button" className="wb-secondary-button" disabled={!editable || !dirty} onClick={() => void save()}><Save aria-hidden="true" />{busy ? "正在保存…" : "保存画布"}</button>
    </div>
    {error ? <div className="wb-asset-graph__error" role="alert"><span>{error}</span><button className="wb-secondary-button" type="button" disabled={busy} onClick={() => void reload()}>重新读取</button></div> : null}
    {notice ? <p className="wb-asset-graph__notice" role="status">{notice}</p> : null}
    {!graph.nodes.length ? <p className="wb-asset-graph__empty" role="status">{query ? "没有匹配的镜头" : "暂无分镜"}</p> :
      <div ref={frame} className="wb-asset-graph__flow" role="region" aria-label="素材引用关系画布">
        <ReactFlow<FlowNode> nodes={nodes} edges={edges} nodeTypes={nodeTypes} viewport={viewport}
          onViewportChange={setViewport} onInit={instance => {
            flow.current = instance;
            const width = frame.current?.clientWidth;
            if (width && width < 600 && !saved?.layout.viewport && selected) {
              setViewport(current => ({ ...current, x: width / 2 - (selected.x + graphNodeSize.width / 2) * current.zoom }));
            }
          }}
          minZoom={0.1} maxZoom={2} nodeExtent={[[-100_000, -100_000], [100_000, 100_000]]}
          nodesDraggable={editable} nodesConnectable={editable} edgesReconnectable={false}
          deleteKeyCode={null} onNodeClick={(_, node) => { if (!writing) setSelectedId(node.id); }}
          onNodesChange={changes => {
            const updated = changes.applyTo(nodes);
            const moved = updated.filter(node => {
              const old = nodes.find(item => item.id === node.id);
              return old && (old.position.x !== node.position.x || old.position.y !== node.position.y);
            });
            if (editable && moved.length) {
              setLayout(current => ({ ...current, positions: { ...current.positions, ...Object.fromEntries(moved.map(node => [node.id, node.position])) } }));
              setDirty(true); setNotice("");
            }
            const newSelection = updated.find(node => node.selected && node.id !== selected?.id);
            if (newSelection && !writing) setSelectedId(newSelection.id);
          }}
          isValidConnection={validConnection} onConnect={connection => {
            if (!validConnection(connection)) return;
            const source = graph.nodes.find(node => node.id === connection.source)!;
            const target = graph.nodes.find(node => node.id === connection.target)!;
            changeReferences(target.shot!.id, [...target.shot!.referenceAssetIds, source.asset!.id]);
          }}
          ariaLabelConfig={{ "node.a11yDescription.default": "按回车选中节点，方向键移动节点。", "edge.a11yDescription.default": "素材与镜头之间的关系。" }}
        ><Background gap={20} /></ReactFlow>
      </div>}
    {selected ? <section className="wb-asset-graph__selection" aria-label="选中节点详情" aria-live="polite">
      <div><strong>{selected.title}</strong><p>{selected.asset?.description || selected.shot?.pictureDesc || selected.detail}</p>
        {linked.length ? <ul aria-label="关联节点">{linked.map(id => <li key={id}>{graph.nodes.find(node => node.id === id)?.title}</li>)}</ul> : null}
        {selected.kind === "shot" && selected.shot ? <div className="wb-asset-graph__references">
          <select aria-label="添加参考素材" value="" disabled={!editable || selected.shot.referenceAssetIds.length >= 100} onChange={event => { if (event.target.value) changeReferences(selected.shot!.id, [...selected.shot!.referenceAssetIds, event.target.value]); }}>
            <option value="">添加参考素材</option>
            {workflow.assets.filter(asset => usableReference(asset) && !selected.shot!.referenceAssetIds.includes(asset.id)).map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}
          </select>
          {selected.shot.referenceAssetIds.map(id => <button type="button" key={id} className="wb-secondary-button" disabled={!editable}
            aria-label={`移除引用：${workflow.assets.find(asset => asset.id === id)?.name ?? id}`}
            onClick={() => changeReferences(selected.shot!.id, selected.shot!.referenceAssetIds.filter(ref => ref !== id))}><Unlink aria-hidden="true" />{workflow.assets.find(asset => asset.id === id)?.name ?? id}</button>)}
        </div> : null}
      </div>
      <div className="wb-asset-graph__actions">
        {selected.kind === "shot" && selected.shot && saved && !blocked ? dirty || hasReferenceDraft ?
          <small>保存或放弃草稿后可制作这一镜。</small> :
          <CanvasShotProduction key={selected.id} projectId={workflow.project.id} shotId={selected.shot.id} label={selected.title}
            disabled={Boolean(disabled || saving)} setWriting={value => { guard.current.busy = value; setWriting(value); }} refresh={() => onRefresh(workflow.project.id)} /> : null}
        {canOpen(selected) ? <button type="button" className="wb-secondary-button" disabled={disabled || busy || blocked} onClick={() => onOpen(selected)}>{selected.shot ? "打开分镜" : "打开素材"}</button> : null}
      </div>
    </section> : null}
    <nav className="wb-asset-graph__pagination" aria-label="画布分页">
      <span>{graph.totalShots} 个镜头{dirty ? " · 未保存" : ""}</span>
      {dirty ? <button type="button" className="wb-secondary-button wb-asset-graph__download" onClick={downloadDraft}>下载草稿</button> : null}
      <button type="button" aria-label="上一页画布" disabled={writing || graph.page === 0} onClick={() => { setPage(graph.page - 1); setSelectedId(""); setViewport(current => ({ ...current, x: 0, y: 0 })); }}><ChevronLeft aria-hidden="true" /></button>
      <output aria-live="polite">{graph.page + 1} / {graph.pageCount}</output>
      <button type="button" aria-label="下一页画布" disabled={writing || graph.page >= graph.pageCount - 1} onClick={() => { setPage(graph.page + 1); setSelectedId(""); setViewport(current => ({ ...current, x: 0, y: 0 })); }}><ChevronRight aria-hidden="true" /></button>
    </nav>
  </div>;
}
