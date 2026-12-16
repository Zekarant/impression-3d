// En-tête commun des pages : grand titre et phrase d'introduction facultative.
// `children` : contenu affiché sous le texte (avis de pause, résumé…).
export default function SectionHeader({ title, desc, children }) {
  return (
    <header className="mb-6">
      <h1 className="atelier-display text-3xl font-semibold sm:text-4xl">{title}</h1>
      {desc && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-zinc-600">{desc}</p>}
      {children && <div className="mt-3">{children}</div>}
    </header>
  );
}
