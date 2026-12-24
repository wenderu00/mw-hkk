import type { Metadata } from "next";
import { BrowserOnly } from "@/components/app/browser-only";
import { PageSkeleton } from "@/components/app/page-skeleton";
import { SettingsView } from "@/components/settings/settings-view";
import { SectionTitle } from "@/components/ui/section-title";
import meta from "@/public/data/meta.json";

export const metadata: Metadata = { title: "Ajustes" };

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-12">
      <BrowserOnly fallback={<PageSkeleton />}>
        <SettingsView />
      </BrowserOnly>
      <section className="grid gap-6 border-t border-line pt-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <SectionTitle size="sm">Créditos</SectionTitle>
        <div className="flex max-w-measure flex-col gap-4 text-base text-ink-soft">
          <p>
            As frases vêm do Tatoeba e o dicionário, do JMdict, do grupo EDRDG. Os significados em português e parte das traduções foram feitos por IA para este
            app e podem ter erros. Os níveis do JLPT são uma estimativa: a prova não publica listas oficiais. A seleção de frases e palavras deste app é uma
            obra derivada, sob CC-BY-SA 4.0.
          </p>
          <ul className="flex flex-col gap-2">
            {meta.sources.map((source) => (
              <li key={source.name}>
                <a href={source.url} className="text-accent-text underline underline-offset-4">
                  {source.name}
                </a>
                , {source.license}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
