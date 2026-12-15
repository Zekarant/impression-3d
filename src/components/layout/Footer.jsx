import { Cloud, HardDrive } from 'lucide-react';
import { backendName } from '../../lib/storage';
import { VIEW_LINKS } from '../../constants/views';

export default function Footer() {
  const isCloud = backendName === 'cloud';
  return (
    <footer className="atelier-container mt-auto">
      <div className="border-t border-stone-300 py-6 text-[11px] font-mono text-stone-600 flex flex-wrap items-center justify-between gap-2">
        <span>Impression 3D · Creality K2 Combo</span>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <a className="underline underline-offset-2 hover:text-violet-800" href={VIEW_LINKS.privacy}>Confidentialité</a>
          <a className="underline underline-offset-2 hover:text-violet-800" href={VIEW_LINKS.orderInfo}>Modalités de commande</a>
        </div>
        <span className="flex items-center gap-1.5">
          {isCloud ? <Cloud className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
          {isCloud ? 'Synchronisation cloud' : 'Stockage local'}
        </span>
      </div>
    </footer>
  );
}
