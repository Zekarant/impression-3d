import { Palette, Layers } from 'lucide-react';
import { PRESET_COLORS, MAX_MULTI_COLORS } from '../../constants/colors';
import { cls } from '../../lib/utils';

export default function ColorPicker({ mode, mono, multi, onChangeMode, onChangeMono, onChangeMulti }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <ModeBtn active={mode === 'mono'} onClick={() => onChangeMode('mono')}>
          <span className="w-3.5 h-3.5 rounded-full border border-current inline-block" />
          MONOCHROME
        </ModeBtn>
        <ModeBtn active={mode === 'multi'} onClick={() => onChangeMode('multi')}>
          <Layers className="w-3.5 h-3.5" />
          MULTI-COULEURS
        </ModeBtn>
      </div>

      {mode === 'mono' ? (
        <Swatches
          selectedHexes={mono ? [mono.name] : []}
          onPick={(c) => onChangeMono(c)}
        />
      ) : (
        <>
          <Swatches
            selectedHexes={multi.map(c => c.name)}
            onPick={(c) => {
              const idx = multi.findIndex(x => x.name === c.name);
              if (idx !== -1) onChangeMulti(multi.filter(x => x.name !== c.name));
              else if (multi.length < MAX_MULTI_COLORS) onChangeMulti([...multi, c]);
            }}
            showOrder
            maxReached={multi.length >= MAX_MULTI_COLORS}
          />
          <div className="text-xs text-zinc-500 font-mono">
            {multi.length === 0
              ? 'Aucune couleur sélectionnée'
              : `${multi.length}/${MAX_MULTI_COLORS} : ${multi.map(c => c.name).join(' → ')}`}
          </div>
        </>
      )}

      {mode === 'mono' && mono && (
        <div className="text-xs text-zinc-500 font-mono">Sélection : {mono.name}</div>
      )}
    </div>
  );
}

function ModeBtn({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cls(
        'px-3 py-2.5 rounded-lg text-xs font-mono tracking-wider transition flex items-center justify-center gap-2 border',
        active
          ? 'border-transparent text-white'
          : 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300',
      )}
      style={active ? {
        background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
        boxShadow: '0 2px 8px rgba(124, 58, 237, 0.25)',
      } : {}}
    >
      {children}
    </button>
  );
}

function Swatches({ selectedHexes, onPick, showOrder, maxReached }) {
  return (
    <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
      {PRESET_COLORS.map((c) => {
        const idx = selectedHexes.indexOf(c.name);
        const selected = idx !== -1;
        const disabled = !selected && maxReached;
        return (
          <button
            key={c.name}
            type="button"
            onClick={() => !disabled && onPick(c)}
            disabled={disabled}
            title={c.name + (disabled ? ' (max atteint)' : '')}
            className={cls(
              'relative h-9 rounded-md transition-all',
              selected ? 'ring-2 ring-violet-600 ring-offset-2 ring-offset-white scale-105 z-10' : 'ring-1 ring-zinc-300',
              disabled && 'opacity-30 cursor-not-allowed',
            )}
            style={{
              background: c.hex || 'repeating-linear-gradient(45deg, #fff, #fff 4px, #ddd 4px, #ddd 8px)',
            }}
          >
            {c.hex === null && !selected && (
              <Palette className="w-3.5 h-3.5 absolute inset-0 m-auto text-zinc-700" />
            )}
            {selected && showOrder && (
              <span
                className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full text-[10px] font-mono font-bold flex items-center justify-center text-white border-2 border-white"
                style={{ background: 'var(--brand-solid)' }}
              >
                {idx + 1}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
