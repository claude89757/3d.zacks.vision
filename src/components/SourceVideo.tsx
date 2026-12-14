import { useEffect, useRef, useState } from "react";
import type { ClipEntry } from "../types";

export function sourceVideoUrl(clip: ClipEntry): string {
  return `/videos/${clip.playerId}/${clip.stroke}.mp4`;
}

export function sourcePosterUrl(clip: ClipEntry): string {
  return `/videos/${clip.playerId}/${clip.stroke}.jpg`;
}

/** 低调的「原版视频」文字小按钮；点击后放大查看当前这一段的原片，可关闭回到 3D。 */
export function SourceVideo({ clip }: { clip: ClipEntry }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const src = sourceVideoUrl(clip);
  const poster = sourcePosterUrl(clip);
  const label = `${clip.nameZh} · ${clip.strokeZh}`;

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus({ preventScroll: true });
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        return;
      }
      // 查看原片时，不让空格和方向键去操作背后的三维动画
      if (event.code === "Space" || event.code === "ArrowLeft" || event.code === "ArrowRight") {
        const target = event.target;
        if (target instanceof HTMLVideoElement) return;
        if (event.code === "Space" && target instanceof HTMLButtonElement) return;
        event.stopPropagation();
      }
    }
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="source-button"
        data-testid="source-button"
        data-src={src}
        aria-label={`查看原版视频：${label}`}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <span className="source-button-dot" aria-hidden="true" />
        原版视频
      </button>
      {open ? (
        <div
          className="source-modal"
          data-testid="source-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`原版视频：${label}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div className="source-modal-panel">
            <div className="source-modal-head">
              <p className="source-modal-title">
                <span className="source-modal-kicker">原版视频</span>
                <span data-testid="source-modal-label">{label}</span>
              </p>
              <button
                ref={closeRef}
                type="button"
                className="source-modal-close"
                data-testid="source-close"
                aria-label="关闭原版视频"
                onClick={() => setOpen(false)}
              >
                关闭
              </button>
            </div>
            <video
              className="source-modal-video"
              data-testid="source-modal-video"
              data-src={src}
              src={src}
              poster={poster}
              controls
              autoPlay
              loop
              playsInline
              preload="auto"
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
