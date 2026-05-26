import { Cloud, HardDrive } from 'lucide-react';
import { backendName } from '../../lib/storage';

export default function Footer() {
  const isCloud = backendName === 'cloud';
  return (
    <footer className="max-w-5xl mx-auto px-5 sm:px-8 py-6 mt-8 border-t border-zinc-200">
      <div className="text-[11px] font-mono tracking-wider text-zinc-400 flex flex-wrap items-center justify-between gap-2">
        <span>CREALITY K2 COMBO · IMPRESSION 3D INTERNE</span>
        <span className="flex items-center gap-1.5">
          {isCloud ? <Cloud className="w-3.5 h-3.5" /> : <HardDrive className="w-3.5 h-3.5" />}
          {isCloud ? 'SYNC CLOUD' : 'STOCKAGE LOCAL'} · v2.0
        </span>
      </div>
    </footer>
  );
}
