export interface CanvasLayout {
  positions: Record<string, { x: number; y: number }>;
  viewport?: { x: number; y: number; zoom: number };
}

export interface ProjectCanvas {
  projectId: string;
  revision: number;
  layout: CanvasLayout;
  updatedAt?: string;
}

export interface CanvasReferenceEdit {
  shotId: string;
  expectedReferenceAssetIds: string[];
  referenceAssetIds: string[];
  expectedReferenceMode: "auto" | "manual";
  referenceMode: "manual";
}

export interface SaveProjectCanvas {
  expectedRevision: number;
  layout: CanvasLayout;
  referenceEdits: CanvasReferenceEdit[];
}

// Output images and continuity frames have separate dependency rules.
// Canvas connections edit only the established character/environment inputs.
export const canvasReferenceTypes = ["role", "role_derivative", "role_reference", "scene", "prop"] as const;

export type ShotProductionConfirmation = { kind: "image" | "video"; revision: string; maximumCredits: number };
export type ShotProductionQuote = { projectId: string; shotId: string } & (
  | ({ state: "ready"; provider: string; model: string; specification: string; availableCredits: number; firstFrameUrl?: string } & ShotProductionConfirmation)
  | { state: "complete" | "waiting" | "blocked"; message: string }
);
