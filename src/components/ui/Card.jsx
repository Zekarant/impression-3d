import { cls } from '../../lib/utils';

// Surface blanche bordée. `as` choisit la balise (article, section…).
export default function Card({ as: Tag = 'div', className, children, ...props }) {
  return <Tag className={cls('card', className)} {...props}>{children}</Tag>;
}
