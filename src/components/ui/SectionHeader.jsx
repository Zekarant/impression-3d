// En-tête commun des pages : grand titre et phrase d'introduction facultative.
// `children` : contenu affiché sous le texte (avis de pause, résumé…).
export default function SectionHeader({ title, desc, children }) {
  return (
    <header className="mb-5">
      <h1 className="atelier-display text-4xl font-bold">{title}</h1>
      {desc && <p className="mt-1 max-w-2xl text-sm text-stone-700">{desc}</p>}
      {children && <div className="mt-3">{children}</div>}
    </header>
  );
}
