"use client";

import { useEffect, useRef, useState } from "react";

import { CUBE_COLOR_META } from "@/lib/cube/constants";
import { detectFaceColors } from "@/lib/cube/color-detection";
import type { CubeColor, FaceConfig } from "@/lib/cube/types";

interface CameraScannerProps {
  face: FaceConfig;
  onCapture: (colors: CubeColor[], imageDataUrl?: string) => void;
  onManualEntry: () => void;
}

type CameraStatus = "requesting" | "ready" | "error";

/** Consecutive matching frames needed to auto-capture */
const STABILITY_NEEDED = 4;
/** Milliseconds between samples */
const SAMPLE_MS = 300;
/** Warm-up frames to skip after camera starts (lets user position cube) */
const WARMUP_FRAMES = 6;

export function CameraScanner({
  face,
  onCapture,
  onManualEntry,
}: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<CameraStatus>("requesting");
  const [error, setError] = useState<string | null>(null);
  const [liveColors, setLiveColors] = useState<CubeColor[]>([]);
  const [stability, setStability] = useState(0);
  const [flash, setFlash] = useState(false);
  const [warmedUp, setWarmedUp] = useState(false);

  const prevColorsRef = useRef<string>("");
  const stabilityRef = useRef(0);
  const capturedRef = useRef(false);
  const warmupCountRef = useRef(0);

  // ── Camera lifecycle ──────────────────────────────────
  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    const videoElement = videoRef.current;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setError("Camera access is not available in this browser.");
        return;
      }

      try {
        setStatus("requesting");
        setError(null);

        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });

        if (!active || !videoElement) {
          stream?.getTracks().forEach((t) => t.stop());
          return;
        }

        videoElement.srcObject = stream;
        await videoElement.play().catch(() => undefined);
        setStatus("ready");
      } catch {
        setStatus("error");
        setError("Camera permission denied. You can enter the face manually.");
      }
    }

    capturedRef.current = false;
    stabilityRef.current = 0;
    warmupCountRef.current = 0;
    prevColorsRef.current = "";
    setStability(0);
    setLiveColors([]);
    setFlash(false);
    setWarmedUp(false);

    void startCamera();

    return () => {
      active = false;
      stream?.getTracks().forEach((t) => t.stop());
      if (videoElement) videoElement.srcObject = null;
    };
  }, [face.key]);

  // ── Auto-capture sampling loop ────────────────────────
  useEffect(() => {
    if (status !== "ready") return;

    const interval = setInterval(() => {
      if (capturedRef.current) return;

      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0)
        return;

      const squareSize = Math.floor(
        Math.min(video.videoWidth, video.videoHeight) * 0.72,
      );
      const sx = Math.floor((video.videoWidth - squareSize) / 2);
      const sy = Math.floor((video.videoHeight - squareSize) / 2);
      canvas.width = squareSize;
      canvas.height = squareSize;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.drawImage(video, sx, sy, squareSize, squareSize, 0, 0, squareSize, squareSize);
      const stickers = detectFaceColors(ctx, squareSize);
      const colors = stickers.map((s) => s.color);
      const key = colors.join(",");

      setLiveColors(colors);

      // Warm-up: skip the first N frames so the user has time to position cube
      if (warmupCountRef.current < WARMUP_FRAMES) {
        warmupCountRef.current += 1;
        if (warmupCountRef.current >= WARMUP_FRAMES) {
          setWarmedUp(true);
        }
        // Still show live preview, just don't count stability
        prevColorsRef.current = key;
        return;
      }

      // Check if detected colors seem plausible (not a blank surface)
      // A blank wall/table gives all 9 cells the same color with
      // no real sticker contrast — reject that.
      const uniqueColors = new Set(colors).size;
      if (uniqueColors < 2) {
        // Uniform surface — reset stability, don't count
        stabilityRef.current = 0;
        prevColorsRef.current = key;
        setStability(0);
        return;
      }

      if (key === prevColorsRef.current) {
        stabilityRef.current += 1;
      } else {
        stabilityRef.current = 1;
        prevColorsRef.current = key;
      }

      setStability(stabilityRef.current);

      if (stabilityRef.current >= STABILITY_NEEDED) {
        capturedRef.current = true;
        setFlash(true);
        const imageDataUrl = canvas.toDataURL("image/jpeg", 0.86);
        setTimeout(() => {
          onCapture(colors, imageDataUrl);
        }, 420);
      }
    }, SAMPLE_MS);

    return () => clearInterval(interval);
  }, [status, face.key, onCapture]);

  const pct = Math.min(stability / STABILITY_NEEDED, 1);
  const circumference = 2 * Math.PI * 22;
  const dashOffset = circumference * (1 - pct);

  const statusLabel = !warmedUp
    ? "Position the cube…"
    : stability < 2
      ? face.instruction
      : "Hold steady…";

  return (
    <div className="relative flex flex-col h-full">
      {/* Camera feed */}
      <div className="relative flex-1 min-h-0 overflow-hidden rounded-2xl border border-white/8 bg-black">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          muted
          playsInline
        />

        {/* Grid overlay with live detected colors */}
        <div className="absolute left-1/2 top-1/2 aspect-square w-[72%] -translate-x-1/2 -translate-y-1/2 p-1">
          <div className="grid h-full grid-cols-3 gap-1.5">
            {Array.from({ length: 9 }, (_, i) => {
              const color = liveColors[i];
              const meta = color ? CUBE_COLOR_META[color] : null;
              return (
                <div
                  key={i}
                  className={`scan-overlay-cell ${meta ? "scan-overlay-cell--detected" : ""}`}
                  style={
                    meta
                      ? { backgroundColor: `${meta.fill}66`, borderColor: meta.fill }
                      : undefined
                  }
                />
              );
            })}
          </div>
        </div>

        {/* Top bar */}
        <div
          className="absolute inset-x-0 top-0 flex items-center justify-between px-4 py-3 text-xs font-semibold tracking-[0.2em] uppercase"
          style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.7), transparent)", color: "rgba(255,255,255,0.85)" }}
        >
          <span>{face.shortTitle}</span>
          <span>{face.badge}</span>
        </div>

        {/* Stability ring — bottom right */}
        {warmedUp && (
          <div className="absolute bottom-3 right-3 flex items-center gap-2">
            <svg width="52" height="52" viewBox="0 0 52 52" className="drop-shadow-lg">
              <circle
                cx="26"
                cy="26"
                r="22"
                fill="rgba(0,0,0,0.55)"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="3"
              />
              <circle
                cx="26"
                cy="26"
                r="22"
                fill="none"
                stroke={pct >= 1 ? "#3ecf8e" : "#f3c949"}
                strokeWidth="3"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={dashOffset}
                className="stability-ring"
                transform="rotate(-90 26 26)"
              />
              <text
                x="26"
                y="28"
                textAnchor="middle"
                fill="white"
                fontSize="11"
                fontWeight="600"
              >
                {pct >= 1 ? "✓" : `${Math.round(pct * 100)}%`}
              </text>
            </svg>
          </div>
        )}

        {/* Capture flash */}
        {flash && <div className="capture-flash absolute inset-0 rounded-2xl" />}
      </div>

      {/* Bottom info bar */}
      <div className="mt-2 flex items-center justify-between gap-3 px-1">
        <p className="text-xs leading-relaxed" style={{ color: "#b0ada6" }}>
          {status === "error" ? error : statusLabel}
        </p>
        <button
          type="button"
          className="shrink-0 rounded-full px-3.5 py-1.5 text-[0.65rem] font-semibold transition"
          style={{ border: "1px solid rgba(255,255,255,0.15)", backgroundColor: "rgba(255,255,255,0.05)", color: "rgba(255,255,255,0.8)" }}
          onClick={onManualEntry}
        >
          Manual
        </button>
      </div>

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
