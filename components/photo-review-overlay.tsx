"use client";

import Image from "next/image";

import { CUBE_COLOR_META } from "@/lib/cube/constants";
import { cubeColors } from "@/lib/cube/types";
import type { CubeColor, StickerDetection } from "@/lib/cube/types";

interface PhotoReviewOverlayProps {
  imageDataUrl: string;
  stickers: StickerDetection[];
  onStickerChange: (index: number, color: CubeColor) => void;
  lowConfidenceThreshold?: number;
}

const LOW_CONFIDENCE_THRESHOLD = 0.65;

export function PhotoReviewOverlay({
  imageDataUrl,
  stickers,
  onStickerChange,
  lowConfidenceThreshold = LOW_CONFIDENCE_THRESHOLD,
}: PhotoReviewOverlayProps) {
  function cycleColor(index: number) {
    const current = stickers[index]?.color;
    if (!current) return;

    const currentIdx = cubeColors.indexOf(current);
    const nextIdx = (currentIdx + 1) % cubeColors.length;
    onStickerChange(index, cubeColors[nextIdx]);
  }

  return (
    <div className="relative aspect-square w-full max-w-[320px] overflow-hidden rounded-2xl border border-white/10">
      {/* Photo background */}
      <Image
        src={imageDataUrl}
        alt="Captured cube face"
        fill
        unoptimized
        className="object-cover"
      />

      {/* Color overlay grid */}
      <div className="absolute inset-0 grid grid-cols-3 gap-[3%] p-[14%]">
        {stickers.map((sticker, index) => {
          const meta = CUBE_COLOR_META[sticker.color];
          const isLowConfidence = sticker.confidence < lowConfidenceThreshold;

          return (
            <button
              key={index}
              type="button"
              onClick={() => cycleColor(index)}
              className="relative flex items-center justify-center rounded-lg transition-all hover:scale-105 active:scale-95"
              style={{
                backgroundColor: `${meta.fill}cc`,
                border: isLowConfidence
                  ? "3px solid #f59e0b"
                  : `2px solid ${meta.border}`,
                boxShadow: isLowConfidence
                  ? "0 0 12px rgba(245, 158, 11, 0.5)"
                  : "0 2px 8px rgba(0,0,0,0.3)",
              }}
              title={`${meta.label} (${Math.round(sticker.confidence * 100)}% confidence) - Tap to change`}
            >
              {/* Confidence indicator */}
              {isLowConfidence && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-black">
                  ?
                </span>
              )}

              {/* Confidence bar (small, at bottom) */}
              <div className="absolute bottom-1 left-1 right-1 h-1 overflow-hidden rounded-full bg-black/30">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${sticker.confidence * 100}%`,
                    backgroundColor: isLowConfidence ? "#f59e0b" : "#22c55e",
                  }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-center gap-2 rounded-lg bg-black/60 px-2 py-1.5 text-[10px] text-white/80">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          Low confidence
        </span>
        <span className="text-white/40">|</span>
        <span>Tap any sticker to change</span>
      </div>
    </div>
  );
}
