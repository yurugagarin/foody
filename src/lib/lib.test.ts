import 'fake-indexeddb/auto';
import { describe, expect, it, beforeEach } from 'vitest';
import seed from '../seed-data.json';
import { parseImport, draftTotals } from './importer';
import { recipeTotals, portionOf, f1 } from './nutrition';
import { stats, weight, weightedPick, sortAttempts } from './score';
import { matchPantry } from './pantry';
import { applyImport, resolveIngredients, saveRecipe, addAttempt, updateAttempt } from './repo';
import { db } from '../db';
import { syncSeed } from './seed';
import { ingredientsInStep } from './steps';
import { isSpray, isSprayName, gramsToSprays, spraysToGrams, amountText } from './spray';
import { runMigrations, swapIngredient, MUSAKKA, MUSAKKA_STEPS, CORBA_STEP } from './migrations';
import type { Ingredient } from '../types';

describe('importer', () => {
  it('reads the four seed recipes and their totals match kontrol_toplam', () => {
    const { recipes, errors, warnings } = parseImport(JSON.stringify(seed));
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(recipes.map((r) => r.ad)).toEqual([
      'Protein Brownie (Islak Kek)',
      'Lokanta Usulü Yumuşak Köfte',
      'Somonlu Makarna (Kremasız)',
      'Kolay Yoğurt Cheesecake',
      'Tavuklu Makarna (kremasız)',
      'Tavuklu Mantarlı Makarna (Quark Soslu)',
      'Patlıcan Musakka (fırın patlıcan + tava kıyma)',
      'Tavuklu Sebze Çorbası',
      'Soya Soslu Tavuk'
    ]);
    for (const r of recipes) expect(Math.abs(draftTotals(r).kcal - r.kontrol!.kcal)).toBeLessThan(1);
    expect(recipes[1].birim).toBe('köfte');
    expect(recipes[1].birimAdet).toBe(16);
  });

  it('accepts a chat answer with text around a ```json block', () => {
    const text = 'Tabii!\n```json\n{"ad":"Test","malzemeler":[{"ad":"Un","gram":30,"her_100g":{"kcal":343,"protein":10,"karb":71,"yag":1}}]}\n```\nAfiyet olsun';
    const { recipes } = parseImport(text);
    expect(recipes[0].ad).toBe('Test');
    expect(recipes[0].malzemeler[0].gram).toBe(30);
  });

  it('warns when kontrol_toplam does not match the ingredients', () => {
    const text = JSON.stringify({ ad: 'X', malzemeler: [{ ad: 'Un', gram: 100, her_100g: { kcal: 343, protein: 10, karb: 71, yag: 1 } }], kontrol_toplam: { kcal: 500, protein: 0, karb: 0, yag: 0 } });
    expect(parseImport(text).warnings[0]).toMatch(/343 kcal/);
  });

  it('reads plain text lines like "- 60 g yulaf ezmesi"', () => {
    const { recipes, warnings } = parseImport('Kakaolu Yulaf (1 kişilik)\n- 60 g yulaf ezmesi\n- 10 g kakao\n- 1 muz\nYapılışı: 1) Yulafı pişir. 2) Kakaoyu kat.');
    const r = recipes[0];
    expect(r.ad).toBe('Kakaolu Yulaf');
    expect(r.malzemeler.map((m) => [m.ad, m.gram])).toEqual([['Yulaf ezmesi', 60], ['Kakao', 10], ['Muz', 0]]);
    expect(r.adimlar.map((s) => s.metin)).toEqual(['Yulafı pişir.', 'Kakaoyu kat.']);
    expect(warnings.length).toBe(1);
  });
});

