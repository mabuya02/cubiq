import { CUBE_COLOR_META } from "@/lib/cube/constants";
import type { CubeColor } from "@/lib/cube/types";

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface DetectedSticker {
  color: CubeColor;
  rgb: RgbColor;
  hex: string;
  confidence: number;
  uniformity: number;
}

export interface FaceDetectionResult {
  stickers: DetectedSticker[];
  isConfidentFace: boolean;
  hint: string | null;
  diagnostics: {
    averageConfidence: number;
    averageUniformity: number;
    strongSeamSegments: number;
    verticalStrongSeams: number;
    horizontalStrongSeams: number;
    averageSeamContrast: number;
  };
}

interface HsvColor {
  h: number;
  s: number;
  v: number;
}

interface PatchStats {
  deviation: number;
  hsv: HsvColor;
  rgb: RgbColor;
}

interface RankedColor {
  color: CubeColor;
  confidence: number;
  score: number;
}

interface InternalSticker extends DetectedSticker {
  hsv: HsvColor;
}

interface SeamMetrics {
  averageContrast: number;
  horizontalStrongSegments: number;
  strongSegments: number;
  verticalStrongSegments: number;
}

/**
 * Detect the 9 sticker colors from a square canvas region.
 * Sampling alone is not enough, so detection also validates that the sampled
 * square actually looks like a 3×3 cube face with visible sticker seams.
 */
export function detectFaceColors(
  context: CanvasRenderingContext2D,
  squareSize: number,
): FaceDetectionResult {
  const frame = context.getImageData(0, 0, squareSize, squareSize);
  const stickers: InternalSticker[] = [];
  const cellSize = squareSize / 3;
  const sampleRadius = Math.max(10, Math.floor(cellSize * 0.12));

  // Sample offsets relative to cell center (center + 4 compass points)
  const offsets = [
    { dx: 0, dy: 0 },
    { dx: -sampleRadius, dy: 0 },
    { dx: sampleRadius, dy: 0 },
    { dx: 0, dy: -sampleRadius },
    { dx: 0, dy: sampleRadius },
  ];

  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const cx = Math.floor(col * cellSize + cellSize / 2);
      const cy = Math.floor(row * cellSize + cellSize / 2);

      const votes: RankedColor[] = [];
      const sampleStats: PatchStats[] = [];
      let totalR = 0;
      let totalG = 0;
      let totalB = 0;

      for (const { dx, dy } of offsets) {
        const sx = clamp(cx + dx, sampleRadius, squareSize - sampleRadius);
        const sy = clamp(cy + dy, sampleRadius, squareSize - sampleRadius);
        const patchRadius = Math.max(4, Math.floor(sampleRadius * 0.6));
        const patch = getRegionStats(
          frame.data,
          squareSize,
          sx - patchRadius,
          sy - patchRadius,
          patchRadius * 2,
          patchRadius * 2,
        );

        sampleStats.push(patch);
        totalR += patch.rgb.r;
        totalG += patch.rgb.g;
        totalB += patch.rgb.b;
        votes.push(rankRgbColor(patch.rgb));
      }

      const avgRgb: RgbColor = {
        r: Math.round(totalR / offsets.length),
        g: Math.round(totalG / offsets.length),
        b: Math.round(totalB / offsets.length),
      };
      const { color, confidence } = pickStickerColor(votes, sampleStats);
      const uniformity =
        sampleStats.reduce((sum, patch) => sum + patch.deviation, 0) /
        sampleStats.length;

      stickers.push({
        color,
        confidence,
        hex: rgbToHex(avgRgb),
        hsv: rgbToHsv(avgRgb),
        rgb: avgRgb,
        uniformity,
      });
    }
  }

  const seamMetrics = evaluateSeams(frame.data, squareSize, cellSize, stickers);
  const averageConfidence =
    stickers.reduce((sum, sticker) => sum + sticker.confidence, 0) /
    stickers.length;
  const averageUniformity =
    stickers.reduce((sum, sticker) => sum + sticker.uniformity, 0) /
    stickers.length;
  const uniformCells = stickers.filter((sticker) => sticker.uniformity < 0.14)
    .length;

  const isConfidentFace =
    seamMetrics.strongSegments >= 7 &&
    seamMetrics.verticalStrongSegments >= 3 &&
    seamMetrics.horizontalStrongSegments >= 3 &&
    seamMetrics.averageContrast >= 0.14 &&
    averageConfidence >= 0.52 &&
    uniformCells >= 5;

  return {
    diagnostics: {
      averageConfidence,
      averageSeamContrast: seamMetrics.averageContrast,
      averageUniformity,
      horizontalStrongSeams: seamMetrics.horizontalStrongSegments,
      strongSeamSegments: seamMetrics.strongSegments,
      verticalStrongSeams: seamMetrics.verticalStrongSegments,
    },
    hint: isConfidentFace
      ? null
      : buildDetectionHint({
          averageConfidence,
          seamMetrics,
          uniformCells,
        }),
    isConfidentFace,
    stickers: stickers.map((sticker) => ({
      color: sticker.color,
      confidence: sticker.confidence,
      hex: sticker.hex,
      rgb: sticker.rgb,
      uniformity: sticker.uniformity,
    })),
  };
}

