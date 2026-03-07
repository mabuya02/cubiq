"use client";

import { type ReactNode, useCallback, useState, useTransition } from "react";

import { CameraScanner } from "@/components/camera-scanner";
import { Cube3D } from "@/components/cube-3d";
import { CubeFaceGrid } from "@/components/cube-face-grid";
import {
  CUBE_COLOR_META,
  FACE_LABELS,
  SCAN_FACE_ORDER,
} from "@/lib/cube/constants";
import { cn } from "@/lib/cn";
import {
  createManualFaceDraft,
  createSolvedCubeFaces,
  describeMove,
  getCapturedColorFaces,
  getCompletedFaceCount,
  getNextScanFace,
  isCompleteFaceMap,
  replaceStickerColor,
  rotateFaceColors,
} from "@/lib/cube/state";
import type {
  CubeColor,
  FaceCapture,
  FaceCaptureMap,
  FaceKey,
  SolveResponse,
  SolveSuccess,
} from "@/lib/cube/types";

/* ── Stages ──────────────────────────────────────────── */

type Stage = "start" | "scan" | "review" | "edit" | "solve" | "done";

const DEMO_FACES = createSolvedCubeFaces();

/* ── Main app ────────────────────────────────────────── */

export function CubiqApp() {
  const [stage, setStage] = useState<Stage>("start");
  const [faces, setFaces] = useState<FaceCaptureMap>({});
  const [activeScanFace, setActiveScanFace] = useState<FaceKey>("F");
  const [editFace, setEditFace] = useState<FaceKey>("F");
  const [editIndex, setEditIndex] = useState(4);
  const [solveResult, setSolveResult] = useState<SolveSuccess | null>(null);
  const [solveMsg, setSolveMsg] = useState<string | null>(null);
  const [solveErrors, setSolveErrors] = useState<string[]>([]);
  const [isSolving, setIsSolving] = useState(false);
  const [guideIndex, setGuideIndex] = useState(0);
  const [, startTransition] = useTransition();

  const colorFaces = getCapturedColorFaces(faces);
  const completedCount = getCompletedFaceCount(faces);
  const allDone = isCompleteFaceMap(colorFaces);
  const moves = solveResult?.moves ?? [];
  const currentMove = moves[guideIndex];
  const progressPct =
    moves.length === 0
      ? 100
      : Math.round(((guideIndex + 1) / moves.length) * 100);

  /* ── Handlers ────────────────────────────────────── */

  function startScanning() {
    setActiveScanFace("F");
    setFaces({});
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setGuideIndex(0);
    setStage("scan");
  }

  const handleCapture = useCallback(
    (colors: CubeColor[], imageDataUrl?: string) => {
      setFaces((prev) => {
        const nextFaces: FaceCaptureMap = {
          ...prev,
          [activeScanFace]: { colors, imageDataUrl },
        };
        const nextFace =
          getNextScanFace(nextFaces, activeScanFace) ??
          getNextScanFace(nextFaces);

        if (nextFace) {
          setActiveScanFace(nextFace);
        } else {
          setTimeout(() => setStage("review"), 500);
        }

        return nextFaces;
      });
    },
    [activeScanFace],
  );

  function handleManualEntry() {
    const draft: FaceCapture = {
      colors: createManualFaceDraft(
        activeScanFace,
        faces[activeScanFace]?.colors,
      ),
    };
    setFaces((prev) => ({ ...prev, [activeScanFace]: draft }));
    setEditFace(activeScanFace);
    setEditIndex(4);
    setStage("edit");
  }

  function acceptEdit() {
    const nextFace =
      getNextScanFace(faces, editFace) ?? getNextScanFace(faces);
    if (nextFace) {
      setActiveScanFace(nextFace);
      setStage("scan");
    } else {
      setStage("review");
    }
  }

  function rescanFace(face: FaceKey) {
    setActiveScanFace(face);
    setStage("scan");
  }

  function openFaceEditor(face: FaceKey) {
    setEditFace(face);
    setEditIndex(4);
    setStage("edit");
  }

  function updateEditSticker(color: CubeColor) {
    const capture = faces[editFace];
    if (!capture) return;
    setFaces((prev) => ({
      ...prev,
      [editFace]: {
        ...capture,
        colors: replaceStickerColor(capture.colors, editIndex, color),
      },
    }));
  }

  function rotateEditFace(dir: "cw" | "ccw") {
    const capture = faces[editFace];
    if (!capture) return;
    setFaces((prev) => ({
      ...prev,
      [editFace]: {
        ...capture,
        colors: rotateFaceColors(capture.colors, dir),
      },
    }));
  }

  async function solveCube() {
    if (!allDone) return;
    setIsSolving(true);
    setSolveMsg(null);
    setSolveErrors([]);

    try {
      const res = await fetch("/api/solve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ faces: colorFaces }),
      });
      const payload = (await res.json()) as SolveResponse;

      if (!res.ok || !payload.ok) {
        setSolveMsg(payload.ok ? "Could not solve." : payload.message);
        setSolveErrors(payload.ok ? [] : payload.validationErrors);
        return;
      }

      setSolveResult(payload);
      startTransition(() => {
        setGuideIndex(0);
        setStage(payload.moves.length === 0 ? "done" : "solve");
      });
    } catch {
      setSolveMsg("Solve request failed. Check the connection.");
    } finally {
      setIsSolving(false);
    }
  }

  function resetAll() {
    setStage("start");
    setFaces({});
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setGuideIndex(0);
  }

  /* ── Render ──────────────────────────────────────── */

  return (
    <main className="flex h-[100dvh] flex-col rubik-glow rubik-grid">
      {/* ── Header ─────────────────────────────────── */}
      <header className="flex shrink-0 items-center justify-between px-5 py-3 sm:px-8">
        <button
          type="button"
          className="group flex items-center gap-2 transition"
          onClick={resetAll}
        >
          {/* Tiny 2×2 cube icon */}
          <div className="grid grid-cols-2 gap-0.5 w-5 h-5">
            <div className="rounded-[2px] bg-[#d84a4a]" />
            <div className="rounded-[2px] bg-[#3a6ed8]" />
            <div className="rounded-[2px] bg-[#38a86c]" />
            <div className="rounded-[2px] bg-[#f3c949]" />
          </div>
          <span className="text-sm font-bold tracking-[0.25em] uppercase text-white/90 group-hover:text-white">
            Cubiq
          </span>
        </button>

        {stage !== "start" && (
          <div className="flex items-center gap-3">
            {stage === "scan" && (
              <div className="flex items-center gap-1.5">
                {SCAN_FACE_ORDER.map((f) => (
                  <div
                    key={f.key}
                    className={cn(
                      "w-2 h-2 rounded-full transition-all duration-300",
                      f.key === activeScanFace
                        ? "bg-[#f3c949] scale-125"
                        : faces[f.key]
                          ? "bg-white/50"
                          : "bg-white/15",
                    )}
                  />
                ))}
              </div>
            )}
            <button
              type="button"
              className="rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
              onClick={resetAll}
            >
              Reset
            </button>
          </div>
        )}
      </header>

      {/* ── Stage content ──────────────────────────── */}
      <div className="flex-1 min-h-0 px-4 pb-4 sm:px-6 sm:pb-6">
        {/* ── START ─────────────────────────────────── */}
        {stage === "start" && (
          <div className="flex h-full flex-col items-center justify-center gap-8">
            <Cube3D faces={DEMO_FACES} size={200} />

            <div className="text-center max-w-md">
              <h1
                className="text-4xl font-extrabold tracking-tight sm:text-5xl"
                style={{
                  background:
                    "linear-gradient(135deg, #d84a4a, #ef8e39, #f3c949, #38a86c, #3a6ed8)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                Cubiq
              </h1>
              <p className="mt-3 text-base leading-relaxed text-[#b0ada6]">
                Point your camera at each face. Colors are auto-detected in
                real time, validated, and you get guided moves to solve it.
              </p>
            </div>

            <button
              type="button"
              className="rounded-full px-10 py-4 text-sm font-bold tracking-wide transition hover:scale-105 active:scale-100"
              style={{ background: "linear-gradient(135deg, #f3c949, #ffe58a, #f3c949)", color: "#1a1000" }}
              onClick={startScanning}
            >
              Start scanning
            </button>

            {/* Feature chips */}
            <div className="flex flex-wrap justify-center gap-2 max-w-sm">
              {["Auto-capture", "Color correction", "Step-by-step solve"].map(
                (t) => (
                  <span
                    key={t}
                    className="rounded-full px-3 py-1.5 text-[0.65rem] font-semibold tracking-wide"
                    style={{ border: "1px solid rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.05)", color: "#c8c5bd" }}
                  >
                    {t}
                  </span>
                ),
              )}
            </div>
          </div>
        )}

        {/* ── SCAN ──────────────────────────────────── */}
        {stage === "scan" && (
          <div className="grid h-full gap-4 lg:grid-cols-[1fr_1fr]">
            {/* Camera */}
            <CameraScanner
              face={
                SCAN_FACE_ORDER.find((f) => f.key === activeScanFace) ??
                SCAN_FACE_ORDER[0]
              }
              onCapture={handleCapture}
              onManualEntry={handleManualEntry}
            />

            {/* 3D Cube + info */}
            <div className="flex flex-col items-center justify-center gap-5 rounded-2xl border border-white/8 bg-white/[0.02] p-4">
              <Cube3D
                faces={colorFaces}
                activeFace={activeScanFace}
                size={180}
              />

              <div className="text-center">
                <p className="text-lg font-bold text-white">
                  {FACE_LABELS[activeScanFace]} face
                </p>
                <p className="mt-1 text-sm text-[#8a877f]">
                  Hold the {FACE_LABELS[activeScanFace].toLowerCase()} face
                  toward the camera
                </p>
              </div>

              {/* Face progress pills */}
              <div className="flex flex-wrap justify-center gap-1.5">
                {SCAN_FACE_ORDER.map((f) => {
                  const done = !!faces[f.key];
                  const active = f.key === activeScanFace;
                  return (
                    <div
                      key={f.key}
                      className={cn(
                        "rounded-full px-3 py-1 text-[0.65rem] font-bold tracking-wider uppercase transition-all duration-300",
                        active
                          ? "bg-[#f3c949] text-[#342606] scale-105"
                          : done
                            ? "bg-white/12 text-white/70"
                            : "bg-white/[0.04] text-white/30",
                      )}
                    >
                      {f.shortTitle}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── REVIEW ────────────────────────────────── */}
        {stage === "review" && (
          <div className="flex h-full flex-col items-center justify-center gap-6">
            <Cube3D
              faces={colorFaces}
              size={220}
              onFaceClick={openFaceEditor}
            />

            <div className="text-center max-w-sm">
              <p className="text-base font-semibold text-white">
                All faces captured
              </p>
              <p className="mt-1 text-sm text-[#8a877f]">
                Tap any face on the cube to edit colors, or solve now.
              </p>
            </div>

            {solveMsg && (
              <div className="max-w-md rounded-2xl border border-[#e05252]/30 bg-[#e05252]/8 px-5 py-4 text-sm text-[#f5a0a0]">
                <p className="font-bold text-[#f5b0b0]">{solveMsg}</p>
                {solveErrors.length > 0 && (
                  <ul className="mt-2 space-y-1.5 text-xs text-[#e09090] list-disc pl-4">
                    {solveErrors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10"
                onClick={() => {
                  setActiveScanFace("F");
                  setFaces({});
                  setStage("scan");
                }}
              >
                Rescan all
              </button>
              <button
                type="button"
                className="rounded-full px-8 py-2.5 text-sm font-bold transition hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
                style={{ background: "linear-gradient(135deg, #f3c949, #ffe58a, #f3c949)", color: "#1a1000" }}
                disabled={!allDone || isSolving}
                onClick={solveCube}
              >
                {isSolving ? "Solving…" : "Solve cube"}
              </button>
            </div>
          </div>
        )}

        {/* ── EDIT ──────────────────────────────────── */}
        {stage === "edit" && (
          <EditStage
            face={editFace}
            colors={faces[editFace]?.colors}
            selectedIndex={editIndex}
            onSelectIndex={setEditIndex}
            onChangeColor={updateEditSticker}
            onRotate={rotateEditFace}
            onRescan={() => rescanFace(editFace)}
            onDone={acceptEdit}
            allFaces={colorFaces}
          />
        )}

        {/* ── SOLVE ─────────────────────────────────── */}
        {stage === "solve" && solveResult && (
          <div className="flex h-full flex-col items-center justify-center gap-5">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              <Cube3D faces={colorFaces} size={130} />
              <div className="text-center sm:text-left">
                <p className="text-xs font-bold tracking-[0.3em] uppercase text-[#8a877f]">
                  Move {guideIndex + 1} of {moves.length}
                </p>
                <p className="mt-2 text-7xl font-extrabold tracking-tight text-white sm:text-8xl">
                  {currentMove}
                </p>
                <p className="mt-3 text-lg text-[#b0ada6]">
                  {describeMove(currentMove)}
                </p>
              </div>
            </div>

            {/* Progress bar */}
            <div className="w-full max-w-lg">
              <div
                className="h-2 overflow-hidden rounded-full"
                style={{ backgroundColor: "rgba(255,255,255,0.08)" }}
              >
                <div
                  className="progress-fill h-full rounded-full"
                  style={{
                    width: `${progressPct}%`,
                    background:
                      "linear-gradient(90deg, #d84a4a, #ef8e39, #f3c949, #38a86c, #3a6ed8)",
                  }}
                />
              </div>
              <div className="mt-2 flex justify-between text-xs text-[#7a776f]">
                <span>{guideIndex} done</span>
                <span>
                  {Math.max(moves.length - guideIndex - 1, 0)} remaining
                </span>
              </div>
            </div>

            {/* Move rail */}
            <div className="flex flex-wrap justify-center gap-1.5 max-w-lg">
              {moves.map((m, i) => (
                <button
                  key={`${m}-${i}`}
                  type="button"
                  className={cn(
                    "rounded-full px-3 py-1.5 text-xs font-semibold transition",
                    i === guideIndex
                      ? "bg-white text-[#0a0a0f]"
                      : i < guideIndex
                        ? "bg-white/12 text-white/60"
                        : "bg-white/[0.04] text-white/35 hover:bg-white/8",
                  )}
                  onClick={() => setGuideIndex(i)}
                >
                  {m}
                </button>
              ))}
            </div>

            {/* Nav buttons */}
            <div className="flex gap-3">
              <button
                type="button"
                className="rounded-full border border-white/15 bg-white/5 px-6 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 disabled:opacity-30"
                disabled={guideIndex === 0}
                onClick={() => setGuideIndex((i) => Math.max(0, i - 1))}
              >
                ← Previous
              </button>
              <button
                type="button"
                className="rounded-full bg-white px-7 py-2.5 text-sm font-bold text-[#0a0a0f] transition hover:bg-white/90"
                onClick={() => {
                  if (guideIndex >= moves.length - 1) {
                    setStage("done");
                  } else {
                    setGuideIndex((i) => i + 1);
                  }
                }}
              >
                {guideIndex >= moves.length - 1 ? "Finish ✓" : "Next →"}
              </button>
            </div>
          </div>
        )}

        {/* ── DONE ──────────────────────────────────── */}
        {stage === "done" && (
          <div className="flex h-full flex-col items-center justify-center gap-6 text-center">
            <Cube3D faces={colorFaces} size={200} />
            <h2
              className="text-4xl font-extrabold tracking-tight sm:text-5xl"
              style={{
                background:
                  "linear-gradient(135deg, #38a86c, #f3c949, #ef8e39)",
                WebkitBackgroundClip: "text",
                WebkitTextFillColor: "transparent",
              }}
            >
              {moves.length === 0 ? "Already solved!" : "Cube solved!"}
            </h2>
            <p className="max-w-sm text-base text-[#b0ada6]">
              {moves.length === 0
                ? "The scanned state was already solved — no moves needed."
                : `Completed in ${moves.length} move${moves.length === 1 ? "" : "s"}. Nice work.`}
            </p>
            <div className="flex gap-3">
              <button
                type="button"
                className="rounded-full px-8 py-3 text-sm font-bold transition hover:scale-105"
                style={{ background: "linear-gradient(135deg, #f3c949, #ffe58a, #f3c949)", color: "#1a1000" }}
                onClick={startScanning}
              >
                Scan another cube
              </button>
              {moves.length > 0 && (
                <button
                  type="button"
                  className="rounded-full border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-white/80 transition hover:bg-white/10"
                  onClick={() => setStage("solve")}
                >
                  Review moves
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

/* ── Edit stage ──────────────────────────────────────── */

function EditStage({
  face,
  colors,
  selectedIndex,
  onSelectIndex,
  onChangeColor,
  onRotate,
  onRescan,
  onDone,
  allFaces,
}: {
  face: FaceKey;
  colors?: CubeColor[];
  selectedIndex: number;
  onSelectIndex: (i: number) => void;
  onChangeColor: (c: CubeColor) => void;
  onRotate: (d: "cw" | "ccw") => void;
  onRescan: () => void;
  onDone: () => void;
  allFaces: Partial<Record<FaceKey, CubeColor[]>>;
}) {
  return (
    <div className="flex h-full items-center justify-center gap-10">
      {/* 3D preview (desktop only) */}
      <div className="hidden lg:block">
        <Cube3D faces={allFaces} activeFace={face} size={160} />
      </div>

      {/* Face editor */}
      <div className="flex flex-col items-center gap-5">
        <p className="text-sm font-bold tracking-[0.2em] uppercase text-[#b0ada6]">
          Editing — {FACE_LABELS[face]}
        </p>

        <CubeFaceGrid
          colors={colors}
          size="lg"
          selectedIndex={selectedIndex}
          onSelect={onSelectIndex}
        />

        {/* Color palette */}
        <div className="grid grid-cols-6 gap-2.5">
          {(Object.keys(CUBE_COLOR_META) as CubeColor[]).map((c) => {
            const meta = CUBE_COLOR_META[c];
            const isActive = colors?.[selectedIndex] === c;
            return (
              <button
                key={c}
                type="button"
                title={meta.label}
                className={cn(
                  "w-11 h-11 rounded-xl border-2 transition-all hover:scale-110",
                  isActive
                    ? "border-white scale-110 shadow-[0_0_14px_rgba(255,255,255,0.25)]"
                    : "border-white/10 hover:border-white/30",
                )}
                style={{ backgroundColor: meta.fill }}
                onClick={() => onChangeColor(c)}
                aria-label={meta.label}
              />
            );
          })}
        </div>

        {/* Action row */}
        <div className="flex items-center gap-2">
          <SmallBtn onClick={() => onRotate("ccw")}>↶ Rotate</SmallBtn>
          <SmallBtn onClick={() => onRotate("cw")}>Rotate ↷</SmallBtn>
          <SmallBtn onClick={onRescan}>Rescan</SmallBtn>
          <button
            type="button"
            className="rounded-full px-6 py-2.5 text-xs font-bold transition hover:scale-105"
            style={{ background: "linear-gradient(135deg, #f3c949, #ffe58a, #f3c949)", color: "#1a1000" }}
            onClick={onDone}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/* ── Helpers ─────────────────────────────────────────── */

function SmallBtn({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
