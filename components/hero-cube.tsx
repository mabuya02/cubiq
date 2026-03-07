"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/cn";

/* ── Colors matching the project palette ───────────────── */
const FACE_COLORS: Record<string, string> = {
  front: "#38a86c",
  back: "#3a6ed8",
  right: "#d84a4a",
  left: "#ef8e39",
  top: "#f6f2e9",
  bottom: "#f3c949",
};
const INNER = "#12141c";

/* ── 27 cubie positions in a 3×3×3 grid ────────────────── */
type Vec3 = [number, number, number];
const POSITIONS: Vec3[] = [];
for (let x = -1; x <= 1; x += 1) {
  for (let y = -1; y <= 1; y += 1) {
    for (let z = -1; z <= 1; z += 1) {
      POSITIONS.push([x, y, z]);
    }
  }
}

type Face = "front" | "back" | "right" | "left" | "top" | "bottom";
const ALL_FACES: Face[] = ["front", "back", "right", "left", "top", "bottom"];

function faceColor(x: number, y: number, z: number, face: Face) {
  if (face === "right" && x === 1) return FACE_COLORS.right;
  if (face === "left" && x === -1) return FACE_COLORS.left;
  if (face === "top" && y === -1) return FACE_COLORS.top;
  if (face === "bottom" && y === 1) return FACE_COLORS.bottom;
  if (face === "front" && z === 1) return FACE_COLORS.front;
  if (face === "back" && z === -1) return FACE_COLORS.back;
  return INNER;
}

const FACE_TF: Record<Face, (half: number) => string> = {
  front: (half) => `translateZ(${half}px)`,
  back: (half) => `rotateY(180deg) translateZ(${half}px)`,
  right: (half) => `rotateY(90deg) translateZ(${half}px)`,
  left: (half) => `rotateY(-90deg) translateZ(${half}px)`,
  top: (half) => `rotateX(90deg) translateZ(${half}px)`,
  bottom: (half) => `rotateX(-90deg) translateZ(${half}px)`,
};

/* ── Animation targets ─────────────────────────────────── */
type Layout = "cube" | "scatter" | "robot";
type Gesture = "idle" | "waveUp" | "waveDown";

interface PoseState {
  gesture: Gesture;
  layout: Layout;
}

interface CubieTransform {
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  tx: number;
  ty: number;
  tz: number;
}

interface PoseStep extends PoseState {
  duration: number;
}

const POSE_SEQUENCE: PoseStep[] = [
  { layout: "cube", gesture: "idle", duration: 2200 },
  { layout: "scatter", gesture: "idle", duration: 1050 },
  { layout: "robot", gesture: "idle", duration: 1250 },
  { layout: "robot", gesture: "waveUp", duration: 520 },
  { layout: "robot", gesture: "waveDown", duration: 520 },
  { layout: "robot", gesture: "waveUp", duration: 520 },
  { layout: "robot", gesture: "waveDown", duration: 700 },
  { layout: "scatter", gesture: "idle", duration: 1050 },
  { layout: "cube", gesture: "idle", duration: 2600 },
];

/*
 * Robot layout — 27 cubies arranged as a blocky humanoid.
 *
 * Visual layout (front view):
 *
 *        [H][H]           <- head top       (0, 1)
 *        [H][H]           <- head bottom    (2, 3)
 *         [N]             <- neck           (4)
 *    [A] [C][C][C] [A]    <- shoulders/arms (5=LA, 6,7,8=chest, 9=RA)
 *    [A] [B][B][B] [A]    <- mid body/arms  (10=LA, 11,12,13=body, 14=RA)
 *    [A] [B][B][B] [A]    <- low body/arms  (15=LA, 16,17,18=body, 19=RA)
 *         [W]             <- waist/pelvis   (20)
 *        [L] [R]          <- upper legs     (21, 24)
 *        [L] [R]          <- mid legs       (22, 25)
 *        [L] [R]          <- feet           (23, 26)
 */
const ROBOT_COORDS: Vec3[] = [
  // Head (indices 0–3): 2×2 block
  [-0.55, -6.2, 0],
  [0.55, -6.2, 0],
  [-0.55, -5.1, 0],
  [0.55, -5.1, 0],
  // Neck (index 4)
  [0, -4.0, 0],
  // Shoulder row: left arm (5), chest (6,7,8), right arm (9)
  [-2.5, -2.9, 0],
  [-1.1, -2.9, 0],
  [0, -2.9, 0],
  [1.1, -2.9, 0],
  [2.5, -2.9, 0],
  // Mid body row: left arm (10), body (11,12,13), right arm (14)
  [-2.5, -1.8, 0],
  [-1.1, -1.8, 0],
  [0, -1.8, 0],
  [1.1, -1.8, 0],
  [2.5, -1.8, 0],
  // Lower body row: left arm (15), body (16,17,18), right arm (19)
  [-2.5, -0.7, 0],
  [-1.1, -0.7, 0],
  [0, -0.7, 0],
  [1.1, -0.7, 0],
  [2.5, -0.7, 0],
  // Waist/pelvis (index 20)
  [0, 0.4, 0],
  // Left leg (indices 21–23)
  [-0.7, 1.5, 0],
  [-0.7, 2.6, 0],
  [-0.7, 3.7, 0],
  // Right leg (indices 24–26)
  [0.7, 1.5, 0],
  [0.7, 2.6, 0],
  [0.7, 3.7, 0],
];

