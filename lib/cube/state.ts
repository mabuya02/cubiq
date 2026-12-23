// The client needs move mechanics only; solver initialization stays on the server.
import Cube from "cubejs/lib/cube";

import {
  CUBE_COLOR_META,
  DEFAULT_FACE_COLOR_BY_FACE,
  MOVE_FACE_LABELS,
  ENTRY_FACE_ORDER,
  SOLVER_FACE_ORDER,
} from "@/lib/cube/constants";
import { cubeColors, faceKeys } from "@/lib/cube/types";
import type {
  CubeColor,
  FaceEntryMap,
  FaceColorMap,
  FaceKey,
} from "@/lib/cube/types";

const CLOCKWISE_ROTATION = [6, 3, 0, 7, 4, 1, 8, 5, 2];
const COUNTER_CLOCKWISE_ROTATION = [2, 5, 8, 1, 4, 7, 0, 3, 6];
const FACE_COLOR_BY_SOLVER_FACE: Record<FaceKey, CubeColor> = {
  U: DEFAULT_FACE_COLOR_BY_FACE.U,
  R: DEFAULT_FACE_COLOR_BY_FACE.R,
  F: DEFAULT_FACE_COLOR_BY_FACE.F,
  D: DEFAULT_FACE_COLOR_BY_FACE.D,
  L: DEFAULT_FACE_COLOR_BY_FACE.L,
  B: DEFAULT_FACE_COLOR_BY_FACE.B,
};

/**
 * Apply a single move notation (e.g., "R", "U'", "F2") to a complete cube state.
 * Returns a new state with the move applied.
 */
export function applyMove(
  faces: Record<FaceKey, CubeColor[]>,
  move: string
): Record<FaceKey, CubeColor[]> {
  if (!move.trim()) {
    return faces;
  }

  return applyMoves(faces, [move]);
}

/**
 * Apply multiple moves in sequence
 */
export function applyMoves(
  faces: Record<FaceKey, CubeColor[]>,
  moves: string[]
): Record<FaceKey, CubeColor[]> {
  if (moves.length === 0) {
    return Object.fromEntries(
      faceKeys.map((face) => [face, faces[face].slice()]),
    ) as Record<FaceKey, CubeColor[]>;
  }

  const { errors, faceletString } = buildFaceletString(faces);

  if (errors.length > 0) {
    return faces;
  }

  const cube = Cube.fromString(faceletString);
  cube.move(moves.join(" "));

  return parseFaceletString(cube.asString());
}

/** Build a playback timeline with one validation and one mutable cube instance. */
export function buildMoveStates(
  faces: Record<FaceKey, CubeColor[]>,
  moves: string[],
): Record<FaceKey, CubeColor[]>[] {
  const initial = Object.fromEntries(
    faceKeys.map((face) => [face, faces[face].slice()]),
  ) as Record<FaceKey, CubeColor[]>;
  const states = [initial];
  if (moves.length === 0) return states;

  const { errors, faceletString } = buildFaceletString(faces);
  if (errors.length > 0) {
    return Array.from({ length: moves.length + 1 }, () => initial);
  }

  const cube = Cube.fromString(faceletString);
  for (const move of moves) {
    if (move.trim()) cube.move(move);
    states.push(parseFaceletString(cube.asString()));
  }
  return states;
}

export function createManualFaceDraft(face: FaceKey, existing?: CubeColor[]) {
  if (existing?.length === 9) {
    return existing.slice();
  }

  // Prefill with the center color; the user matches the outer stickers to their cube.
  const centerColor = DEFAULT_FACE_COLOR_BY_FACE[face];
  return Array.from({ length: 9 }, () => centerColor);
}

export function createSolvedCubeFaces() {
  return faceKeys.reduce(
    (faces, face) => ({
      ...faces,
      [face]: Array.from({ length: 9 }, () => DEFAULT_FACE_COLOR_BY_FACE[face]),
    }),
    {} as Record<FaceKey, CubeColor[]>,
  );
}

export function rotateFaceColors(
  colors: CubeColor[],
  direction: "cw" | "ccw",
) {
  const lookup =
    direction === "cw" ? CLOCKWISE_ROTATION : COUNTER_CLOCKWISE_ROTATION;

  return lookup.map((index) => colors[index]);
}

