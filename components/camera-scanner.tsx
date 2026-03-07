"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { CUBE_COLOR_META } from "@/lib/cube/constants";
import { detectFaceColors } from "@/lib/cube/color-detection";
import { cubeColors } from "@/lib/cube/types";
import type { CubeColor, FaceConfig, StickerDetection } from "@/lib/cube/types";

interface CameraScannerProps {
  face: FaceConfig;
  onCapture: (colors: CubeColor[], imageDataUrl?: string, stickers?: StickerDetection[]) => void;
  onManualEntry: () => void;
}

type CameraStatus = "requesting" | "ready" | "error";

interface PhotoCapture {
  colors: CubeColor[];
  stickers: StickerDetection[];
  imageDataUrl: string;
  isValid: boolean;
  message: string;
}

export function CameraScanner({
  face,
  onCapture,
  onManualEntry,
}: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const flashTimeoutRef = useRef<number | null>(null);
  const [status, setStatus] = useState<CameraStatus>("requesting");
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState(false);
  const [photoCapture, setPhotoCapture] = useState<PhotoCapture | null>(null);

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
          stream?.getTracks().forEach((track) => track.stop());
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

    void startCamera();

    return () => {
      active = false;
      if (flashTimeoutRef.current !== null) {
        window.clearTimeout(flashTimeoutRef.current);
      }
      stream?.getTracks().forEach((track) => track.stop());
      if (videoElement) videoElement.srcObject = null;
    };
  }, []);

  function readCurrentFrame() {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      return null;
    }

    const squareSize = Math.floor(
      Math.min(video.videoWidth, video.videoHeight) * 0.72,
    );
    const sx = Math.floor((video.videoWidth - squareSize) / 2);
    const sy = Math.floor((video.videoHeight - squareSize) / 2);

    canvas.width = squareSize;
    canvas.height = squareSize;

    const context = canvas.getContext("2d");
    if (!context) return null;

    context.drawImage(
      video,
      sx,
      sy,
      squareSize,
      squareSize,
      0,
      0,
      squareSize,
      squareSize,
    );

    return {
      context,
      imageDataUrl: canvas.toDataURL("image/jpeg", 0.92),
      squareSize,
    };
  }

  function triggerFlash() {
    setFlash(true);
    if (flashTimeoutRef.current !== null) {
      window.clearTimeout(flashTimeoutRef.current);
    }
    flashTimeoutRef.current = window.setTimeout(() => setFlash(false), 220);
  }

  function takePhoto() {
    if (status !== "ready") return;

    setError(null);
    const frame = readCurrentFrame();
    if (!frame) {
      setError("Camera frame unavailable. Try again.");
      return;
    }

    const detection = detectFaceColors(frame.context, frame.squareSize);
    const stickers: StickerDetection[] = detection.stickers.map((s) => ({
      color: s.color,
      confidence: s.confidence,
      hex: s.hex,
    }));
    const colors = stickers.map((s) => s.color);
    
    // Always show detected colors - let user review and correct
    // Only require at least 2 different colors detected
    const hasEnoughColors = new Set(colors).size >= 2;
    const isHighConfidence = detection.isConfidentFace;

    triggerFlash();

    setPhotoCapture({
      colors,
      stickers,
      imageDataUrl: frame.imageDataUrl,
      isValid: true, // Always allow proceeding - user can correct
      message: isHighConfidence
        ? "Photo captured. Review the colors — tap any sticker to correct it."
        : hasEnoughColors
          ? "Colors detected but confidence is low. Please review each sticker carefully."
          : "Detection uncertain. Tap each sticker to set the correct color.",
    });
  }

  function retakePhoto() {
    setError(null);
    setPhotoCapture(null);
  }

  function cycleStickerColor(index: number) {
    if (!photoCapture) return;

    const current = photoCapture.stickers[index]?.color;
    if (!current) return;

    const currentIdx = cubeColors.indexOf(current);
    const nextIdx = (currentIdx + 1) % cubeColors.length;
    const newColor = cubeColors[nextIdx];

    const newStickers = photoCapture.stickers.map((s, i) =>
      i === index ? { ...s, color: newColor, confidence: 1 } : s
    );
    const newColors = newStickers.map((s) => s.color);

    setPhotoCapture({
      ...photoCapture,
      colors: newColors,
      stickers: newStickers,
    });
  }

  function usePhoto() {
    if (!photoCapture?.isValid) return;
    onCapture(photoCapture.colors, photoCapture.imageDataUrl, photoCapture.stickers);
  }

  const previewColors = photoCapture?.colors ?? [];
  const primaryMessage =
    status === "error"
      ? "You can enter the colors manually using the button below."
      : photoCapture?.message ??
        error ??
        "Center one full cube face inside the guide, then take a photo.";
  const secondaryMessage =
    status === "error"
      ? null
      : Boolean(error)
        ? null
        : photoCapture
          ? photoCapture.isValid
            ? "Tap any sticker to change its color if needed."
            : "Retake the shot so the full face is flat to the camera and the sticker gaps are visible."
          : `${face.instruction} ${face.orientationHint}`;

  return (
    <div className="relative flex flex-1 flex-col min-h-0">
      {/* Camera feed */}
      <div className="relative flex-1 min-h-[300px] overflow-hidden rounded-2xl border border-white/8 bg-black">
        <video
          ref={videoRef}
          className="absolute inset-0 h-full w-full object-cover"
          muted
          playsInline
        />

        {photoCapture && (
          <Image
            src={photoCapture.imageDataUrl}
            alt={`${face.title} capture`}
            fill
            unoptimized
            sizes="(max-width: 1024px) 100vw, 60vw"
            className="absolute inset-0 h-full w-full object-cover"
          />
        )}

        {/* Grid overlay - only show when camera is ready or photo captured */}
        {(status === "ready" || photoCapture) && (
          <div className="absolute left-1/2 top-1/2 aspect-square w-[72%] -translate-x-1/2 -translate-y-1/2 p-1">
            <div className="grid h-full grid-cols-3 gap-1.5">
              {Array.from({ length: 9 }, (_, index) => {
                const sticker = photoCapture?.stickers[index];
                const color = sticker?.color ?? previewColors[index];
                const meta = color ? CUBE_COLOR_META[color] : null;
                const isLowConfidence = sticker && sticker.confidence < 0.65;
                const isInteractive = photoCapture?.isValid;

                return isInteractive && meta ? (
                  <button
                    key={index}
                    type="button"
                    onClick={() => cycleStickerColor(index)}
                    className="relative rounded-lg transition-transform hover:scale-105 active:scale-95"
                    style={{
                      backgroundColor: `${meta.fill}cc`,
                      border: isLowConfidence
                        ? "3px solid #f59e0b"
                        : `2px solid ${meta.border}`,
                      boxShadow: isLowConfidence
                        ? "0 0 12px rgba(245, 158, 11, 0.5)"
                        : "none",
                    }}
                    title={`${meta.label}${sticker ? ` (${Math.round(sticker.confidence * 100)}%)` : ""} - Tap to change`}
                  >
                    {isLowConfidence && (
                      <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-black">
                        ?
                      </span>
                    )}
                  </button>
                ) : (
                  <div
                    key={index}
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
        )}

        {/* Low confidence legend (only show when photo captured) */}
        {photoCapture?.isValid && photoCapture.stickers.some((s) => s.confidence < 0.65) && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 rounded-lg bg-black/70 px-3 py-1.5 text-[10px] text-white/80">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Uncertain — tap to fix
            </span>
          </div>
        )}

        {/* Top bar */}
        <div
          className="absolute inset-x-0 top-0 flex items-center justify-between px-4 py-3 text-[0.65rem] font-semibold tracking-[0.2em] uppercase sm:text-xs"
          style={{
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.7), transparent)",
            color: "rgba(255,255,255,0.85)",
          }}
        >
          <span>{face.shortTitle}</span>
          <span>{photoCapture ? "Photo review" : face.badge}</span>
        </div>

        {status !== "ready" && !photoCapture && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/55 px-6 text-center text-sm text-white/85">
            {status === "requesting"
              ? "Opening camera…"
              : error ?? "Camera unavailable."}
          </div>
        )}

        {/* Capture flash */}
        {flash && <div className="capture-flash absolute inset-0 rounded-2xl" />}
      </div>

      {/* Bottom info bar */}
      <div className="mt-3 flex flex-col gap-3 px-1 shrink-0">
        <div>
          <p className="text-xs leading-relaxed" style={{ color: "#b0ada6" }}>
            {primaryMessage}
          </p>
          {secondaryMessage && (
            <p className="mt-1 text-[0.7rem] leading-relaxed text-white/45">
              {secondaryMessage}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-end">
          {photoCapture ? (
            <>
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                onClick={retakePhoto}
              >
                Retake
              </button>
              {photoCapture.isValid && (
                <button
                  type="button"
                  className="ui-accent-fill rounded-full px-6 py-2.5 text-xs font-bold tracking-wide transition hover:scale-105 active:scale-100"
                  onClick={usePhoto}
                >
                  Use photo
                </button>
              )}
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                onClick={onManualEntry}
              >
                Manual
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                onClick={onManualEntry}
              >
                Manual
              </button>
              <button
                type="button"
                className="ui-accent-fill rounded-full px-6 py-2.5 text-xs font-bold tracking-wide transition hover:scale-105 active:scale-100 disabled:opacity-40 disabled:hover:scale-100"
                disabled={status !== "ready"}
                onClick={takePhoto}
              >
                Take photo
              </button>
            </>
          )}
        </div>
      </div>

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
