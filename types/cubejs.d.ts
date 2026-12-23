declare module "cubejs" {
  interface CubeState {
    center: number[];
    cp: number[];
    co: number[];
    ep: number[];
    eo: number[];
  }

  export default class Cube {
    constructor(state?: CubeState | Cube);
    center: number[];
    cp: number[];
    co: number[];
    ep: number[];
    eo: number[];
    static fromString(faceletString: string): Cube;
    static initSolver(): void;
    static inverse(algorithm: string): string;
    asString(): string;
    clone(): Cube;
    isSolved(): boolean;
    move(algorithm: string): Cube;
    solve(maxDepth?: number): string;
    cornerParity(): number;
    edgeParity(): number;
  }
}

// cubejs exposes the same model without loading its solver extension.
declare module "cubejs/lib/cube" {
  import Cube from "cubejs";
  export default Cube;
}
