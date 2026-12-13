import { useEffect, useRef } from "react";
import type { GestureSource } from "../contracts/index.ts";

/** Muestra la cámara si la fuente es MediaPipe. En la demo conviene agrandarla con la malla (TODO Integrante 1). */
export function CameraPreview({ gestures }: { gestures: GestureSource }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const video = (gestures as { video?: HTMLVideoElement }).video;
    if (!video || !ref.current) return;
    video.className = "camera";
    ref.current.appendChild(video);
    return () => video.remove();
  }, [gestures]);
  return <div ref={ref} className="camera-slot" />;
}
