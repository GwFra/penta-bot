import { cn } from "@/lib/utils";

// The site's logo, from web/public. The 32px file covers standard screens;
// the 128px one stays sharp on high-density displays.
export function BrandIcon({ className }: { className?: string }) {
  return (
    <img
      src="/aram-icon-cutout-transparent-32.png"
      srcSet="/aram-icon-cutout-transparent-32.png 1x, /aram-icon-cutout-transparent-128.png 4x"
      alt=""
      width={32}
      height={32}
      className={cn("size-8", className)}
    />
  );
}
