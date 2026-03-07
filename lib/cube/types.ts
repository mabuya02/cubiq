export const cubeColors = [
  "white",
  "yellow",
  "red",
  "orange",
  "blue",
  "green",
] as const;

export type CubeColor = (typeof cubeColors)[number];

export const faceKeys = ["F", "R", "B", "L", "U", "D"] as const;

export type FaceKey = (typeof faceKeys)[number];

export interface StickerDetection {
  color: CubeColor;
  confidence: number;
  hex: string;
}

export interface FaceCapture {
  colors: CubeColor[];
  stickers?: StickerDetection[];
  imageDataUrl?: string;
}

export type FaceCaptureMap = Partial<Record<FaceKey, FaceCapture>>;
export type FaceColorMap = Partial<Record<FaceKey, CubeColor[]>>;

export interface FaceConfig {
  key: FaceKey;
  title: string;
  shortTitle: string;
  badge: string;
  instruction: string;
  orientationHint: string;
}

export interface SolveSuccess {
  ok: true;
  faceletString: string;
  moves: string[];
}

export interface SolveFailure {
  ok: false;
  message: string;
  validationErrors: string[];
  faceletString?: string;
}

export type SolveResponse = SolveSuccess | SolveFailure;
