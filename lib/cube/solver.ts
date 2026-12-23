import "server-only";

import Cube from "cubejs";

import { buildFaceletString } from "@/lib/cube/state";
import type { CubeColor, FaceKey, SolveResponse } from "@/lib/cube/types";

let solverReady = false;

function ensureSolverReady() {
  if (!solverReady) {
    Cube.initSolver();
    solverReady = true;
  }
}

export function solveCubeFaces(faces: Record<FaceKey, CubeColor[]>): SolveResponse {
  const { errors, faceletString } = buildFaceletString(faces);

  if (errors.length > 0) {
    return {
      ok: false,
      message: "The entered cube state is incomplete or inconsistent.",
      validationErrors: errors,
      faceletString,
    };
  }

  const validationErrors = validateFaceletString(faceletString);

  if (validationErrors.length > 0) {
    return {
      ok: false,
      message: "The entered stickers do not make a solvable 3x3 cube.",
      validationErrors,
      faceletString,
    };
  }

  try {
    const cube = Cube.fromString(faceletString);

    if (cube.isSolved()) {
      return {
        ok: true,
        faceletString,
        moves: [],
      };
    }

    ensureSolverReady();

    const algorithm = cube.solve();
    const moves = algorithm
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    // Never send a sequence unless it actually solves this exact input state.
    const verification = cube.clone();
    verification.move(moves.join(" "));
    if (!verification.isSolved()) {
      throw new Error("Solver returned an incomplete solution");
    }

    return {
      ok: true,
      faceletString,
      moves,
    };
  } catch {
    return {
      ok: false,
      message: "The solver could not process this cube state.",
      validationErrors: [
        "Recheck the face orientation and any stickers that sit on cube edges or corners.",
      ],
      faceletString,
    };
  }
}

function validateFaceletString(faceletString: string) {
  const errors: string[] = [];
  const cube = Cube.fromString(faceletString);

  if (cube.asString() !== faceletString) {
    errors.push(
      "At least one corner or edge piece has an impossible color combination. Recheck adjacent stickers and face orientation.",
    );
  }

  if (!isFullPermutation(cube.cp, 8)) {
    errors.push(
      "The corner pieces do not form a valid set. One or more corner colors are likely incorrect.",
    );
  }

  if (!isFullPermutation(cube.ep, 12)) {
    errors.push(
      "The edge pieces do not form a valid set. One or more edge colors are likely incorrect.",
    );
  }

  const cornerTwist = cube.co.reduce((sum, value) => sum + value, 0);

  if (cornerTwist % 3 !== 0) {
    errors.push(
      "The cube contains a twisted corner state. This usually means one entered sticker is on the wrong face.",
    );
  }

  const edgeFlip = cube.eo.reduce((sum, value) => sum + value, 0);

  if (edgeFlip % 2 !== 0) {
    errors.push(
      "The cube contains a flipped edge state. Check the edge stickers around the front, top, and right faces.",
    );
  }

  if (cube.cornerParity() !== cube.edgeParity()) {
    errors.push(
      "The cube parity is impossible. Try checking one face and verify the face order was Front, Right, Back, Left, Up, Down.",
    );
  }

  return Array.from(new Set(errors));
}

function isFullPermutation(values: number[], expectedSize: number) {
  if (values.length !== expectedSize) {
    return false;
  }

  const seen = new Set<number>();

  for (const value of values) {
    if (!Number.isInteger(value) || value < 0 || value >= expectedSize) {
      return false;
    }

    if (seen.has(value)) {
      return false;
    }

    seen.add(value);
  }

  return seen.size === expectedSize;
}