export function replaceStickerColor(
  colors: CubeColor[],
  index: number,
  color: CubeColor,
) {
  return colors.map((current, currentIndex) =>
    currentIndex === index ? color : current,
  );
}

export function getCompletedFaceCount(faces: FaceEntryMap) {
  return ENTRY_FACE_ORDER.filter((face) => faces[face.key]?.colors.length === 9)
    .length;
}

export function getEnteredColorFaces(faces: FaceEntryMap): FaceColorMap {
  return Object.fromEntries(
    faceKeys
      .filter((face) => faces[face]?.colors.length === 9)
      .map((face) => [face, faces[face]?.colors.slice()]),
  ) as FaceColorMap;
}

export function isCompleteFaceMap(
  faces: FaceColorMap,
): faces is Record<FaceKey, CubeColor[]> {
  return faceKeys.every((face) => faces[face]?.length === 9);
}

export function getNextEntryFace(
  faces: FaceEntryMap,
  currentFace: FaceKey | null = null,
) {
  const startIndex =
    currentFace === null
      ? -1
      : ENTRY_FACE_ORDER.findIndex((face) => face.key === currentFace);

  for (let index = startIndex + 1; index < ENTRY_FACE_ORDER.length; index += 1) {
    const nextFace = ENTRY_FACE_ORDER[index];

    if (!faces[nextFace.key]) {
      return nextFace.key;
    }
  }

  return null;
}

export function getCubeColorCounts(faces: FaceColorMap) {
  const counts = Object.fromEntries(
    cubeColors.map((color) => [color, 0]),
  ) as Record<CubeColor, number>;

  for (const face of faceKeys) {
    for (const color of faces[face] ?? []) {
      counts[color] += 1;
    }
  }

  return counts;
}

export function buildFaceletString(faces: Record<FaceKey, CubeColor[]>) {
  const errors: string[] = [];
  const colorCounts = getCubeColorCounts(faces);
  const centerColorToFace: Partial<Record<CubeColor, FaceKey>> = {};

  for (const [color, count] of Object.entries(colorCounts) as Array<
    [CubeColor, number]
  >) {
    if (count !== 9) {
      errors.push(
        `${CUBE_COLOR_META[color].label} appears ${count} times. Each cube color must appear exactly 9 times.`,
      );
    }
  }

  for (const face of faceKeys) {
    const centerColor = faces[face][4];

    if (centerColorToFace[centerColor]) {
      errors.push(
        `The ${CUBE_COLOR_META[centerColor].label.toLowerCase()} center appears on more than one face.`,
      );
      continue;
    }

    centerColorToFace[centerColor] = face;
  }

  for (const color of cubeColors) {
    if (!centerColorToFace[color]) {
      errors.push(
        `${CUBE_COLOR_META[color].label} is missing from the six center stickers.`,
      );
    }
  }

  const faceletString = SOLVER_FACE_ORDER.flatMap((face) =>
    faces[face].map((color) => centerColorToFace[color] ?? "?"),
  ).join("");

  return {
    centerColorToFace,
    errors,
    faceletString,
  };
}

function parseFaceletString(faceletString: string): Record<FaceKey, CubeColor[]> {
  const stickers = faceletString.split("");

  return Object.fromEntries(
    SOLVER_FACE_ORDER.map((face, faceIndex) => {
      const start = faceIndex * 9;
      const colors = stickers.slice(start, start + 9).map((sticker) => {
        if (!faceKeys.includes(sticker as FaceKey)) {
          throw new Error(`Unknown facelet sticker "${sticker}"`);
        }

        return FACE_COLOR_BY_SOLVER_FACE[sticker as FaceKey];
      });

      return [face, colors];
    }),
  ) as Record<FaceKey, CubeColor[]>;
}

export function describeMove(move: string) {
  const face = move.charAt(0) as FaceKey;
  const modifier = move.slice(1);
  const faceLabel = MOVE_FACE_LABELS[face];

  if (!faceLabel) {
    return "Follow the highlighted cube move.";
  }

  if (modifier === "'") {
    return `Rotate the ${faceLabel} face counterclockwise.`;
  }

  if (modifier === "2") {
    return `Rotate the ${faceLabel} face 180 degrees.`;
  }

  return `Rotate the ${faceLabel} face clockwise.`;
}
