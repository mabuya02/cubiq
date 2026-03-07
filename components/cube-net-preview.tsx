import { FACE_LABELS } from "@/lib/cube/constants";
import { cn } from "@/lib/cn";
import type { FaceColorMap, FaceKey } from "@/lib/cube/types";

import { CubeFaceGrid } from "@/components/cube-face-grid";

interface CubeNetPreviewProps {
  faces: FaceColorMap;
  className?: string;
  size?: "sm" | "md";
}

const NET_LAYOUT: Array<Array<FaceKey | null>> = [
  [null, "U", null, null],
  ["L", "F", "R", "B"],
  [null, "D", null, null],
];

export function CubeNetPreview({
  faces,
  className,
  size = "sm",
}: CubeNetPreviewProps) {
  return (
    <div className={cn("grid grid-cols-4 gap-3", className)}>
      {NET_LAYOUT.flatMap((row, rowIndex) =>
        row.map((face, columnIndex) => {
          if (!face) {
            return <div key={`${rowIndex}-${columnIndex}`} />;
          }

          return (
            <div
              key={face}
              className="rounded-[1.4rem] border border-black/10 bg-white/72 p-3 shadow-[0_12px_30px_rgba(29,28,24,0.08)] backdrop-blur"
            >
              <div className="mb-3 flex items-center justify-between">
                <span className="text-[0.7rem] font-semibold uppercase tracking-[0.26em] text-black/45">
                  {face}
                </span>
                <span className="text-sm font-medium text-black/70">
                  {FACE_LABELS[face]}
                </span>
              </div>
              <CubeFaceGrid colors={faces[face]} size={size} />
            </div>
          );
        }),
      )}
    </div>
  );
}
