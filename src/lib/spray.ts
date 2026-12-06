import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { normName } from './nutrition';

/**
 * Spray products (cooking oil spray) are entered as a number of sprays, not grams.
 * Grams stay the stored truth; sprays are converted with the user's setting.
 */
export const SPRAY_KEY = 'spreyPerGram';
export const DEFAULT_SPRAYS_PER_GRAM = 5;

export function isSprayName(ad: string): boolean {
  return /sprey|spray/.test(normName(ad));
}

/** An ingredient counts in sprays when marked so, or by default when its name says "sprey". */
export function isSpray(ing: { ad: string; sprey?: boolean } | undefined): boolean {
  return !!ing && (ing.sprey ?? isSprayName(ing.ad));
}

/** Sprays per gram (Ayarlar), 5 unless changed. */
export function useSpraysPerGram(): number {
  const v = useLiveQuery(() => db.meta.get(SPRAY_KEY), []);
  const n = Number(v?.value);
  return n > 0 ? n : DEFAULT_SPRAYS_PER_GRAM;
}

export function gramsToSprays(g: number, perGram: number): number {
  return Math.round(g * perGram);
}

export function spraysToGrams(n: number, perGram: number): number {
  return Math.round((n / perGram) * 1000) / 1000;
}

/** "10 sprey" or "40 g", Turkish decimals. */
export function amountText(spray: boolean, g: number, perGram: number): string {
  return spray ? `${gramsToSprays(g, perGram)} sprey` : `${String(Math.round(g * 10) / 10).replace('.', ',')} g`;
}
