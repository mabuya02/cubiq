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

export function detectFaceColors(
  context: CanvasRenderingContext2D,
  squareSize: number,
) {
  const stickers: DetectedSticker[] = [];
  const cellSize = squareSize / 3;
  // Use a generous sample radius — at least 10 % of a cell, min 14 px
  const sampleRadius = Math.max(14, Math.floor(cellSize * 0.15));

  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const centerX = Math.floor(col * cellSize + cellSize / 2);
      const centerY = Math.floor(row * cellSize + cellSize / 2);
      const x = Math.max(0, centerX - sampleRadius);
      const y = Math.max(0, centerY - sampleRadius);
      const width = Math.min(sampleRadius * 2, squareSize - x);
      const height = Math.min(sampleRadius * 2, squareSize - y);
      const sample = context.getImageData(x, y, width, height);
      const rgb = getMedianRgb(sample.data);
      const color = classifyRgbColor(rgb);

      stickers.push({
        color,
        rgb,
        hex: rgbToHex(rgb),
      });
    }
  }

  return stickers;
}

export function classifyRgbColor(rgb: RgbColor): CubeColor {
  const hsv = rgbToHsv(rgb);

  // ----- Fast-path: achromatic → white -----
  if (hsv.s < 0.16 && hsv.v > 0.6) {
    return "white";
  }

  // ----- Fast-path: very dark → treat as black (closest by value) -----
  if (hsv.v < 0.18) {
    return "blue"; // darkest reference colour
  }

  let bestColor: CubeColor = "white";
  let bestScore = Number.POSITIVE_INFINITY;

  for (const [color, meta] of Object.entries(CUBE_COLOR_META) as Array<
    [CubeColor, (typeof CUBE_COLOR_META)[CubeColor]]
  >) {
    const hueDistance = circularHueDistance(hsv.h, meta.hue) / 180;
    const saturationDistance = Math.abs(hsv.s - meta.saturation);
    const valueDistance = Math.abs(hsv.v - meta.value);

    // Heavier white penalty ensures saturated colours never match white
    const whitePenalty = color === "white" ? hsv.s * 3.2 : 0;

    // Extra yellow-vs-white discrimination
    const yellowBoost =
      color === "yellow" && hsv.s > 0.4 && hsv.h >= 38 && hsv.h <= 68
        ? -0.08
        : 0;

    // Red wraps around 0/360 — give it a slight bonus when hue is in range
    const redBoost =
      color === "red" && (hsv.h <= 18 || hsv.h >= 340) && hsv.s > 0.45
        ? -0.06
        : 0;

    const score =
      hueDistance * 0.66 +
      saturationDistance * 0.2 +
      valueDistance * 0.14 +
      whitePenalty +
      yellowBoost +
      redBoost;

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
 * Median-of-channels instead of mean — much more robust against
 * edge bleed and specular highlights on glossy stickers.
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
