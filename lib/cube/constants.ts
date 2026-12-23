import type { CubeColor, FaceConfig, FaceKey } from "@/lib/cube/types";

export const ENTRY_FACE_ORDER: FaceConfig[] = [
  {
    key: "F",
    title: "Front face",
    shortTitle: "Front",
    badge: "1 / 6",
    instruction: "Hold the green-centered front face toward you, with white on top.",
    orientationHint: "Keep the top layer on top.",
  },
  {
    key: "R",
    title: "Right face",
    shortTitle: "Right",
    badge: "2 / 6",
    instruction: "Turn the cube to the right without spinning it in your hands.",
    orientationHint: "The top layer should still stay on top.",
  },
  {
    key: "B",
    title: "Back face",
    shortTitle: "Back",
    badge: "3 / 6",
    instruction: "Turn one more quarter-turn to show the back face.",
    orientationHint: "Keep the same top edge pointing upward.",
  },
  {
    key: "L",
    title: "Left face",
    shortTitle: "Left",
    badge: "4 / 6",
    instruction: "Turn once more until the left face is facing you.",
    orientationHint: "Do not rotate the cube around the face you are entering.",
  },
  {
    key: "U",
    title: "Up face",
    shortTitle: "Up",
    badge: "5 / 6",
    instruction: "Tilt the cube back so the top face faces you.",
    orientationHint: "Keep the front edge closest to you.",
  },
  {
    key: "D",
    title: "Down face",
    shortTitle: "Down",
    badge: "6 / 6",
    instruction: "Tilt the cube forward so the bottom face faces you.",
    orientationHint: "Keep the front edge closest to you.",
  },
];

// Adjacent face at the top of each face-on entry grid.
export const ENTRY_TOP_COLOR: Record<FaceKey, CubeColor> = {
  F: "white", R: "white", B: "white", L: "white", U: "blue", D: "green",
};

export const SOLVER_FACE_ORDER: FaceKey[] = ["U", "R", "F", "D", "L", "B"];

export const DEFAULT_FACE_COLOR_BY_FACE: Record<FaceKey, CubeColor> = {
  F: "green",
  R: "red",
  B: "blue",
  L: "orange",
  U: "white",
  D: "yellow",
};

export const CUBE_COLOR_META: Record<
  CubeColor,
  {
    label: string;
    fill: string;
    border: string;
    ink: string;
    hue: number;
    saturation: number;
    value: number;
  }
> = {
  white: {
    label: "White",
    fill: "#f6f2e9",
    border: "#ddd4c4",
    ink: "#5d5445",
    hue: 42,
    saturation: 0.08,
    value: 0.96,
  },
  yellow: {
    label: "Yellow",
    fill: "#f3c949",
    border: "#d7a92b",
    ink: "#523f08",
    hue: 55,
    saturation: 0.81,
    value: 0.95,
  },
  red: {
    label: "Red",
    fill: "#d84a4a",
    border: "#a82c2c",
    ink: "#fff7f7",
    hue: 1,
    saturation: 0.78,
    value: 0.85,
  },
  orange: {
    label: "Orange",
    fill: "#ef8e39",
    border: "#cb6510",
    ink: "#4a2905",
    hue: 26,
    saturation: 0.86,
    value: 0.94,
  },
  blue: {
    label: "Blue",
    fill: "#3a6ed8",
    border: "#1b47a1",
    ink: "#f5f8ff",
    hue: 218,
    saturation: 0.73,
    value: 0.84,
  },
  green: {
    label: "Green",
    fill: "#38a86c",
    border: "#16734a",
    ink: "#f5fff8",
    hue: 142,
    saturation: 0.66,
    value: 0.76,
  },
};

export const FACE_LABELS: Record<FaceKey, string> = {
  F: "Front",
  R: "Right",
  B: "Back",
  L: "Left",
  U: "Up",
  D: "Down",
};

export const MOVE_FACE_LABELS: Record<FaceKey, string> = {
  F: "front",
  R: "right",
  B: "back",
  L: "left",
  U: "top",
  D: "bottom",
};
