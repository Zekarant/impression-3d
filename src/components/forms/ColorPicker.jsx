import { Palette, Layers } from 'lucide-react';
import { PRESET_COLORS, MAX_MULTI_COLORS, DEFAULT_COLOR } from '../../constants/colors';
import { cls } from '../../lib/utils';

const colorKey = (color) => typeof color?.hex === 'string' ? color.hex.toLowerCase() : null;
const presetsByHex = new Map(PRESET_COLORS.map(c => [colorKey(c), c]));

export default function ColorPicker({ mode, mono, multi, availableColors = null, onChangeMode, onChangeMono, onChangeMulti }) {
  const isMulti = mode === 'multi';
  const selected = isMulti ? multi : mono ? [mono] : [];
  const selectedKeys = selected.map(colorKey);
  const inStock = new Set(availableColors);
  const knownColors = new Map(presetsByHex);
  for (const color of selected) knownColors.set(colorKey(color), color);
  for (const hex of inStock) {
    if (!knownColors.has(hex)) knownColors.set(hex, { hex, name: `Teinte ${hex.toUpperCase()}` });
  }
  const otherColors = [...knownColors.values()].filter(c => c.hex && !inStock.has(colorKey(c)));
  const pick = (color) => {
    if (!isMulti) {
      onChangeMono(color);
    } else if (selectedKeys.includes(colorKey(color))) {
      onChangeMulti(multi.filter(c => colorKey(c) !== colorKey(color)));
    } else if (multi.length < MAX_MULTI_COLORS) {
      onChangeMulti([...multi, color]);
    }
  };
  const swatchProps = { selectedKeys, onPick: pick, showOrder: isMulti, maxReached: isMulti && multi.length >= MAX_MULTI_COLORS };
  const requiresConfirmation = availableColors && selected.some(c => c.hex && !inStock.has(colorKey(c)));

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

      {availableColors === null ? (
        <Swatches {...swatchProps} colors={[...knownColors.values()]} />
      ) : (
        <>
          <p className="text-sm text-stone-700">
            {inStock.size ? 'Couleurs en stock' : 'Aucune couleur en stock pour ce matériau'}
          </p>
          <Swatches {...swatchProps} colors={[...inStock].map(hex => knownColors.get(hex)).concat(DEFAULT_COLOR)} />
          {otherColors.length > 0 && (
            <details className="text-sm text-stone-700">
              <summary className="cursor-pointer">Autres couleurs sur demande</summary>
              <div className="pt-2"><Swatches {...swatchProps} colors={otherColors} /></div>
            </details>
          )}
        </>
      )}
      <p className="text-xs text-stone-700" aria-live="polite">
        {selected.length ? selected.map(c => c.name).join(' → ') : 'Aucune couleur sélectionnée'}
        {isMulti && ` · ${selected.length}/${MAX_MULTI_COLORS}`}
        {requiresConfirmation && ' · Disponibilité à confirmer'}
      </p>
    </div>
  );
}

function ModeBtn({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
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

function Swatches({ colors, selectedKeys, onPick, showOrder, maxReached }) {
  return (
    <div className="grid grid-cols-6 sm:grid-cols-11 gap-1.5">
      {colors.map((c) => {
        const idx = selectedKeys.indexOf(colorKey(c));
        const selected = idx !== -1;
        const disabled = !selected && maxReached;
        return (
          <button
            key={colorKey(c) ?? 'any'}
            type="button"
            onClick={() => !disabled && onPick(c)}
            disabled={disabled}
            aria-label={c.name}
            aria-pressed={selected}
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
