"use client";

import { useEffect, useRef, useState } from "react";

import { detectFaceColors } from "@/lib/cube/color-detection";
import { cn } from "@/lib/cn";
import type { CubeColor, FaceConfig } from "@/lib/cube/types";

interface CameraScannerProps {
  face: FaceConfig;
  onCapture: (colors: CubeColor[], imageDataUrl?: string) => void;
  onManualEntry: () => void;
}

type CameraStatus = "requesting" | "ready" | "error";

export function CameraScanner({
  face,
  onCapture,
  onManualEntry,
}: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [status, setStatus] = useState<CameraStatus>("requesting");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    const videoElement = videoRef.current;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setError("This browser does not expose camera access.");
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
        setError(
          "Camera permission was denied or no camera is available. You can still enter the face manually.",
        );
      }
    }

    void startCamera();

    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());

      if (videoElement) {
        videoElement.srcObject = null;
      }
    };
  }, [face.key]);

  function handleCapture() {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("The camera preview is not ready yet. Give it a moment and try again.");
      return;
    }

    const squareSize = Math.floor(Math.min(video.videoWidth, video.videoHeight) * 0.72);
    const sourceX = Math.floor((video.videoWidth - squareSize) / 2);
    const sourceY = Math.floor((video.videoHeight - squareSize) / 2);
    canvas.width = squareSize;
    canvas.height = squareSize;
    const context = canvas.getContext("2d");

    if (!context) {
      setError("The browser could not open a capture canvas for this scan.");
      return;
    }

    context.drawImage(
      video,
      sourceX,
      sourceY,
      squareSize,
      squareSize,
      0,
      0,
      squareSize,
      squareSize,
    );

    const stickers = detectFaceColors(context, squareSize);

    onCapture(
      stickers.map((sticker) => sticker.color),
      canvas.toDataURL("image/jpeg", 0.86),
    );
  }

  return (
    <div className="rounded-[2rem] border border-black/10 bg-white/78 p-4 shadow-[0_24px_60px_rgba(29,28,24,0.11)] backdrop-blur">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
            {face.badge}
          </p>
          <h3 className="mt-1 text-2xl font-semibold text-[#141414]">
            {face.title}
          </h3>
        </div>
        <div className="rounded-full border border-black/10 bg-[#f4efe3] px-3 py-2 text-xs font-medium text-black/60">
          {status === "ready" ? "Camera ready" : "Preparing camera"}
        </div>
      </div>

      <div className="relative overflow-hidden rounded-[1.8rem] border border-black/10 bg-[#111111] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
        <div className="relative aspect-[4/5] w-full">
          <video
            ref={videoRef}
            className="absolute inset-0 h-full w-full object-cover"
            muted
            playsInline
          />
          <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/50 to-transparent px-4 py-4 text-xs font-medium tracking-[0.18em] text-white/82 uppercase">
            <span>{face.shortTitle}</span>
            <span>Align the 3x3 grid</span>
          </div>
          <div className="absolute left-1/2 top-1/2 aspect-square w-[72%] -translate-x-1/2 -translate-y-1/2 rounded-[1.6rem] border border-white/70 bg-white/5 p-3 shadow-[0_0_0_999px_rgba(0,0,0,0.28)] backdrop-blur-[1px]">
            <div className="grid h-full grid-cols-3 gap-2">
              {Array.from({ length: 9 }, (_, index) => (
                <div
                  key={index}
                  className="rounded-[0.85rem] border border-dashed border-white/55 bg-white/[0.08]"
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-[1.4rem] border border-black/8 bg-[#faf6ee] px-4 py-3">
        <p className="text-sm font-medium text-[#171717]">{face.instruction}</p>
        <p className="mt-1 text-sm text-black/60">{face.orientationHint}</p>
      </div>

      {error ? (
        <div className="mt-4 rounded-[1.2rem] border border-[#e9c8c2] bg-[#fff4f2] px-4 py-3 text-sm text-[#88453b]">
          {error}
        </div>
      ) : null}

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          className={cn(
            "inline-flex flex-1 items-center justify-center rounded-full px-5 py-3.5 text-sm font-semibold transition",
            status === "ready"
              ? "bg-[#111111] text-white hover:bg-black"
              : "bg-black/10 text-black/38",
          )}
          disabled={status !== "ready"}
          onClick={handleCapture}
        >
          Capture face
        </button>
        <button
          type="button"
          className="inline-flex items-center justify-center rounded-full border border-black/10 bg-white px-5 py-3.5 text-sm font-medium text-black/70 transition hover:border-black/25 hover:bg-white/90"
          onClick={onManualEntry}
        >
          Enter this face manually
        </button>
      </div>

      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
}
