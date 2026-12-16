import { BrandIcon } from "@/components/BrandIcon";
import { Button } from "@/components/ui/button";
import { INVITE_PATH, LINK_ACCOUNT_PATH } from "@/lib/site";

const NAV = [
  { href: "/#features", label: "Features" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#commands", label: "Commands" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-gold-500 bg-navy-900/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
        <a href="/" className="flex items-center gap-2.5">
          <BrandIcon />
          <span className="font-heading text-sm text-gold-100">Penta Bot</span>
        </a>

        <nav className="hidden flex-1 justify-center gap-1 md:flex">
          {NAV.map((item) => (
            <Button key={item.href} variant="ghost" size="sm" asChild>
              <a href={item.href}>{item.label}</a>
            </Button>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <Button
            variant="outline"
            size="sm"
            className="hidden sm:inline-flex"
            asChild
          >
            <a href={LINK_ACCOUNT_PATH}>Link account</a>
          </Button>
          <Button size="sm" asChild>
            <a href={INVITE_PATH}>Add to Discord</a>
          </Button>
        </div>
      </div>
    </header>
  );
}
