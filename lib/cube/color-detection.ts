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
  const sampleRadius = Math.max(8, Math.floor(squareSize * 0.05));

  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const centerX = Math.floor(col * cellSize + cellSize / 2);
      const centerY = Math.floor(row * cellSize + cellSize / 2);
      const x = Math.max(0, centerX - sampleRadius);
      const y = Math.max(0, centerY - sampleRadius);
      const width = Math.min(sampleRadius * 2, squareSize - x);
      const height = Math.min(sampleRadius * 2, squareSize - y);
      const sample = context.getImageData(x, y, width, height);
      const rgb = getAverageRgb(sample.data);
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

  if (hsv.s < 0.22 && hsv.v > 0.62) {
    return "white";
  }

  let bestColor: CubeColor = "white";
  let bestScore = Number.POSITIVE_INFINITY;

  for (const [color, meta] of Object.entries(CUBE_COLOR_META) as Array<
    [CubeColor, (typeof CUBE_COLOR_META)[CubeColor]]
  >) {
    const hueDistance = circularHueDistance(hsv.h, meta.hue) / 180;
    const saturationDistance = Math.abs(hsv.s - meta.saturation);
    const valueDistance = Math.abs(hsv.v - meta.value);
    const whitePenalty = color === "white" ? hsv.s * 2.6 : 0;
    const score =
      hueDistance * 0.68 +
      saturationDistance * 0.2 +
      valueDistance * 0.12 +
      whitePenalty;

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

function getAverageRgb(data: Uint8ClampedArray): RgbColor {
  let r = 0;
  let g = 0;
  let b = 0;
  const pixels = data.length / 4;

  for (let index = 0; index < data.length; index += 4) {
    r += data[index];
    g += data[index + 1];
    b += data[index + 2];
  }

  return {
    r: Math.round(r / pixels),
    g: Math.round(g / pixels),
    b: Math.round(b / pixels),
  };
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
