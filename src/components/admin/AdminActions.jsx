import Button from '../ui/Button';
import Menu from '../ui/Menu';

// Actions d'une carte : au plus deux boutons visibles, le reste dans le menu « ⋯ ».
// `primary` : [{ label, icon, onClick, disabled, title, emphasis }] ; le dernier est mis
// en avant sauf si l'un d'eux porte `emphasis`. `secondary` : actions du menu ({ danger }).
export default function AdminActions({ primary = [], secondary = [], children }) {
  const highlighted = primary.some(a => a.emphasis) ? primary.findIndex(a => a.emphasis) : primary.length - 1;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {primary.map((a, i) => (
        <Button key={a.label} variant={i === highlighted ? 'primary' : 'secondary'} icon={a.icon}
          disabled={a.disabled} title={a.title} onClick={a.onClick}>
          {a.label}
        </Button>
      ))}
      <Menu items={secondary} />
    </div>
  );
}
