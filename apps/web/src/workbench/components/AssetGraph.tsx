import { lazy, Suspense, useRef, useState } from "react";
import { Workflow } from "lucide-react";
import type { ProjectWorkflow } from "@aifilm/shared";
import { Dialog } from "../../design-system/ui";
import type { AssetGraphNode } from "./assetGraphModel";
import "./asset-graph.css";

const AssetGraphEditor = lazy(() => import("./AssetGraphEditor"));
export type AssetGraphProps = {
  workflow: ProjectWorkflow;
  disabled?: boolean;
  hasReferenceDraft?: boolean;
  canOpen: (node: AssetGraphNode) => boolean;
  onOpen: (node: AssetGraphNode) => boolean | void;
  onRefresh: (projectId: string) => Promise<ProjectWorkflow>;
};

export function AssetGraph(props: AssetGraphProps) {
  const [open, setOpen] = useState(false);
  const guard = useRef({ dirty: false, busy: false });
  function canLeave() {
    return !guard.current.busy && (!guard.current.dirty || window.confirm("画布修改尚未保存，确认离开？"));
  }
  return <>
    <button className="wb-secondary-button" type="button" disabled={props.disabled} onClick={() => setOpen(true)}><Workflow aria-hidden="true" />素材画布</button>
    <Dialog open={open} title="素材画布" className="wb-asset-graph-dialog" onClose={() => { if (canLeave()) setOpen(false); }}>
      {open ? <Suspense fallback={<p role="status">正在打开画布…</p>}>
        <AssetGraphEditor {...props} guard={guard} onOpen={node => {
          if (props.disabled || !props.canOpen(node) || !canLeave()) return false;
          if (props.onOpen(node) === false) return false;
          setOpen(false);
          return true;
        }} />
      </Suspense> : null}
    </Dialog>
  </>;
}
