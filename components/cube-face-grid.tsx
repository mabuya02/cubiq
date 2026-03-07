import { CUBE_COLOR_META } from "@/lib/cube/constants";
import { cn } from "@/lib/cn";
import type { CubeColor } from "@/lib/cube/types";

interface CubeFaceGridProps {
  colors?: CubeColor[];
  size?: "sm" | "md" | "lg";
  selectedIndex?: number | null;
  onSelect?: (index: number) => void;
  className?: string;
  disabled?: boolean;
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
}: CubeFaceGridProps) {
  const interactive = Boolean(onSelect) && !disabled;

  return (
    <div
      className={cn(
        "grid grid-cols-3 border border-black/10 bg-black/5 p-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.7)]",
        SIZE_STYLES[size],
        className,
      )}
    >
      {Array.from({ length: 9 }, (_, index) => {
        const color = colors?.[index];
        const meta = color ? CUBE_COLOR_META[color] : null;
        const sharedClassName = cn(
          "border transition-transform duration-150",
          CELL_STYLES[size],
          interactive && "cursor-pointer hover:-translate-y-0.5",
          selectedIndex === index &&
            "ring-2 ring-[#111111] ring-offset-2 ring-offset-transparent",
        );
        const style = meta
          ? {
              backgroundColor: meta.fill,
              borderColor: meta.border,
              color: meta.ink,
            }
          : {
              backgroundColor: "rgba(255,255,255,0.34)",
              borderColor: "rgba(0,0,0,0.08)",
              color: "#111111",
            };

        if (!interactive) {
          return <div key={index} className={sharedClassName} style={style} />;
        }

        return (
          <button
            key={index}
            type="button"
            className={sharedClassName}
            style={style}
            onClick={() => onSelect?.(index)}
            aria-label={`Sticker ${index + 1}${meta ? `, ${meta.label}` : ""}`}
          />
        );
      })}
    </div>
  );
}
