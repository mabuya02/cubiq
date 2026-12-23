import type { FaceKey } from "@/lib/cube/types";

// World coordinates: x right, y up, z front. Facelets are row-major when
// looking straight at that face (U has B above it; D has F above it).
export type Vec3 = readonly [number, number, number];
export type Axis = "x" | "y" | "z";
export interface MoveSpec {
  face: FaceKey;
  axis: Axis;
  layer: -1 | 1;
  angle: number;
  turns: 1 | 2;
}
export function getStickerIndex(face: FaceKey, [x,y,z]: Vec3) {
  switch (face) {
    case "F": return (1-y)*3 + x+1;
    case "B": return (1-y)*3 + 1-x;
    case "R": return (1-y)*3 + 1-z;
    case "L": return (1-y)*3 + z+1;
    case "U": return (z+1)*3 + x+1;
    case "D": return (1-z)*3 + x+1;
  }
}
export function isOnFace(face: FaceKey, [x,y,z]: Vec3) {
  switch (face) {
    case "F": return z === 1;
    case "B": return z === -1;
    case "R": return x === 1;
    case "L": return x === -1;
    case "U": return y === 1;
    case "D": return y === -1;
  }
}
export function parseMoveSpec(move?: string): MoveSpec | null {
  if (!move || !/^[URFDLB](2|')?$/.test(move)) return null;
  const face = move[0] as FaceKey;
  const turns = move.endsWith("2") ? 2 : 1;
  const direction = move.endsWith("'") ? -1 : 1;
  // CSS uses downward y; clockwise is viewed directly at the turning face.
  const specs: Record<FaceKey, [Axis, -1 | 1, number]> = {
    F:["z",1,90], B:["z",-1,-90], R:["x",1,90],
    L:["x",-1,-90], U:["y",1,-90], D:["y",-1,90],
  };
  const [axis,layer,angle] = specs[face];
  return {face,axis,layer,angle:angle*turns*direction,turns};
}
export function isCubieInLayer(position: Vec3, move: MoveSpec) {
  return position[{x:0,y:1,z:2}[move.axis]] === move.layer;
}
