"use client";

import Image from "next/image";
import { type ReactNode, useCallback, useEffect, useState, useTransition } from "react";

import { AnimatedCube3D } from "@/components/animated-cube-3d";
import { CameraScanner } from "@/components/camera-scanner";
import { Cube3D } from "@/components/cube-3d";
import { CubeFaceGrid } from "@/components/cube-face-grid";
import { HeroCube } from "@/components/hero-cube";
import {
  CUBE_COLOR_META,
  DEFAULT_FACE_COLOR_BY_FACE,
  FACE_LABELS,
  SCAN_FACE_ORDER,
} from "@/lib/cube/constants";
import { cn } from "@/lib/cn";
import {
  applyMoves,
  createManualFaceDraft,
  createSolvedCubeFaces,
  describeMove,
  getCapturedColorFaces,
  getCubeColorCounts,
  getNextScanFace,
  isCompleteFaceMap,
  replaceStickerColor,
  rotateFaceColors,
} from "@/lib/cube/state";
import type {
  CubeColor,
  FaceCapture,
  FaceCaptureMap,
  FaceColorMap,
  FaceKey,
  SolveResponse,
  SolveSuccess,
  StickerDetection,
} from "@/lib/cube/types";
import { cubeColors, faceKeys } from "@/lib/cube/types";

/* ── Stages ──────────────────────────────────────────── */

type Stage = "start" | "scan" | "review" | "edit" | "solve" | "done";
const EDITABLE_STICKER_SEQUENCE = [0, 1, 2, 3, 5, 6, 7, 8] as const;
const DEMO_SCRAMBLE = ["R", "U", "R'", "U'", "F2", "L", "D'", "B2"] as const;

const SESSION_STORAGE_KEY = "cubiq:session:v1";

interface PersistedCubiqSession {
  version: 1;
  stage: Stage;
  faces: FaceCaptureMap;
  activeScanFace: FaceKey;
  editFace: FaceKey;
  editIndex: number;
  solveResult: SolveSuccess | null;
  solveMsg: string | null;
  solveErrors: string[];
  guideIndex: number;
  manualMode: boolean;
}

function isStage(value: unknown): value is Stage {
  return (
    value === "start" ||
    value === "scan" ||
    value === "review" ||
    value === "edit" ||
    value === "solve" ||
    value === "done"
  );
}

function isCubeColor(value: unknown): value is CubeColor {
  return cubeColors.includes(value as CubeColor);
}

function isFaceKey(value: unknown): value is FaceKey {
  return faceKeys.includes(value as FaceKey);
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function getNextEditableStickerIndex(currentIndex: number) {
  const currentPosition = EDITABLE_STICKER_SEQUENCE.indexOf(
    currentIndex as (typeof EDITABLE_STICKER_SEQUENCE)[number],
  );

  if (currentPosition === -1) {
    return EDITABLE_STICKER_SEQUENCE[0];
  }

  return EDITABLE_STICKER_SEQUENCE[
    Math.min(currentPosition + 1, EDITABLE_STICKER_SEQUENCE.length - 1)
  ];
}

function getFirstReviewStickerIndex(stickers?: StickerDetection[]) {
  if (!stickers?.length) {
    return EDITABLE_STICKER_SEQUENCE[0];
  }

  const uncertainIndex = stickers.findIndex(
    (sticker, index) => index !== 4 && sticker.confidence < 0.65,
  );

  return uncertainIndex === -1 ? EDITABLE_STICKER_SEQUENCE[0] : uncertainIndex;
}

function getSolveMoveMeta(move: string | undefined) {
  const face = move?.charAt(0);
  let moveFace: FaceKey = "F";

  if (face && isFaceKey(face)) {
    moveFace = face;
  }

  const modifier = move?.slice(1) ?? "";
  const accentColor = DEFAULT_FACE_COLOR_BY_FACE[moveFace];
  const accent = CUBE_COLOR_META[accentColor];

  return {
    accent,
    face: moveFace,
    faceLabel: FACE_LABELS[moveFace],
    moveLabel: move ?? "Ready",
    turnLabel:
      modifier === "2"
        ? "Half-turn"
        : modifier === "'"
          ? "Counterclockwise quarter-turn"
          : "Clockwise quarter-turn",
    turnShort: modifier === "2" ? "180°" : modifier === "'" ? "CCW" : "CW",
  };
}

function getPersistableFaces(faces: FaceCaptureMap): FaceCaptureMap {
  return Object.fromEntries(
    faceKeys.flatMap((face) => {
      const colors = faces[face]?.colors;
      if (!colors || colors.length !== 9) {
        return [];
      }

      return [[face, { colors: colors.slice() } satisfies FaceCapture]];
    }),
  ) as FaceCaptureMap;
}

function parsePersistedFaces(value: unknown): FaceCaptureMap {
  if (!value || typeof value !== "object") {
    return {};
  }

  return Object.fromEntries(
    faceKeys.flatMap((face) => {
      const capture = (value as Record<string, unknown>)[face];

      if (!capture || typeof capture !== "object") {
        return [];
      }

      const colors = (capture as Record<string, unknown>).colors;
      if (
        !Array.isArray(colors) ||
        colors.length !== 9 ||
        !colors.every(isCubeColor)
      ) {
        return [];
      }

      return [[face, { colors: colors.slice() } satisfies FaceCapture]];
    }),
  ) as FaceCaptureMap;
}

function parseSolveResult(value: unknown): SolveSuccess | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const result = value as Record<string, unknown>;
  if (
    result.ok !== true ||
    typeof result.faceletString !== "string" ||
    !Array.isArray(result.moves) ||
    !result.moves.every((move) => typeof move === "string")
  ) {
    return null;
  }

  return {
    ok: true,
    faceletString: result.faceletString,
    moves: result.moves,
  };
}

