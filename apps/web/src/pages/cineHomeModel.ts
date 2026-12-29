export type CineMediaTier = "4k" | "2k" | "fast";

const fallbackOrder: Record<CineMediaTier, CineMediaTier[]> = {
  "4k": ["4k", "2k", "fast"],
  "2k": ["2k", "fast"],
  fast: ["fast"]
};

export function normalizeMediaTier(value: string | undefined): CineMediaTier {
  return value === "2k" || value === "fast" || value === "4k" ? value : "fast";
}

export function resolveMediaTier(preferredTier: CineMediaTier, saveData: boolean, effectiveType?: string): CineMediaTier {
  if (preferredTier === "fast") return "fast";
  if (saveData || effectiveType === "slow-2g" || effectiveType === "2g") return "fast";
  if (preferredTier === "4k" && effectiveType === "3g") return "2k";
  return preferredTier;
}

export function buildMediaCandidates(name: string, preferredTier: CineMediaTier, baseUrl: string): string[] {
  const cleanBaseUrl = baseUrl.replace(/\/+$/, "");
  return fallbackOrder[preferredTier].map((tier) => `${cleanBaseUrl}/media/cineart-home/${name}_${tier}.mp4`);
}

// Card positions from the original cinematic entrance (7dc42a4), in 132 × 176 coordinates.
export function getCardPose(index: number, activeIndex: number, expanded: boolean, total: number) {
  let offset = index - activeIndex;
  if (offset > total / 2) offset -= total;
  if (offset < -total / 2) offset += total;
  const depth = Math.abs(offset);
  return {
    x: expanded ? Math.sign(offset) * (depth === 1 ? 110 : 180) : offset * 22,
    y: expanded ? depth === 0 ? -20 : depth === 1 ? 14 : 34 : depth === 0 ? -6 : depth === 1 ? 4 : 10,
    z: -depth * (expanded ? 18 : 24),
    rotateY: offset * (expanded ? -5 : -2),
    rotateZ: offset * (expanded ? 7 : 3),
    scale: depth === 0 ? expanded ? 1.04 : 1 : depth === 1 ? 0.94 : 0.88,
    opacity: depth === 0 ? 1 : depth === 1 ? expanded ? 0.9 : 0.88 : expanded ? 0.78 : 0.72,
    zIndex: depth === 0 ? 90 : 70 - depth * 10
  };
}