function buildDetectionHint({
  averageConfidence,
  seamMetrics,
  uniformCells,
}: {
  averageConfidence: number;
  seamMetrics: SeamMetrics;
  uniformCells: number;
}) {
  if (
    seamMetrics.strongSegments < 7 ||
    seamMetrics.verticalStrongSegments < 3 ||
    seamMetrics.horizontalStrongSegments < 3
  ) {
    return "Cube face not detected. Center one full face and line its sticker gaps up with the grid.";
  }

  if (averageConfidence < 0.52) {
    return "The colors are unclear. Move closer and reduce glare before holding still.";
  }

  if (uniformCells < 5) {
    return "Keep the cube face flat to the camera and avoid covering it with your hand.";
  }

  return "Hold the full face inside the guide until the grid locks in.";
}

function evaluateSeams(
  frameData: Uint8ClampedArray,
  frameSize: number,
  cellSize: number,
  stickers: InternalSticker[],
): SeamMetrics {
  const seamThickness = Math.max(5, Math.floor(cellSize * 0.09));
  const seamInset = Math.max(8, Math.floor(cellSize * 0.18));
  let strongSegments = 0;
  let verticalStrongSegments = 0;
  let horizontalStrongSegments = 0;
  let totalContrast = 0;
  let totalSegments = 0;

  for (let row = 0; row < 3; row += 1) {
    for (let boundary = 1; boundary < 3; boundary += 1) {
      const left = stickers[row * 3 + boundary - 1];
      const right = stickers[row * 3 + boundary];
      const seam = getRegionStats(
        frameData,
        frameSize,
        boundary * cellSize - seamThickness / 2,
        row * cellSize + seamInset,
        seamThickness,
        cellSize - seamInset * 2,
      );
      const contrast = seamContrast(left, right, seam);
      totalContrast += contrast;
      totalSegments += 1;

      if (isStrongSeam(left, right, seam, contrast)) {
        strongSegments += 1;
        verticalStrongSegments += 1;
      }
    }
  }

  for (let col = 0; col < 3; col += 1) {
    for (let boundary = 1; boundary < 3; boundary += 1) {
      const top = stickers[(boundary - 1) * 3 + col];
      const bottom = stickers[boundary * 3 + col];
      const seam = getRegionStats(
        frameData,
        frameSize,
        col * cellSize + seamInset,
        boundary * cellSize - seamThickness / 2,
        cellSize - seamInset * 2,
        seamThickness,
      );
      const contrast = seamContrast(top, bottom, seam);
      totalContrast += contrast;
      totalSegments += 1;

      if (isStrongSeam(top, bottom, seam, contrast)) {
        strongSegments += 1;
        horizontalStrongSegments += 1;
      }
    }
  }

  return {
    averageContrast: totalSegments === 0 ? 0 : totalContrast / totalSegments,
    horizontalStrongSegments,
    strongSegments,
    verticalStrongSegments,
  };
}

function seamContrast(a: InternalSticker, b: InternalSticker, seam: PatchStats) {
  const neighborValue = (a.hsv.v + b.hsv.v) / 2;
  return neighborValue - seam.hsv.v;
}

function isStrongSeam(
  a: InternalSticker,
  b: InternalSticker,
  seam: PatchStats,
  contrast: number,
) {
  const neighborValue = (a.hsv.v + b.hsv.v) / 2;
  const neighborSaturation = (a.hsv.s + b.hsv.s) / 2;
  const saturationDrop = Math.max(0, neighborSaturation - seam.hsv.s);
  const seamScore = contrast * 0.82 + saturationDrop * 0.18 - seam.deviation * 0.12;

  return (
    contrast > 0.12 &&
    seamScore > 0.12 &&
    seam.hsv.v < neighborValue - 0.08
  );
}

function pickStickerColor(votes: RankedColor[], patches: PatchStats[]) {
  const tally: Partial<
    Record<CubeColor, { confidenceSum: number; count: number }>
  > = {};

  for (const vote of votes) {
    const bucket = tally[vote.color] ?? { confidenceSum: 0, count: 0 };
    bucket.count += 1;
    bucket.confidenceSum += vote.confidence;
    tally[vote.color] = bucket;
  }

  let winner = votes[0]?.color ?? "white";
  let winnerCount = -1;
  let winnerConfidenceSum = -1;

  for (const [color, bucket] of Object.entries(tally) as Array<
    [CubeColor, { confidenceSum: number; count: number }]
  >) {
    if (
      bucket.count > winnerCount ||
      (bucket.count === winnerCount &&
        bucket.confidenceSum > winnerConfidenceSum)
    ) {
      winner = color;
      winnerCount = bucket.count;
      winnerConfidenceSum = bucket.confidenceSum;
    }
  }

  const agreement = winnerCount / Math.max(votes.length, 1);
  const patchUniformity =
    patches.reduce((sum, patch) => sum + patch.deviation, 0) / patches.length;
  const normalizedConfidence =
    winnerConfidenceSum / Math.max(winnerCount, 1);

  return {
    color: winner,
    confidence: clamp01(
      normalizedConfidence * 0.7 + agreement * 0.3 - patchUniformity * 0.18,
    ),
  };
}