describe('nutrition', () => {
  const lib = new Map<string, Ingredient>([
    ['k', { id: 'k', ad: 'Kıyma', kcal: 176, protein: 20, karb: 0, yag: 10, createdAt: 0 }],
    ['y', { id: 'y', ad: 'Zeytinyağı', kcal: 884, protein: 0, karb: 0, yag: 100, createdAt: 0 }]
  ]);
  const r = { porsiyon: 4, birim: 'köfte', birimAdet: 16, malzemeler: [{ ingId: 'k', gram: 500 }, { ingId: 'y', gram: 5 }] };

  it('uses the library values for any gram amount', () => {
    expect(recipeTotals(r, lib).kcal).toBeCloseTo(880 + 44.2);
    expect(recipeTotals(r, lib, { k: 250 }).kcal).toBeCloseTo(440 + 44.2);
  });

  it('divides the whole recipe into the chosen number of portions', () => {
    const whole = recipeTotals(r, lib);
    expect(f1(portionOf(whole, 2).kcal)).toBe('462,1');
    expect(portionOf(whole, 2).gram).toBe(252.5);
    expect(portionOf(whole, 0).kcal).toBeCloseTo(whole.kcal);
  });
});

describe('score', () => {
  const base = { recipeId: 'r', createdAt: 2e12 };
  it('averages only rated attempts', () => {
    const s = stats([
      { ...base, id: '1', tarih: '2026-11-01', puan: 8 },
      { ...base, id: '2', tarih: '2026-11-10', puan: 6 },
      { ...base, id: '3', tarih: null, puan: null, createdAt: 3 }
    ]);
    expect(s.avg).toBe(7);
    expect(s.count).toBe(3);
    expect(s.last).toBe(Date.parse('2026-11-10'));
    expect(s.best?.id).toBe('1');
  });

  it('keeps undated imported attempts after dated ones', () => {
    const list = sortAttempts([
      { ...base, id: 'old', tarih: null, puan: null, createdAt: 1 },
      { ...base, id: 'new', tarih: null, puan: null, createdAt: 2 },
      { ...base, id: 'dated', tarih: '2026-11-18', puan: null }
    ]);
    expect(list.map((a) => a.id)).toEqual(['dated', 'new', 'old']);
  });

  it('suggests loved and forgotten recipes more often', () => {
    expect(weight(9.5, 30)).toBeGreaterThan(weight(9.5, 1));
    expect(weight(9.5, 10)).toBeGreaterThan(weight(6, 10));
    expect(weightedPick([1, 1, 1], 0, () => 0)).toBe(1);
    expect(weightedPick([5], 0, () => 0.5)).toBe(0);
  });
});

describe('pantry', () => {
  it('ignores staples and zero-calorie extras', () => {
    const lib = new Map<string, Ingredient>([
      ['m', { id: 'm', ad: 'Makarna', kcal: 359, protein: 13, karb: 71, yag: 2, createdAt: 0 }],
      ['s', { id: 's', ad: 'Somon', kcal: 208, protein: 20, karb: 0, yag: 13, createdAt: 0 }],
      ['z', { id: 'z', ad: 'Zeytinyağı', kcal: 884, protein: 0, karb: 0, yag: 100, temel: true, createdAt: 0 }],
      ['t', { id: 't', ad: 'Tuz', kcal: 0, protein: 0, karb: 0, yag: 0, createdAt: 0 }]
    ]);
    const recipe = { id: 'r', ad: 'Somonlu', kategori: '', porsiyon: 1, etiketler: [], adimlar: [], createdAt: 0, updatedAt: 0, malzemeler: ['m', 's', 'z', 't'].map((ingId) => ({ ingId, gram: 10 })) };
    const [m] = matchPantry([recipe], lib, new Set(['m']));
    expect(m.need).toEqual(['m', 's']);
    expect(m.missing).toEqual(['s']);
    expect(m.ratio).toBe(0.5);
  });
});

