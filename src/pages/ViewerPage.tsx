import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { MotionViewport, type PresetRequest, type SeekRequest } from "../components/MotionViewport";
import { SourceVideo } from "../components/SourceVideo";
import { frameCountFor, frameIndex, timeForFrame } from "../frame";
import { isStroke, modelUrl, strokeLabel } from "../labels";
import { fetchModelBuffer, type FetchModelResult } from "../loadModel";
import { describeClip, type Availability } from "../statusCopy";
import type { ClipEntry, Manifest, Stroke } from "../types";
import { useManifest } from "../useManifest";
import type { ViewerInit } from "../viewer/createViewer";
import { PRESET_ORDER, presetLabel, type PresetId } from "../viewer/presets";

const SPEEDS = [0.25, 0.5, 1, 1.5, 2] as const;
const STROKES: Stroke[] = ["forehand", "backhand", "serve"];

const STROKE_EN: Record<Stroke, string> = {
  forehand: "Forehand",
  backhand: "Backhand",
  serve: "Serve",
};

export function ViewerPage({ missingRoute = false }: { missingRoute?: boolean }) {
  const params = useParams();
  const playerId = params.playerId ?? "zverev";
  const stroke = params.stroke ?? "forehand";
  const manifestState = useManifest();

  if (manifestState.status === "loading") {
    return (
      <div className="shell">
        <p className="stage-message">正在读取…</p>
      </div>
    );
  }
  if (manifestState.status === "error") {
    return (
      <div className="shell">
        <p className="stage-message" role="alert">
          {manifestState.message}
        </p>
      </div>
    );
  }

  const manifest = manifestState.manifest;
  const clip = missingRoute ? undefined : findClip(manifest, playerId, stroke);
  return (
    <ViewerShell manifest={manifest} clip={clip}>
      {clip ? (
        <ViewerSession key={`${clip.playerId}/${clip.stroke}`} clip={clip} />
      ) : (
        <p className="stage-message">没有这个动作</p>
      )}
    </ViewerShell>
  );
}

