"use client";

import { useRef, useState } from "react";

import { CUBE_COLOR_META, DEFAULT_FACE_COLOR_BY_FACE } from "@/lib/cube/constants";
import type { CubeColor, FaceColorMap, FaceKey } from "@/lib/cube/types";

/**
 * Index mapping to align 3D cube display with the edit grid view.
 * Maps visual grid position (0-8) to data index.
 */
const FACE_INDEX_MAP: Record<FaceKey, number[]> = {
  F: [0, 1, 2, 3, 4, 5, 6, 7, 8], // No change
  R: [2, 5, 8, 1, 4, 7, 0, 3, 6], // Rotate 90° CW
  B: [8, 7, 6, 5, 4, 3, 2, 1, 0], // Rotate 180°
  L: [6, 3, 0, 7, 4, 1, 8, 5, 2], // Rotate 90° CCW
  U: [0, 1, 2, 3, 4, 5, 6, 7, 8], // No change
  D: [0, 1, 2, 3, 4, 5, 6, 7, 8], // No change
};

interface Cube3DProps {
  faces: FaceColorMap;
  activeFace?: FaceKey | null;
  size?: number;
  className?: string;
  onFaceClick?: (face: FaceKey) => void;
}

const ALL_FACES: FaceKey[] = ["F", "R", "B", "L", "U", "D"];

function faceTransform(face: FaceKey, half: number): string {
  switch (face) {
    case "F":
      return `translateZ(${half}px)`;
    case "B":
      return `rotateY(180deg) translateZ(${half}px)`;
    case "R":
      return `rotateY(90deg) translateZ(${half}px)`;
    case "L":
      return `rotateY(-90deg) translateZ(${half}px)`;
    case "U":
      return `rotateX(90deg) translateZ(${half}px) rotateZ(180deg)`;
    case "D":
      return `rotateX(-90deg) translateZ(${half}px) rotateZ(180deg)`;
  }
}

/* Base rotation angles (degrees) for each view */
const BASE: Record<FaceKey | "idle", { x: number; y: number }> = {
  idle: { x: -30, y: 45 },
  F: { x: -15, y: 20 },
  R: { x: -15, y: -70 },
  B: { x: -15, y: -160 },
  L: { x: -15, y: -250 },
  U: { x: -75, y: 20 },
  D: { x: 75, y: 20 },
};

const FACE_GLOW: Record<FaceKey, string> = {
  F: "0 0 30px rgba(56,168,108,0.4)",
  R: "0 0 30px rgba(216,74,74,0.4)",
  B: "0 0 30px rgba(58,110,216,0.4)",
  L: "0 0 30px rgba(239,142,57,0.4)",
  U: "0 0 30px rgba(246,242,233,0.25)",
  D: "0 0 30px rgba(243,201,73,0.4)",
};

export function Cube3D({
  faces,
  activeFace = null,
  size = 160,
  className,
  onFaceClick,
}: Cube3DProps) {
  const half = size / 2;
  const gap = Math.max(2, Math.round(size * 0.025));
  const pad = Math.max(5, Math.round(size * 0.045));
  const stickerRadius = Math.max(3, Math.round(size * 0.03));

  /* ── Drag-to-rotate ─────────────────────────────── */
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const pointerRef = useRef({ down: false, startX: 0, startY: 0, baseX: 0, baseY: 0 });

  function onPointerDown(e: React.PointerEvent) {
    pointerRef.current = {
      down: true,
      startX: e.clientX,
      startY: e.clientY,
      baseX: drag.x,
      baseY: drag.y,
    };
    setIsDragging(true);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointerRef.current.down) return;
    const dx = e.clientX - pointerRef.current.startX;
    const dy = e.clientY - pointerRef.current.startY;
    setDrag({
      x: pointerRef.current.baseX - dy * 0.4,
      y: pointerRef.current.baseY + dx * 0.4,
    });
  }

  function onPointerUp() {
    pointerRef.current.down = false;
    setIsDragging(false);
  }

  const base = activeFace ? BASE[activeFace] : BASE.idle;
  const rx = base.x + drag.x;
  const ry = base.y + drag.y;
  const rotation = `rotateX(${rx}deg) rotateY(${ry}deg)`;

  return (
    <div
      className={className}
      style={{
        perspective: "800px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: "100%",
        maxWidth: size * 1.7,
        height: size * 1.7,
        cursor: isDragging ? "grabbing" : "grab",
        touchAction: "none",
        userSelect: "none",
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <div
        style={{
          position: "relative",
          width: size,
          height: size,
          transformStyle: "preserve-3d",
          transform: rotation,
          transition: isDragging
            ? "none"
            : "transform 0.9s cubic-bezier(0.33, 1, 0.68, 1)",
        }}
      >
        {ALL_FACES.map((face) => {
          const colors = faces[face];
          const isActive = activeFace === face;

          return (
            <div
              key={face}
              role={onFaceClick ? "button" : undefined}
              tabIndex={onFaceClick ? 0 : undefined}
              onClick={(e) => {
                // Only fire click if not dragging
                if (Math.abs(drag.x) < 3 && Math.abs(drag.y) < 3) {
                  onFaceClick?.(face);
                }
                e.stopPropagation();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") onFaceClick?.(face);
              }}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: size,
                height: size,
                display: "grid",
                gridTemplateColumns: "repeat(3, 1fr)",
                background: "#1a1a1e",
                borderRadius: Math.round(size * 0.04),
                backfaceVisibility: "visible",
                transform: faceTransform(face, half),
                padding: pad,
                gap,
                boxShadow: isActive ? FACE_GLOW[face] : "none",
                cursor: onFaceClick ? "pointer" : "inherit",
                transition: "box-shadow 0.4s ease",
              }}
            >
              {Array.from({ length: 9 }, (_, visualIndex) => {
                const indexMap = FACE_INDEX_MAP[face];
                const dataIndex = indexMap[visualIndex];
                const color: CubeColor | undefined = colors?.[dataIndex];
                // Always show the center color (index 4) even if face not yet filled
                const displayColor = color ?? (dataIndex === 4 ? DEFAULT_FACE_COLOR_BY_FACE[face] : undefined);
                const meta = displayColor ? CUBE_COLOR_META[displayColor] : null;

                return (
                  <div
                    key={visualIndex}
                    style={{
                      borderRadius: stickerRadius,
                      border: meta
                        ? `1.5px solid ${meta.border}`
                        : "1.5px solid rgba(255,255,255,0.08)",
                      backgroundColor: meta
                        ? meta.fill
                        : "rgba(255,255,255,0.04)",
                      transition:
                        "background-color 0.3s ease, border-color 0.3s ease",
                    }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