describe('repo', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('stores each ingredient once and reuses it across recipes', async () => {
    const { recipes } = parseImport(JSON.stringify(seed));
    await applyImport(recipes, {});
    const ings = await db.ingredients.toArray();
    const names = ings.map((i) => i.ad);
    expect(names.filter((n) => n === 'Kakao').length).toBe(1);
    expect(names.filter((n) => n === 'Zeytinyağı').length).toBe(1);
    expect(ings.find((i) => i.ad === 'Zeytinyağı')?.temel).toBe(true);
    expect(await db.recipes.count()).toBe(9);
    expect(await db.attempts.count()).toBe(4);
    expect(names.filter((n) => n === 'Makarna').length).toBe(1);
  });

  it('flags changed and missing values when importing again', async () => {
    await applyImport(parseImport(JSON.stringify(seed)).recipes, {});
    const lib = await db.ingredients.toArray();
    const drafts = parseImport('{"ad":"Kakaolu","malzemeler":[{"ad":"kakao","gram":10,"her_100g":{"kcal":228,"protein":19.6,"karb":57.9,"yag":13.7}},{"ad":"Muz","gram":120}]}').recipes;
    const res = resolveIngredients(drafts, lib);
    expect(res.map((r) => r.status)).toEqual(['farkli', 'eksik']);
  });

  it('saves a cooking with its grams and can make them the default', async () => {
    const id = await saveRecipe(null, { ad: 'Yulaf', kategori: 'Kahvaltı', porsiyon: 1, etiketler: [], adimlar: [], malzemeler: [{ ad: 'Yulaf ezmesi', gram: 60, per100: { kcal: 389, protein: 16.9, karb: 66, yag: 6.9 } }] });
    const r = (await db.recipes.get(id))!;
    const ingId = r.malzemeler[0].ingId;
    await addAttempt({ recipeId: id, tarih: '2026-11-25', puan: 9, gramlar: { [ingId]: 80 } }, { makeDefault: true });
    expect((await db.recipes.get(id))!.malzemeler[0].gram).toBe(80);
  });
});

describe('ingredients are products', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('keeps different quarks apart and reuses only the exact same product', async () => {
    const q = (ad: string, kcal: number) => ({ ad, gram: 100, her_100g: { kcal, protein: 11, karb: 3.6, yag: 4.4 } });
    const one = { ad: 'A', malzemeler: [q('Speisequark %20 (Milbona, Lidl)', 98), q('Magerquark', 67)] };
    const two = { ad: 'B', malzemeler: [q('speisequark %20 (milbona, lidl)', 98), q('Speisequark %40 (Milbona, Lidl)', 160)] };
    await applyImport(parseImport(JSON.stringify({ tarifler: [one, two] })).recipes, {});
    const lib = (await db.ingredients.toArray()).map((i) => [i.ad, i.kcal]).sort();
    expect(lib).toEqual([['Magerquark', 67], ['Speisequark %20 (Milbona, Lidl)', 98], ['Speisequark %40 (Milbona, Lidl)', 160]]);
  });
});

describe('editing an attempt', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('changes score and note, keeps the grams, and moves the "best" mark', async () => {
    const id = await saveRecipe(null, { ad: 'Yulaf', kategori: 'Kahvaltı', porsiyon: 1, etiketler: [], adimlar: [], malzemeler: [{ ad: 'Yulaf ezmesi', gram: 60, per100: { kcal: 389, protein: 16.9, karb: 66, yag: 6.9 } }] });
    const a1 = await addAttempt({ recipeId: id, tarih: '2026-11-20', puan: 9, enIyi: true, gramlar: { x: 60 } });
    const a2 = await addAttempt({ recipeId: id, tarih: '2026-11-24', puan: 6, not: 'iyi' });
    await updateAttempt(a2, { puan: 4, not: 'Limon suyu fazla geldi', enIyi: true });
    const after = await db.attempts.get(a2);
    expect(after?.puan).toBe(4);
    expect(after?.not).toBe('Limon suyu fazla geldi');
    expect((await db.attempts.get(a1))?.enIyi).toBe(false);
    expect((await db.attempts.get(a1))?.gramlar).toEqual({ x: 60 });
    expect(stats(await db.attempts.toArray()).avg).toBe(6.5);
  });
});

