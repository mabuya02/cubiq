import {
  CUBE_COLOR_META,
  DEFAULT_FACE_COLOR_BY_FACE,
  MOVE_FACE_LABELS,
  SCAN_FACE_ORDER,
  SOLVER_FACE_ORDER,
} from "@/lib/cube/constants";
import { cubeColors, faceKeys } from "@/lib/cube/types";
import type {
  CubeColor,
  FaceCaptureMap,
  FaceColorMap,
  FaceKey,
} from "@/lib/cube/types";

const CLOCKWISE_ROTATION = [6, 3, 0, 7, 4, 1, 8, 5, 2];
const COUNTER_CLOCKWISE_ROTATION = [2, 5, 8, 1, 4, 7, 0, 3, 6];

/**
 * Defines how edges rotate when a face is turned clockwise.
 * Each entry maps: [adjacentFace, [index0, index1, index2]]
 * The indices are the stickers that touch the rotating face.
 */
const EDGE_CYCLES: Record<FaceKey, Array<[FaceKey, [number, number, number]]>> = {
  U: [["B", [2, 1, 0]], ["R", [2, 1, 0]], ["F", [2, 1, 0]], ["L", [2, 1, 0]]],
  D: [["F", [6, 7, 8]], ["R", [6, 7, 8]], ["B", [6, 7, 8]], ["L", [6, 7, 8]]],
  F: [["U", [6, 7, 8]], ["R", [0, 3, 6]], ["D", [2, 1, 0]], ["L", [8, 5, 2]]],
  B: [["U", [2, 1, 0]], ["L", [0, 3, 6]], ["D", [6, 7, 8]], ["R", [8, 5, 2]]],
  R: [["U", [8, 5, 2]], ["B", [0, 3, 6]], ["D", [8, 5, 2]], ["F", [8, 5, 2]]],
  L: [["U", [0, 3, 6]], ["F", [0, 3, 6]], ["D", [0, 3, 6]], ["B", [8, 5, 2]]],
};

/**
 * Apply a single move notation (e.g., "R", "U'", "F2") to a complete cube state.
 * Returns a new state with the move applied.
 */
export function applyMove(
  faces: Record<FaceKey, CubeColor[]>,
  move: string
): Record<FaceKey, CubeColor[]> {
  const faceKey = move.charAt(0) as FaceKey;
  const modifier = move.slice(1);

  if (!faceKeys.includes(faceKey)) {
    return faces;
  }

  // Determine number of clockwise quarter turns
  let turns = 1;
  if (modifier === "'") turns = 3; // counter-clockwise = 3 clockwise
  if (modifier === "2") turns = 2;

  const result = { ...faces };
  for (const key of faceKeys) {
    result[key] = [...faces[key]];
  }

  for (let t = 0; t < turns; t++) {
    // Rotate the face itself
    result[faceKey] = rotateFaceColors(result[faceKey], "cw");

    // Rotate the edges
    const cycle = EDGE_CYCLES[faceKey];
    const temp: CubeColor[] = [];

    // Store the first edge (will be overwritten)
    const [firstFace, firstIndices] = cycle[0];
    for (const idx of firstIndices) {
      temp.push(result[firstFace][idx]);
    }

    // Shift edges: 0 <- 3, 3 <- 2, 2 <- 1
    for (let i = 0; i < cycle.length - 1; i++) {
      const [toFace, toIndices] = cycle[i];
      const [fromFace, fromIndices] = cycle[i + 1];
      const newColors = [...result[toFace]];
      for (let j = 0; j < 3; j++) {
        newColors[toIndices[j]] = result[fromFace][fromIndices[j]];
      }
      result[toFace] = newColors;
    }

    // Last edge gets the saved first
    const [lastFace, lastIndices] = cycle[cycle.length - 1];
    const newColors = [...result[lastFace]];
    for (let j = 0; j < 3; j++) {
      newColors[lastIndices[j]] = temp[j];
    }
    result[lastFace] = newColors;
  }

  return result;
}

/**
 * Apply multiple moves in sequence
 */
export function applyMoves(
  faces: Record<FaceKey, CubeColor[]>,
  moves: string[]
): Record<FaceKey, CubeColor[]> {
  return moves.reduce((state, move) => applyMove(state, move), faces);
}

export function createManualFaceDraft(face: FaceKey, existing?: CubeColor[]) {
  if (existing?.length === 9) {
    return existing.slice();
  }

  // Start with the correct center color pre-filled, others need to be entered
  const centerColor = DEFAULT_FACE_COLOR_BY_FACE[face];
  return Array.from({ length: 9 }, (_, i) => i === 4 ? centerColor : centerColor);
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

export function getCompletedFaceCount(faces: FaceCaptureMap) {
  return SCAN_FACE_ORDER.filter((face) => faces[face.key]?.colors.length === 9)
    .length;
}

export function getCapturedColorFaces(faces: FaceCaptureMap): FaceColorMap {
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

export function getNextScanFace(
  faces: FaceCaptureMap,
  currentFace: FaceKey | null = null,
) {
  const startIndex =
    currentFace === null
      ? -1
      : SCAN_FACE_ORDER.findIndex((face) => face.key === currentFace);

  for (let index = startIndex + 1; index < SCAN_FACE_ORDER.length; index += 1) {
    const nextFace = SCAN_FACE_ORDER[index];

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
