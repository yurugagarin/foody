import { db, newId } from '../db';
import type { Ingredient, Per100 } from '../types';
import { normName } from './nutrition';

/**
 * One-time corrections to recipes already on the device, for changes the user
 * asked for after a recipe was delivered (syncSeed only ever adds recipes).
 * Each runs once per device, finds things by their exact names and skips
 * whatever the user has since renamed or removed. It never touches the user's
 * grams, ratings, notes or photos beyond swapping the corrected ingredient.
 */
interface Migration {
  id: string;
  run: () => Promise<void>;
}

const DONE = 'migrations';

async function ingredientByName(ad: string): Promise<Ingredient | undefined> {
  const key = normName(ad);
  return (await db.ingredients.toArray()).find((i) => normName(i.ad) === key);
}

async function ensureIngredient(ad: string, v: Per100, temel = false): Promise<Ingredient> {
  const found = await ingredientByName(ad);
  if (found) return found;
  const ing: Ingredient = { id: newId(), ad, ...v, temel, createdAt: Date.now() };
  await db.ingredients.add(ing);
  return ing;
}

/** In one recipe, use `to` instead of `fromName` (recipe, today's grams and past attempts). */
export async function swapIngredient(recipeName: string, fromName: string, to: Ingredient, opts: { not?: string; steps?: [string, string][]; gram?: number } = {}): Promise<void> {
  const recipe = (await db.recipes.toArray()).find((r) => normName(r.ad) === normName(recipeName));
  const from = await ingredientByName(fromName);
  if (!recipe || !from || from.id === to.id) return;
  if (!recipe.malzemeler.some((m) => m.ingId === from.id)) return;
  const rekey = (g: Record<string, number> | undefined) => {
    if (!g || !(from.id in g)) return g;
    const { [from.id]: v, ...rest } = g;
    return { ...rest, [to.id]: v };
  };
  await db.recipes.put({
    ...recipe,
    malzemeler: recipe.malzemeler.map((m) => (m.ingId === from.id ? { ...m, ingId: to.id, not: opts.not ?? m.not, gram: opts.gram ?? m.gram } : m)),
    adimlar: recipe.adimlar.map((s) => {
      const fix = opts.steps?.find(([before]) => before === s.metin);
      return fix ? { ...s, metin: fix[1] } : s;
    }),
    updatedAt: Date.now()
  });
  const plate = await db.plates.get(recipe.id);
  if (plate) {
    // A different amount (e.g. 10 g oil → 2 g spray) makes the old grams meaningless: back to usual.
    const grams = opts.gram != null ? Object.fromEntries(Object.entries(plate.grams).filter(([k]) => k !== from.id)) : rekey(plate.grams) ?? {};
    await db.plates.put({ ...plate, grams });
  }
  const attempts = await db.attempts.where('recipeId').equals(recipe.id).toArray();
  await db.attempts.bulkPut(attempts.map((a) => ({ ...a, gramlar: rekey(a.gramlar) })));
  // The replaced product goes away if no recipe uses it any more.
  const stillUsed = (await db.recipes.toArray()).some((r) => r.malzemeler.some((m) => m.ingId === from.id));
  if (!stillUsed) await db.ingredients.delete(from.id);
}

export const KIYMA_13: Per100 = { kcal: 195, protein: 19.5, karb: 0, yag: 13 };
export const ZEYTINYAGI: Per100 = { kcal: 884, protein: 0, karb: 0, yag: 100 };
export const SPREY: Per100 = { kcal: 820, protein: 0, karb: 0, yag: 91 };
export const MUSAKKA = 'Patlıcan Musakka (fırın patlıcan + tava kıyma)';
export const MUSAKKA_STEPS: [string, string][] = [
  [
    'Tepsiye yağlı kâğıt ser ve sprey sık. Patlıcanları tek kat yay, üzerlerine de sprey sık. Fırında pişir, yarısında bir kez karıştır.',
    'Tepsiye yağlı kâğıt ser ve biraz zeytinyağı sür. Patlıcanları tek kat yay, üzerlerine de az zeytinyağı gezdir. Fırında pişir, yarısında bir kez karıştır.'
  ],
  ['Tavaya sprey sık, soğanı kavur.', 'Tavaya biraz zeytinyağı koy, soğanı kavur.']
];

export const CORBA = 'Tavuklu Sebze Çorbası';
export const CORBA_STEP: [string, string] = [
  'Tencerede zeytinyağını (10 g) ısıt; soğan, havuç ve biberi sotele.',
  'Tencereye yağ spreyi sık (10 sprey); soğan, havuç ve biberi sotele.'
];

export const MIGRATIONS: Migration[] = [
  {
    // 2026-12-06: the user's köfte mince is %13 fat, like the moussaka's.
    id: 'kofte-kiyma-13',
    run: async () => {
      const to = await ensureIngredient('Dana kıyma %13 yağlı', KIYMA_13);
      await swapIngredient('Lokanta Usulü Yumuşak Köfte', 'Kıyma (%10 yağlı)', to);
    }
  },
  {
    // 2026-12-06: a correction "musakka-zeytinyagi" wrongly replaced the moussaka's
    // oil spray with olive oil (the user does use spray). Put the spray back on
    // devices where it ran; elsewhere this finds no olive oil in the recipe and does nothing.
    id: 'musakka-sprey-geri',
    run: async () => {
      const recipe = (await db.recipes.toArray()).find((r) => normName(r.ad) === normName(MUSAKKA));
      const oil = await ingredientByName('Zeytinyağı');
      if (!recipe || !oil || !recipe.malzemeler.some((m) => m.ingId === oil.id)) return;
      const spray = await ensureIngredient('Yağ spreyi (zeytinyağı)', SPREY, true);
      await swapIngredient(MUSAKKA, 'Zeytinyağı', spray, {
        not: 'yaklaşık 8 sıkış, tepsi + patlıcan + tava',
        steps: MUSAKKA_STEPS.map(([before, after]) => [after, before] as [string, string])
      });
    }
  },
  {
    // 2026-12-06: the soup uses oil spray (10 sprays = 2 g), not 10 g olive oil.
    id: 'corba-yag-spreyi',
    run: async () => {
      const spray = await ensureIngredient('Yağ spreyi (zeytinyağı)', SPREY, true);
      await swapIngredient(CORBA, 'Zeytinyağı', spray, { gram: 2, not: '10 sprey', steps: [CORBA_STEP] });
    }
  },
  {
    // 2026-12-06: the user counts thyme as 0 kcal, like the other spices.
    id: 'kekik-0-kcal',
    run: async () => {
      const kekik = await ingredientByName('Kekik');
      if (kekik) await db.ingredients.put({ ...kekik, kcal: 0, protein: 0, karb: 0, yag: 0 });
    }
  }
];

export async function runMigrations(list: Migration[] = MIGRATIONS): Promise<string[]> {
  const done = new Set<string>(((await db.meta.get(DONE))?.value as string[] | undefined) ?? []);
  const ran: string[] = [];
  for (const m of list) {
    if (done.has(m.id)) continue;
    await db.transaction('rw', [db.recipes, db.ingredients, db.plates, db.attempts], m.run);
    done.add(m.id);
    ran.push(m.id);
    await db.meta.put({ key: DONE, value: [...done] });
  }
  return ran;
}
