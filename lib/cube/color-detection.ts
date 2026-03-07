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
}

interface HsvColor {
  h: number;
  s: number;
  v: number;
}

/**
 * Detect the 9 sticker colors from a square canvas region.
 * Uses a multi-point voting strategy: each cell is sampled at 5 points
 * (center + 4 offsets) and the majority classification wins.
 */
export function detectFaceColors(
  context: CanvasRenderingContext2D,
  squareSize: number,
) {
  const stickers: DetectedSticker[] = [];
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

      // Gather votes from multiple sample points
      const votes: CubeColor[] = [];
      let totalR = 0, totalG = 0, totalB = 0;

      for (const { dx, dy } of offsets) {
        const sx = clamp(cx + dx, sampleRadius, squareSize - sampleRadius);
        const sy = clamp(cy + dy, sampleRadius, squareSize - sampleRadius);
        const r = Math.max(4, Math.floor(sampleRadius * 0.6));
        const data = context.getImageData(sx - r, sy - r, r * 2, r * 2);
        const rgb = getMedianRgb(data.data);
        totalR += rgb.r;
        totalG += rgb.g;
        totalB += rgb.b;
        votes.push(classifyRgbColor(rgb));
      }

      // Majority vote
      const color = majorityVote(votes);
      const avgRgb: RgbColor = {
        r: Math.round(totalR / offsets.length),
        g: Math.round(totalG / offsets.length),
        b: Math.round(totalB / offsets.length),
      };

      stickers.push({
        color,
        rgb: avgRgb,
        hex: rgbToHex(avgRgb),
      });
    }
  }

  return stickers;
}

function majorityVote(votes: CubeColor[]): CubeColor {
  const counts: Partial<Record<CubeColor, number>> = {};
  for (const v of votes) {
    counts[v] = (counts[v] ?? 0) + 1;
  }
  let best: CubeColor = votes[0];
  let bestCount = 0;
  for (const [color, count] of Object.entries(counts) as Array<[CubeColor, number]>) {
    if (count > bestCount) {
      bestCount = count;
      best = color;
    }
  }
  return best;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

export function classifyRgbColor(rgb: RgbColor): CubeColor {
  const hsv = rgbToHsv(rgb);

  // ---- Achromatic fast path → white ----
  if (hsv.s < 0.15 && hsv.v > 0.55) {
    return "white";
  }

  // ---- Very dark → closest by value ----
  if (hsv.v < 0.15) {
    return "blue";
  }

  let bestColor: CubeColor = "white";
  let bestScore = Number.POSITIVE_INFINITY;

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
        ? -0.10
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
      saturationDistance * 0.20 +
      valueDistance * 0.16 +
      whitePenalty +
      yellowBoost +
      redBoost +
      orangeBoost;

    if (score < bestScore) {
      bestScore = score;
      bestColor = color;
    }
  }

  return bestColor;
}

export function rgbToHex(rgb: RgbColor) {
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("")}`;
}

/**
 * Median per channel — robust against specular highlights and edge bleed.
 */
function getMedianRgb(data: Uint8ClampedArray): RgbColor {
  const pixels = data.length / 4;
  if (pixels <= 1) {
    return { r: data[0], g: data[1], b: data[2] };
  }

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];

  for (let i = 0; i < data.length; i += 4) {
    rs.push(data[i]);
    gs.push(data[i + 1]);
    bs.push(data[i + 2]);
  }

  return {
    r: median(rs),
    g: median(gs),
    b: median(bs),
  };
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
