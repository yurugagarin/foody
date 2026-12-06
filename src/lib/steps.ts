import { normName } from './nutrition';

/**
 * Finds which of a recipe's ingredients a step mentions, so the step can show
 * (and the cook can change) their amounts. Turkish words take suffixes and
 * soften their last consonant (tavuk → tavuğu, sarımsak → sarımsağı), so names
 * are matched by word stems; adjectives like "kuru", "dana", "yağlı" are ignored.
 */
const STOP = new Set(['kuru', 'taze', 'sivri', 'dana', 'yağlı', 'yağsız', 'ince', 'büyük', 'küçük', 'orta', 'tozu', 'suyu', 'sosu', 'rendesi', 'adet', 'normal', 'sade', 'light', 'milbona', 'lidl']);
const SOFT: Record<string, string> = { k: 'ğ', p: 'b', t: 'd', ç: 'c' };
const SHORT_SUFFIXES = ['u', 'ü', 'ı', 'i', 'yu', 'yü', 'yı', 'yi', 'a', 'e', 'ya', 'ye', 'la', 'le', 'yla', 'yle', 'nu', 'nü'];
// Not "-da/-de": "tuzlu suda beklet" is not the recipe's water.

interface Stem {
  token: string;
  variants: string[];
}

export function stemsOf(name: string): Stem[] {
  const base = normName(name)
    .replace(/\(.*?\)/g, ' ')
    .replace(/%\s*\d+([.,]\d+)?/g, ' ')
    .replace(/[^a-zçğıöşü\s]/g, ' ');
  const out: Stem[] = [];
  for (const token of base.split(' ')) {
    if (token.length < 4 || STOP.has(token)) continue;
    let s = token;
    if (s.length >= 6 && /(sı|si|su|sü)$/.test(s)) s = s.slice(0, -2);
    else if (s.length >= 5 && /[ıiuü]$/.test(s)) s = s.slice(0, -1);
    if (s.length < 4) continue;
    const variants = [s];
    const soft = SOFT[s[s.length - 1]];
    if (soft) variants.push(s.slice(0, -1) + soft);
    out.push({ token, variants });
  }
  return out;
}

export function ingredientsInStep(text: string, items: { id: string; ad: string }[]): string[] {
  const words = normName(text)
    .split(/[^a-zçğıöşü']+/)
    .filter(Boolean)
    .map((w) => w.split("'")[0]);
  const matched = new Map<string, Set<string>>();
  for (const item of items) {
    // Short one-word names (un, su, tuz) only match the word itself with a common suffix.
    const short = normName(item.ad);
    if (!short.includes(' ') && short.length <= 3) {
      if (words.some((w) => w === short || SHORT_SUFFIXES.some((x) => w === short + x))) matched.set(item.id, new Set([short]));
      continue;
    }
    for (const { token, variants } of stemsOf(item.ad)) {
      if (words.some((w) => variants.some((v) => w.startsWith(v)) || (w.length >= 5 && token.endsWith(w)))) {
        matched.set(item.id, (matched.get(item.id) ?? new Set()).add(token));
      }
    }
  }
  // "Domates salçası" matched only through "domates" while "Domates" itself is there: it's the tomato.
  const fullNames = new Map(items.filter((i) => matched.has(i.id)).map((i) => [normName(i.ad), i.id]));
  return items
    .filter((i) => {
      const toks = matched.get(i.id);
      if (!toks) return false;
      return ![...toks].every((t) => fullNames.has(t) && fullNames.get(t) !== i.id);
    })
    .map((i) => i.id);
}