describe('seed sync', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  it('adds only recipes the device has not received, and never brings back a deleted one', async () => {
    expect(await syncSeed()).toBe(9);
    expect(await syncSeed()).toBe(0);
    const kofte = (await db.recipes.toArray()).find((r) => r.ad.startsWith('Lokanta'))!;
    await db.recipes.delete(kofte.id);
    const more = { tarifler: [...seed.tarifler, { kod: 'yeni-tarif', ad: 'Kakaolu Yulaf', malzemeler: [{ ad: 'Kakao', gram: 10, her_100g: { kcal: 300, protein: 1, karb: 1, yag: 1 } }] }] };
    expect(await syncSeed(more)).toBe(1);
    const names = (await db.recipes.toArray()).map((r) => r.ad);
    expect(names).toContain('Kakaolu Yulaf');
    expect(names.some((n) => n.startsWith('Lokanta'))).toBe(false);
    // The library keeps the existing cocoa values.
    const kakao = (await db.ingredients.toArray()).filter((i) => i.ad === 'Kakao');
    expect(kakao.length).toBe(1);
    expect(kakao[0].kcal).toBe(366);
  });
});

describe('one-time corrections on a device', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((t) => t.clear()));
  });

  /** The seed as delivered before the corrections (köfte %10 mince, soup with olive oil, thyme 276 kcal). */
  function oldSeed() {
    const d = JSON.parse(JSON.stringify(seed));
    for (const t of d.tarifler) {
      for (const m of t.malzemeler) {
        if (t.kod === 'lokanta-kofte' && m.ad === 'Dana kıyma %13 yağlı') Object.assign(m, { ad: 'Kıyma (%10 yağlı)', her_100g: { kcal: 176, protein: 20, karb: 0, yag: 10 } });
        if (m.ad === 'Kekik') m.her_100g = { kcal: 276, protein: 9, karb: 27, yag: 7 };
        if (t.kod === 'tavuklu-sebze-corbasi' && m.ad === 'Yağ spreyi (zeytinyağı)') Object.assign(m, { ad: 'Zeytinyağı', gram: 10, her_100g: { kcal: 884, protein: 0, karb: 0, yag: 100 }, not: '' });
      }
      for (const st of t.adimlar) if (st.metin === CORBA_STEP[1]) st.metin = CORBA_STEP[0];
    }
    return d;
  }

  it('soup gets 10 sprays of oil spray instead of 10 g olive oil, and thyme becomes 0 kcal', async () => {
    await syncSeed(oldSeed());
    const corba0 = (await db.recipes.toArray()).find((r) => r.ad === 'Tavuklu Sebze Çorbası')!;
    const oil = (await db.ingredients.toArray()).find((i) => i.ad === 'Zeytinyağı')!;
    await db.plates.put({ recipeId: corba0.id, grams: { [oil.id]: 10 }, parts: 4, updatedAt: 1 });
    await runMigrations();
    const ings = await db.ingredients.toArray();
    const spray = ings.find((i) => i.ad === 'Yağ spreyi (zeytinyağı)')!;
    const corba = (await db.recipes.get(corba0.id))!;
    expect(corba.malzemeler.find((m) => m.ingId === spray.id)).toMatchObject({ gram: 2, not: '10 sprey' });
    expect(corba.malzemeler.some((m) => m.ingId === oil.id)).toBe(false);
    expect(corba.adimlar[1].metin).toBe(CORBA_STEP[1]);
    expect((await db.plates.get(corba0.id))!.grams).toEqual({});
    expect(ings.find((i) => i.ad === 'Zeytinyağı')).toBeTruthy();
    expect(ings.find((i) => i.ad === 'Kekik')).toMatchObject({ kcal: 0, protein: 0, karb: 0, yag: 0 });
  });

  it('köfte gets %13 mince keeping the user\'s grams; the moussaka keeps its spray', async () => {
    await syncSeed(oldSeed());
    const kofte = (await db.recipes.toArray()).find((r) => r.ad.startsWith('Lokanta'))!;
    const k10 = (await db.ingredients.toArray()).find((i) => i.ad === 'Kıyma (%10 yağlı)')!;
    await db.plates.put({ recipeId: kofte.id, grams: { [k10.id]: 540 }, parts: 4, updatedAt: 1 });
    await addAttempt({ recipeId: kofte.id, tarih: '2026-12-01', puan: 8, gramlar: { [k10.id]: 520 } });

    expect(await runMigrations()).toEqual(['kofte-kiyma-13', 'musakka-sprey-geri', 'corba-yag-spreyi', 'kekik-0-kcal']);
    expect(await runMigrations()).toEqual([]);

    const ings = await db.ingredients.toArray();
    const k13 = ings.find((i) => i.ad === 'Dana kıyma %13 yağlı')!;
    expect(ings.some((i) => i.ad === 'Kıyma (%10 yağlı)')).toBe(false);
    const k = (await db.recipes.get(kofte.id))!;
    expect(k.malzemeler.find((m) => m.ingId === k13.id)?.gram).toBe(500);
    expect((await db.plates.get(kofte.id))!.grams).toEqual({ [k13.id]: 540 });
    expect((await db.attempts.where('recipeId').equals(kofte.id).toArray()).find((a) => a.puan === 8)!.gramlar).toEqual({ [k13.id]: 520 });

    const spray = ings.find((i) => i.ad === 'Yağ spreyi (zeytinyağı)')!;
    const mus = (await db.recipes.toArray()).find((r) => r.ad.startsWith('Patlıcan'))!;
    expect(mus.malzemeler.find((m) => m.ingId === spray.id)?.gram).toBe(2);
    expect(mus.adimlar[2].metin).toBe('Tavaya sprey sık, soğanı kavur.');
  });

  it('puts the spray back where the wrong olive-oil correction already ran', async () => {
    await syncSeed();
    const oil = await ensureOil();
    await swapIngredient(MUSAKKA, 'Yağ spreyi (zeytinyağı)', oil, { not: 'Tepsi, patlıcan ve tava için', steps: MUSAKKA_STEPS });
    await db.meta.put({ key: 'migrations', value: ['kofte-kiyma-13', 'musakka-zeytinyagi'] });
    const mus0 = (await db.recipes.toArray()).find((r) => r.ad === MUSAKKA)!;
    await db.plates.put({ recipeId: mus0.id, grams: { [oil.id]: 3 }, updatedAt: 1 });

    expect(await runMigrations()).toEqual(['musakka-sprey-geri', 'corba-yag-spreyi', 'kekik-0-kcal']);
    const ings = await db.ingredients.toArray();
    const spray = ings.find((i) => i.ad === 'Yağ spreyi (zeytinyağı)')!;
    expect(spray).toMatchObject({ kcal: 820, yag: 91 });
    const mus = (await db.recipes.get(mus0.id))!;
    expect(mus.malzemeler.find((m) => m.ingId === spray.id)).toMatchObject({ gram: 2, not: 'yaklaşık 8 sıkış, tepsi + patlıcan + tava' });
    expect(mus.malzemeler.some((m) => m.ingId === oil.id)).toBe(false);
    expect(mus.adimlar[2].metin).toBe('Tavaya sprey sık, soğanı kavur.');
    expect((await db.plates.get(mus0.id))!.grams).toEqual({ [spray.id]: 3 });
    // Olive oil stays: the other recipes use it.
    expect(ings.filter((i) => i.ad === 'Zeytinyağı').length).toBe(1);
  });

  it('a new device gets the corrected recipes directly', async () => {
    await syncSeed();
    await runMigrations();
    const names = (await db.ingredients.toArray()).map((i) => i.ad);
    expect(names.filter((n) => n === 'Dana kıyma %13 yağlı').length).toBe(1);
    expect(names).not.toContain('Kıyma (%10 yağlı)');
    expect(names).toContain('Yağ spreyi (zeytinyağı)');
  });

  async function ensureOil() {
    return (await db.ingredients.toArray()).find((i) => i.ad === 'Zeytinyağı')!;
  }
});

