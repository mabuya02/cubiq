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

export interface FaceEntry {
  colors: CubeColor[];
}

export type FaceEntryMap = Partial<Record<FaceKey, FaceEntry>>;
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
