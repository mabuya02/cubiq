"use client";

import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore, useTransition } from "react";

import { AnimatedCube3D } from "@/components/animated-cube-3d";
import { Cube3D } from "@/components/cube-3d";
import { CubeFaceGrid } from "@/components/cube-face-grid";
import { HeroCube } from "@/components/hero-cube";
import {
  CUBE_COLOR_META,
  DEFAULT_FACE_COLOR_BY_FACE,
  FACE_LABELS,
  ENTRY_FACE_ORDER,
  ENTRY_TOP_COLOR,
} from "@/lib/cube/constants";
import { cn } from "@/lib/cn";
import {
  applyMoves,
  buildMoveStates,
  createManualFaceDraft,
  createSolvedCubeFaces,
  describeMove,
  getEnteredColorFaces,
  getCubeColorCounts,
  getNextEntryFace,
  isCompleteFaceMap,
  replaceStickerColor,
  rotateFaceColors,
} from "@/lib/cube/state";
import type {
  CubeColor,
  FaceEntry,
  FaceEntryMap,
  FaceColorMap,
  FaceKey,
  SolveResponse,
  SolveSuccess,
} from "@/lib/cube/types";
import { cubeColors, faceKeys } from "@/lib/cube/types";

/* ── Stages ──────────────────────────────────────────── */

type Stage = "start" | "review" | "edit" | "solve" | "done";
const EDITABLE_STICKER_SEQUENCE = [0, 1, 2, 3, 5, 6, 7, 8] as const;
const DEMO_SCRAMBLE = ["R", "U", "R'", "U'", "F2", "L", "D'", "B2"] as const;

const SESSION_STORAGE_KEY = "cubiq:session:v1";

interface PersistedCubiqSession {
  version: 2;
  stage: Stage;
  faces: FaceEntryMap;
  editFace: FaceKey;
  editIndex: number;
  solveResult: SolveSuccess | null;
  solveMsg: string | null;
  solveErrors: string[];
  guideIndex: number;
}

function isStage(value: unknown): value is Stage {
  return (
    value === "start" ||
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

function getPersistableFaces(faces: FaceEntryMap): FaceEntryMap {
  return Object.fromEntries(
    faceKeys.flatMap((face) => {
      const colors = faces[face]?.colors;
      if (!colors || colors.length !== 9) {
        return [];
      }

      return [[face, { colors: colors.slice() } satisfies FaceEntry]];
    }),
  ) as FaceEntryMap;
}

function parsePersistedFaces(value: unknown): FaceEntryMap {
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

      return [[face, { colors: colors.slice() } satisfies FaceEntry]];
    }),
  ) as FaceEntryMap;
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

function getFirstStoredFace(faces: FaceEntryMap): FaceKey {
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

  if (parsed.version !== 1 && parsed.version !== 2) {
    return null;
  }

  const faces = parsePersistedFaces(parsed.faces);
  const colorFaces = getEnteredColorFaces(faces);
  const allDone = isCompleteFaceMap(colorFaces);
  // Older camera sessions resume in the manual editor without losing colors.
  const nextFace = getNextEntryFace(faces);
  const editFace = parsed.stage === "scan"
    ? (isFaceKey(parsed.activeScanFace) ? parsed.activeScanFace : nextFace ?? "F")
    : isFaceKey(parsed.editFace) && faces[parsed.editFace]
      ? parsed.editFace
      : nextFace ?? getFirstStoredFace(faces);
  const editIndex =
    typeof parsed.editIndex === "number" && Number.isFinite(parsed.editIndex)
      ? clamp(Math.floor(parsed.editIndex), 0, 8)
      : 0;
  const legacyOrientation = parsed.version === 1;
  const solveResult = legacyOrientation ? null : parseSolveResult(parsed.solveResult);
  const solveMsg = legacyOrientation
    ? "The face orientation has been corrected. Please recheck all six faces against your cube before solving again."
    : typeof parsed.solveMsg === "string" ? parsed.solveMsg : null;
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
  let stage: Stage;
  if (!Object.keys(faces).length) {
    stage = "start";
  } else if (!isStage(parsed.stage) || parsed.stage === "start") {
    stage = allDone ? "review" : "edit";
  } else if (parsed.stage === "solve" || parsed.stage === "done") {
    stage = allDone && solveResult ? parsed.stage : allDone ? "review" : "edit";
  } else {
    stage = parsed.stage === "review" && !allDone ? "edit" : parsed.stage;
  }

  if (legacyOrientation && allDone) stage = "review";

  if (stage === "edit" && !faces[editFace]) {
    faces[editFace] = { colors: createManualFaceDraft(editFace) };
  }

  return {
    version: 2,
    stage,
    faces,
    editFace,
    editIndex,
    solveResult,
    solveMsg,
    solveErrors,
    guideIndex,
  };
}