function getRegionStats(
  frameData: Uint8ClampedArray,
  frameSize: number,
  x: number,
  y: number,
  width: number,
  height: number,
): PatchStats {
  const x0 = clamp(Math.floor(x), 0, frameSize - 1);
  const y0 = clamp(Math.floor(y), 0, frameSize - 1);
  const x1 = clamp(Math.ceil(x + width), x0 + 1, frameSize);
  const y1 = clamp(Math.ceil(y + height), y0 + 1, frameSize);
  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  for (let py = y0; py < y1; py += 1) {
    for (let px = x0; px < x1; px += 1) {
      const index = (py * frameSize + px) * 4;
      rs.push(frameData[index]);
      gs.push(frameData[index + 1]);
      bs.push(frameData[index + 2]);
    }
  }

  const rgb = {
    r: median(rs),
    g: median(gs),
    b: median(bs),
  };

  let deviation = 0;
  for (let index = 0; index < rs.length; index += 1) {
    deviation +=
      Math.abs(rs[index] - rgb.r) +
      Math.abs(gs[index] - rgb.g) +
      Math.abs(bs[index] - rgb.b);
  }

  return {
    deviation: deviation / Math.max(rs.length * 255 * 3, 1),
    hsv: rgbToHsv(rgb),
    rgb,
  };
}

function rankRgbColor(rgb: RgbColor): RankedColor {
  const hsv = rgbToHsv(rgb);

  // ---- Achromatic fast path → white ----
  if (hsv.s < 0.15 && hsv.v > 0.55) {
    return { color: "white", confidence: 0.9, score: 0.04 };
  }

  // ---- Very dark → closest by value ----
  if (hsv.v < 0.15) {
    return { color: "blue", confidence: 0.22, score: 0.8 };
  }

  let bestColor: CubeColor = "white";
  let bestScore = Number.POSITIVE_INFINITY;
  let secondScore = Number.POSITIVE_INFINITY;

  for (const [color, meta] of Object.entries(CUBE_COLOR_META) as Array<
    [CubeColor, (typeof CUBE_COLOR_META)[CubeColor]]
  >) {
    const hueDistance = circularHueDistance(hsv.h, meta.hue) / 180;
    const saturationDistance = Math.abs(hsv.s - meta.saturation);
    const valueDistance = Math.abs(hsv.v - meta.value);

    // Strong white penalty for saturated samples
    const whitePenalty = color === "white" ? hsv.s * 3.5 : 0;

    // Yellow boost when clearly saturated and in yellow hue range
    const yellowBoost =
      color === "yellow" && hsv.s > 0.35 && hsv.h >= 35 && hsv.h <= 70
        ? -0.1
        : 0;

    // Red lives near 0/360 — boost when appropriate
    const redBoost =
      color === "red" && (hsv.h <= 20 || hsv.h >= 335) && hsv.s > 0.4
        ? -0.08
        : 0;

    // Orange boost to separate from red
    const orangeBoost =
      color === "orange" && hsv.h >= 12 && hsv.h <= 38 && hsv.s > 0.5
        ? -0.06
        : 0;

    const score =
      hueDistance * 0.64 +
      saturationDistance * 0.2 +
      valueDistance * 0.16 +
      whitePenalty +
      yellowBoost +
      redBoost +
      orangeBoost;

    if (score < bestScore) {
      secondScore = bestScore;
      bestScore = score;
      bestColor = color;
    } else if (score < secondScore) {
      secondScore = score;
    }
  }

  const normalizedScore = 1 - clamp01(bestScore / 0.85);
  const margin = clamp01((secondScore - bestScore) / 0.32);

  return {
    color: bestColor,
    confidence: clamp01(normalizedScore * 0.68 + margin * 0.32),
    score: bestScore,
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function clamp01(value: number) {
  return clamp(value, 0, 1);
}

export function classifyRgbColor(rgb: RgbColor): CubeColor {
  return rankRgbColor(rgb).color;
}

export function rgbToHex(rgb: RgbColor) {
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

function median(values: number[]): number {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return values.length % 2 !== 0
    ? values[mid]
    : Math.round((values[mid - 1] + values[mid]) / 2);
}

function rgbToHsv(rgb: RgbColor): HsvColor {
  const red = rgb.r / 255;
  const green = rgb.g / 255;
  const blue = rgb.b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;

  let hue = 0;

  if (delta !== 0) {
    if (max === red) {
      hue = ((green - blue) / delta) % 6;
    } else if (max === green) {
      hue = (blue - red) / delta + 2;
    } else {
      hue = (red - green) / delta + 4;
    }
  }

  hue = Math.round(hue * 60);
  if (hue < 0) {
    hue += 360;
  }

  const saturation = max === 0 ? 0 : delta / max;

  return {
    h: hue,
    s: saturation,
    v: max,
  };
}

function circularHueDistance(a: number, b: number) {
  const direct = Math.abs(a - b);
  return Math.min(direct, 360 - direct);
}