const HEAD_INDICES = new Set([0, 1, 2, 3]);
const LEFT_ARM_INDICES = new Set([5, 10, 15]);
const RIGHT_ARM_INDICES = new Set([9, 14, 19]);

const subscribeToClientRender = () => () => undefined;

function cubeTransform(position: Vec3, unit: number): CubieTransform {
  const [x, y, z] = position;
  return {
    tx: x * unit,
    ty: y * unit,
    tz: z * unit,
    rx: 0,
    ry: 0,
    rz: 0,
    scale: 1,
  };
}

function createSeededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function generateScatterTargets(size: number, seed: number): CubieTransform[] {
  const random = createSeededRandom(seed + Math.round(size * 17));

  return POSITIONS.map(([x, y, z]) => {
    const angle = random() * Math.PI * 2;
    const radius = size * (0.55 + random() * 0.5);
    const verticalBias = (random() - 0.6) * size * 1.15;

    return {
      tx: Math.cos(angle) * radius + x * size * 0.24,
      ty: Math.sin(angle) * radius * 0.78 + y * size * 0.18 + verticalBias,
      tz: (z * 0.4 + (random() - 0.5) * 1.8) * size * 0.7,
      rx: (random() - 0.5) * 560,
      ry: (random() - 0.5) * 560,
      rz: (random() - 0.5) * 360,
      scale: 0.62 + random() * 0.08,
    };
  });
}

function createRobotTargets(unit: number): CubieTransform[] {
  const robotUnit = unit * 0.65;

  return ROBOT_COORDS.map((coords, _index) => ({
    tx: coords[0] * robotUnit,
    ty: coords[1] * robotUnit,
    tz: coords[2] * robotUnit,
    // ALL cubies face directly forward — no random tilts
    rx: 0,
    ry: 0,
    rz: 0,
    scale: 0.82,
  }));
}

function applyRobotGesture(
  target: CubieTransform,
  index: number,
  gesture: Gesture,
  unit: number,
): CubieTransform {
  if (gesture === "idle") {
    return target;
  }

  const next = { ...target };
  const isUp = gesture === "waveUp";

  // Right arm waves up and down
  if (RIGHT_ARM_INDICES.has(index)) {
    const lift = isUp ? -unit * 0.9 : -unit * 0.35;
    const pushOut = isUp ? unit * 0.3 : unit * 0.1;

    next.ty += lift;
    next.tx += pushOut;
    // Rotate the arm pieces to look like waving
    next.rz -= isUp ? 55 : 20;
  }

  // Left arm stays relaxed (slight sway for natural feel)
  if (LEFT_ARM_INDICES.has(index)) {
    next.ty += isUp ? unit * 0.04 : 0;
    next.rz += isUp ? 4 : 0;
  }

  // Head tilts slightly toward the wave
  if (HEAD_INDICES.has(index)) {
    next.rz += isUp ? 4 : 1;
  }

  return next;
}

function toTransformString(target: CubieTransform) {
  return [
    `translate3d(${target.tx}px, ${target.ty}px, ${target.tz}px)`,
    `rotateX(${target.rx}deg)`,
    `rotateY(${target.ry}deg)`,
    `rotateZ(${target.rz}deg)`,
    `scale(${target.scale})`,
  ].join(" ");
}

/* ── Scene rotation per layout ─────────────────────────── */
// Cube: gentle 3D tilt (animated via CSS hero-sway)
// Robot: face directly forward — NO rotation
// Scatter: slight tilt
function getSceneTransform(layout: Layout): string {
  if (layout === "robot") return "rotateX(0deg) rotateY(0deg)";
  if (layout === "scatter") return "rotateX(-10deg) rotateY(15deg)";
  // Cube uses the CSS hero-sway animation — return its midpoint as the initial
  return "rotateX(-24deg) rotateY(36deg)";
}

