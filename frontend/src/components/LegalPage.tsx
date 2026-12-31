import React from "react";

export function LegalPage({
  eyebrow,
  title,
  updated,
  sections,
}: {
  eyebrow: string;
  title: string;
  updated: string;
  sections: Array<{ id?: string; title: string; body: React.ReactNode }>;
}) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">{eyebrow}</p>
      <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{title}</h1>
      <p className="mt-2 text-sm text-[#94A3B8]">Dernière mise à jour : {updated}</p>
      <div className="mt-10 space-y-8">
        {sections.map((s) => (
          <section key={s.title} id={s.id} className="scroll-mt-24">
            <h2 className="text-lg font-semibold text-[#F8FAFC]">{s.title}</h2>
            <div className="mt-3 space-y-3 text-sm leading-relaxed text-[#94A3B8] [&_code]:rounded [&_code]:bg-white/10 [&_code]:px-1 [&_code]:font-mono [&_code]:text-[#F8FAFC] [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-[#F8FAFC]">
              {s.body}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
