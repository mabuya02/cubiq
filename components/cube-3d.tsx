"use client";

import { CUBE_COLOR_META } from "@/lib/cube/constants";
import type { CubeColor, FaceColorMap, FaceKey } from "@/lib/cube/types";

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
      return `rotateX(90deg) translateZ(${half}px)`;
    case "D":
      return `rotateX(-90deg) translateZ(${half}px)`;
  }
}

const VIEW_ROTATION: Record<FaceKey | "idle", string> = {
  idle: "rotateX(-30deg) rotateY(45deg)",
  F: "rotateX(-15deg) rotateY(20deg)",
  R: "rotateX(-15deg) rotateY(-70deg)",
  B: "rotateX(-15deg) rotateY(-160deg)",
  L: "rotateX(-15deg) rotateY(-250deg)",
  U: "rotateX(75deg) rotateY(-340deg)",
  D: "rotateX(-105deg) rotateY(-340deg)",
};

const FACE_GLOW: Record<FaceKey, string> = {
  F: "0 0 30px rgba(56,168,108,0.4)",
  R: "0 0 30px rgba(216,74,74,0.4)",
  B: "0 0 30px rgba(58,110,216,0.4)",
  L: "0 0 30px rgba(239,142,57,0.4)",
  U: "0 0 30px rgba(246,242,233,0.3)",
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
  const rotation = activeFace
    ? VIEW_ROTATION[activeFace]
    : VIEW_ROTATION.idle;
  const gap = Math.max(2, Math.round(size * 0.025));
  const pad = Math.max(5, Math.round(size * 0.045));
  const stickerRadius = Math.max(3, Math.round(size * 0.03));

  return (
    <div
      className={className}
      style={{
        perspective: "800px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: size * 1.7,
        height: size * 1.7,
      }}
    >
      <div
        style={{
          position: "relative",
          width: size,
          height: size,
          transformStyle: "preserve-3d",
          transform: rotation,
          transition: "transform 0.9s cubic-bezier(0.33, 1, 0.68, 1)",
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
              onClick={() => onFaceClick?.(face)}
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
                cursor: onFaceClick ? "pointer" : "default",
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
