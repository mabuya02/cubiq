"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { CUBE_COLOR_META, FACE_LABELS } from "@/lib/cube/constants";
import { applyMove } from "@/lib/cube/state";
import type { CubeColor, FaceKey } from "@/lib/cube/types";
import { faceKeys } from "@/lib/cube/types";

interface AnimatedCube3DProps {
  initialFaces: Record<FaceKey, CubeColor[]>;
  moves: string[];
  currentMoveIndex: number;
  size?: number;
  className?: string;
}

type Vec3 = readonly [number, number, number];
type CubieFace = "front" | "back" | "right" | "left" | "top" | "bottom";
type Axis = "x" | "y" | "z";

interface MoveSpec {
  face: FaceKey;
  turns: 1 | 2;
  angle: number;
  axis: Axis;
  layer: -1 | 1;
}

const INNER_FACE = "#17181f";
const CUBIE_FACES: CubieFace[] = ["front", "back", "right", "left", "top", "bottom"];
const POSITIONS: Vec3[] = [];
const VIEW_BY_FACE: Record<FaceKey | "idle", { x: number; y: number }> = {
  idle: { x: -24, y: 34 },
  F: { x: -18, y: 34 },
  R: { x: -18, y: -54 },
  B: { x: -18, y: -144 },
  L: { x: -18, y: 124 },
  U: { x: -62, y: 34 },
  D: { x: 60, y: 34 },
};
const FACE_BY_CUBIE_FACE: Record<CubieFace, FaceKey> = {
  front: "F",
  back: "B",
  right: "R",
  left: "L",
  top: "U",
  bottom: "D",
};
const FACE_TRANSFORM: Record<CubieFace, (half: number) => string> = {
  front: (half) => `translateZ(${half}px)`,
  back: (half) => `rotateY(180deg) translateZ(${half}px)`,
  right: (half) => `rotateY(90deg) translateZ(${half}px)`,
  left: (half) => `rotateY(-90deg) translateZ(${half}px)`,
  top: (half) => `rotateX(90deg) translateZ(${half}px)`,
  bottom: (half) => `rotateX(-90deg) translateZ(${half}px)`,
};

for (let x = -1; x <= 1; x += 1) {
  for (let y = -1; y <= 1; y += 1) {
    for (let z = -1; z <= 1; z += 1) {
      if (x === 0 && y === 0 && z === 0) {
        continue;
      }

      POSITIONS.push([x, y, z]);
    }
  }
}

function cloneFaces(faces: Record<FaceKey, CubeColor[]>) {
  return Object.fromEntries(
    faceKeys.map((face) => [face, faces[face].slice()]),
  ) as Record<FaceKey, CubeColor[]>;
}

function parseMoveSpec(move: string | undefined): MoveSpec | null {
  if (!move) {
    return null;
  }

  const face = move.charAt(0) as FaceKey;
  const modifier = move.slice(1);

  if (!faceKeys.includes(face)) {
    return null;
  }

  const turns: 1 | 2 = modifier === "2" ? 2 : 1;
  const direction = modifier === "'" ? -1 : 1;

  switch (face) {
    case "F":
      return { face, turns, angle: 90 * turns * direction, axis: "z", layer: 1 };
    case "B":
      return { face, turns, angle: -90 * turns * direction, axis: "z", layer: -1 };
    case "R":
      return { face, turns, angle: 90 * turns * direction, axis: "x", layer: 1 };
    case "L":
      return { face, turns, angle: -90 * turns * direction, axis: "x", layer: -1 };
    case "U":
      return { face, turns, angle: 90 * turns * direction, axis: "y", layer: 1 };
    case "D":
      return { face, turns, angle: -90 * turns * direction, axis: "y", layer: -1 };
  }
}

function isCubieInLayer([x, y, z]: Vec3, move: MoveSpec) {
  switch (move.axis) {
    case "x":
      return x === move.layer;
    case "y":
      return y === move.layer;
    case "z":
      return z === move.layer;
  }
}

function getStickerIndex(face: FaceKey, [x, y, z]: Vec3) {
  switch (face) {
    case "F":
      return (1 - y) * 3 + (x + 1);
    case "R":
      return (1 - y) * 3 + (z + 1);
    case "B":
      return (1 - y) * 3 + (1 - x);
    case "L":
      return (1 - y) * 3 + (1 - z);
    case "U":
      return (z + 1) * 3 + (x + 1);
    case "D":
      return (1 - z) * 3 + (x + 1);
  }
}

function getStickerColor(
  faces: Record<FaceKey, CubeColor[]>,
  position: Vec3,
  cubieFace: CubieFace,
) {
  const [x, y, z] = position;
  const face = FACE_BY_CUBIE_FACE[cubieFace];

  if (
    (face === "F" && z !== 1) ||
    (face === "B" && z !== -1) ||
    (face === "R" && x !== 1) ||
    (face === "L" && x !== -1) ||
    (face === "U" && y !== 1) ||
    (face === "D" && y !== -1)
  ) {
    return null;
  }

  return faces[face][getStickerIndex(face, position)] ?? null;
}

