import { BrandIcon } from "@/components/BrandIcon";
import { GoldDivider } from "@/components/GoldDivider";
import { DEVELOPER, GITHUB_URL, RIOT_NOTICE } from "@/lib/site";

const LINKS = [
  { href: "/privacy", label: "Privacy policy" },
  { href: "/terms", label: "Terms of service" },
  { href: GITHUB_URL, label: "GitHub" },
];

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-gold-500 bg-navy-900">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-10">
        <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
          <a href="/" className="flex items-center gap-2">
            <BrandIcon className="size-6" />
            <span className="font-heading text-xs text-gold-100">
              Penta Bot
            </span>
          </a>
          <nav className="flex gap-6 text-sm">
            {LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="text-muted-foreground transition-colors hover:text-gold-100"
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
        <GoldDivider />
        <p className="text-center text-xs leading-5 text-muted-foreground/80">
          {RIOT_NOTICE}
        </p>
        <p className="text-center text-xs text-muted-foreground/60">
          © {new Date().getFullYear()} {DEVELOPER}
        </p>
      </div>
    </footer>
  );
}