/* ── Main app ────────────────────────────────────────── */

export function CubiqApp() {
  const [stage, setStage] = useState<Stage>("start");
  const [faces, setFaces] = useState<FaceEntryMap>({});
  const [editFace, setEditFace] = useState<FaceKey>("F");
  const [editIndex, setEditIndex] = useState(0);
  const [solveResult, setSolveResult] = useState<SolveSuccess | null>(null);
  const [solveMsg, setSolveMsg] = useState<string | null>(null);
  const [solveErrors, setSolveErrors] = useState<string[]>([]);
  const [isSolving, setIsSolving] = useState(false);
  const [guideIndex, setGuideIndex] = useState(0);
  const [hasRestoredSession, setHasRestoredSession] = useState(false);
  const [, startTransition] = useTransition();

  const colorFaces = useMemo(() => getEnteredColorFaces(faces), [faces]);
  const allDone = isCompleteFaceMap(colorFaces);
  const moves = solveResult?.moves ?? [];
  const currentMove = moves[guideIndex];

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
      setEditFace(restored.editFace);
      setEditIndex(restored.editIndex);
      setSolveResult(restored.solveResult);
      setSolveMsg(restored.solveMsg);
      setSolveErrors(restored.solveErrors);
      setGuideIndex(restored.guideIndex);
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
      version: 2,
      stage,
      faces: getPersistableFaces(faces),
      editFace,
      editIndex,
      solveResult,
      solveMsg,
      solveErrors,
      guideIndex,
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
    editFace,
    editIndex,
    faces,
    guideIndex,
    hasRestoredSession,
    solveErrors,
    solveMsg,
    solveResult,
    stage,
  ]);

  /* ── Handlers ────────────────────────────────────── */

  function startManualEntry() {
    const firstFace: FaceKey = "F";
    setFaces({
      [firstFace]: { colors: createManualFaceDraft(firstFace) },
    });
    setEditFace(firstFace);
    setEditIndex(0);
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setGuideIndex(0);
    setStage("edit");
  }

  function loadDemoCube() {
    const solvedFaces = createSolvedCubeFaces();
    const scrambledFaces = applyMoves(solvedFaces, [...DEMO_SCRAMBLE]);
    const demoFaces = Object.fromEntries(
      faceKeys.map((face) => [face, { colors: scrambledFaces[face] } satisfies FaceEntry]),
    ) as FaceEntryMap;

    setFaces(demoFaces);
    setEditFace("F");
    setEditIndex(0);
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setGuideIndex(0);
    setStage("review");
  }

  function acceptEdit() {
    const nextFace = getNextEntryFace(faces, editFace) ?? getNextEntryFace(faces);
    if (nextFace) {
      setFaces((prev) => ({
        ...prev,
        [nextFace]: { colors: createManualFaceDraft(nextFace) },
      }));
      setEditFace(nextFace);
      setEditIndex(0);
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
    setEditFace("F");
    setEditIndex(0);
    setSolveResult(null);
    setSolveMsg(null);
    setSolveErrors([]);
    setIsSolving(false);
    setGuideIndex(0);
  }

  /* ── Render ──────────────────────────────────────── */

  if (!hasRestoredSession) {
    return <main className="app-shell min-h-[100dvh]" />;
  }

  return (
    <main className="app-shell flex min-h-[100dvh] flex-col overflow-x-hidden">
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
          <section className="landing" aria-labelledby="landing-title">
            <div className="landing-copy">
              <h1 id="landing-title">A little help.<br /><span>Every turn.</span></h1>
              <p>Match your cube’s colors. Follow the moves.<br className="hidden sm:block" /> Find your way back to solved.</p>
              <div className="landing-actions">
                <button type="button" className="button-primary" onClick={startManualEntry}>
                  Enter cube colors <ArrowIcon />
                </button>
                <button type="button" className="button-text" onClick={loadDemoCube}>Try a demo</button>
              </div>
              <p className="landing-note">Your cube, one face at a time.</p>
            </div>
            <HeroCube size={240} />
          </section>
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
            enteredFaces={faces}
            onSwitchFace={(f: FaceKey) => {
              // Ensure the target face has a draft if not yet entered
              if (!faces[f]) {
                const draft: FaceEntry = { colors: createManualFaceDraft(f) };
                setFaces((prev) => ({ ...prev, [f]: draft }));
              }
              setEditFace(f);
              setEditIndex(0);
            }}
          />
        )}

        {/* ── SOLVE ─────────────────────────────────── */}
        {stage === "solve" && solveResult && isCompleteFaceMap(colorFaces) && (
          <SolveStage
            colorFaces={colorFaces}
            moves={moves}
            currentMove={currentMove}
            guideIndex={guideIndex}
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
          <section className="completion" aria-labelledby="completion-title">
            <div className="completion-cube">
              <Cube3D faces={isCompleteFaceMap(colorFaces) ? applyMoves(colorFaces, moves) : colorFaces} size={180} />
            </div>
            <h1 id="completion-title">{moves.length === 0 ? "Already in order." : "Back in order."}</h1>
            <p>{moves.length === 0 ? "Your cube is already solved." : `You’ve reached the end of your ${moves.length}-move solution.`}</p>
            <div className="landing-actions">
              <button type="button" className="button-primary" onClick={startManualEntry}>Solve another cube <ArrowIcon /></button>
              {moves.length > 0 && <button type="button" className="button-text" onClick={() => { setGuideIndex(0); setStage("solve"); }}>Review moves</button>}
            </div>
          </section>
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
  enteredFaces,
  onSwitchFace,
}: {
  face: FaceKey;
  colors?: CubeColor[];
  selectedIndex: number;
  onSelectIndex: (i: number) => void;
  onChangeColor: (c: CubeColor) => void;
  onRotateFace: (dir: "cw" | "ccw") => void;
  onDone: () => void;
  allFaces: Partial<Record<FaceKey, CubeColor[]>>;
  enteredFaces: FaceEntryMap;
  onSwitchFace: (face: FaceKey) => void;
}) {
  const [isExiting, setIsExiting] = useState(false);
  const expectedCenterColor = DEFAULT_FACE_COLOR_BY_FACE[face];
  const expectedMeta = CUBE_COLOR_META[expectedCenterColor];
  const topColor = CUBE_COLOR_META[ENTRY_TOP_COLOR[face]];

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
            View this face straight on when entering colors.
          </p>
        </div>

        {/* Face editor */}
        <div className="flex w-full flex-col items-center gap-4">
        <p className="text-sm font-bold tracking-[0.2em] uppercase text-[#b0ada6]">
          Editing — {FACE_LABELS[face]}
        </p>

        {/* Face navigation pills */}
        <div className="flex gap-1.5">
          {ENTRY_FACE_ORDER.map((f) => {
            const isCurrent = f.key === face;
            const isDone = !!enteredFaces[f.key]?.colors?.length;
            const faceMeta = CUBE_COLOR_META[DEFAULT_FACE_COLOR_BY_FACE[f.key]];
            return (
              <button
                key={f.key}
                type="button"
                className={cn(
                  "rounded-full px-2.5 py-1 text-[0.6rem] sm:text-[0.65rem] font-bold uppercase tracking-wider transition-all",
                  isCurrent
                    ? "scale-105"
                    : isDone
                      ? "hover:bg-white/10 cursor-pointer"
                      : "opacity-40 cursor-default",
                )}
                style={{
                  color: isCurrent ? faceMeta.ink : isDone ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.35)",
                  backgroundColor: isCurrent ? faceMeta.fill : isDone ? "rgba(255,255,255,0.08)" : "rgba(255,255,255,0.03)",
                  border: `1px solid ${isCurrent ? faceMeta.border : isDone ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.06)"}`,
                }}
                onClick={() => {
                  if (!isCurrent && (isDone || f.key === face)) {
                    onSwitchFace(f.key);
                  }
                }}
                disabled={!isDone && !isCurrent}
              >
                {f.shortTitle}
              </button>
            );
          })}
        </div>

        <p className="max-w-sm text-center text-xs leading-relaxed text-white/60">
          Select a sticker, then choose its color below. Match all eight outer
          stickers to your cube; the center stays fixed.
        </p>

        {/* Center color hint */}
        <div className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-white/70">
          <div
            className="h-4 w-4 rounded-sm"
            style={{ backgroundColor: expectedMeta.fill, border: `1px solid ${expectedMeta.border}` }}
          />
          <span>
            <strong className="text-white/90">{expectedMeta.label}</strong> center facing you
          </span>
        </div>

        <p className="max-w-[20rem] text-center text-[11px] leading-relaxed text-white/45">
          Enter rows left to right, starting at the top. Keep the same front and top reference throughout.
        </p>

        <div className="entry-orientation">
          <span className="entry-orientation-dot" style={{backgroundColor:topColor.fill}} />
          {topColor.label} face along the top edge
        </div>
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

