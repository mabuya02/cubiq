"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

type Vec3 = readonly [number, number, number];
type Face = "front" | "back" | "right" | "left" | "top" | "bottom";
type Pose = "cube" | "open" | "robot" | "wave" | "waveBack";
const FACES: Face[] = ["front", "back", "right", "left", "top", "bottom"];
const COLORS: Record<Face, string> = {
  front: "#38a86c", back: "#3a6ed8", right: "#d84a4a",
  left: "#ef8e39", top: "#f6f2e9", bottom: "#f3c949",
};
const POSITIONS: Vec3[] = [];
for (let x = -1; x <= 1; x++) {
  for (let y = -1; y <= 1; y++) {
    for (let z = -1; z <= 1; z++) POSITIONS.push([x, y, z]);
  }
}
const ROBOT: Vec3[] = [
  [-.55,-6.2,0],[.55,-6.2,0],[-.55,-5.1,0],[.55,-5.1,0],
  [0,-4,0],[-2.5,-2.9,0],[-1.1,-2.9,0],[0,-2.9,0],[1.1,-2.9,0],[2.5,-2.9,0],
  [-2.5,-1.8,0],[-1.1,-1.8,0],[0,-1.8,0],[1.1,-1.8,0],[2.5,-1.8,0],
  [-2.5,-.7,0],[-1.1,-.7,0],[0,-.7,0],[1.1,-.7,0],[2.5,-.7,0],
  [0,.4,0],[-.7,1.5,0],[-.7,2.6,0],[-.7,3.7,0],[.7,1.5,0],[.7,2.6,0],[.7,3.7,0],
];
// Every body part and the camera share one clock. Holds separate each transition.
const SEQUENCE: { offset: number; pose: Pose }[] = [
  {offset:0,pose:"cube"},{offset:.22,pose:"cube"},
  {offset:.31,pose:"open"},{offset:.35,pose:"open"},
  {offset:.45,pose:"robot"},{offset:.51,pose:"robot"},
  {offset:.57,pose:"wave"},{offset:.62,pose:"waveBack"},
  {offset:.67,pose:"wave"},{offset:.72,pose:"waveBack"},
  {offset:.78,pose:"robot"},{offset:.83,pose:"robot"},
  {offset:.90,pose:"open"},{offset:.98,pose:"cube"},{offset:1,pose:"cube"},
];
const EASE = "cubic-bezier(0.45, 0, 0.2, 1)";
const FACE_ROTATION: Record<Face, string> = {
  front:"", back:"rotateY(180deg)", right:"rotateY(90deg)",
  left:"rotateY(-90deg)", top:"rotateX(90deg)", bottom:"rotateX(-90deg)",
};
function sticker([x,y,z]: Vec3, face: Face) {
  return (face === "front" && z === 1) || (face === "back" && z === -1) ||
    (face === "right" && x === 1) || (face === "left" && x === -1) ||
    (face === "top" && y === -1) || (face === "bottom" && y === 1);
}
function transform(index: number, pose: Pose, unit: number) {
  if (pose === "cube" || pose === "open") {
    const [x,y,z] = POSITIONS[index];
    const spread = pose === "open" ? 1.55 : 1;
    return `translate3d(${x*unit*spread}px,${y*unit*spread}px,${z*unit*spread}px) rotateZ(0deg) scale(1)`;
  }
  const spacing = unit * .49;
  let [x,y] = ROBOT[index];
  const z = ROBOT[index][2];
  let angle = 0;
  if ((pose === "wave" || pose === "waveBack") && [9,14,19].includes(index)) {
    // Rotate the entire arm around its shoulder, keeping the joints connected.
    angle = pose === "wave" ? -142 : -116;
    const radians = angle * Math.PI / 180;
    const dy = y + 2.9;
    x = 2.5 - dy * Math.sin(radians);
    y = -2.9 + dy * Math.cos(radians);
  }
  return `translate3d(${x*spacing}px,${(y+1.25)*spacing}px,${z*spacing}px) rotateZ(${angle}deg) scale(.51)`;
}
function view(pose: Pose) {
  if (pose === "cube") return "rotateX(-23deg) rotateY(32deg)";
  if (pose === "open") return "rotateX(-12deg) rotateY(16deg)";
  return "rotateX(-3deg) rotateY(-8deg)";
}

export function HeroCube({size = 240, className}: {size?: number; className?: string}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const cubieRefs = useRef<(HTMLDivElement | null)[]>([]);
  const playbackRef = useRef<((paused: boolean) => void) | null>(null);
  const [paused, setPaused] = useState(false);
  const cubieSize = size / 3.04;
  const unit = cubieSize * 1.02;

  useEffect(() => {
    const scene = sceneRef.current;
    const root = rootRef.current;
    if (!scene || !root || !scene.animate) return;
    const options = {duration:18000, iterations:Infinity, fill:"both" as const};
    const animations = cubieRefs.current.flatMap((element,index) => element ? [element.animate(
      SEQUENCE.map(({offset,pose}) => ({offset, transform:transform(index,pose,unit), easing:EASE})), options,
    )] : []);
    animations.push(scene.animate(SEQUENCE.map(({offset,pose}) => ({offset,transform:view(pose),easing:EASE})), options));
    // Explicit shared start time prevents small timing differences between cubies.
    const startTime = document.timeline.currentTime;
    for (const animation of animations) animation.startTime = startTime;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let userPaused = false;
    const sync = () => {
      const shouldPause = userPaused || !visible || document.hidden || reducedMotion.matches;
      for (const animation of animations) {
        if (shouldPause) animation.pause();
        else animation.play();
        if (reducedMotion.matches) animation.currentTime = 0;
      }
    };
    playbackRef.current = (value) => { userPaused = value; sync(); };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    observer.observe(root);
    reducedMotion.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer.disconnect();
      reducedMotion.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
      animations.forEach(animation => animation.cancel());
      playbackRef.current = null;
    };
  }, [unit]);

  useEffect(() => { playbackRef.current?.(paused); }, [paused, unit]);

  return (
    <div ref={rootRef} className={cn("hero-object",className)}>
      <div className="hero-object-shadow" aria-hidden="true" />
      <div className="hero-object-viewport" role="img" aria-label="A colorful cube that unfolds into a friendly waving robot">
        <div ref={sceneRef} className="hero-object-scene" style={{width:size,height:size,transform:view("cube")}}>
          {POSITIONS.map((position,index) => (
            <div key={index} ref={element => { cubieRefs.current[index] = element; }} className="hero-object-cubie"
              style={{width:cubieSize,height:cubieSize,marginLeft:-cubieSize/2,marginTop:-cubieSize/2,transform:transform(index,"cube",unit)}}>
              {FACES.map(face => (
                <div key={face} className={`hero-object-face hero-object-face--${face}`}
                  style={{transform:`${FACE_ROTATION[face]} translateZ(${cubieSize/2}px)`}}>
                  {sticker(position,face) && <div className="hero-object-sticker" style={{backgroundColor:COLORS[face]}} />}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <button type="button" className="hero-motion-control" onClick={() => setPaused(value => !value)} aria-pressed={paused}>
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
          {paused ? <path d="m5 3 7 5-7 5V3Z" fill="currentColor" /> : <path d="M5 3v10M11 3v10" stroke="currentColor" strokeWidth="2" />}
        </svg>
        {paused ? "Play animation" : "Pause animation"}
      </button>
    </div>
  );
}