function getLayerTransform(move: MoveSpec, angle: number) {
  if (move.axis === "x") {
    return `rotateX(${angle}deg)`;
  }

  if (move.axis === "y") {
    return `rotateY(${angle}deg)`;
  }

  return `rotateZ(${angle}deg)`;
}

function getExteriorFaces([x, y, z]: Vec3) {
  const faces: CubieFace[] = [];

  if (z === 1) {
    faces.push("front");
  }
  if (z === -1) {
    faces.push("back");
  }
  if (x === 1) {
    faces.push("right");
  }
  if (x === -1) {
    faces.push("left");
  }
  if (y === 1) {
    faces.push("top");
  }
  if (y === -1) {
    faces.push("bottom");
  }

  return faces;
}

export function AnimatedCube3D({
  initialFaces,
  moves,
  currentMoveIndex,
  size = 180,
  className,
}: AnimatedCube3DProps) {
  const safeMoveIndex =
    currentMoveIndex >= 0 && currentMoveIndex < moves.length ? currentMoveIndex : -1;
  const moveSpec = useMemo(
    () => parseMoveSpec(moves[safeMoveIndex]),
    [moves, safeMoveIndex],
  );
  const cubeStates = useMemo(() => {
    const states = [cloneFaces(initialFaces)];
    let nextFaces = cloneFaces(initialFaces);

    for (const move of moves) {
      nextFaces = applyMove(nextFaces, move);
      states.push(nextFaces);
    }

    return states;
  }, [initialFaces, moves]);
  const beforeFaces = safeMoveIndex >= 0 ? cubeStates[safeMoveIndex] : cubeStates[0];
  const afterFaces =
    safeMoveIndex >= 0 ? cubeStates[safeMoveIndex + 1] ?? beforeFaces : cubeStates[0];
  const duration = moveSpec?.turns === 2 ? 1000 : 760;
  const [settledMoveIndex, setSettledMoveIndex] = useState(safeMoveIndex < 0 ? -1 : safeMoveIndex - 1);
  const [turnAngle, setTurnAngle] = useState(0);
  const settleRef = useRef<number | null>(null);
  const frameRef = useRef<number | null>(null);
  const [drag, setDrag] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const pointerRef = useRef({ down: false, startX: 0, startY: 0, baseX: 0, baseY: 0 });
  const isAnimating = !!moveSpec && safeMoveIndex >= 0 && settledMoveIndex !== safeMoveIndex;

  useEffect(() => {
    if (frameRef.current !== null) {
      window.cancelAnimationFrame(frameRef.current);
      frameRef.current = null;
    }

    if (settleRef.current !== null) {
      window.clearTimeout(settleRef.current);
      settleRef.current = null;
    }

    if (!moveSpec || safeMoveIndex < 0 || settledMoveIndex === safeMoveIndex) {
      return;
    }

    frameRef.current = window.requestAnimationFrame(() => {
      setTurnAngle(0);
      frameRef.current = window.requestAnimationFrame(() => {
        setTurnAngle(moveSpec.angle);
      });
    });

    settleRef.current = window.setTimeout(() => {
      setTurnAngle(0);
      setSettledMoveIndex(safeMoveIndex);
    }, duration + 40);

    return () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }

      if (settleRef.current !== null) {
        window.clearTimeout(settleRef.current);
        settleRef.current = null;
      }
    };
  }, [duration, moveSpec, safeMoveIndex, settledMoveIndex]);

  const displayFaces = isAnimating && moveSpec ? beforeFaces : afterFaces;
  const baseView = moveSpec ? VIEW_BY_FACE[moveSpec.face] : VIEW_BY_FACE.idle;
  const rotation = `rotateX(${baseView.x + drag.x}deg) rotateY(${baseView.y + drag.y}deg)`;
  const cubieSize = Math.max(26, Math.round(size / 3.15));
  const half = cubieSize / 2;
  const unit = cubieSize * 1.02;
  const wrapperSize = Math.round(size * 2.06);
  const faceRadius = Math.max(5, Math.round(cubieSize * 0.2));
  const stickerInset = Math.max(3, Math.round(cubieSize * 0.11));
  const stickerRadius = Math.max(4, Math.round(cubieSize * 0.18));
  const coreSize = unit * 2.08;
  const coreHalf = coreSize / 2;
  const coreRadius = Math.max(10, Math.round(cubieSize * 0.34));
  const badgeMeta = moveSpec ? CUBE_COLOR_META[displayFaces[moveSpec.face][4]] : null;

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
    if (!pointerRef.current.down) {
      return;
    }

    const dx = e.clientX - pointerRef.current.startX;
    const dy = e.clientY - pointerRef.current.startY;
    setDrag({
      x: pointerRef.current.baseX - dy * 0.34,
      y: pointerRef.current.baseY + dx * 0.34,
    });
  }

  function onPointerUp() {
    pointerRef.current.down = false;
    setIsDragging(false);
  }

  return (
    <div
      className={className}
      style={{
        position: "relative",
        perspective: "1200px",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: "100%",
        maxWidth: wrapperSize,
        height: wrapperSize,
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
          width: "100%",
          height: "100%",
          transformStyle: "preserve-3d",
          transform: rotation,
          transition: isDragging
            ? "none"
            : "transform 780ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: coreSize,
            height: coreSize,
            marginLeft: -coreHalf,
            marginTop: -coreHalf,
            transformStyle: "preserve-3d",
            filter: "drop-shadow(0 18px 34px rgba(0, 0, 0, 0.34))",
            opacity: isAnimating ? 0.96 : 0.82,
            transition: "opacity 180ms ease",
          }}
        >
          {CUBIE_FACES.map((cubieFace) => (
            <div
              key={`core-${cubieFace}`}
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: coreRadius,
                background:
                  "linear-gradient(180deg, rgba(22,24,33,0.96), rgba(7,8,12,0.98))",
                border: "1px solid rgba(255,255,255,0.04)",
                backfaceVisibility: "hidden",
                transform: FACE_TRANSFORM[cubieFace](coreHalf),
                boxShadow:
                  cubieFace === "front" || cubieFace === "top"
                    ? "inset 0 0 28px rgba(255,255,255,0.02)"
                    : "none",
              }}
            />
          ))}
        </div>

        {POSITIONS.map((position) => {
          const [x, y, z] = position;
          const isActiveLayer = moveSpec ? isCubieInLayer(position, moveSpec) : false;
          const layerTransform =
            moveSpec && isActiveLayer ? getLayerTransform(moveSpec, turnAngle) : "none";
          const exteriorFaces = getExteriorFaces(position);

          return (
            <div
              key={`${x}:${y}:${z}`}
              style={{
                position: "absolute",
                inset: 0,
                transformStyle: "preserve-3d",
                transform: layerTransform,
                transition: isDragging
                  ? "none"
                  : `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1)`,
                filter: isActiveLayer
                  ? isAnimating
                    ? "drop-shadow(0 0 18px rgba(243, 201, 73, 0.28))"
                    : "drop-shadow(0 0 12px rgba(243, 201, 73, 0.18))"
                  : "none",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: cubieSize,
                  height: cubieSize,
                  marginLeft: -half,
                  marginTop: -half,
                  transform: `translate3d(${x * unit}px, ${-y * unit}px, ${z * unit}px)`,
                  transformStyle: "preserve-3d",
                  borderRadius: faceRadius,
                  boxShadow: isActiveLayer
                    ? "0 0 0 1px rgba(243, 201, 73, 0.24), 0 0 16px rgba(243, 201, 73, 0.12)"
                    : "0 0 0 1px rgba(255, 255, 255, 0.05)",
                  transition: "box-shadow 180ms ease",
                }}
              >
                {exteriorFaces.map((cubieFace) => {
                  const color = getStickerColor(displayFaces, position, cubieFace);
                  const meta = color ? CUBE_COLOR_META[color] : null;

                  return (
                    <div
                      key={cubieFace}
                      style={{
                        position: "absolute",
                        inset: 0,
                        borderRadius: faceRadius,
                        backgroundColor: INNER_FACE,
                        border: "1px solid rgba(255,255,255,0.04)",
                        backfaceVisibility: "hidden",
                        transform: FACE_TRANSFORM[cubieFace](half),
                        overflow: "hidden",
                      }}
                    >
                      {meta && (
                        <div
                          style={{
                            position: "absolute",
                            inset: stickerInset,
                            borderRadius: stickerRadius,
                            border: `1.5px solid ${meta.border}`,
                            background: `linear-gradient(180deg, ${meta.fill}, ${meta.border})`,
                            boxShadow: isActiveLayer
                              ? "0 0 0 1px rgba(243, 201, 73, 0.3), 0 0 14px rgba(243, 201, 73, 0.18)"
                              : "none",
                            transition:
                              "box-shadow 180ms ease, background 180ms ease, border-color 180ms ease",
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {moveSpec && badgeMeta && (
        <div
          className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-[0.68rem] font-bold uppercase tracking-[0.24em]"
          style={{
            color: badgeMeta.ink,
            backgroundColor: `${badgeMeta.fill}e6`,
            border: `1px solid ${badgeMeta.border}`,
            boxShadow: "0 12px 28px rgba(0, 0, 0, 0.28)",
          }}
        >
          Turning {FACE_LABELS[moveSpec.face]} layer
        </div>
      )}
    </div>
  );
}