function ViewerShell({
  manifest,
  clip,
  children,
}: {
  manifest: Manifest;
  clip: ClipEntry | undefined;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const players = uniquePlayers(manifest.clips);
  const activeStroke = clip?.stroke ?? "forehand";
  const index = clip
    ? manifest.clips.findIndex((item) => item.playerId === clip.playerId && item.stroke === clip.stroke)
    : -1;
  const previous = index > 0 ? manifest.clips[index - 1] : undefined;
  const next = index >= 0 && index < manifest.clips.length - 1 ? manifest.clips[index + 1] : undefined;

  function openClip(player: string, stroke: Stroke) {
    navigate(`/${player}/${stroke}`);
  }

  return (
    <div className="shell">
      {children}
      <div className="hud hud-top">
        <div className="top-rail">
          <div>
            <p className="brand-mark">Studio Motion</p>
            {clip ? (
              <h1 className="now-playing" data-testid="viewer-title">
                <span className="title-zh">
                  {clip.nameZh} · {clip.strokeZh}
                </span>
                <span className="title-en">
                  {shortEnName(clip.nameEn)} · {STROKE_EN[clip.stroke]}
                </span>
              </h1>
            ) : null}
            <div className="clip-nav">
              {previous ? (
                <button type="button" className="hud-chip" onClick={() => openClip(previous.playerId, previous.stroke)}>
                  上一个
                </button>
              ) : null}
              {next ? (
                <button type="button" className="hud-chip" onClick={() => openClip(next.playerId, next.stroke)}>
                  下一个
                </button>
              ) : null}
            </div>
          </div>
          <div className="nav-cluster">
            <div className="switch-row" data-testid="player-switch" role="group" aria-label="球员">
              {players.map((player) => (
                <button
                  key={player.playerId}
                  type="button"
                  className="hud-chip player-chip"
                  data-testid={`player-${player.playerId}`}
                  aria-pressed={clip?.playerId === player.playerId}
                  onClick={() => openClip(player.playerId, activeStroke)}
                >
                  <span className="name-zh">{player.nameZh}</span>
                  <span className="name-en">{shortEnName(player.nameEn)}</span>
                </button>
              ))}
            </div>
            <div className="switch-row" data-testid="stroke-switch" role="group" aria-label="击球">
              {STROKES.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="hud-chip"
                  data-testid={`stroke-${item}`}
                  aria-pressed={clip?.stroke === item}
                  onClick={() => openClip(clip?.playerId ?? players[0]?.playerId ?? "zverev", item)}
                >
                  {strokeLabel(item)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      {clip ? <SourceVideo key={`source:${clip.playerId}/${clip.stroke}`} clip={clip} /> : null}
      <p className="roster-note" data-testid="roster-note">
        <span className="roster-note-line" aria-hidden="true" />
        后续会持续补充其他球员，敬请期待
      </p>
    </div>
  );
}

function ViewerSession({ clip }: { clip: ClipEntry }) {
  const [model, setModel] = useState<FetchModelResult | { status: "loading" }>({ status: "loading" });
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasAnimation, setHasAnimation] = useState(false);
  const [markedPlaceholder, setMarkedPlaceholder] = useState(false);
  const [viewError, setViewError] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<PresetId | null>(null);
  const [seek, setSeek] = useState<SeekRequest | null>(null);
  const [preset, setPreset] = useState<PresetRequest | null>(null);
  const seekSerial = useRef(0);
  const presetSerial = useRef(0);
  const wasPlaying = useRef(false);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = `${clip.nameZh} ${clip.strokeZh} · 网球三维动作`;
    return () => {
      document.title = previousTitle;
    };
  }, [clip.nameZh, clip.strokeZh]);

  useEffect(() => {
    const controller = new AbortController();
    fetchModelBuffer(modelUrl(clip), controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setModel(result);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : "网络错误";
        setModel({ status: "error", message });
      },
    );
    return () => controller.abort();
  }, [clip]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
        return;
      }
      if (event.code === "Space") {
        if (target instanceof HTMLButtonElement) return;
        event.preventDefault();
        if (hasAnimation) setPlaying((value) => !value);
        return;
      }
      if (event.code !== "ArrowRight" && event.code !== "ArrowLeft") return;
      event.preventDefault();
      if (!hasAnimation) return;
      const direction = event.code === "ArrowRight" ? 1 : -1;
      const frame = frameIndex(time, duration) + direction;
      requestSeek(timeForFrame(frame, duration));
      setPlaying(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [duration, hasAnimation, time]);

  function requestSeek(nextTime: number) {
    const limit = duration > 0 ? duration : 0;
    const clamped = Math.min(Math.max(nextTime, 0), limit);
    setTime(clamped);
    seekSerial.current += 1;
    setSeek({ time: clamped, nonce: seekSerial.current });
  }

  function step(direction: -1 | 1) {
    if (!hasAnimation) return;
    requestSeek(timeForFrame(frameIndex(time, duration) + direction, duration));
    setPlaying(false);
  }

  function choosePreset(id: PresetId) {
    presetSerial.current += 1;
    setActivePreset(id);
    setPreset({ id, nonce: presetSerial.current });
  }

  function onInit(info: ViewerInit) {
    setDuration(info.duration);
    setHasAnimation(info.hasAnimation);
    setMarkedPlaceholder(info.markedPlaceholder);
    setActivePreset((current) => current ?? "original");
    setTime(0);
  }

  const availability: Availability =
    viewError != null ? "error" : model.status === "loading" ? "loading" : model.status === "ready" ? "ready" : model.status;
  const status = describeClip(clip, availability, markedPlaceholder);
  const showBadge = status.tone === "placeholder" || status.tone === "astra" || status.tone === "missing" || status.tone === "error";

  return (
    <>
      <div className="stage">
        {model.status === "loading" && <p className="stage-message">正在加载模型…</p>}
        {model.status === "missing" && (
          <div className="stage-message" data-testid="missing-state">
            <h2>尚未完成</h2>
            <code>{clip.glb}</code>
          </div>
        )}
        {(model.status === "error" || viewError) && (
          <div className="stage-message" role="alert">
            <h2>无法读取</h2>
            <p>{viewError ?? (model.status === "error" ? model.message : "文件无法解析")}</p>
          </div>
        )}
        {model.status === "ready" && !viewError && (
          <MotionViewport
            buffer={model.buffer}
            playing={playing}
            speed={speed}
            seek={seek}
            preset={preset}
            onTime={setTime}
            onInit={onInit}
            onUserOrbit={() => setActivePreset(null)}
            onError={setViewError}
          />
        )}
      </div>
      {showBadge ? (
        <p className={`badge tone-${status.tone}`} data-testid="status-banner">
          {status.title}
        </p>
      ) : null}
      <div className="hud hud-bottom">
        <div className="dock">
          <div className="dock-row">
            <div className="dock-group" role="group" aria-label="视角">
              <span className="dock-label">View</span>
              {PRESET_ORDER.map((item) => (
                <button
                  key={item}
                  type="button"
                  className="hud-chip"
                  data-testid={`preset-${item}`}
                  aria-pressed={activePreset === item}
                  disabled={model.status !== "ready" || Boolean(viewError)}
                  onClick={() => choosePreset(item)}
                >
                  {presetLabel(item)}
                </button>
              ))}
            </div>
            <div className="dock-group">
              <span className="dock-label">Play</span>
              <button
                type="button"
                className="hud-chip hud-play"
                data-testid="play-toggle"
                aria-pressed={playing}
                disabled={!hasAnimation}
                onClick={() => setPlaying((value) => !value)}
              >
                {playing ? "暂停" : "播放"}
              </button>
              <button type="button" className="hud-chip" data-testid="frame-prev" disabled={!hasAnimation} onClick={() => step(-1)}>
                上一帧
              </button>
              <button type="button" className="hud-chip" data-testid="frame-next" disabled={!hasAnimation} onClick={() => step(1)}>
                下一帧
              </button>
              {SPEEDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="hud-chip"
                  data-testid={`speed-${value}`}
                  aria-pressed={speed === value}
                  onClick={() => setSpeed(value)}
                >
                  {value}×
                </button>
              ))}
            </div>
          </div>
          <label className="timeline-row">
            <span data-testid="time-readout" data-time={time.toFixed(4)}>
              {time.toFixed(2)}s
            </span>
            <input
              data-testid="timeline"
              data-duration={duration}
              type="range"
              min={0}
              max={duration > 0 ? duration : 0}
              step={duration > 0 ? duration / 300 : 1}
              value={duration > 0 ? Math.min(time, duration) : 0}
              disabled={!hasAnimation}
              onPointerDown={() => {
                wasPlaying.current = playing;
                setPlaying(false);
              }}
              onPointerUp={() => {
                if (wasPlaying.current) setPlaying(true);
                wasPlaying.current = false;
              }}
              onPointerCancel={() => {
                if (wasPlaying.current) setPlaying(true);
                wasPlaying.current = false;
              }}
              onInput={(event) => requestSeek(Number(event.currentTarget.value))}
            />
            <span data-testid="frame-readout">
              {frameIndex(time, duration) + 1} / {frameCountFor(duration)}
            </span>
          </label>
        </div>
      </div>
    </>
  );
}

function shortEnName(nameEn: string): string {
  const parts = nameEn.trim().split(/\s+/);
  return parts[parts.length - 1] || nameEn;
}

function findClip(manifest: Manifest, playerId: string | undefined, stroke: string | undefined): ClipEntry | undefined {
  if (!playerId || !isStroke(stroke)) return undefined;
  return manifest.clips.find((clip) => clip.playerId === playerId && clip.stroke === stroke);
}

function uniquePlayers(clips: ClipEntry[]): ClipEntry[] {
  const seen = new Set<string>();
  const list: ClipEntry[] = [];
  for (const clip of clips) {
    if (seen.has(clip.playerId)) continue;
    seen.add(clip.playerId);
    list.push(clip);
  }
  return list;
}
