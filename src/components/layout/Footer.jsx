import { Cloud, HardDrive } from 'lucide-react';
import { backendName } from '../../lib/storage';
import { VIEW_LINKS } from '../../constants/views';

export default function Footer() {
  const isCloud = backendName === 'cloud';
  return (
    <footer className="mt-auto border-t border-zinc-200">
      <div className="atelier-container flex flex-wrap items-center justify-between gap-3 py-6 text-[13px] text-zinc-600">
        <span>Impression 3D · Creality K2 Combo</span>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <a className="underline underline-offset-[3px] hover:text-[var(--brand-solid)]" href={VIEW_LINKS.privacy}>Confidentialité</a>
          <a className="underline underline-offset-[3px] hover:text-[var(--brand-solid)]" href={VIEW_LINKS.orderInfo}>Modalités de commande</a>
        </div>
        <span className="flex items-center gap-1.5">
          {isCloud ? <Cloud className="h-4 w-4" aria-hidden="true" /> : <HardDrive className="h-4 w-4" aria-hidden="true" />}
          {isCloud ? 'Synchronisation cloud' : 'Stockage local'}
        </span>
      </div>
    </footer>
  );
}
