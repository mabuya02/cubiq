import { NextResponse } from "next/server";

import { cubeColors, faceKeys } from "@/lib/cube/types";
import { solveCubeFaces } from "@/lib/cube/solver";
import type { CubeColor, FaceKey, SolveFailure } from "@/lib/cube/types";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { faces?: unknown };
    const parsedFaces = parseFacePayload(body.faces);

    if (!parsedFaces) {
      return NextResponse.json(
        createFailure(
          "The solve request is missing one or more cube faces.",
          [
            "Send the six entered faces as 3x3 arrays using the keys F, R, B, L, U, and D.",
          ],
        ),
        { status: 400 },
      );
    }

    const result = solveCubeFaces(parsedFaces);

    return NextResponse.json(result, {
      status: result.ok ? 200 : 422,
    });
  } catch {
    return NextResponse.json(
      createFailure("The solve request body could not be read.", [
        "Submit JSON with a faces object that contains six arrays of nine sticker colors each.",
      ]),
      { status: 400 },
    );
  }
}

function parseFacePayload(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const faces = payload as Record<string, unknown>;
  const parsed = {} as Record<FaceKey, CubeColor[]>;

  for (const face of faceKeys) {
    const stickers = faces[face];

    if (!Array.isArray(stickers) || stickers.length !== 9) {
      return null;
    }

    if (
      !stickers.every(
        (color): color is CubeColor =>
          typeof color === "string" &&
          cubeColors.includes(color as CubeColor),
      )
    ) {
      return null;
    }

    parsed[face] = stickers.slice();
  }

  return parsed;
}

function createFailure(
  message: string,
  validationErrors: string[],
): SolveFailure {
  return {
    ok: false,
    message,
    validationErrors,
  };
}