function getFirstStoredFace(faces: FaceCaptureMap): FaceKey {
  return faceKeys.find((face) => faces[face]?.colors.length === 9) ?? "F";
}

function hasPersistedSessionData(session: PersistedCubiqSession) {
  return (
    Object.keys(session.faces).length > 0 ||
    session.stage !== "start" ||
    session.solveResult !== null ||
    session.solveMsg !== null ||
    session.solveErrors.length > 0
  );
}

function restoreSession(raw: string): PersistedCubiqSession | null {
  const parsed = JSON.parse(raw) as Record<string, unknown>;

  if (parsed.version !== 1) {
    return null;
  }

  const faces = parsePersistedFaces(parsed.faces);
  const colorFaces = getCapturedColorFaces(faces);
  const allDone = isCompleteFaceMap(colorFaces);
  const fallbackActiveScanFace = getNextScanFace(faces) ?? "F";
  const activeScanFace = isFaceKey(parsed.activeScanFace)
    ? parsed.activeScanFace
    : fallbackActiveScanFace;
  const editFace =
    isFaceKey(parsed.editFace) && faces[parsed.editFace]
      ? parsed.editFace
      : getFirstStoredFace(faces);
  const editIndex =
    typeof parsed.editIndex === "number" && Number.isFinite(parsed.editIndex)
      ? clamp(Math.floor(parsed.editIndex), 0, 8)
      : 0;
  const solveResult = parseSolveResult(parsed.solveResult);
  const solveMsg = typeof parsed.solveMsg === "string" ? parsed.solveMsg : null;
  const solveErrors = Array.isArray(parsed.solveErrors)
    ? parsed.solveErrors.filter(
        (error): error is string => typeof error === "string",
      )
    : [];
  const guideIndex = solveResult
    ? clamp(
        typeof parsed.guideIndex === "number" && Number.isFinite(parsed.guideIndex)
          ? Math.floor(parsed.guideIndex)
          : 0,
        0,
        Math.max(solveResult.moves.length - 1, 0),
      )
    : 0;
  const manualMode = typeof parsed.manualMode === "boolean"
    ? parsed.manualMode
    : false;

  let stage: Stage;
  if (!Object.keys(faces).length) {
    stage = "start";
  } else if (!isStage(parsed.stage)) {
    stage = allDone ? "review" : "scan";
  } else {
    switch (parsed.stage) {
      case "start":
        stage = allDone ? "review" : "scan";
        break;
      case "scan":
        stage = "scan";
        break;
      case "edit":
        stage = faces[editFace] ? "edit" : allDone ? "review" : "scan";
        break;
      case "review":
        stage = allDone ? "review" : "scan";
        break;
      case "solve":
      case "done":
        stage = allDone && solveResult ? parsed.stage : allDone ? "review" : "scan";
        break;
    }
  }

  return {
    version: 1,
    stage,
    faces,
    activeScanFace,
    editFace,
    editIndex,
    solveResult,
    solveMsg,
    solveErrors,
    guideIndex,
    manualMode,
  };
}


/* ── Main app ────────────────────────────────────────── */

