import type { ReactNode } from "react";
import { GoldDivider } from "@/components/GoldDivider";
import { PageShell } from "@/components/PageShell";
import { CONTACT_EMAIL, DEVELOPER } from "@/lib/site";

export interface LegalSection {
  heading: string;
  body: ReactNode;
}

interface LegalDocumentProps {
  title: string;
  effectiveDate: string;
  sections: LegalSection[];
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

// Shared layout for the privacy policy and terms of service pages.
export function LegalDocument({
  title,
  effectiveDate,
  sections,
}: LegalDocumentProps) {
  return (
    <PageShell>
      <article className="mx-auto max-w-3xl px-4 pt-14">
        <header className="text-center">
          <p className="font-heading text-xs text-teal-200">Penta Bot</p>
          <h1 className="font-heading text-gilded mt-3 text-3xl sm:text-4xl">
            {title}
          </h1>
          <dl className="mt-6 flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm text-muted-foreground">
            <div className="flex gap-1.5">
              <dt>Effective</dt>
              <dd className="text-gold-100">{effectiveDate}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Developer</dt>
              <dd className="text-gold-100">{DEVELOPER}</dd>
            </div>
            <div className="flex gap-1.5">
              <dt>Contact</dt>
              <dd>
                <a
                  href={`mailto:${CONTACT_EMAIL}`}
                  className="text-teal-200 hover:underline"
                >
                  {CONTACT_EMAIL}
                </a>
              </dd>
            </div>
          </dl>
          <GoldDivider className="mx-auto mt-8 max-w-sm" />
        </header>

        <div className="frame mt-10 rounded-lg bg-navy-900/80 p-6 sm:p-10">
          <ol className="space-y-10">
            {sections.map((section, i) => (
              <li key={section.heading} id={slug(section.heading)}>
                <h2 className="font-heading flex items-baseline gap-3 text-sm text-gold-200">
                  <span className="text-gold-400">{i + 1}.</span>
                  {section.heading}
                </h2>
                <div className="mt-4 space-y-4 text-sm leading-7 text-muted-foreground [&_a]:text-teal-200 [&_a:hover]:underline [&_code]:rounded-sm [&_code]:bg-navy-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-teal-100 [&_h3]:font-semibold [&_h3]:text-gold-100 [&_strong]:text-gold-100 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ul]:marker:text-gold-400">
                  {section.body}
                </div>
              </li>
            ))}
          </ol>
        </div>
      </article>
    </PageShell>
  );
}
