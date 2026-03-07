"use client";

import { useEffect, useRef, useState } from "react";

/* ── Colors matching the project palette ───────────────── */
const FACE_COLORS: Record<string, string> = {
  front: "#38a86c",
  back: "#3a6ed8",
  right: "#d84a4a",
  left: "#ef8e39",
  top: "#f6f2e9",
  bottom: "#f3c949",
};
const INNER = "#1a1a1e";

/* ── 27 cubie positions in a 3×3×3 grid ────────────────── */
type Vec3 = [number, number, number];
const POSITIONS: Vec3[] = [];
for (let x = -1; x <= 1; x++)
  for (let y = -1; y <= 1; y++)
    for (let z = -1; z <= 1; z++) POSITIONS.push([x, y, z]);

type Face = "front" | "back" | "right" | "left" | "top" | "bottom";
const ALL_FACES: Face[] = ["front", "back", "right", "left", "top", "bottom"];

function faceColor(x: number, y: number, z: number, f: Face) {
  if (f === "right" && x === 1) return FACE_COLORS.right;
  if (f === "left" && x === -1) return FACE_COLORS.left;
  if (f === "top" && y === -1) return FACE_COLORS.top;
  if (f === "bottom" && y === 1) return FACE_COLORS.bottom;
  if (f === "front" && z === 1) return FACE_COLORS.front;
  if (f === "back" && z === -1) return FACE_COLORS.back;
  return INNER;
}

const FACE_TF: Record<Face, (h: number) => string> = {
  front: (h) => `translateZ(${h}px)`,
  back: (h) => `rotateY(180deg) translateZ(${h}px)`,
  right: (h) => `rotateY(90deg) translateZ(${h}px)`,
  left: (h) => `rotateY(-90deg) translateZ(${h}px)`,
  top: (h) => `rotateX(90deg) translateZ(${h}px)`,
  bottom: (h) => `rotateX(-90deg) translateZ(${h}px)`,
};

/* ── Animation phases ──────────────────────────────────── */
type Phase = "entrance" | "assembling" | "idle" | "exploding";

interface Offset {
  tx: number; ty: number; tz: number;
  rx: number; ry: number;
}

function generateOffsets(size: number): Offset[] {
  return POSITIONS.map(([x, y, z]) => {
    const d = Math.sqrt(x * x + y * y + z * z) || 1;
    const s = size * (0.7 + Math.random() * 0.9);
    return {
      tx: (x / d) * s + (Math.random() - 0.5) * size * 0.4,
      ty: (y / d) * s + (Math.random() - 0.5) * size * 0.4,
      tz: (z / d) * s + (Math.random() - 0.5) * size * 0.4,
      rx: (Math.random() - 0.5) * 540,
      ry: (Math.random() - 0.5) * 540,
    };
  });
}

/* ── Component ─────────────────────────────────────────── */
export function HeroCube({ size = 200 }: { size?: number }) {
  const [mounted, setMounted] = useState(false);
  const [phase, setPhase] = useState<"idle" | "exploding" | "assembling">("idle");
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const offsetsRef = useRef<Offset[]>([]);

  const cubieSize = Math.round(size / 3);
  const unit = cubieSize;

  useEffect(() => {
    offsetsRef.current = generateOffsets(size);
    setMounted(true);

    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const t = (fn: () => void, ms: number) => {
      timers.push(setTimeout(() => { if (!cancelled) fn(); }, ms));
    };

    function cycle() {
      if (cancelled) return;
      setPhase("exploding");
      t(() => setPhase("assembling"), 2500);
      t(() => setPhase("idle"), 4000);
    }

    t(() => {
      cycle();
      intervalRef.current = setInterval(cycle, 8000);
    }, 2000);

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [size]);

  if (!mounted) {
    return (
      <div className="hero-cube-outer">
        <div className="hero-cube-glow" />
        <div className="hero-cube-wrapper" style={{ width: size * 1.7, height: size * 1.7 }} />
      </div>
    );
  }

  const offsets = offsetsRef.current;
  const isScattered = phase === "exploding";

  return (
    <div className="hero-cube-outer">
      <div className="hero-cube-glow" />

      <div className="hero-cube-wrapper" style={{ width: size * 1.7, height: size * 1.7 }}>
        <div className="hero-cube-scene" style={{ width: size, height: size }}>
          {POSITIONS.map(([x, y, z], i) => {
            const o = offsets[i];
            const base = `translate3d(${x * unit}px, ${y * unit}px, ${z * unit}px) scale(1)`;
            const scaleAmt = phase === "exploding" ? 0.35 : 1;
            const scattered = `translate3d(${o.tx}px, ${o.ty}px, ${o.tz}px) rotateX(${o.rx}deg) rotateY(${o.ry}deg) scale(${scaleAmt})`;
            const stagger = i * 0.015;

            return (
              <div
                key={i}
                className="hero-cubie"
                style={{
                  width: cubieSize,
                  height: cubieSize,
                  marginLeft: -cubieSize / 2,
                  marginTop: -cubieSize / 2,
                  transform: isScattered ? scattered : base,
                  transition: phase === "exploding"
                    ? `transform 1.2s cubic-bezier(0.22,1,0.36,1) ${stagger}s`
                    : `transform 1.4s cubic-bezier(0.34,1.56,0.64,1) ${stagger}s`,
                }}
              >
                {ALL_FACES.map((f) => {
                  const c = faceColor(x, y, z, f);
                  const colored = c !== INNER;
                  return (
                    <div
                      key={f}
                      className="hero-cubie-face"
                      style={{
                        width: cubieSize,
                        height: cubieSize,
                        transform: FACE_TF[f](cubieSize / 2),
                        backgroundColor: INNER,
                        border: "1px solid #111",
                      }}
                    >
                      {colored && (
                        <div
                          style={{
                            margin: "8%",
                            width: "84%",
                            height: "84%",
                            backgroundColor: c,
                            borderRadius: "12%",
                            boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.1)",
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
