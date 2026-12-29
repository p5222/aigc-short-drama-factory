import { ArrowDownRight, ArrowRight, Globe2, Pause, Play, RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { StudioWordmark } from "../design-system/StudioIcon";
import { PublicShowcase, type PublicLocale, type PublicView } from "./PublicShowcase";
import { cineScenes } from "./cineScenes";

const icp = import.meta.env.VITE_ICP_NUMBER?.trim() || "粤ICP备2026098451号";
const company = import.meta.env.VITE_ICP_COMPANY?.trim();
const region = import.meta.env.VITE_ICP_REGION?.trim();

export function PublicHome({ locale, onLocaleChange, onLogin, authOpen }: {
  locale: PublicLocale;
  onLocaleChange: (locale: PublicLocale) => void;
  onLogin: () => void;
  authOpen: boolean;
}) {
  const [view, setView] = useState<PublicView>("home");
  const [sceneIndex, setSceneIndex] = useState(0);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [frameReady, setFrameReady] = useState(false);
  const [playRequested, setPlayRequested] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const video = useRef<HTMLVideoElement>(null);
  const scene = cineScenes[sceneIndex];
  const cn = locale === "cn";
  const shouldPlay = playRequested && pageVisible && view === "home" && !authOpen && !failed;

  useEffect(() => {
    const update = () => setPageVisible(!document.hidden);
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduce = () => { if (preference.matches) setPlayRequested(false); };
    document.addEventListener("visibilitychange", update);
    preference.addEventListener("change", reduce);
    return () => {
      document.removeEventListener("visibilitychange", update);
      preference.removeEventListener("change", reduce);
    };
  }, []);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (shouldPlay) void element.play().catch(() => {});
    else element.pause();
  }, [sceneIndex, sourceIndex, shouldPlay, view]);

  function selectScene(index: number) {
    if (index === sceneIndex && !failed) return;
    setPlaying(false);
    setFrameReady(false);
    setSceneIndex(index);
    setSourceIndex(0);
    setFailed(false);
  }

  function togglePlayback() {
    const element = video.current;
    if (!element || authOpen) return;
    if (!element.paused) {
      setPlayRequested(false);
      element.pause();
    } else {
      setPlayRequested(true);
      void element.play().catch(() => {});
    }
  }

  return <main className="public-home" data-public-view={view}>
    <nav className="public-home-nav" aria-label={cn ? "首页导航" : "Main navigation"}>
      <button className="public-home-logo" type="button" aria-label={cn ? "漫角首页" : "Manjiao home"} onClick={() => setView("home")}><StudioWordmark height={34} /><span aria-hidden="true">MANJIAO<br />STUDIO</span></button>
      <div className="public-home-links">
        <button type="button" aria-current={view === "home" ? "page" : undefined} onClick={() => setView("home")}>{cn ? "首页" : "Home"}</button>
        <button type="button" aria-current={view === "studio" ? "page" : undefined} onClick={() => setView("studio")}>{cn ? "创作现场" : "Showcase"}</button>
      </div>
      <div className="public-home-actions">
        <label className="public-home-language"><Globe2 size={15} aria-hidden="true" /><select aria-label={cn ? "选择语言" : "Select language"} value={locale} onChange={event => onLocaleChange(event.target.value as PublicLocale)}>
          <option value="cn">中文</option><option value="en">English</option>
        </select></label>
        <button type="button" className="public-home-login" onClick={onLogin}>{cn ? "登录" : "Log in"}<ArrowRight size={15} aria-hidden="true" /></button>
      </div>
    </nav>
    {view === "home" ? <section className="public-home-content" aria-labelledby="public-home-title">
      <div className="public-home-media" aria-hidden="true">
        <img src={scene.posterUrl} alt="" fetchPriority="high" />
        <video key={`${scene.id}-${sourceIndex}`} ref={video} src={scene.videoCandidates[sourceIndex]}
          muted playsInline preload="none" disablePictureInPicture data-ready={frameReady}
          onPlaying={() => { setFrameReady(true); setPlaying(true); }} onPause={() => setPlaying(false)}
          onEnded={() => { if (shouldPlay) selectScene((sceneIndex + 1) % cineScenes.length); }}
          onError={() => {
            setPlaying(false);
            setFrameReady(false);
            if (sourceIndex < scene.videoCandidates.length - 1) setSourceIndex(sourceIndex + 1);
            else setFailed(true);
          }} />
      </div>
      <header className="public-home-heading">
        <span className="public-home-edition"><span />{cn ? "漫角创作工作室" : "THE MANJIAO STUDIO"}</span>
        <h1 id="public-home-title">{cn ? "漫剧创作" : "Create your film"}</h1>
        <p>{cn ? "把故事写成剧本，再用分镜、角色与画面，把它做成一部漫剧。" : "Turn your story into a script, then build your film shot by shot."}</p>
        <div className="public-home-cta">
          <button type="button" className="public-home-start" onClick={onLogin}>{cn ? "开始创作" : "Start creating"}<ArrowRight size={19} aria-hidden="true" /></button>
          <button type="button" className="public-home-explore" onClick={() => setView("studio")}>{cn ? "浏览作品" : "Explore films"}<ArrowDownRight size={16} aria-hidden="true" /></button>
        </div>
      </header>
      <section className="public-home-reel" aria-label={cn ? "视觉示例" : "Visual examples"}>
        <div className="public-home-reel-head">
          <span className="public-home-reel-label">{cn ? "创作样片" : "STUDIO REEL"}<small>{scene.id} / {String(cineScenes.length).padStart(2, "0")}</small></span>
          {failed ? <button className="public-home-play" type="button" onClick={() => { selectScene(sceneIndex); setPlayRequested(true); }}
            aria-label={cn ? "重新播放样片" : "Retry example"}><RotateCw size={17} aria-hidden="true" /></button>
            : <button className="public-home-play" type="button" onClick={togglePlayback}
              aria-label={playing ? cn ? "暂停背景视频" : "Pause background video" : cn ? "播放背景视频" : "Play background video"}>
              {playing ? <Pause size={17} aria-hidden="true" /> : <Play size={17} aria-hidden="true" />}
            </button>}
        </div>
        <div className="public-home-filmstrip" role="group" aria-label={cn ? "浏览创作示例" : "Choose an example"}>
          {cineScenes.map((item, index) => <button key={item.id} type="button" aria-pressed={index === sceneIndex} onClick={() => selectScene(index)}>
            <img src={item.posterUrl} alt="" /><span><small aria-hidden="true">{item.id}</small>{item.title[locale]}</span>
          </button>)}
        </div>
      </section>
    </section> : <PublicShowcase locale={locale} scenes={cineScenes} view="studio" onStart={onLogin} />}
    <footer className="public-home-footer">© {new Date().getFullYear()} 漫角 · <a href="https://beian.miit.gov.cn/" target="_blank" rel="noreferrer">{icp}</a>{company ? ` · ${company}` : ""}{region ? ` · ${region}` : ""}</footer>
  </main>;
}