const DESKTOP_QUERY = "(min-width: 640px)";

function subscribeToDesktop(onChange: () => void) {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function getDesktopSnapshot() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function getServerDesktopSnapshot() {
  return false;
}

function SolveStage({
  colorFaces,
  moves,
  currentMove,
  guideIndex,
  onPrevious,
  onNext,
}: {
  colorFaces: Record<FaceKey, CubeColor[]>;
  moves: string[];
  currentMove: string | undefined;
  guideIndex: number;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const moveMeta = getSolveMoveMeta(currentMove);
  const isLastMove = guideIndex >= moves.length - 1;
  const [replayKey, setReplayKey] = useState(0);
  const isDesktop = useSyncExternalStore(subscribeToDesktop, getDesktopSnapshot, getServerDesktopSnapshot);
  const cubeStates = useMemo(() => buildMoveStates(colorFaces, moves), [colorFaces, moves]);

  return (
    <section className="solve-workspace" aria-labelledby="solve-title">
      <header className="solve-heading">
        <h1 id="solve-title">One move at a time.</h1>
        <span>Move <strong>{guideIndex + 1}</strong> / {moves.length}</span>
      </header>
      <progress className="solve-progress" value={guideIndex} max={moves.length} aria-label="Moves completed" />
      <div className="solve-layout">
        <div className="solve-visual">
          <AnimatedCube3D key={`${guideIndex}:${replayKey}`} cubeStates={cubeStates} moves={moves} currentMoveIndex={guideIndex} size={isDesktop ? 230 : 175} />
          <div className="solve-view-tools">
            <span>Drag to inspect</span>
            <button type="button" className="button-text" onClick={() => setReplayKey(key => key + 1)}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 9a8 8 0 1 1 0 6M4 4v5h5" /></svg>
              Replay move
            </button>
          </div>
        </div>
        <div className="solve-instruction">
          <div className="solve-move" aria-live="polite" aria-atomic="true">
            <span className="solve-notation">{currentMove}</span>
            <h2>{describeMove(currentMove ?? "")}</h2>
            <p>Clockwise and counterclockwise are viewed straight at the <strong>{moveMeta.faceLabel.toLowerCase()}</strong> face.</p>
          </div>
          <div className="solve-orientation">
            <span><i style={{backgroundColor:CUBE_COLOR_META.white.fill}} />White center on top</span>
            <span><i style={{backgroundColor:CUBE_COLOR_META.green.fill}} />Green center in front</span>
            <p>Keep this hold between moves. Turn only the indicated layer.</p>
          </div>
          <div className="solve-navigation">
            <button type="button" className="button-secondary" disabled={guideIndex === 0} onClick={onPrevious}>Previous</button>
            <button type="button" className="button-primary" onClick={onNext}>{isLastMove ? "Finish solution" : "Next move"}<ArrowIcon /></button>
          </div>
          <p className="solve-next">{isLastMove ? "Last move. Bring it home." : `Up next: ${moves[guideIndex + 1]}`}</p>
        </div>
      </div>
      <ol className="solve-sequence" aria-label="Solution sequence">
        {moves.map((move,index) => <li key={index} aria-current={index === guideIndex ? "step" : undefined} className={index < guideIndex ? "is-complete" : undefined}><span className="sr-only">Move {index+1}: </span>{move}</li>)}
      </ol>
    </section>
  );
}

function ArrowIcon() {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6" /></svg>;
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
          All six faces entered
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
          <p className="mt-2 text-xs text-[#e09090]/80">
            This usually means one or more sticker colors were entered incorrectly. Tap &quot;Edit faces&quot; to fix the colors, or tap any face on the 3D cube above.
          </p>
          {solveErrors.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-xs text-[#e09090] list-disc pl-4">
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
          className="rounded-full border border-white/15 bg-white/5 px-6 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
          onClick={() => onFaceClick("F")}
        >
          Edit faces
        </button>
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
