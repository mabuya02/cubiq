import { CUBE_COLOR_META } from "@/lib/cube/constants";
import { cn } from "@/lib/cn";
import type { CubeColor, FaceKey } from "@/lib/cube/types";

/**
 * Index mapping to align grid display with 3D cube viewing angle.
 * Maps visual position (0-8) to data index.
 * Standard grid: 0 1 2 / 3 4 5 / 6 7 8
 */
const FACE_INDEX_MAP: Record<FaceKey, number[]> = {
  F: [0, 1, 2, 3, 4, 5, 6, 7, 8], // No change
  R: [2, 5, 8, 1, 4, 7, 0, 3, 6], // Rotate 90° CW
  B: [8, 7, 6, 5, 4, 3, 2, 1, 0], // Rotate 180°
  L: [6, 3, 0, 7, 4, 1, 8, 5, 2], // Rotate 90° CCW
  U: [0, 1, 2, 3, 4, 5, 6, 7, 8], // No change
  D: [6, 7, 8, 3, 4, 5, 0, 1, 2], // Flip vertically
};

interface CubeFaceGridProps {
  colors?: CubeColor[];
  size?: "sm" | "md" | "lg";
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  className?: string;
  disabled?: boolean;
  lockedIndices?: number[];
  face?: FaceKey;
}

const SIZE_STYLES = {
  sm: "gap-1",
  md: "gap-1.5",
  lg: "gap-2",
};

const CELL_STYLES = {
  sm: "h-8 w-8 rounded-[0.7rem] md:h-10 md:w-10",
  md: "h-11 w-11 rounded-[0.9rem] md:h-12 md:w-12",
  lg: "h-16 w-16 rounded-[1rem] md:h-[4.5rem] md:w-[4.5rem] lg:h-20 lg:w-20",
};

export function CubeFaceGrid({
  colors,
  size = "md",
  selectedIndex = null,
  onSelect,
  className,
  disabled = false,
  lockedIndices = [],
  face = "F",
}: CubeFaceGridProps) {
  const interactive = Boolean(onSelect) && !disabled;
  const indexMap = FACE_INDEX_MAP[face];

  return (
    <div
      className={cn(
        "grid grid-cols-3 border border-white/10 bg-white/5 rounded-xl p-1.5",
        SIZE_STYLES[size],
        className,
      )}
    >
      {Array.from({ length: 9 }, (_, visualIndex) => {
        const dataIndex = indexMap[visualIndex];
        const color = colors?.[dataIndex];
        const meta = color ? CUBE_COLOR_META[color] : null;
        const isLocked = lockedIndices.includes(dataIndex);
        const isSelected = selectedIndex === dataIndex;
        const sharedClassName = cn(
          "border transition-transform duration-150",
          CELL_STYLES[size],
          interactive && !isLocked && "cursor-pointer hover:-translate-y-0.5",
          isLocked && "opacity-80",
          isSelected &&
            "ring-2 ring-[#f3c949] ring-offset-2 ring-offset-transparent",
        );
        const style = meta
          ? {
              backgroundColor: meta.fill,
              borderColor: meta.border,
              color: meta.ink,
            }
          : {
              backgroundColor: "rgba(255,255,255,0.06)",
              borderColor: "rgba(255,255,255,0.1)",
              color: "#ffffff",
            };

        if (!interactive || isLocked) {
          return <div key={visualIndex} className={sharedClassName} style={style} />;
        }

        return (
          <button
            key={visualIndex}
            type="button"
            className={sharedClassName}
            style={style}
            onClick={() => onSelect?.(dataIndex)}
            aria-label={`Sticker ${dataIndex + 1}${meta ? `, ${meta.label}` : ""}`}
          />
        );
      })}
    </div>
  );
}
