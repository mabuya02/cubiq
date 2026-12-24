import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import ts from 'typescript';
const requirePackage = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();
// Compile the real TS modules in-memory, including @/ aliases. No test-only
// implementation of the grid, state conversion, or solver is substituted.
function load(relative) {
  const base = path.join(root, relative);
  const file = ['.ts', '.tsx'].map(ext => base + ext).find(fs.existsSync);
  if (cache.has(file)) return cache.get(file);
  const source = fs.readFileSync(file, 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  }});
  const compiledModule = { exports: {} };
  cache.set(file, compiledModule.exports);
  new Function('require', 'module', 'exports', outputText)(name => {
    // The server-only marker is enforced by Next, not Node's test process.
    if (name === 'server-only') return {};
    return name.startsWith('@/') ? load(name.slice(2)) : requirePackage(name);
  }, compiledModule, compiledModule.exports);
  return compiledModule.exports;
}
const state = load('lib/cube/state');
const geometry = load('lib/cube/geometry');
const { CubeFaceGrid } = load('components/cube-face-grid');
const { solveCubeFaces } = load('lib/cube/solver');
const { faceKeys } = load('lib/cube/types');
const scramble = ['R','U',"R'","U'",'F2','L',"D'",'B2'];
const solved = state.createSolvedCubeFaces();
const scrambled = state.applyMoves(solved, scramble);
const turns = faceKeys.flatMap(face => [face, face+"'", face+'2']);

// Standard face-on row-major coordinates, independent of renderer helpers.
function position(face, index) {
  const r = Math.floor(index/3), c = index%3;
  return ({F:[c-1,1-r,1], B:[1-c,1-r,-1], R:[1,1-r,1-c],
    L:[-1,1-r,c-1], U:[c-1,1,r-1], D:[c-1,-1,1-r]})[face];
}
const normals = {F:[0,0,1], B:[0,0,-1], R:[1,0,0], L:[-1,0,0], U:[0,1,0], D:[0,-1,0]};
function rotateCss(world, axis, degrees) {
  const [x,y,z] = [world[0],-world[1],world[2]];
  const c = Math.round(Math.cos(degrees*Math.PI/180)), s = Math.round(Math.sin(degrees*Math.PI/180));
  const result = axis === 'x' ? [x,c*y-s*z,s*y+c*z] : axis === 'y' ? [c*x+s*z,y,-s*x+c*z] : [c*x-s*y,s*x+c*y,z];
  return [result[0],-result[1],result[2]].map(value => value || 0);
}
function renderedMove(faces, notation) {
  const spec = geometry.parseMoveSpec(notation);
  const result = Object.fromEntries(faceKeys.map(face => [face, Array(9)]));
  for (const face of faceKeys) for (let i=0;i<9;i++) {
    let p = position(face,i), normal = normals[face];
    if (geometry.isCubieInLayer(p,spec)) {
      p = rotateCss(p,spec.axis,spec.angle);
      normal = rotateCss(normal,spec.axis,spec.angle);
    }
    const targetFace = faceKeys.find(key => normals[key].every((n,i) => n === normal[i]));
    const targetIndex = Array.from({length:9},(_,i)=>i).find(i => position(targetFace,i).every((n,j)=>n===p[j]));
    result[targetFace][targetIndex] = faces[face][i];
  }
  return result;
}

test('all six manual grids store the face exactly as the user sees it', () => {
  const entered = state.createSolvedCubeFaces();
  for (const face of faceKeys) {
    const grid = CubeFaceGrid({face,colors:scrambled[face],lockedIndices:[4],onSelect:index=>{ entered[face][index]=scrambled[face][visualIndex]; }});
    let visualIndex = 0;
    // onSelect is called below while visualIndex identifies the visible cell.
    for (const cell of grid.props.children) {
      if (visualIndex !== 4) cell.props.onClick();
      visualIndex++;
    }
  }
  assert.deepEqual(entered,scrambled);
  const solution = solveCubeFaces(entered);
  assert.equal(solution.ok,true,JSON.stringify(solution));
  assert.deepEqual(state.applyMoves(entered,solution.moves),solved);
});

test('all 54 rendered sticker coordinates agree with face-on input', () => {
  for(const face of faceKeys) for(let i=0;i<9;i++) {
    assert.equal(geometry.getStickerIndex(face,position(face,i)),i,`${face}${i}`);
    assert.equal(geometry.isOnFace(face,position(face,i)),true);
  }
});

test('all 18 CSS layer turns agree with the solver, including top and bottom', () => {
  for(const move of turns) assert.deepEqual(renderedMove(scrambled,move),state.applyMove(scrambled,move),move);
});

test('a full solution also solves the independently rotated visual cube', () => {
  const solution=solveCubeFaces(scrambled);
  assert.equal(solution.ok,true);
  assert.deepEqual(solution.moves.reduce(renderedMove,scrambled),solved);
});

test('timeline snapshots agree with moves and leave inputs unchanged', () => {
  const input=structuredClone(scrambled);
  const timeline=state.buildMoveStates(input,turns);
  let expected=input;
  for(let i=0;i<turns.length;i++) { expected=state.applyMove(expected,turns[i]); assert.deepEqual(timeline[i+1],expected); }
  assert.deepEqual(input,scrambled);
  assert.notEqual(timeline[0].F,input.F);
});

test('the solver still rejects an impossible single flipped edge', () => {
  const invalid=structuredClone(solved);
  [invalid.U[7],invalid.F[1]]=[invalid.F[1],invalid.U[7]];
  assert.equal(solveCubeFaces(invalid).ok,false);
});
