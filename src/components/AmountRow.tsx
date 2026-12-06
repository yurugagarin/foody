import type { Ingredient } from '../types';
import { forGrams, kcal } from '../lib/nutrition';
import { gramsToSprays, isSpray, spraysToGrams } from '../lib/spray';

export function stepFor(usual: number): number {
  return usual >= 100 ? 10 : usual >= 20 ? 5 : 1;
}

/**
 * One ingredient's amount this time, with − / + and a typed value: grams, or
 * sprays for spray products. Shows its calories and how it differs from usual.
 */
export function AmountRow({ ing, usual, g, perGram, note, onChange }: { ing: Ingredient; usual: number; g: number; perGram: number; note?: string; onChange: (g: number) => void }) {
  const spray = isSpray(ing);
  const shown = spray ? gramsToSprays(g, perGram) : g;
  const d = spray ? shown - gramsToSprays(usual, perGram) : Math.round((g - usual) * 10) / 10;
  const unit = spray ? ' sprey' : ' g';
  const step = spray ? 1 / perGram : stepFor(usual);
  const set = (v: number) => onChange(Math.max(0, Math.round(v * 1000) / 1000));
  return (
    <div className="ing-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
      <div className="between" style={{ alignItems: 'baseline' }}>
        <span style={{ fontSize: 15 }}>{ing.ad}</span>
        <span className="pill" style={{ minWidth: 58, textAlign: 'center' }}>{kcal(forGrams(ing, g).kcal)} kcal</span>
      </div>
      <div className="between">
        <span className="small muted grow" style={{ lineHeight: 1.35 }}>
          {spray ? `kaç sprey · ${perGram} sprey = 1 g` : `100 g = ${kcal(ing.kcal)} kcal`} · <span style={{ color: d ? 'var(--gold)' : undefined }}>{d === 0 ? 'her zamanki' : `${d > 0 ? '+' : ''}${String(d).replace('.', ',')}${unit}`}</span>
          {note ? <span style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={note}>{note}</span> : null}
        </span>
        <div className="row" style={{ gap: 6, flexShrink: 0 }}>
          <button className="stp" aria-label={`${ing.ad} azalt`} onClick={() => set(g - step)}>−</button>
          <input
            className={`gram-in${d ? ' changed' : ''}`}
            inputMode="decimal"
            aria-label={spray ? `${ing.ad} sprey sayısı` : `${ing.ad} gram`}
            value={String(shown).replace('.', ',')}
            onChange={(e) => {
              const v = Number(e.target.value.replace(',', '.'));
              if (Number.isFinite(v)) set(spray ? spraysToGrams(v, perGram) : v);
            }}
          />
          <button className="stp" aria-label={`${ing.ad} artır`} onClick={() => set(g + step)}>+</button>
        </div>
      </div>
    </div>
  );
}
