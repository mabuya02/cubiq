"use client";

import Image from "next/image";
import { type ReactNode, useState, useTransition } from "react";

import { CameraScanner } from "@/components/camera-scanner";
import { CubeFaceGrid } from "@/components/cube-face-grid";
import { CubeNetPreview } from "@/components/cube-net-preview";
import {
  CUBE_COLOR_META,
  FACE_LABELS,
  SCAN_FACE_ORDER,
} from "@/lib/cube/constants";
import { cn } from "@/lib/cn";
import {
  buildFaceletString,
  createManualFaceDraft,
  createSolvedCubeFaces,
  describeMove,
  getCapturedColorFaces,
  getCompletedFaceCount,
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
  FaceKey,
  SolveResponse,
  SolveSuccess,
} from "@/lib/cube/types";

type AppStage =
  | "landing"
  | "instructions"
  | "scan"
  | "review"
  | "summary"
  | "guidance"
  | "complete";

const DEMO_FACES = createSolvedCubeFaces();

export function CubePilotApp() {
  const [stage, setStage] = useState<AppStage>("landing");
  const [faces, setFaces] = useState<FaceCaptureMap>({});
  const [activeScanFace, setActiveScanFace] = useState<FaceKey>("F");
  const [returnToSummary, setReturnToSummary] = useState(false);
  const [draftFace, setDraftFace] = useState<FaceCapture | null>(null);
  const [reviewStickerIndex, setReviewStickerIndex] = useState(4);
  const [summarySelection, setSummarySelection] = useState<{
    face: FaceKey;
    index: number;
  }>({
    face: "F",
    index: 4,
  });
  const [solveResult, setSolveResult] = useState<SolveSuccess | null>(null);
  const [solveMessage, setSolveMessage] = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isSolving, setIsSolving] = useState(false);
  const [guideIndex, setGuideIndex] = useState(0);
  const [isPending, startTransition] = useTransition();

  const activeFace =
    SCAN_FACE_ORDER.find((face) => face.key === activeScanFace) ??
    SCAN_FACE_ORDER[0];
  const capturedColorFaces = getCapturedColorFaces(faces);
  const completedFaceCount = getCompletedFaceCount(faces);
  const allFacesCaptured = isCompleteFaceMap(capturedColorFaces);
  const colorCounts = getCubeColorCounts(capturedColorFaces);
  const activeSummaryCapture = faces[summarySelection.face];
  const moves = solveResult?.moves ?? [];
  const currentMove = moves[guideIndex];
  const progressPercent =
    moves.length === 0
      ? 100
      : Math.round(((guideIndex + 1) / moves.length) * 100);

  function beginScan() {
    const nextFace = getNextScanFace(faces) ?? "F";
    setActiveScanFace(nextFace);
    setDraftFace(null);
    setReturnToSummary(false);
    setStage("scan");
  }

  function resetSession() {
    setStage("landing");
    setFaces({});
    setActiveScanFace("F");
    setReturnToSummary(false);
    setDraftFace(null);
    setReviewStickerIndex(4);
    setSummarySelection({ face: "F", index: 4 });
    setSolveResult(null);
    setSolveMessage(null);
    setValidationErrors([]);
    setGuideIndex(0);
  }

  function clearSolveFeedback() {
    setSolveMessage(null);
    setValidationErrors([]);
  }

  function handleCapture(colors: CubeColor[], imageDataUrl?: string) {
    setDraftFace({ colors, imageDataUrl });
    setReviewStickerIndex(4);
    clearSolveFeedback();
    setStage("review");
  }

  function handleManualEntry() {
    setDraftFace({
      colors: createManualFaceDraft(activeScanFace, faces[activeScanFace]?.colors),
      imageDataUrl: faces[activeScanFace]?.imageDataUrl,
    });
    setReviewStickerIndex(4);
    clearSolveFeedback();
    setStage("review");
  }

  function updateDraftSticker(color: CubeColor) {
    if (!draftFace) {
      return;
    }

    setDraftFace({
      ...draftFace,
      colors: replaceStickerColor(draftFace.colors, reviewStickerIndex, color),
    });
    clearSolveFeedback();
  }

  function rotateDraft(direction: "cw" | "ccw") {
    if (!draftFace) {
      return;
    }

    setDraftFace({
      ...draftFace,
      colors: rotateFaceColors(draftFace.colors, direction),
    });
    clearSolveFeedback();
  }

  function acceptDraftFace() {
    if (!draftFace) {
      return;
    }

    const nextFaces: FaceCaptureMap = {
      ...faces,
      [activeScanFace]: {
        ...draftFace,
        colors: draftFace.colors.slice(),
      },
    };
    const nextSequentialFace =
      getNextScanFace(nextFaces, activeScanFace) ?? getNextScanFace(nextFaces);

    setFaces(nextFaces);
    setSummarySelection({ face: activeScanFace, index: 4 });
    setDraftFace(null);
    clearSolveFeedback();

    if (!returnToSummary && nextSequentialFace) {
      setActiveScanFace(nextSequentialFace);
      setStage("scan");
      return;
    }

    setReturnToSummary(false);
    setStage("summary");
  }

  function updateSummarySticker(color: CubeColor) {
    const currentFaceCapture = faces[summarySelection.face];

    if (!currentFaceCapture) {
      return;
    }

    setFaces({
      ...faces,
      [summarySelection.face]: {
        ...currentFaceCapture,
        colors: replaceStickerColor(
          currentFaceCapture.colors,
          summarySelection.index,
          color,
        ),
      },
    });
    clearSolveFeedback();
  }

  function rotateSummaryFace(face: FaceKey, direction: "cw" | "ccw") {
    const currentFaceCapture = faces[face];

    if (!currentFaceCapture) {
      return;
    }

    setFaces({
      ...faces,
      [face]: {
        ...currentFaceCapture,
        colors: rotateFaceColors(currentFaceCapture.colors, direction),
      },
    });
    clearSolveFeedback();
  }

  function rescanFace(face: FaceKey) {
    setActiveScanFace(face);
    setDraftFace(null);
    setReturnToSummary(true);
    clearSolveFeedback();
    setStage("scan");
  }

  async function solveCube() {
    if (!allFacesCaptured) {
      return;
    }

    setIsSolving(true);
    clearSolveFeedback();

    try {
      const response = await fetch("/api/solve", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          faces: capturedColorFaces,
        }),
      });
      const payload = (await response.json()) as SolveResponse;

      if (!response.ok || !payload.ok) {
        setSolveMessage(
          payload.ok
            ? "The cube could not be solved."
            : payload.message,
        );
        setValidationErrors(payload.ok ? [] : payload.validationErrors);
        return;
      }

      setSolveResult(payload);
      startTransition(() => {
        setGuideIndex(0);
        setStage(payload.moves.length === 0 ? "complete" : "guidance");
      });
    } catch {
      setSolveMessage(
        "The solve request failed. Check the connection and try again.",
      );
      setValidationErrors([
        "If the request keeps failing, refresh the page and scan the cube again.",
      ]);
    } finally {
      setIsSolving(false);
    }
  }

  function advanceGuide() {
    if (guideIndex >= moves.length - 1) {
      setStage("complete");
      return;
    }

    setGuideIndex((currentIndex) => currentIndex + 1);
  }

  function retreatGuide() {
    setGuideIndex((currentIndex) => Math.max(currentIndex - 1, 0));
  }

  const faceletPreview =
    allFacesCaptured ? buildFaceletString(capturedColorFaces).faceletString : null;

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-5 sm:px-6 lg:px-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(239,142,57,0.18),transparent_28%),radial-gradient(circle_at_top_right,rgba(58,110,216,0.16),transparent_26%),radial-gradient(circle_at_bottom_left,rgba(56,168,108,0.14),transparent_32%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-60 [background-image:linear-gradient(rgba(17,17,17,0.03)_1px,transparent_1px),linear-gradient(90deg,rgba(17,17,17,0.03)_1px,transparent_1px)] [background-size:24px_24px]" />

      <div className="relative mx-auto max-w-7xl">
        <header className="mb-6 flex flex-col gap-4 rounded-[2rem] border border-black/10 bg-white/72 px-5 py-5 shadow-[0_20px_70px_rgba(27,25,20,0.08)] backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <div className="text-[0.72rem] font-semibold uppercase tracking-[0.38em] text-black/45">
              CubePilot
            </div>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[#121212] sm:text-3xl">
              Scan your cube. Follow the steps. Solve it.
            </h1>
          </div>
          <div className="rounded-[1.4rem] border border-black/8 bg-[#f8f2e8] px-4 py-3 text-sm text-black/62">
            Beginner-first 3x3 cube assistant with camera scan, manual correction,
            validation, and guided moves.
          </div>
        </header>

        {stage === "landing" ? (
          <section className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
            <article className="rounded-[2.2rem] border border-black/10 bg-[#111111] p-6 text-white shadow-[0_30px_100px_rgba(17,17,17,0.28)] sm:p-8">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.38em] text-white/55">
                Guided solve flow
              </p>
              <h2 className="mt-4 max-w-2xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
                A calm, practical cube solver for people who do not want cube
                theory.
              </h2>
              <p className="mt-5 max-w-xl text-base leading-8 text-white/72 sm:text-lg">
                CubePilot scans six faces, reconstructs the cube state, checks
                for impossible inputs, and then walks you through each move in
                plain language.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  className="inline-flex items-center justify-center rounded-full bg-[#f3c949] px-6 py-3.5 text-sm font-semibold text-[#342606] transition hover:bg-[#efc83c]"
                  onClick={() => setStage("instructions")}
                >
                  Start solving
                </button>
                <button
                  type="button"
                  className="inline-flex items-center justify-center rounded-full border border-white/18 bg-white/8 px-6 py-3.5 text-sm font-medium text-white/86 transition hover:bg-white/14"
                  onClick={() => setStage("instructions")}
                >
                  Learn how scanning works
                </button>
              </div>
              <div className="mt-10 grid gap-3 sm:grid-cols-3">
                {[
                  "Scan six faces in a fixed order.",
                  "Correct any sticker color manually.",
                  "Follow one move at a time until solved.",
                ].map((item) => (
                  <div
                    key={item}
                    className="rounded-[1.4rem] border border-white/12 bg-white/6 px-4 py-4 text-sm text-white/78"
                  >
                    {item}
                  </div>
                ))}
              </div>
            </article>

            <aside className="rounded-[2.2rem] border border-black/10 bg-white/76 p-6 shadow-[0_24px_90px_rgba(17,17,17,0.1)] backdrop-blur sm:p-8">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
                    What you get
                  </p>
                  <h3 className="mt-2 text-2xl font-semibold text-[#151515]">
                    Full cube review before solving
                  </h3>
                </div>
                <div className="rounded-full border border-black/10 bg-[#f8f2e8] px-3 py-2 text-xs font-medium uppercase tracking-[0.18em] text-black/55">
                  MVP
                </div>
              </div>

              <CubeNetPreview faces={DEMO_FACES} />

              <div className="mt-6 space-y-3 text-sm text-black/66">
                <div className="rounded-[1.3rem] border border-black/8 bg-[#faf6ee] px-4 py-3">
                  Automatic detection handles the first pass, but manual edits are
                  always available.
                </div>
                <div className="rounded-[1.3rem] border border-black/8 bg-[#faf6ee] px-4 py-3">
                  The solver validates color counts, centers, piece legality, and
                  overall solvability before it gives you moves.
                </div>
              </div>
            </aside>
          </section>
        ) : null}

        {stage === "instructions" ? (
          <section className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
            <article className="rounded-[2.1rem] border border-black/10 bg-white/78 p-6 shadow-[0_24px_90px_rgba(20,20,20,0.08)] backdrop-blur sm:p-8">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.34em] text-black/45">
                Before you scan
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-[#171717]">
                Keep the cube orientation strict and boring.
              </h2>
              <div className="mt-6 space-y-4 text-base leading-8 text-black/68">
                <p>
                  Scan in this exact order: Front, Right, Back, Left, Up, Down.
                  The order is what lets the app reconstruct the cube correctly.
                </p>
                <p>
                  When moving from one side face to the next, rotate the cube like
                  a turntable. Do not spin the face around in your hands.
                </p>
                <p>
                  If the camera guesses a color wrong, fix it in the review step.
                  That correction step is part of the normal workflow.
                </p>
              </div>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  className="inline-flex items-center justify-center rounded-full bg-[#111111] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-black"
                  onClick={beginScan}
                >
                  Open scanner
                </button>
                <button
                  type="button"
                  className="inline-flex items-center justify-center rounded-full border border-black/10 bg-white px-6 py-3.5 text-sm font-medium text-black/68 transition hover:border-black/20"
                  onClick={() => setStage("landing")}
                >
                  Back
                </button>
              </div>
            </article>

            <aside className="rounded-[2.1rem] border border-black/10 bg-[#111111] p-6 text-white shadow-[0_24px_90px_rgba(17,17,17,0.18)] sm:p-8">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.34em] text-white/45">
                Scan order
              </p>
              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                {SCAN_FACE_ORDER.map((face) => (
                  <div
                    key={face.key}
                    className="rounded-[1.4rem] border border-white/12 bg-white/6 px-4 py-4"
                  >
                    <div className="text-xs font-semibold uppercase tracking-[0.22em] text-white/45">
                      {face.badge}
                    </div>
                    <div className="mt-2 text-xl font-semibold">{face.shortTitle}</div>
                    <p className="mt-2 text-sm leading-7 text-white/68">
                      {face.orientationHint}
                    </p>
                  </div>
                ))}
              </div>
            </aside>
          </section>
        ) : null}

        {stage === "scan" ? (
          <section className="grid gap-5 lg:grid-cols-[1.02fr_0.98fr]">
            <div>
              <ProgressHeader
                completedFaceCount={completedFaceCount}
                activeFace={activeScanFace}
              />
              <CameraScanner
                face={activeFace}
                onCapture={handleCapture}
                onManualEntry={handleManualEntry}
              />
            </div>

            <aside className="space-y-5">
              <Panel
                eyebrow="Live map"
                title="Faces already captured"
                body="You can rescan any face later from the final review screen."
              >
                <CubeNetPreview faces={capturedColorFaces} />
              </Panel>

              <Panel
                eyebrow="Orientation"
                title="What to keep stable"
                body="Keep the same top edge while scanning the four side faces. For Up and Down, keep the front edge closest to you."
              />
            </aside>
          </section>
        ) : null}

        {stage === "review" && draftFace ? (
          <section className="grid gap-5 lg:grid-cols-[0.95fr_1.05fr]">
            <article className="rounded-[2rem] border border-black/10 bg-white/78 p-6 shadow-[0_24px_90px_rgba(20,20,20,0.08)] backdrop-blur sm:p-8">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
                    Review face
                  </p>
                  <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#151515]">
                    Confirm the {activeFace.shortTitle.toLowerCase()} stickers
                  </h2>
                </div>
                <div className="rounded-full border border-black/10 bg-[#f8f2e8] px-4 py-2 text-sm font-medium text-black/60">
                  Tap a sticker, then choose its color
                </div>
              </div>

              <div className="mt-8 flex justify-center">
                <CubeFaceGrid
                  colors={draftFace.colors}
                  size="lg"
                  selectedIndex={reviewStickerIndex}
                  onSelect={setReviewStickerIndex}
                />
              </div>

              <div className="mt-6">
                <StickerPalette
                  activeColor={draftFace.colors[reviewStickerIndex]}
                  onSelect={updateDraftSticker}
                />
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  className="rounded-full border border-black/10 bg-white px-4 py-3 text-sm font-medium text-black/70 transition hover:border-black/20"
                  onClick={() => rotateDraft("ccw")}
                >
                  Rotate left
                </button>
                <button
                  type="button"
                  className="rounded-full border border-black/10 bg-white px-4 py-3 text-sm font-medium text-black/70 transition hover:border-black/20"
                  onClick={() => rotateDraft("cw")}
                >
                  Rotate right
                </button>
              </div>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  className="inline-flex flex-1 items-center justify-center rounded-full bg-[#111111] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-black"
                  onClick={acceptDraftFace}
                >
                  Save this face
                </button>
                <button
                  type="button"
                  className="inline-flex items-center justify-center rounded-full border border-black/10 bg-white px-6 py-3.5 text-sm font-medium text-black/68 transition hover:border-black/20"
                  onClick={() => setStage("scan")}
                >
                  Retake
                </button>
              </div>
            </article>

            <aside className="space-y-5">
              <Panel
                eyebrow="Checkpoints"
                title="What matters most"
                body="The center sticker defines the face color. Edge and corner stickers are the ones most likely to create an impossible cube state if they are wrong."
              />

              {draftFace.imageDataUrl ? (
                <Panel
                  eyebrow="Captured image"
                  title="Last square crop"
                  body="This is the image region sampled for automatic color detection."
                >
                  <Image
                    src={draftFace.imageDataUrl}
                    alt={`${activeFace.shortTitle} face capture`}
                    width={720}
                    height={720}
                    unoptimized
                    className="mt-4 w-full rounded-[1.4rem] border border-black/10"
                  />
                </Panel>
              ) : null}
            </aside>
          </section>
        ) : null}

        {stage === "summary" ? (
          <section className="grid gap-5 lg:grid-cols-[1.08fr_0.92fr]">
            <article className="rounded-[2.1rem] border border-black/10 bg-white/78 p-6 shadow-[0_24px_90px_rgba(20,20,20,0.08)] backdrop-blur sm:p-8">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
                    Final review
                  </p>
                  <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#151515]">
                    Check the full cube before solving
                  </h2>
                </div>
                <button
                  type="button"
                  className="rounded-full border border-black/10 bg-white px-5 py-3 text-sm font-medium text-black/68 transition hover:border-black/20"
                  onClick={beginScan}
                >
                  Resume scanning
                </button>
              </div>

              <div className="mt-8">
                <CubeNetPreview faces={capturedColorFaces} size="md" />
              </div>

              <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {SCAN_FACE_ORDER.map((face) => {
                  const capture = faces[face.key];

                  return (
                    <div
                      key={face.key}
                      className="rounded-[1.6rem] border border-black/10 bg-[#faf7f1] p-4"
                    >
                      <div className="mb-3 flex items-center justify-between">
                        <div>
                          <div className="text-[0.7rem] font-semibold uppercase tracking-[0.24em] text-black/42">
                            {face.key}
                          </div>
                          <div className="text-lg font-semibold text-[#181818]">
                            {face.shortTitle}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="rounded-full border border-black/10 bg-white px-3 py-2 text-xs font-medium text-black/62 transition hover:border-black/20"
                          onClick={() => rescanFace(face.key)}
                        >
                          Rescan
                        </button>
                      </div>
                      <CubeFaceGrid
                        colors={capture?.colors}
                        selectedIndex={
                          summarySelection.face === face.key
                            ? summarySelection.index
                            : null
                        }
                        onSelect={(index) =>
                          setSummarySelection({ face: face.key, index })
                        }
                        className="mx-auto"
                      />
                      <div className="mt-4 flex gap-2">
                        <button
                          type="button"
                          className="flex-1 rounded-full border border-black/10 bg-white px-3 py-2 text-xs font-medium text-black/62 transition hover:border-black/20"
                          onClick={() => rotateSummaryFace(face.key, "ccw")}
                        >
                          Rotate left
                        </button>
                        <button
                          type="button"
                          className="flex-1 rounded-full border border-black/10 bg-white px-3 py-2 text-xs font-medium text-black/62 transition hover:border-black/20"
                          onClick={() => rotateSummaryFace(face.key, "cw")}
                        >
                          Rotate right
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </article>

            <aside className="space-y-5">
              <Panel
                eyebrow="Active editor"
                title={`${FACE_LABELS[summarySelection.face]} face, sticker ${
                  summarySelection.index + 1
                }`}
                body="Use the palette below to correct the selected sticker."
              >
                {activeSummaryCapture ? (
                  <div className="mt-4">
                    <StickerPalette
                      activeColor={
                        activeSummaryCapture.colors[summarySelection.index]
                      }
                      onSelect={updateSummarySticker}
                    />
                  </div>
                ) : null}
              </Panel>

              <Panel
                eyebrow="Counts"
                title="Each color should appear exactly 9 times"
                body="If a count is off, the solver will reject the cube until you correct it."
              >
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {(
                    Object.entries(colorCounts) as Array<[CubeColor, number]>
                  ).map(([color, count]) => (
                    <div
                      key={color}
                      className="rounded-[1.2rem] border border-black/10 bg-white/70 px-4 py-3"
                    >
                      <div className="text-sm font-semibold text-[#181818]">
                        {CUBE_COLOR_META[color].label}
                      </div>
                      <div className="mt-1 text-sm text-black/58">{count} / 9</div>
                    </div>
                  ))}
                </div>
              </Panel>

              {solveMessage ? (
                <div className="rounded-[1.5rem] border border-[#e2c2bc] bg-[#fff4f2] p-5 text-[#854a41] shadow-[0_14px_40px_rgba(162,84,69,0.08)]">
                  <h3 className="text-lg font-semibold">{solveMessage}</h3>
                  {validationErrors.length > 0 ? (
                    <ul className="mt-3 space-y-2 text-sm leading-7">
                      {validationErrors.map((error) => (
                        <li key={error}>{error}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}

              <div className="rounded-[1.8rem] border border-black/10 bg-[#111111] p-5 text-white shadow-[0_20px_70px_rgba(17,17,17,0.2)]">
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.28em] text-white/48">
                  Solve
                </p>
                <h3 className="mt-2 text-2xl font-semibold">
                  Generate the move list
                </h3>
                <p className="mt-3 text-sm leading-7 text-white/68">
                  CubePilot will validate the scan first. If anything is
                  impossible, you will get actionable errors instead of a broken
                  solution.
                </p>
                {faceletPreview ? (
                  <div className="mt-4 rounded-[1.2rem] border border-white/12 bg-white/6 px-4 py-3 font-mono text-xs tracking-[0.18em] text-white/65">
                    {faceletPreview}
                  </div>
                ) : null}
                <button
                  type="button"
                  className="mt-5 inline-flex w-full items-center justify-center rounded-full bg-[#f3c949] px-6 py-3.5 text-sm font-semibold text-[#342606] transition hover:bg-[#efc83c] disabled:bg-[#d1b455]"
                  disabled={isSolving || isPending || !allFacesCaptured}
                  onClick={solveCube}
                >
                  {isSolving ? "Validating cube..." : "Solve cube"}
                </button>
              </div>
            </aside>
          </section>
        ) : null}

        {stage === "guidance" && solveResult ? (
          <section className="grid gap-5 lg:grid-cols-[1.04fr_0.96fr]">
            <article className="rounded-[2.1rem] border border-black/10 bg-white/78 p-6 shadow-[0_24px_90px_rgba(20,20,20,0.08)] backdrop-blur sm:p-8">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
                    Guided solve
                  </p>
                  <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#151515]">
                    Do one move, then advance
                  </h2>
                </div>
                <div className="rounded-full border border-black/10 bg-[#f8f2e8] px-4 py-2 text-sm font-medium text-black/60">
                  Step {guideIndex + 1} of {moves.length}
                </div>
              </div>

              <div className="mt-8 overflow-hidden rounded-[1.8rem] border border-black/10 bg-[#111111] p-6 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
                <div className="text-[0.72rem] font-semibold uppercase tracking-[0.3em] text-white/45">
                  Current move
                </div>
                <div className="mt-5 text-7xl font-semibold tracking-tight sm:text-8xl">
                  {currentMove}
                </div>
                <p className="mt-5 max-w-xl text-lg leading-8 text-white/72">
                  {describeMove(currentMove)}
                </p>
                <div className="mt-8 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-[#f3c949] transition-all duration-300"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <div className="mt-4 flex items-center justify-between text-sm text-white/56">
                  <span>{guideIndex} completed</span>
                  <span>{Math.max(moves.length - guideIndex - 1, 0)} remaining</span>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  className="inline-flex items-center justify-center rounded-full border border-black/10 bg-white px-6 py-3.5 text-sm font-medium text-black/68 transition hover:border-black/20 disabled:text-black/35"
                  disabled={guideIndex === 0}
                  onClick={retreatGuide}
                >
                  Previous move
                </button>
                <button
                  type="button"
                  className="inline-flex flex-1 items-center justify-center rounded-full bg-[#111111] px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-black"
                  onClick={advanceGuide}
                >
                  {guideIndex === moves.length - 1 ? "Finish solve" : "Next move"}
                </button>
              </div>
            </article>

            <aside className="space-y-5">
              <Panel
                eyebrow="Move rail"
                title="Full algorithm"
                body="The active move is highlighted. You can use this lane to keep your place."
              >
                <div className="mt-4 flex flex-wrap gap-2">
                  {moves.map((move, index) => (
                    <button
                      key={`${move}-${index}`}
                      type="button"
                      className={cn(
                        "rounded-full border px-3 py-2 text-sm font-medium transition",
                        guideIndex === index
                          ? "border-[#111111] bg-[#111111] text-white"
                          : index < guideIndex
                            ? "border-black/10 bg-[#f8f2e8] text-black/62"
                            : "border-black/10 bg-white text-black/62 hover:border-black/20",
                      )}
                      onClick={() => setGuideIndex(index)}
                    >
                      {move}
                    </button>
                  ))}
                </div>
              </Panel>

              <Panel
                eyebrow="Reference"
                title="Cube snapshot"
                body="This is the scanned state that the solver used as input."
              >
                <CubeNetPreview faces={capturedColorFaces} className="mt-4" />
              </Panel>
            </aside>
          </section>
        ) : null}

        {stage === "complete" ? (
          <section className="grid gap-5 lg:grid-cols-[1fr_1fr]">
            <article className="rounded-[2.2rem] border border-black/10 bg-[#111111] p-6 text-white shadow-[0_30px_100px_rgba(17,17,17,0.24)] sm:p-8">
              <p className="text-[0.72rem] font-semibold uppercase tracking-[0.36em] text-white/45">
                Complete
              </p>
              <h2 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
                {moves.length === 0 ? "Your cube was already solved." : "Cube solved."}
              </h2>
              <p className="mt-5 max-w-xl text-base leading-8 text-white/70 sm:text-lg">
                {moves.length === 0
                  ? "The scan produced a solved cube state, so there were no moves to perform."
                  : `You followed ${moves.length} guided move${
                      moves.length === 1 ? "" : "s"
                    } from the validated scan.`}
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <button
                  type="button"
                  className="inline-flex items-center justify-center rounded-full bg-[#f3c949] px-6 py-3.5 text-sm font-semibold text-[#342606] transition hover:bg-[#efc83c]"
                  onClick={resetSession}
                >
                  Scan another cube
                </button>
                {moves.length > 0 ? (
                  <button
                    type="button"
                    className="inline-flex items-center justify-center rounded-full border border-white/16 bg-white/8 px-6 py-3.5 text-sm font-medium text-white/82 transition hover:bg-white/14"
                    onClick={() => setStage("guidance")}
                  >
                    Review the move list
                  </button>
                ) : null}
              </div>
            </article>

            <aside className="rounded-[2.2rem] border border-black/10 bg-white/78 p-6 shadow-[0_24px_90px_rgba(20,20,20,0.08)] backdrop-blur sm:p-8">
              <div className="mb-5">
                <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
                  Final snapshot
                </p>
                <h3 className="mt-2 text-2xl font-semibold text-[#151515]">
                  The validated cube input
                </h3>
              </div>
              <CubeNetPreview faces={capturedColorFaces} />
            </aside>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function ProgressHeader({
  completedFaceCount,
  activeFace,
}: {
  completedFaceCount: number;
  activeFace: FaceKey;
}) {
  return (
    <div className="mb-5 rounded-[1.8rem] border border-black/10 bg-white/74 p-5 shadow-[0_16px_50px_rgba(20,20,20,0.08)] backdrop-blur">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
            Scan progress
          </p>
          <h2 className="mt-2 text-2xl font-semibold tracking-tight text-[#171717]">
            {FACE_LABELS[activeFace]} face next
          </h2>
        </div>
        <div className="rounded-full border border-black/10 bg-[#f8f2e8] px-4 py-2 text-sm font-medium text-black/60">
          {completedFaceCount} of 6 faces saved
        </div>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        {SCAN_FACE_ORDER.map((face, index) => {
          const isDone = index < completedFaceCount;
          const isActive = face.key === activeFace;

          return (
            <div
              key={face.key}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-medium transition",
                isActive
                  ? "border-[#111111] bg-[#111111] text-white"
                  : isDone
                    ? "border-black/10 bg-[#f8f2e8] text-black/62"
                    : "border-black/10 bg-white text-black/42",
              )}
            >
              {face.shortTitle}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Panel({
  eyebrow,
  title,
  body,
  children,
}: {
  eyebrow: string;
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-[2rem] border border-black/10 bg-white/78 p-6 shadow-[0_24px_90px_rgba(20,20,20,0.08)] backdrop-blur">
      <p className="text-[0.72rem] font-semibold uppercase tracking-[0.32em] text-black/45">
        {eyebrow}
      </p>
      <h3 className="mt-2 text-2xl font-semibold tracking-tight text-[#151515]">
        {title}
      </h3>
      <p className="mt-3 text-sm leading-7 text-black/62">{body}</p>
      {children}
    </div>
  );
}

function StickerPalette({
  activeColor,
  onSelect,
}: {
  activeColor: CubeColor;
  onSelect: (color: CubeColor) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {(Object.keys(CUBE_COLOR_META) as CubeColor[]).map((color) => {
        const meta = CUBE_COLOR_META[color];

        return (
          <button
            key={color}
            type="button"
            className={cn(
              "rounded-[1.4rem] border px-4 py-4 text-left transition hover:-translate-y-0.5",
              activeColor === color
                ? "border-[#111111] shadow-[0_12px_28px_rgba(20,20,20,0.12)]"
                : "border-black/10 bg-white",
            )}
            style={{
              backgroundColor: meta.fill,
              color: meta.ink,
            }}
            onClick={() => onSelect(color)}
          >
            <div className="text-sm font-semibold">{meta.label}</div>
            <div className="mt-1 text-xs opacity-70">{color}</div>
          </button>
        );
      })}
    </div>
  );
}
