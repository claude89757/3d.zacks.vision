import { memo, useEffect, useRef, type RefObject } from "react";
import { disposeObject, parseGltf } from "../loadModel";
import { createViewer, type LiveState, type ViewerInit } from "../viewer/createViewer";
import type { PresetId } from "../viewer/presets";

export interface SeekRequest {
  time: number;
  nonce: number;
}

export interface PresetRequest {
  id: PresetId;
  nonce: number;
}

interface MotionViewportProps {
  buffer: ArrayBuffer;
  playing: boolean;
  speed: number;
  seek: SeekRequest | null;
  preset: PresetRequest | null;
  onTime: (time: number) => void;
  onInit: (info: ViewerInit) => void;
  onUserOrbit: () => void;
  onError: (message: string) => void;
}

export function MotionViewport(props: MotionViewportProps) {
  const liveRef = useRef<LiveState>({
    playing: props.playing,
    speed: props.speed,
    seekNonce: props.seek?.nonce ?? -1,
    seekTime: props.seek?.time ?? 0,
    presetNonce: props.preset?.nonce ?? -1,
    preset: props.preset?.id ?? "original",
  });
  liveRef.current.playing = props.playing;
  liveRef.current.speed = props.speed;
  liveRef.current.seekNonce = props.seek?.nonce ?? -1;
  liveRef.current.seekTime = props.seek?.time ?? 0;
  liveRef.current.presetNonce = props.preset?.nonce ?? -1;
  liveRef.current.preset = props.preset?.id ?? "original";

  const onTimeRef = useRef(props.onTime);
  const onInitRef = useRef(props.onInit);
  const onOrbitRef = useRef(props.onUserOrbit);
  const onErrorRef = useRef(props.onError);
  onTimeRef.current = props.onTime;
  onInitRef.current = props.onInit;
  onOrbitRef.current = props.onUserOrbit;
  onErrorRef.current = props.onError;

  return (
    <CanvasHost
      buffer={props.buffer}
      liveRef={liveRef}
      onTimeRef={onTimeRef}
      onInitRef={onInitRef}
      onOrbitRef={onOrbitRef}
      onErrorRef={onErrorRef}
    />
  );
}

interface HostProps {
  buffer: ArrayBuffer;
  liveRef: RefObject<LiveState>;
  onTimeRef: RefObject<(time: number) => void>;
  onInitRef: RefObject<(info: ViewerInit) => void>;
  onOrbitRef: RefObject<() => void>;
  onErrorRef: RefObject<(message: string) => void>;
}

const CanvasHost = memo(function CanvasHost(props: HostProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mount = mountRef.current;
    const live = props.liveRef.current;
    if (!mount || !live) return undefined;
    let disposed = false;
    let release = () => {};
    parseGltf(props.buffer).then(
      (model) => {
        if (disposed) {
          disposeObject(model.scene);
          return;
        }
        try {
          const handle = createViewer(mount, model, {
            live: { current: live },
            onTime: (time) => props.onTimeRef.current?.(time),
            onUserOrbit: () => props.onOrbitRef.current?.(),
          });
          release = handle.dispose;
          props.onInitRef.current?.(handle.info);
        } catch (error) {
          disposeObject(model.scene);
          const message = error instanceof Error ? error.message : "无法创建场景";
          props.onErrorRef.current?.(message);
        }
      },
      (error: unknown) => {
        if (disposed) return;
        const message = error instanceof Error ? error.message : "无法解析 glb";
        props.onErrorRef.current?.(message);
      },
    );
    return () => {
      disposed = true;
      release();
    };
  }, [props.buffer, props.liveRef, props.onTimeRef, props.onInitRef, props.onOrbitRef, props.onErrorRef]);

  return (
    <div className="viewport" data-testid="viewport">
      <div ref={mountRef} className="viewport-mount" />
    </div>
  );
});