describe('spray products', () => {
  it('are recognised by name or by the flag, and converted with 5 sprays = 1 g', () => {
    expect(isSprayName('Yağ spreyi (zeytinyağı)')).toBe(true);
    expect(isSprayName('Zeytinyağı')).toBe(false);
    expect(isSpray({ ad: 'Zeytinyağı', sprey: true })).toBe(true);
    expect(isSpray({ ad: 'Yağ spreyi (zeytinyağı)', sprey: false })).toBe(false);
    expect(gramsToSprays(2, 5)).toBe(10);
    expect(spraysToGrams(8, 5)).toBe(1.6);
    expect(spraysToGrams(7, 3)).toBe(2.333);
    expect(gramsToSprays(spraysToGrams(7, 3), 3)).toBe(7);
    expect(amountText(true, 1.6, 5)).toBe('8 sprey');
    expect(amountText(false, 12.5, 5)).toBe('12,5 g');
  });
});

describe('ingredients mentioned in a step', () => {
  const items = ['Tavuk göğsü', 'Makarna', 'Domates', 'Domates salçası', 'Sarımsak', 'Yağ spreyi (zeytinyağı)', 'Speisequark %20 (Milbona, Lidl)', 'Kuru soğan', 'Un', 'Su', 'Zeytinyağı'].map((ad) => ({ id: ad, ad }));
  const find = (t: string) => ingredientsInStep(t, items);

  it('understands Turkish suffixes and softened endings', () => {
    expect(find('Tavuğu kurula, sarımsağı ez.')).toEqual(['Tavuk göğsü', 'Sarımsak']);
    expect(find('Makarnayı haşla.')).toEqual(['Makarna']);
    expect(find('Tavaya sprey sık, soğanı kavur.')).toEqual(['Yağ spreyi (zeytinyağı)', 'Kuru soğan']);
    expect(find("Quark'ı çırp.")).toEqual(['Speisequark %20 (Milbona, Lidl)']);
    expect(find('Zeytinyağını koy.')).toEqual(['Zeytinyağı']);
  });

  it('tells tomato from tomato paste, and matches short names only as words', () => {
    expect(find('Rendelenmiş domatesi ekle.')).toEqual(['Domates']);
    expect(find('Biberi ve salçayı kavur.')).toEqual(['Domates salçası']);
    expect(find('Whey, un ve kakaoyu karıştır, sıcak suyu ekle.')).toEqual(['Un', 'Su']);
    expect(find('Yağlı kâğıt ser, unutma.')).toEqual([]);
    expect(find('Tuzlu suda beklet.')).toEqual([]);
  });

  it('decides shared words by the words around them, else the main ingredient', () => {
    const soup = [['Kapya biber', 150], ['Tatlı toz biber', 2], ['Domates', 360], ['Domates salçası', 30]].map(([ad, gram]) => ({ id: ad as string, ad: ad as string, gram: gram as number }));
    const f = (t: string) => ingredientsInStep(t, soup);
    expect(f('Soğan, havuç ve biberi sotele.')).toEqual(['Kapya biber']);
    expect(f('Salçayı ve tatlı toz biberi ekle.')).toEqual(['Tatlı toz biber', 'Domates salçası']);
    expect(f('Kapya biberi doğra.')).toEqual(['Kapya biber']);
    expect(f('Domates salçasını kavur.')).toEqual(['Domates salçası']);
    expect(f('Rendelenmiş domatesi ekle.')).toEqual(['Domates']);
  });
});
