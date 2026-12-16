import { cls } from '../../lib/utils';

const VARIANTS = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  success: 'btn-success',
};

// Bouton de l'atelier. `icon` : un composant lucide, affiché avant le libellé.
// `href` en fait un lien qui garde l'apparence d'un bouton.
export default function Button({
  variant = 'secondary', size = 'md', icon: Icon, href, type = 'button', className, children, ...props
}) {
  const classes = cls('btn', VARIANTS[variant], size === 'sm' && 'btn-sm', className);
  const content = <>{Icon && <Icon size={16} aria-hidden="true" className="shrink-0" />}{children}</>;
  if (href) return <a href={href} className={classes} {...props}>{content}</a>;
  return <button type={type} className={classes} {...props}>{content}</button>;
}