/* ── Component ─────────────────────────────────────────── */
export function HeroCube({
  size = 200,
  className,
}: {
  size?: number;
  className?: string;
}) {
  const [poseIndex, setPoseIndex] = useState(0);
  const [scatterSeed, setScatterSeed] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useSyncExternalStore(
    subscribeToClientRender,
    () => true,
    () => false,
  );

  const cubieSize = Math.round(size / 3.35);
  const unit = Math.round(cubieSize * 1.06);
  const faceRadius = Math.max(5, Math.round(cubieSize * 0.14));
  const stickerInset = Math.max(3, Math.round(cubieSize * 0.08));
  const stickerRadius = Math.max(4, Math.round(cubieSize * 0.12));
  const wrapperSize = size * 2.12;
  const pose: PoseState = POSE_SEQUENCE[poseIndex] ?? POSE_SEQUENCE[0];

  const scatterTargets = useMemo(
    () => (mounted ? generateScatterTargets(size, scatterSeed) : []),
    [mounted, scatterSeed, size],
  );
  const robotTargets = useMemo(
    () => (mounted ? createRobotTargets(unit) : []),
    [mounted, unit],
  );

  useEffect(() => {
    if (!mounted) return;

    const currentStep = POSE_SEQUENCE[poseIndex] ?? POSE_SEQUENCE[0];
    const nextIndex = (poseIndex + 1) % POSE_SEQUENCE.length;

    timerRef.current = setTimeout(() => {
      if (POSE_SEQUENCE[nextIndex]?.layout === "scatter") {
        setScatterSeed((seed) => seed + 1);
      }
      setPoseIndex(nextIndex);
    }, currentStep.duration);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [mounted, poseIndex]);

  if (!mounted) {
    return (
      <div className={cn("hero-cube-outer", className)}>
        <div className="hero-cube-glow" />
        <div
          className="hero-cube-wrapper"
          style={{ width: wrapperSize, height: wrapperSize }}
        />
      </div>
    );
  }

  // When layout is "cube", let the CSS hero-sway animation run.
  // For robot/scatter, override with a fixed transform.
  const isCubeLayout = pose.layout === "cube";
  const sceneStyle: React.CSSProperties = {
    width: size,
    height: size,
    transform: isCubeLayout ? undefined : getSceneTransform(pose.layout),
    transition: isCubeLayout ? undefined : "transform 1.2s cubic-bezier(0.33, 1, 0.68, 1)",
    // Stop the CSS animation when not in cube mode
    animationPlayState: isCubeLayout ? "running" : "paused",
  };

  return (
    <div className={cn("hero-cube-outer", className)}>
      <div className="hero-cube-glow" />

      <div
        className="hero-cube-wrapper"
        style={{ width: wrapperSize, height: wrapperSize }}
      >
        <div
          className={cn("hero-cube-scene", isCubeLayout && "hero-cube-scene--swaying")}
          style={sceneStyle}
        >
          {POSITIONS.map((position, index) => {
            const cubeTarget = cubeTransform(position, unit);
            const scatterTarget = scatterTargets[index] ?? cubeTarget;
            const robotTarget = applyRobotGesture(
              robotTargets[index] ?? cubeTarget,
              index,
              pose.gesture,
              unit,
            );

            const target =
              pose.layout === "scatter"
                ? scatterTarget
                : pose.layout === "robot"
                  ? robotTarget
                  : cubeTarget;

            const transitionCurve =
              pose.layout === "scatter"
                ? "cubic-bezier(0.22, 1, 0.36, 1)"
                : pose.layout === "robot"
                  ? "cubic-bezier(0.2, 0.95, 0.3, 1)"
                  : "cubic-bezier(0.34, 1.56, 0.64, 1)";

            const transitionDuration =
              pose.layout === "scatter" ? 1120 : pose.layout === "robot" ? 1280 : 1420;

            const stagger =
              pose.layout === "cube" ? (26 - index) * 0.014 : index * 0.012;

            const [x, y, z] = position;

            return (
              <div
                key={index}
                className="hero-cubie"
                style={{
                  width: cubieSize,
                  height: cubieSize,
                  marginLeft: -cubieSize / 2,
                  marginTop: -cubieSize / 2,
                  transform: toTransformString(target),
                  transition: `transform ${transitionDuration}ms ${transitionCurve} ${stagger}s`,
                }}
              >
                {ALL_FACES.map((face) => {
                  const color = faceColor(x, y, z, face);
                  const colored = color !== INNER;

                  return (
                    <div
                      key={face}
                      className="hero-cubie-face"
                      style={{
                        width: cubieSize,
                        height: cubieSize,
                        transform: FACE_TF[face](cubieSize / 2),
                        backgroundColor: INNER,
                        border: "1px solid rgba(255,255,255,0.04)",
                        borderRadius: faceRadius,
                        boxShadow: "inset 0 1px 2px rgba(255,255,255,0.04)",
                      }}
                    >
                      {colored && (
                        <div
                          style={{
                            margin: stickerInset,
                            width: `calc(100% - ${stickerInset * 2}px)`,
                            height: `calc(100% - ${stickerInset * 2}px)`,
                            backgroundColor: color,
                            borderRadius: stickerRadius,
                            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.16)",
                          }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
