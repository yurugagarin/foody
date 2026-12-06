import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { currentParts, currentPortion, useGoBack, useLibrary, usePlate } from '../lib/hooks';
import { ingredientsInStep } from '../lib/steps';
import { AmountRow } from '../components/AmountRow';
import { kcal, recipeTotals } from '../lib/nutrition';
import { Icon } from '../components/Icon';
import { useSpraysPerGram } from '../lib/spray';

function mmss(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

export function CookMode() {
  const { id = '' } = useParams();
  const recipe = useLiveQuery(() => db.recipes.get(id), [id]);
  const lib = useLibrary();
  const [plate, setPlate] = usePlate(id);
  const [i, setI] = useState(0);
  const [left, setLeft] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [showNote, setShowNote] = useState(false);
  const [showIngs, setShowIngs] = useState(false);
  const nav = useNavigate();
  const goBack = useGoBack();
  const perGram = useSpraysPerGram();
  const total = useRef(0);

  // Keep the screen on while cooking.
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    const get = async () => {
      try {
        lock = await navigator.wakeLock?.request('screen');
      } catch {
        /* not supported */
      }
    };
    void get();
    const vis = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      void lock?.release();
    };
  }, []);

  const step = recipe?.adimlar[i];
  useEffect(() => {
    const s = step?.sureDk ? step.sureDk * 60 : null;
    total.current = s ?? 0;
    setLeft(s);
    setRunning(false);
  }, [i, step?.sureDk]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      setLeft((l) => {
        if (l == null) return l;
        if (l <= 1) {
          setRunning(false);
          navigator.vibrate?.([300, 150, 300]);
          return 0;
        }
        return l - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [running]);

  if (!recipe || !lib || !plate) return null;
  const n = recipe.adimlar.length;
  if (!n) return <div className="cook"><p>Bu tarifte adım yok. <Link to={`/tarif/${id}/duzenle`}>Adım ekle</Link></p></div>;
  const last = i === n - 1;
  const r = 70;
  const c = 2 * Math.PI * r;
  const frac = left != null && total.current ? 1 - left / total.current : 0;
  const setGram = (ingId: string, g: number) => setPlate({ ...plate, grams: { ...plate.grams, [ingId]: g } });
  const row = (ingId: string) => {
    const m = recipe.malzemeler.find((x) => x.ingId === ingId);
    const ing = lib.get(ingId);
    if (!m || !ing) return null;
    const g = ingId in plate.grams ? plate.grams[ingId] : m.gram;
    return <AmountRow key={ingId} ing={ing} usual={m.gram} g={g} perGram={perGram} note={m.not} onChange={(v) => setGram(ingId, v)} />;
  };
  // Ingredients this step mentions, with their amounts this time (editable).
  const inStep = step ? ingredientsInStep(step.metin, recipe.malzemeler.map((m) => ({ id: m.ingId, ad: lib.get(m.ingId)?.ad ?? '', gram: m.gram }))) : [];
  const parts = currentParts(recipe, plate);
  const portion = currentPortion(recipe, lib, plate);
  const whole = recipeTotals(recipe, lib, plate.grams);

  return (
    <div className="cook">
      <header className="between">
        <button className="icon-btn" onClick={() => goBack(`/tarif/${id}`)} aria-label="Pişirme modundan çık"><Icon name="close" /></button>
        <span className="lab">Adım {i + 1} / {n}</span>
        <button className="btn sm" onClick={() => setShowIngs(!showIngs)}>Malzemeler</button>
      </header>
      <div className="bars" style={{ gridTemplateColumns: `repeat(${n}, 1fr)` }}>
        {recipe.adimlar.map((_, k) => <span key={k} className={k < i ? 'done' : k === i ? 'cur' : ''} />)}
      </div>

      {showIngs && (
        <div className="card stack" style={{ gap: 0 }}>
          <span className="lab">Bütün malzemeler · bu seferki miktarlar</span>
          {recipe.malzemeler.map((m) => row(m.ingId))}
        </div>
      )}

      <p className="text">{step?.metin}</p>

      {inStep.length > 0 && (
        <section className="card stack" style={{ gap: 0, padding: '10px 14px' }} aria-label="Bu adımdaki malzemeler">
          <span className="lab">Bu adımda · koyduğun kadarını yaz</span>
          {inStep.map(row)}
        </section>
      )}
      <div className="between" style={{ gap: 10 }}>
        <span className="small muted">1 porsiyon ({parts} porsiyonda 1) · bütün tarif {kcal(whole.kcal)} kcal</span>
        <span className="rb kcal" style={{ width: 70, height: 70, flexShrink: 0 }}><b style={{ fontSize: 20 }}>{kcal(portion.kcal)}</b><small>KCAL</small></span>
      </div>
      {step?.derece ? <span className="tag" style={{ alignSelf: 'flex-start', fontSize: 14 }}>{step.derece} °C</span> : null}

      {left != null && (
        <div className="row" style={{ gap: 22 }}>
          <div style={{ position: 'relative', width: 150, height: 150, flexShrink: 0 }}>
            <svg width="150" height="150" viewBox="0 0 160 160" role="img" aria-label={`Zamanlayıcı: ${mmss(left)} kaldı`}>
              <circle cx="80" cy="80" r={r} fill="none" stroke="var(--line)" strokeWidth="6" />
              <circle cx="80" cy="80" r={r} fill="none" stroke="var(--gold)" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${frac * c} ${c}`} transform="rotate(-90 80 80)" />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
              <span className="sf" style={{ fontSize: 44, lineHeight: 1, color: left === 0 ? 'var(--gold)' : undefined }}>{mmss(left)}</span>
              <span className="lab">/ {mmss(total.current)}</span>
            </div>
          </div>
          <div className="stack" style={{ gap: 10 }}>
            <button className="btn" style={{ background: 'var(--text)', color: 'var(--bg)', fontWeight: 600 }} onClick={() => setRunning(!running)} disabled={left === 0}>
              <Icon name={running ? 'pause' : 'play'} size={14} fill />{running ? 'Duraklat' : 'Başlat'}
            </button>
            <button className="btn" onClick={() => { total.current += 60; setLeft((l) => (l ?? 0) + 60); }}>+1 dakika</button>
          </div>
        </div>
      )}

      <button className="btn sm" style={{ alignSelf: 'flex-start', borderStyle: 'dashed', borderColor: 'var(--gold)', color: 'var(--gold)' }} onClick={() => setShowNote(!showNote)}>
        <Icon name="edit" size={14} />Not düş
      </button>
      {showNote && (
        <label className="field">
          <span className="sr">Pişirirken notun</span>
          <textarea className="textarea" rows={3} value={plate.note ?? ''} onChange={(e) => setPlate({ ...plate, note: e.target.value })} placeholder="Ne değiştirdin? Kaç derece, kaç dakika?" />
          <span className="small muted">Bitince puanlama ekranına kendiliğinden gelir.</span>
        </label>
      )}

      <div className="grow" />
      {!last && (
        <div className="stack" style={{ gap: 6, borderTop: '1px solid var(--line)', paddingTop: 14 }}>
          <span className="lab">Sıradaki</span>
          <span style={{ fontWeight: 300 }}>{recipe.adimlar[i + 1].metin}</span>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr', gap: 10 }}>
        <button className="btn" style={{ height: 64, padding: 0 }} aria-label="Önceki adım" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="back" /></button>
        {last ? (
          <button className="btn gold" style={{ height: 64, fontSize: 17 }} onClick={() => nav(`/tarif/${id}/puanla`, { replace: true })}>Bitti, puanla<Icon name="star" /></button>
        ) : (
          <button className="btn gold" style={{ height: 64, fontSize: 17 }} onClick={() => setI(i + 1)}>Sonraki adım<Icon name="next" /></button>
        )}
      </div>
    </div>
  );
}
