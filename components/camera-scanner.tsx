"use client";

import Image from "next/image";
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

interface PhotoCapture {
  colors: CubeColor[];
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
    const colors = detection.stickers.map((sticker) => sticker.color);
    const isValid = detection.isConfidentFace && new Set(colors).size >= 2;

    triggerFlash();

    setPhotoCapture({
      colors: isValid ? colors : [],
      imageDataUrl: frame.imageDataUrl,
      isValid,
      message: isValid
        ? "Photo captured. Check the detected colors, then use this photo."
        : detection.hint ??
          "Cube face not detected. Retake the photo with one full face centered in the grid.",
    });
  }

  function retakePhoto() {
    setError(null);
    setPhotoCapture(null);
  }

  function usePhoto() {
    if (!photoCapture?.isValid) return;
    onCapture(photoCapture.colors, photoCapture.imageDataUrl);
  }

  const previewColors = photoCapture?.colors ?? [];
  const primaryMessage =
    status === "error"
      ? error
      : photoCapture?.message ??
        error ??
        "Center one full cube face inside the guide, then take a photo.";
  const secondaryMessage =
    status === "error" || Boolean(error)
      ? null
      : photoCapture
        ? photoCapture.isValid
          ? "This face will be constructed from the captured photo, not the live preview."
          : "Retake the shot so the full face is flat to the camera and the sticker gaps are visible."
        : `${face.instruction} ${face.orientationHint}`;

  return (
    <div className="relative flex min-h-[22rem] flex-col lg:h-full lg:min-h-0">
      {/* Camera feed */}
      <div className="relative flex-1 min-h-0 overflow-hidden rounded-2xl border border-white/8 bg-black">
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

        {/* Grid overlay */}
        <div className="absolute left-1/2 top-1/2 aspect-square w-[72%] -translate-x-1/2 -translate-y-1/2 p-1">
          <div className="grid h-full grid-cols-3 gap-1.5">
            {Array.from({ length: 9 }, (_, index) => {
              const color = previewColors[index];
              const meta = color ? CUBE_COLOR_META[color] : null;
              return (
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
      <div className="mt-2 flex flex-col gap-3 px-1">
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

        <div className="flex flex-wrap items-center justify-end gap-2">
          {photoCapture ? (
            <>
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                onClick={retakePhoto}
              >
                Retake
              </button>
              {photoCapture.isValid && (
                <button
                  type="button"
                  className="ui-accent-fill rounded-full px-5 py-2 text-xs font-bold tracking-wide transition hover:scale-105 active:scale-100"
                  onClick={usePhoto}
                >
                  Use photo
                </button>
              )}
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                onClick={onManualEntry}
              >
                Manual
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                onClick={onManualEntry}
              >
                Manual
              </button>
              <button
                type="button"
                className="ui-accent-fill rounded-full px-5 py-2 text-xs font-bold tracking-wide transition hover:scale-105 active:scale-100 disabled:opacity-40 disabled:hover:scale-100"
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
