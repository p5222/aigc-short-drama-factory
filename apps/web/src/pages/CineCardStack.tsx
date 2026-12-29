import { useEffect, useRef, useState, type CSSProperties } from "react";
import { getCardPose } from "./cineHomeModel";
import type { CineScene } from "./cineScenes";
import type { PublicLocale } from "./PublicShowcase";

export function CineCardStack({ scenes, locale, selected, onSelect }: {
  scenes: CineScene[];
  locale: PublicLocale;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hover = useRef<number | undefined>(undefined);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const cn = locale === "cn";

  function stopHover() {
    window.clearTimeout(hover.current);
  }

  useEffect(() => () => window.clearTimeout(hover.current), []);

  return <div className="cine-card-stack" data-expanded={expanded} role="group"
    aria-label={cn ? "浏览创作示例" : "Choose an example"}
    onPointerEnter={event => {
      if (event.pointerType !== "mouse" || expanded) return;
      stopHover();
      hover.current = window.setTimeout(() => setExpanded(true), 180);
    }}
    onPointerLeave={event => {
      if (event.pointerType !== "mouse") return;
      stopHover();
      if (!event.currentTarget.querySelector(":focus-visible")) setExpanded(false);
    }}
    onFocusCapture={event => {
      if (event.target.matches(":focus-visible")) {
        stopHover();
        setExpanded(true);
      }
    }}
    onBlurCapture={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) {
        stopHover();
        setExpanded(false);
      }
    }}>
    {scenes.map((item, index) => {
      const pose = getCardPose(index, selected, expanded, scenes.length);
      const active = index === selected;
      return <button key={item.id} type="button" className="cine-film-card"
        ref={element => { cards.current[index] = element; }}
        tabIndex={expanded || active ? 0 : -1}
        aria-pressed={active} aria-label={item.title[locale]}
        style={{
          "--card-x": `${pose.x / 132 * 100}%`, "--card-y": `${pose.y / 176 * 100}%`,
          "--card-z": `${pose.z}px`, "--card-tilt": `${pose.rotateY}deg`, "--card-angle": `${pose.rotateZ}deg`,
          "--card-scale": pose.scale, opacity: pose.opacity, zIndex: pose.zIndex
        } as CSSProperties}
        onClick={event => {
          if (!expanded) {
            stopHover();
            setExpanded(true);
          }
          if (expanded || event.detail === 0) onSelect(index);
        }}
        onKeyDown={event => {
          if (event.key === "Escape" && expanded) {
            event.preventDefault();
            stopHover();
            setExpanded(false);
          } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            const next = (index + (event.key === "ArrowRight" ? 1 : -1) + scenes.length) % scenes.length;
            setExpanded(true);
            onSelect(next);
            cards.current[next]?.focus();
          }
        }}>
        <img src={item.posterUrl} alt="" />
        <i className="cine-card-corners" aria-hidden="true" />
        <span className="cine-card-header" aria-hidden="true"><small>{item.id}</small>{active && <small>{cn ? "当前" : "Selected"}</small>}</span>
        <strong aria-hidden="true">{item.title[locale]}</strong>
      </button>;
    })}
  </div>;
}
