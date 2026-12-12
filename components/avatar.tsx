"use client";

import { getInitials } from "@/lib/format";

interface AvatarProps {
  name: string;
  color: string;
  size?: "xs" | "sm" | "md" | "lg";
  ring?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps["size"]>, string> = {
  xs: "h-6 w-6 text-[10px]",
  sm: "h-8 w-8 text-xs",
  md: "h-10 w-10 text-sm",
  lg: "h-12 w-12 text-base",
};

export function Avatar({
  name,
  color,
  size = "md",
  ring = false,
  className = "",
}: AvatarProps) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white select-none ${SIZE_CLASSES[size]} ${
        ring ? "ring-2 ring-white dark:ring-zinc-900" : ""
      } ${className}`}
      style={{ backgroundColor: color || "#10b981" }}
      aria-label={name}
      title={name}
    >
      {getInitials(name)}
    </span>
  );
}