export function CubiqApp() {
  const [stage, setStage] = useState<Stage>("start");
  const [faces, setFaces] = useState<FaceCaptureMap>({});
  const [activeScanFace, setActiveScanFace] = useState<FaceKey>("F");
  const [editFace, setEditFace] = useState<FaceKey>("F");
  const [editIndex, setEditIndex] = useState(0);
  const [solveResult, setSolveResult] = useState<SolveSuccess | null>(null);
  const [solveMsg, setSolveMsg] = useState<string | null>(null);
  const [solveErrors, setSolveErrors] = useState<string[]>([]);
  const [isSolving, setIsSolving] = useState(false);
  const [guideIndex, setGuideIndex] = useState(0);
  const [manualMode, setManualMode] = useState(false);
  const [hasRestoredSession, setHasRestoredSession] = useState(false);
  const [, startTransition] = useTransition();

  const colorFaces = getCapturedColorFaces(faces);
  const allDone = isCompleteFaceMap(colorFaces);
  const moves = solveResult?.moves ?? [];
  const currentMove = moves[guideIndex];
  const progressPct =
    moves.length === 0
      ? 100
      : Math.round(((guideIndex + 1) / moves.length) * 100);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);

      if (!raw) {
        return;
      }

      const restored = restoreSession(raw);

      if (!restored) {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
        return;
      }

      setStage(restored.stage);
      setFaces(restored.faces);
      setActiveScanFace(restored.activeScanFace);
      setEditFace(restored.editFace);
      setEditIndex(restored.editIndex);
      setSolveResult(restored.solveResult);
      setSolveMsg(restored.solveMsg);
      setSolveErrors(restored.solveErrors);
      setGuideIndex(restored.guideIndex);
      setManualMode(restored.manualMode);
    } catch {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } finally {
      setHasRestoredSession(true);
    }
  }, []);

  useEffect(() => {
    if (!hasRestoredSession) {
      return;
    }

    const session: PersistedCubiqSession = {
      version: 1,
      stage,
      faces: getPersistableFaces(faces),
      activeScanFace,
      editFace,
      editIndex,
      solveResult,
      solveMsg,
      solveErrors,
      guideIndex,
      manualMode,
    };

    try {
      if (!hasPersistedSessionData(session)) {
        window.localStorage.removeItem(SESSION_STORAGE_KEY);
        return;
      }

      window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
    } catch {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
    }
  }, [
    activeScanFace,
    editFace,
    editIndex,
    faces,
    guideIndex,
    hasRestoredSession,
    manualMode,
    solveErrors,
    solveMsg,
    solveResult,
    stage,
  ]);

  /* ── Handlers ────────────────────────────────────── */

  function startManualEntry() {
    const firstFace: FaceKey = "F";
    setActiveScanFace(firstFace);
    setFaces({
      [firstFace]: { colors: createManualFaceDraft(firstFace) },
    });
    setEditFace(firstFace);
    setEditIndex(0);
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setGuideIndex(0);
    setManualMode(true);
    setStage("edit");
  }

  function loadDemoCube() {
    const solvedFaces = createSolvedCubeFaces();
    const scrambledFaces = applyMoves(solvedFaces, [...DEMO_SCRAMBLE]);
    const demoFaces = Object.fromEntries(
      faceKeys.map((face) => [face, { colors: scrambledFaces[face] } satisfies FaceCapture]),
    ) as FaceCaptureMap;

    setFaces(demoFaces);
    setActiveScanFace("F");
    setEditFace("F");
    setEditIndex(0);
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setGuideIndex(0);
    setManualMode(false);
    setStage("review");
  }

  const handleCapture = useCallback(
    (colors: CubeColor[], imageDataUrl?: string, stickers?: StickerDetection[]) => {
      setFaces((prev) => {
        const nextFaces: FaceCaptureMap = {
          ...prev,
          [activeScanFace]: { colors, imageDataUrl, stickers },
        };
        const needsReview =
          stickers?.some((sticker, index) => index !== 4 && sticker.confidence < 0.65) ??
          false;

        if (needsReview) {
          setEditFace(activeScanFace);
          setEditIndex(getFirstReviewStickerIndex(stickers));
          setManualMode(false);
          setStage("edit");
          return nextFaces;
        }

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
    setEditIndex(0);
    setManualMode(true);
    setStage("edit");
  }

  function acceptEdit() {
    const nextFace =
      getNextScanFace(faces, editFace) ?? getNextScanFace(faces);
    if (nextFace) {
      setActiveScanFace(nextFace);
      if (manualMode) {
        // Stay in manual mode - create draft for next face
        const draft: FaceCapture = {
          colors: createManualFaceDraft(nextFace),
        };
        setFaces((prev) => ({ ...prev, [nextFace]: draft }));
        setEditFace(nextFace);
        setEditIndex(0);
      } else {
        setStage("scan");
      }
    } else {
      setStage("review");
    }
  }

  function openFaceEditor(face: FaceKey) {
    setEditFace(face);
    setEditIndex(0);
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
    setEditIndex(getNextEditableStickerIndex(editIndex));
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
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    setStage("start");
    setFaces({});
    setActiveScanFace("F");
    setEditFace("F");
    setEditIndex(0);
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setIsSolving(false);
    setGuideIndex(0);
    setManualMode(false);
  }

  /* ── Render ──────────────────────────────────────── */

  if (!hasRestoredSession) {
    return <main className="flex min-h-[100dvh] flex-col overflow-x-hidden rubik-glow rubik-grid" />;
  }

  return (
    <main className="flex min-h-[100dvh] flex-col overflow-x-hidden rubik-glow rubik-grid">
      {/* ── Header ─────────────────────────────────── */}
      <header className="flex shrink-0 items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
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
      <div className="flex-1 min-h-0 flex flex-col px-4 pb-4 sm:px-6 sm:pb-5">
        {/* ── START ─────────────────────────────────── */}
        {stage === "start" && (
          <div className="stage-enter flex min-h-full flex-col items-center justify-center gap-6 pt-14 pb-4 sm:gap-8 sm:pt-20 sm:pb-6">
            <HeroCube
              size={200}
              className="scale-[0.72] sm:scale-[0.88] lg:scale-100"
            />

            <div
              className="hero-fade-in w-full max-w-md px-2 text-center sm:px-0"
              style={{ animationDelay: "1.6s" }}
            >
              <h1
                className="ui-accent-text text-4xl font-extrabold tracking-tight sm:text-5xl"
              >
                Cubiq
              </h1>
              <p className="mt-3 text-sm leading-relaxed text-[#b0ada6] sm:text-base">
                Take a photo of each face. Colors are read from those shots,
                validated, and turned into a guided solve sequence.
              </p>
            </div>

            <button
              type="button"
              className="ui-accent-fill hero-fade-in w-full max-w-[17rem] rounded-full px-10 py-4 text-sm font-bold tracking-wide transition hover:scale-105 active:scale-100 sm:w-auto"
              style={{ animationDelay: "2.0s" }}
              onClick={startManualEntry}
            >
              Start capture
            </button>

            <button
              type="button"
              className="hero-fade-in w-full max-w-[17rem] rounded-full border border-white/15 bg-white/5 px-10 py-4 text-sm font-bold tracking-wide text-white/85 transition hover:bg-white/10 hover:text-white sm:w-auto"
              style={{ animationDelay: "2.15s" }}
              onClick={loadDemoCube}
            >
              Load demo cube
            </button>

            {/* Feature chips */}
            {/* <div className="flex max-w-[22rem] flex-wrap justify-center gap-2 sm:max-w-sm">
              {["Photo capture", "Color correction", "Step-by-step solve"].map(
                (t, i) => (
                  <span
                    key={t}
                    className="hero-fade-in rounded-full px-3 py-1.5 text-[0.65rem] font-semibold tracking-wide"
                    style={{
                      border: "1px solid rgba(255,255,255,0.12)",
                      backgroundColor: "rgba(255,255,255,0.05)",
                      color: "#c8c5bd",
                      animationDelay: `${2.3 + i * 0.12}s`,
                    }}
                  >
                    {t}
                  </span>
                ),
              )}
            </div> */}
          </div>
        )}

        {/* ── SCAN ──────────────────────────────────── */}
        {stage === "scan" && (
          <div className="stage-enter flex-1 flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(300px,0.9fr)] lg:grid-rows-[1fr]">
            {/* Camera */}
            <CameraScanner
              key={activeScanFace}
              face={
                SCAN_FACE_ORDER.find((f) => f.key === activeScanFace) ??
                SCAN_FACE_ORDER[0]
              }
              onCapture={handleCapture}
              onManualEntry={handleManualEntry}
            />

            {/* 3D Cube + info - hidden on mobile */}
            <div className="hidden lg:flex flex-col items-center justify-center gap-5 rounded-2xl border border-white/8 bg-white/[0.02] p-4 sm:p-5">
              <Cube3D
                key={activeScanFace}
                faces={colorFaces}
                activeFace={activeScanFace}
                size={180}
              />

              <div className="text-center">
                <p className="text-lg font-bold text-white">
                  {FACE_LABELS[activeScanFace]} face
                </p>
                <p className="mt-1 text-sm text-[#8a877f]">
                  Center the {FACE_LABELS[activeScanFace].toLowerCase()} face
                  and capture a photo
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
          <ReviewStage
            colorFaces={colorFaces}
            onFaceClick={openFaceEditor}
            onSolve={solveCube}
            allDone={allDone}
            isSolving={isSolving}
            solveMsg={solveMsg}
            solveErrors={solveErrors}
          />
        )}

        {/* ── EDIT ──────────────────────────────────── */}
        {stage === "edit" && (
          <EditStage
            key={editFace}
            face={editFace}
            colors={faces[editFace]?.colors}
            selectedIndex={editIndex}
            onSelectIndex={setEditIndex}
            onChangeColor={updateEditSticker}
            onRotateFace={rotateEditFace}
            onDone={acceptEdit}
            allFaces={colorFaces}
            imageDataUrl={faces[editFace]?.imageDataUrl}
          />
        )}

        {/* ── SOLVE ─────────────────────────────────── */}
        {stage === "solve" && solveResult && isCompleteFaceMap(colorFaces) && (
          <SolveStage
            colorFaces={colorFaces}
            moves={moves}
            currentMove={currentMove}
            guideIndex={guideIndex}
            progressPct={progressPct}
            onSelectMove={setGuideIndex}
            onPrevious={() => setGuideIndex((index) => Math.max(0, index - 1))}
            onNext={() => {
              if (guideIndex >= moves.length - 1) {
                setStage("done");
              } else {
                setGuideIndex((index) => index + 1);
              }
            }}
          />
        )}

        {/* ── DONE ──────────────────────────────────── */}
        {stage === "done" && (
          <div className="stage-enter flex min-h-full w-full flex-col items-center justify-start gap-6 py-6 text-center sm:justify-center">
            <Cube3D faces={colorFaces} size={200} className="w-full" />
            <h2
              className="ui-accent-text text-4xl font-extrabold tracking-tight sm:text-5xl"
            >
              {moves.length === 0 ? "Already solved!" : "Cube solved!"}
            </h2>
            <p className="max-w-sm px-2 text-base text-[#b0ada6]">
              {moves.length === 0
                ? "The scanned state was already solved — no moves needed."
                : `Completed in ${moves.length} move${moves.length === 1 ? "" : "s"}. Nice work.`}
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                className="ui-accent-fill rounded-full px-8 py-3 text-sm font-bold transition hover:scale-105"
                onClick={startManualEntry}
              >
                New cube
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
  onRotateFace,
  onDone,
  allFaces,
  imageDataUrl,
}: {
  face: FaceKey;
  colors?: CubeColor[];
  selectedIndex: number;
  onSelectIndex: (i: number) => void;
  onChangeColor: (c: CubeColor) => void;
  onRotateFace: (dir: "cw" | "ccw") => void;
  onDone: () => void;
  allFaces: Partial<Record<FaceKey, CubeColor[]>>;
  imageDataUrl?: string;
}) {
  const [isExiting, setIsExiting] = useState(false);
  const expectedCenterColor = DEFAULT_FACE_COLOR_BY_FACE[face];
  const expectedMeta = CUBE_COLOR_META[expectedCenterColor];

  // Real-time color count tracking
  const colorCounts = getCubeColorCounts(allFaces as FaceColorMap);

  function handleDone() {
    setIsExiting(true);
    setTimeout(() => {
      onDone();
    }, 350);
  }

  return (
    <div className={cn(
      "flex flex-1 w-full items-center justify-start py-4 sm:justify-center",
      isExiting ? "face-exit" : "face-enter"
    )}>
      <div className="flex w-full max-w-4xl flex-col items-center gap-4 lg:flex-row lg:gap-10">
        {/* 3D preview - visible on all screens */}
        <div className="flex shrink-0 flex-col items-center gap-3">
          <Cube3D key={face} faces={allFaces} activeFace={face} size={140} className="w-full lg:scale-110" />
          <p className="max-w-[180px] text-center text-[10px] leading-tight text-white/50">
            Hold your cube matching this orientation
          </p>
        </div>

        {/* Face editor */}
        <div className="flex w-full flex-col items-center gap-4">
        <p className="text-sm font-bold tracking-[0.2em] uppercase text-[#b0ada6]">
          Editing — {FACE_LABELS[face]}
        </p>

        {/* Center color hint */}
        <div className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-white/70">
          <div
            className="h-4 w-4 rounded-sm"
            style={{ backgroundColor: expectedMeta.fill, border: `1px solid ${expectedMeta.border}` }}
          />
          <span>
            Center sticker should be <strong className="text-white/90">{expectedMeta.label}</strong>
          </span>
        </div>

        <p className="max-w-[20rem] text-center text-[11px] leading-relaxed text-white/45">
          If a face is turned the wrong way, rotate it here instead of recoloring every sticker.
        </p>

        {imageDataUrl && (
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/30">
            <Image
              src={imageDataUrl}
              alt={`${FACE_LABELS[face]} face capture`}
              width={176}
              height={176}
              unoptimized
              className="h-32 w-32 object-cover sm:h-40 sm:w-40"
            />
          </div>
        )}

        <CubeFaceGrid
          colors={colors}
          size="lg"
          selectedIndex={selectedIndex}
          onSelect={onSelectIndex}
          lockedIndices={[4]}
          face={face}
        />

        {/* Color palette with live counts */}
        <div className="grid w-full max-w-[20rem] grid-cols-6 gap-2">
          {(Object.keys(CUBE_COLOR_META) as CubeColor[]).map((c) => {
            const meta = CUBE_COLOR_META[c];
            const isActive = colors?.[selectedIndex] === c;
            const count = colorCounts[c];
            const diff = count - 9;
            const hasIssue = diff !== 0;
            return (
              <div key={c} className="relative">
                <button
                  type="button"
                  title={`${meta.label}: ${count}/9`}
                  className={cn(
                    "w-10 h-10 rounded-xl border-2 transition-all hover:scale-110",
                    isActive
                      ? "border-white scale-110 shadow-[0_0_14px_rgba(255,255,255,0.25)]"
                      : "border-white/10 hover:border-white/30",
                  )}
                  style={{ backgroundColor: meta.fill }}
                  onClick={() => onChangeColor(c)}
                  aria-label={`${meta.label}: ${count} of 9`}
                />
                {hasIssue && (
                  <span
                    className={cn(
                      "absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold",
                      diff > 0
                        ? "bg-red-500/90 text-white"
                        : "bg-amber-500/90 text-black"
                    )}
                  >
                    {diff > 0 ? `+${diff}` : diff}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Action row */}
        <div className="flex flex-wrap items-center justify-center gap-2">
          <SmallBtn onClick={() => onRotateFace("ccw")}>
            Rotate left
          </SmallBtn>
          <SmallBtn onClick={() => onRotateFace("cw")}>
            Rotate right
          </SmallBtn>
          <button
            type="button"
            className="ui-accent-fill rounded-full px-6 py-2.5 text-xs font-bold transition hover:scale-105 disabled:opacity-50"
            onClick={handleDone}
            disabled={isExiting}
          >
            Done
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}

/* ── Solve stage ─────────────────────────────────────── */

function SolveStage({
  colorFaces,
  moves,
  currentMove,
  guideIndex,
  progressPct,
  onSelectMove,
  onPrevious,
  onNext,
}: {
  colorFaces: Record<FaceKey, CubeColor[]>;
  moves: string[];
  currentMove: string | undefined;
  guideIndex: number;
  progressPct: number;
  onSelectMove: (index: number) => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const moveMeta = getSolveMoveMeta(currentMove);
  const doneMoves = guideIndex;
  const remainingMoves = Math.max(moves.length - guideIndex - 1, 0);
  const isLastMove = guideIndex >= moves.length - 1;

  return (
    <div className="stage-enter flex min-h-full w-full items-start justify-center py-4 sm:py-8">
      <div className="w-full max-w-6xl space-y-4 sm:space-y-6">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(320px,0.92fr)] xl:gap-6">
          <section
            className="relative overflow-hidden rounded-[30px] border border-white/10 p-4 sm:p-6"
            style={{
              background:
                "radial-gradient(circle at 30% 18%, rgba(243,201,73,0.16), rgba(10,12,19,0.96) 48%), linear-gradient(180deg, rgba(255,255,255,0.05), rgba(255,255,255,0.02))",
              boxShadow: "0 32px 70px rgba(0, 0, 0, 0.28)",
            }}
          >
            <div className="relative flex h-full flex-col gap-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[0.68rem] font-bold uppercase tracking-[0.34em] text-white/45">
                    Live Layer Turn
                  </p>
                  <p className="mt-2 max-w-sm text-sm leading-relaxed text-white/70">
                    The highlighted slice rotates the same way you would turn it by hand. Drag the cube to inspect any angle.
                  </p>
                </div>
                <div
                  className="rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-[0.22em]"
                  style={{
                    color: moveMeta.accent.ink,
                    backgroundColor: `${moveMeta.accent.fill}e6`,
                    border: `1px solid ${moveMeta.accent.border}`,
                  }}
                >
                  {moveMeta.faceLabel} layer · {moveMeta.turnShort}
                </div>
              </div>

              <div className="flex flex-1 items-center justify-center">
                <AnimatedCube3D
                  initialFaces={colorFaces}
                  moves={moves}
                  currentMoveIndex={guideIndex}
                  size={190}
                />
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  { label: "Layer", value: moveMeta.faceLabel },
                  { label: "Turn", value: moveMeta.turnShort },
                  { label: "Remaining", value: String(remainingMoves) },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-[22px] border border-white/8 bg-black/20 px-4 py-3"
                  >
                    <p className="text-[0.62rem] font-bold uppercase tracking-[0.28em] text-white/35">
                      {item.label}
                    </p>
                    <p className="mt-2 text-lg font-semibold text-white">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section
            className="relative overflow-hidden rounded-[30px] border border-white/10 p-5 sm:p-6"
            style={{
              background:
                "linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))",
              boxShadow: "0 28px 64px rgba(0, 0, 0, 0.24)",
            }}
          >
            <div
              className="absolute inset-x-0 top-0 h-px"
              style={{
                background: `linear-gradient(90deg, transparent, ${moveMeta.accent.fill}, transparent)`,
              }}
            />

            <div className="relative flex h-full flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[0.68rem] font-bold uppercase tracking-[0.34em] text-white/40">
                    Move {guideIndex + 1} of {moves.length}
                  </p>
                  <p className="mt-2 text-sm text-white/55">
                    Jump to any step from the move rail below.
                  </p>
                </div>
                <div
                  className="rounded-full px-3 py-1 text-xs font-semibold"
                  style={{
                    color: moveMeta.accent.ink,
                    backgroundColor: `${moveMeta.accent.fill}1f`,
                    border: `1px solid ${moveMeta.accent.border}66`,
                  }}
                >
                  {progressPct}% complete
                </div>
              </div>

              <div className="mt-8">
                <p className="text-6xl font-black tracking-[-0.06em] text-white sm:text-7xl">
                  {moveMeta.moveLabel}
                </p>
                <p className="mt-3 text-base font-semibold text-white/84">
                  {moveMeta.faceLabel} layer · {moveMeta.turnLabel}
                </p>
                <p className="mt-4 max-w-md text-base leading-relaxed text-[#b9b5ae]">
                  {describeMove(currentMove ?? "")}
                </p>
              </div>

              <div className="mt-8 grid gap-3 sm:grid-cols-2">
                <div className="rounded-[22px] border border-white/8 bg-white/[0.03] px-4 py-4">
                  <p className="text-[0.64rem] font-bold uppercase tracking-[0.3em] text-white/35">
                    Completed
                  </p>
                  <p className="mt-2 text-3xl font-bold text-white">{doneMoves}</p>
                </div>
                <div className="rounded-[22px] border border-white/8 bg-white/[0.03] px-4 py-4">
                  <p className="text-[0.64rem] font-bold uppercase tracking-[0.3em] text-white/35">
                    Next Up
                  </p>
                  <p className="mt-2 text-lg font-semibold text-white">
                    {isLastMove ? "Finish solve" : moves[guideIndex + 1] ?? "Done"}
                  </p>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap gap-3">
                <button
                  type="button"
                  className="rounded-full border border-white/12 bg-white/[0.04] px-6 py-3 text-sm font-semibold text-white/82 transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
                  disabled={guideIndex === 0}
                  onClick={onPrevious}
                >
                  ← Previous
                </button>
                <button
                  type="button"
                  className="rounded-full px-7 py-3 text-sm font-bold transition hover:brightness-105"
                  style={{
                    color: moveMeta.accent.ink,
                    background: `linear-gradient(135deg, ${moveMeta.accent.fill}, #ffffff)`,
                    boxShadow: `0 18px 42px ${moveMeta.accent.border}33`,
                  }}
                  onClick={onNext}
                >
                  {isLastMove ? "Finish solve ✓" : "Next move →"}
                </button>
              </div>
            </div>
          </section>
        </div>

        <section
          className="rounded-[30px] border border-white/10 p-4 sm:p-5"
          style={{
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015))",
            boxShadow: "0 24px 54px rgba(0, 0, 0, 0.18)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[0.68rem] font-bold uppercase tracking-[0.34em] text-white/40">
                Move Rail
              </p>
              <p className="mt-2 text-sm text-white/62">
                Jump to any move and inspect the highlighted layer from that step.
              </p>
            </div>
            <div className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs font-semibold text-white/72">
              {doneMoves} done · {remainingMoves} remaining
            </div>
          </div>

          <div className="mt-5">
            <div className="h-2 overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{
                  width: `${progressPct}%`,
                  background: `linear-gradient(90deg, ${moveMeta.accent.border}, ${moveMeta.accent.fill})`,
                }}
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {moves.map((move, index) => {
              const chipMeta = getSolveMoveMeta(move);
              const isCurrent = index === guideIndex;
              const isDone = index < guideIndex;

              return (
                <button
                  key={`${move}-${index}`}
                  type="button"
                  className="rounded-full px-3.5 py-2 text-xs font-bold tracking-wide transition"
                  style={{
                    color: isCurrent
                      ? chipMeta.accent.ink
                      : isDone
                        ? "rgba(255,255,255,0.78)"
                        : "rgba(255,255,255,0.56)",
                    backgroundColor: isCurrent
                      ? chipMeta.accent.fill
                      : isDone
                        ? "rgba(255,255,255,0.10)"
                        : "rgba(255,255,255,0.04)",
                    border: `1px solid ${isCurrent ? chipMeta.accent.border : "rgba(255,255,255,0.08)"}`,
                    boxShadow: isCurrent
                      ? `0 12px 28px ${chipMeta.accent.border}2e`
                      : "none",
                  }}
                  onClick={() => onSelectMove(index)}
                >
                  {move}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ── Review stage with validation ────────────────────── */

function ReviewStage({
  colorFaces,
  onFaceClick,
  onSolve,
  allDone,
  isSolving,
  solveMsg,
  solveErrors,
}: {
  colorFaces: FaceColorMap;
  onFaceClick: (face: FaceKey) => void;
  onSolve: () => void;
  allDone: boolean;
  isSolving: boolean;
  solveMsg: string | null;
  solveErrors: string[];
}) {
  const colorCounts = getCubeColorCounts(colorFaces);
  const validationIssues: { color: CubeColor; count: number; diff: number }[] = [];

  for (const color of cubeColors) {
    const count = colorCounts[color];
    if (count !== 9) {
      validationIssues.push({ color, count, diff: count - 9 });
    }
  }

  const hasValidationIssues = validationIssues.length > 0;

  return (
    <div className="stage-enter flex min-h-full w-full flex-col items-center justify-start gap-6 py-6 sm:justify-center">
      <Cube3D
        faces={colorFaces}
        size={220}
        className="w-full"
        onFaceClick={onFaceClick}
      />

      <div className="text-center max-w-sm">
        <p className="text-base font-semibold text-white">
          All face photos captured
        </p>
        <p className="mt-1 text-sm text-[#8a877f]">
          Tap any face on the cube to edit colors, or solve now.
        </p>
      </div>

      {/* Validation warnings */}
      {hasValidationIssues && (
        <div className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-amber-500/8 px-5 py-4 text-sm">
          <p className="font-bold text-amber-400">Color count issues detected</p>
          <p className="mt-1 text-xs text-amber-300/70">
            Each color should appear exactly 9 times. Review the faces below:
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {validationIssues.map(({ color, count, diff }) => {
              const meta = CUBE_COLOR_META[color];
              return (
                <div
                  key={color}
                  className="flex items-center gap-1.5 rounded-full px-2.5 py-1"
                  style={{
                    backgroundColor: `${meta.fill}20`,
                    border: `1px solid ${meta.border}`,
                  }}
                >
                  <div
                    className="h-3 w-3 rounded-sm"
                    style={{ backgroundColor: meta.fill }}
                  />
                  <span className="text-xs font-semibold text-white/80">
                    {meta.label}: {count}
                  </span>
                  <span
                    className={cn(
                      "text-[10px] font-bold",
                      diff > 0 ? "text-red-400" : "text-blue-400"
                    )}
                  >
                    ({diff > 0 ? `+${diff}` : diff})
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {solveMsg && (
        <div className="w-full max-w-md rounded-2xl border border-[#e05252]/30 bg-[#e05252]/8 px-5 py-4 text-sm text-[#f5a0a0]">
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

      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          className="ui-accent-fill rounded-full px-8 py-2.5 text-sm font-bold transition hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
          disabled={!allDone || isSolving}
          onClick={onSolve}
        >
          {isSolving ? "Solving…" : "Solve cube"}
        </button>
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
