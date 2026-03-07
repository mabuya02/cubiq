"use client";

import { useMemo, useRef, useState } from "react";

import { CUBE_COLOR_META } from "@/lib/cube/constants";
import { applyMoves } from "@/lib/cube/state";
import type { CubeColor, FaceKey } from "@/lib/cube/types";
import { faceKeys } from "@/lib/cube/types";

interface AnimatedCube3DProps {
  /** Initial faces state (before any moves) */
  initialFaces: Record<FaceKey, CubeColor[]>;
  /** List of moves to apply */
  moves: string[];
  /** Current move index to show (cube animates to this state) */
  currentMoveIndex: number;
  size?: number;
  className?: string;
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

/* Rotation angles to highlight the current move's face */
const MOVE_FACE_ANGLES: Record<FaceKey, { x: number; y: number }> = {
  F: { x: -15, y: 20 },
  R: { x: -15, y: -70 },
  B: { x: -15, y: -160 },
  L: { x: -15, y: 110 },
  U: { x: 60, y: 30 },
  D: { x: -60, y: 30 },
};

const FACE_GLOW: Record<FaceKey, string> = {
  F: "0 0 30px rgba(56,168,108,0.5)",
  R: "0 0 30px rgba(216,74,74,0.5)",
  B: "0 0 30px rgba(58,110,216,0.5)",
  L: "0 0 30px rgba(239,142,57,0.5)",
  U: "0 0 30px rgba(246,242,233,0.35)",
  D: "0 0 30px rgba(243,201,73,0.5)",
};

export function AnimatedCube3D({
  initialFaces,
  moves,
  currentMoveIndex,
  size = 160,
  className,
}: AnimatedCube3DProps) {
  const half = size / 2;
  const gap = Math.max(2, Math.round(size * 0.025));
  const pad = Math.max(5, Math.round(size * 0.045));
  const stickerRadius = Math.max(3, Math.round(size * 0.03));

  // Calculate the current cube state based on moves applied up to currentMoveIndex
  const displayFaces = useMemo(() => {
    if (currentMoveIndex < 0 || moves.length === 0) {
      return initialFaces;
    }
    const appliedMoves = moves.slice(0, currentMoveIndex + 1);
    return applyMoves(initialFaces, appliedMoves);
  }, [initialFaces, moves, currentMoveIndex]);

  // Determine the current move's face for highlighting
  const currentMove = moves[currentMoveIndex] ?? "";
  const activeFace = currentMove.charAt(0) as FaceKey;
  const isValidFace = faceKeys.includes(activeFace);

  /* ── Drag-to-rotate ─────────────────────────────── */
  // Using move index as part of key would reset drag, but we handle it via base angles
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

  // Get base angle for the active face, or default
  const base = isValidFace ? MOVE_FACE_ANGLES[activeFace] : { x: -30, y: 45 };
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
            : "transform 0.6s cubic-bezier(0.33, 1, 0.68, 1)",
        }}
      >
        {ALL_FACES.map((face) => {
          const colors = displayFaces[face];
          const isActive = isValidFace && activeFace === face;

          return (
            <div
              key={face}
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
                transition: "box-shadow 0.4s ease",
              }}
            >
              {Array.from({ length: 9 }, (_, i) => {
                const color: CubeColor | undefined = colors?.[i];
                const meta = color ? CUBE_COLOR_META[color] : null;

                return (
                  <div
                    key={i}
                    style={{
                      borderRadius: stickerRadius,
                      border: meta
                        ? `1.5px solid ${meta.border}`
                        : "1.5px solid rgba(255,255,255,0.08)",
                      backgroundColor: meta
                        ? meta.fill
                        : "rgba(255,255,255,0.04)",
                      transition:
                        "background-color 0.4s ease, border-color 0.4s ease",
                    }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>

      {/* Move indicator arrow */}
      {isValidFace && (
        <div
          className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white/60"
          style={{ transition: "opacity 0.3s ease" }}
        >
          Rotating: {activeFace} face
        </div>
      )}
    </div>
  );
}
