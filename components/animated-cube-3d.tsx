"use client";

import { useEffect, useRef, useState } from "react";
import { CUBE_COLOR_META } from "@/lib/cube/constants";
import { getStickerIndex, isCubieInLayer, isOnFace, parseMoveSpec, type Vec3 } from "@/lib/cube/geometry";
import { faceKeys, type CubeColor, type FaceKey } from "@/lib/cube/types";

interface AnimatedCube3DProps {
  cubeStates: Record<FaceKey, CubeColor[]>[];
  moves: string[];
  currentMoveIndex: number;
  size?: number;
  className?: string;
}
const POSITIONS: Vec3[] = [];
for (let x = -1; x <= 1; x++) {
  for (let y = -1; y <= 1; y++) {
    for (let z = -1; z <= 1; z++) {
      if (x || y || z) POSITIONS.push([x,y,z]);
    }
  }
}
const FACE_ROTATION: Record<FaceKey,string> = {
  F:"", B:"rotateY(180deg)", R:"rotateY(90deg)", L:"rotateY(-90deg)",
  U:"rotateX(90deg)", D:"rotateX(-90deg)",
};

// The parent keys each move/replay, so a new turn always starts from its own
// precomputed state. Navigation cancels the previous animation on unmount.
export function AnimatedCube3D({cubeStates,moves,currentMoveIndex,size=210,className}: AnimatedCube3DProps) {
  const move = parseMoveSpec(moves[currentMoveIndex]);
  const [settled,setSettled] = useState(!move);
  const layerRef = useRef<HTMLDivElement>(null);
  const [drag,setDrag] = useState({x:0,y:0});
  const pointer = useRef({active:false,x:0,y:0,baseX:0,baseY:0});
  const sceneRef = useRef<HTMLDivElement>(null);
  const dragFrame = useRef<number | null>(null);
  const pendingDrag = useRef({x:0,y:0});
  const before = cubeStates[Math.max(0,currentMoveIndex)] ?? cubeStates[0];
  const after = cubeStates[currentMoveIndex+1] ?? before;
  const faces = settled ? after : before;
  const cubieSize = size / 3.04;
  const unit = cubieSize * 1.02;
  const angle = move?.angle ?? 0;
  const axis = move?.axis ?? "z";
  const duration = move?.turns === 2 ? 1100 : 850;

  useEffect(() => {
    const layer = layerRef.current;
    if (!layer) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const animation = layer.animate([
      {transform:`rotate${axis.toUpperCase()}(0deg)`},
      {transform:`rotate${axis.toUpperCase()}(${angle}deg)`},
    ], {duration:reduced.matches ? 0 : duration, delay:reduced.matches ? 0 : 220, easing:"cubic-bezier(0.4, 0, 0.2, 1)", fill:"forwards"});
    // Swapping the whole moving layer removes its transform and installs the
    // final colors in the same React commit: no reverse rotation or color flash.
    animation.onfinish = () => setSettled(true);
    const onMotionChange = () => { if (reduced.matches) animation.finish(); };
    const onVisibilityChange = () => {
      if (animation.playState === "finished") return;
      if (document.hidden) animation.pause(); else animation.play();
    };
    reduced.addEventListener("change",onMotionChange);
    document.addEventListener("visibilitychange",onVisibilityChange);
    onVisibilityChange();
    return () => {
      animation.onfinish = null;
      animation.cancel();
      reduced.removeEventListener("change",onMotionChange);
      document.removeEventListener("visibilitychange",onVisibilityChange);
    };
  }, [angle,axis,duration]);

  useEffect(() => () => { if (dragFrame.current !== null) cancelAnimationFrame(dragFrame.current); }, []);

  function renderCubie(position: Vec3) {
    const [x,y,z] = position;
    return <div key={position.join(":")} className="playback-cubie" style={{width:cubieSize,height:cubieSize,marginLeft:-cubieSize/2,marginTop:-cubieSize/2,transform:`translate3d(${x*unit}px,${-y*unit}px,${z*unit}px)`}}>
      {faceKeys.map(face => {
        const color = isOnFace(face,position) ? faces[face][getStickerIndex(face,position)] : null;
        return <div key={face} className={`playback-face playback-face--${face}`} style={{transform:`${FACE_ROTATION[face]} translateZ(${cubieSize/2}px)`}}>
          {color && <div className="playback-sticker" style={{backgroundColor:CUBE_COLOR_META[color].fill}}>
            {getStickerIndex(face,position) === 4 && <span style={{color:CUBE_COLOR_META[color].ink}}>{face}</span>}
          </div>}
        </div>;
      })}
    </div>;
  }
  const turning = !settled && move;
  return <div className={`playback-cube ${className ?? ""}`} style={{width:size*1.65,height:size*1.65}}
    onPointerDown={event => {
      pointer.current = {active:true,x:event.clientX,y:event.clientY,baseX:drag.x,baseY:drag.y};
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={event => {
      if (!pointer.current.active) return;
      pendingDrag.current = {
        x:Math.max(-65,Math.min(65,pointer.current.baseX-(event.clientY-pointer.current.y)*.3)),
        y:pointer.current.baseY+(event.clientX-pointer.current.x)*.3,
      };
      if (dragFrame.current !== null) return;
      dragFrame.current = requestAnimationFrame(() => { setDrag(pendingDrag.current); dragFrame.current = null; });
    }}
    onPointerUp={() => { pointer.current.active = false; }}
    onPointerCancel={() => { pointer.current.active = false; }}
    role="img" aria-label={move ? `Cube demonstrating ${moves[currentMoveIndex]}` : "Cube preview"}>
    <div ref={sceneRef} className="playback-scene" style={{transform:`rotateX(${-24+drag.x}deg) rotateY(${-34+drag.y}deg)`}}>
      <div className="playback-layer" key={settled ? "settled" : "stationary"}>
        {POSITIONS.filter(position => !turning || !isCubieInLayer(position,turning)).map(renderCubie)}
      </div>
      {turning && <div ref={layerRef} className="playback-layer" key="turning">
        {POSITIONS.filter(position => isCubieInLayer(position,turning)).map(renderCubie)}
      </div>}
    </div>
  </div>;
}
