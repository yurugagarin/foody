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

/** All words of a name (also short ones like "pul", "toz"), without brand, % and parentheses. */
function nameWords(name: string): string[] {
  return normName(name)
    .replace(/\(.*?\)/g, ' ')
    .replace(/%\s*\d+([.,]\d+)?/g, ' ')
    .replace(/[^a-zçğıöşü\s]/g, ' ')
    .split(' ')
    .filter(Boolean);
}

function wordMatches(w: string, stem: Stem): boolean {
  return stem.variants.some((v) => w.startsWith(v)) || (w.length >= 5 && stem.token.endsWith(w));
}

function sameWord(w: string, nameWord: string): boolean {
  return w === nameWord || (nameWord.length >= 4 && w.startsWith(nameWord.slice(0, Math.max(4, nameWord.length - 1))));
}

export function ingredientsInStep(text: string, items: { id: string; ad: string; gram?: number }[]): string[] {
  const words = normName(text)
    .split(/[^a-zçğıöşü']+/)
    .filter(Boolean)
    .map((w) => w.split("'")[0]);
  const found = new Set<string>();
  const info = items.map((item) => ({ item, stems: stemsOf(item.ad), words: nameWords(item.ad), short: normName(item.ad) }));
  words.forEach((w, j) => {
    for (const x of info) {
      // Short one-word names (un, su, tuz) only match the word itself with a common suffix.
      if (!x.short.includes(' ') && x.short.length <= 3 && (w === x.short || SHORT_SUFFIXES.some((s) => w === x.short + s))) found.add(x.item.id);
    }
    let cands = info.filter((x) => x.stems.some((st) => wordMatches(w, st)));
    if (cands.length > 1) {
      // Several ingredients share this word ("biber", "domates"): the words around it decide
      // ("toz biberi" → Tatlı toz biber, "domates salçası" → Domates salçası) …
      const near = [words[j - 1], words[j + 1]].filter(Boolean) as string[];
      const qualified = cands.filter((x) => near.some((n) => x.words.some((nw) => sameWord(n, nw) && !x.stems.some((st) => wordMatches(w, st) && sameWord(n, st.token)))));
      if (qualified.length) cands = qualified;
      // … otherwise it is the main one: the ingredient used most ("biberi" → Kapya biber, not 2 g of paprika).
      if (cands.length > 1) cands = [cands.reduce((a, b) => ((b.item.gram ?? 0) > (a.item.gram ?? 0) ? b : a))];
    }
    for (const x of cands) found.add(x.item.id);
  });
  return items.filter((i) => found.has(i.id)).map((i) => i.id);
}
