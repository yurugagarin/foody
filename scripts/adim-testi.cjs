// Checks: portions follow the user's choice everywhere; steps show amounts; cook mode edits them.
// Run: npm run build && npx vite preview --port 4173, then: node scripts/adim-testi.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:4173/foody/';
let fails = 0;
const V = (sel) => sel + ' >> visible=true';
function check(ok, label, got) {
  if (!ok) fails++;
  console.log((ok ? 'OK   ' : 'FAIL ') + label + (got !== undefined ? ' -> ' + got : ''));
}
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true });
  const open = async (hash) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => { fails++; console.log('PAGEERROR', e.message); });
    await p.goto(BASE + hash);
    await p.waitForTimeout(1200);
    return p;
  };
  const tileKcal = async (p, name) => (await p.locator(`a.tile:has-text("${name}") .kc-dot b`).textContent()).trim();
  const tileText = async (p, name) => (await p.locator(`a.tile:has-text("${name}")`).textContent());
  const portionKcal = async (p) => (await p.locator(V('.rb.kcal b')).first().textContent()).trim();

  // 1) Portions: köfte divided into 2 instead of 4 → gallery follows.
  let p = await open('');
  const before = await tileKcal(p, 'Lokanta Usulü');
  await p.click('a.tile >> text=Lokanta Usulü Yumuşak Köfte');
  await p.waitForTimeout(600);
  const kofte = new URL(p.url()).hash;
  await p.click(V('[aria-label="Porsiyon sayısını azalt"]'));
  await p.click(V('[aria-label="Porsiyon sayısını azalt"]'));
  await p.waitForTimeout(300);
  const detail = await portionKcal(p);
  check((await p.locator(V('text=/2 porsiyon/')).count()) > 0, 'tarif başlığında 2 porsiyon yazıyor');
  await p.close();
  p = await open('');
  check((await tileKcal(p, 'Lokanta Usulü')) === detail && detail !== before, `ana sayfada köfte ${before} → ${detail} kcal`, await tileKcal(p, 'Lokanta Usulü'));
  check((await tileText(p, 'Lokanta Usulü')).includes('2 porsiyon'), 'ana sayfada "2 porsiyon" yazıyor');

  // 2) Steps show amounts.
  await p.click('a.tile >> text=Patlıcan Musakka');
  await p.waitForTimeout(600);
  const musakka = new URL(p.url()).hash;
  check((await p.locator(V('.tag:has-text("Yağ spreyi (zeytinyağı) · 10 sprey")')).count()) >= 2, 'adımlarda "Yağ spreyi · 10 sprey" yazıyor');
  check((await p.locator(V('.tag:has-text("Kuru soğan · 200 g")')).count()) === 1, 'adımda "Kuru soğan · 200 g" yazıyor');
  check((await p.locator(V('.tag:has-text("Dana kıyma %13 yağlı · 400 g")')).count()) === 1, 'adımda "Dana kıyma · 400 g" yazıyor');
  const k0 = await portionKcal(p);
  await p.close();

  // 3) Cook mode: change the spray in the step where it is used.
  p = await open(musakka + '/pisir');
  await p.click(V('text=Sonraki adım'));
  await p.waitForTimeout(250);
  await p.click(V('text=Sonraki adım'));
  await p.waitForTimeout(250);
  const SPRAY = V('section[aria-label="Bu adımdaki malzemeler"] [aria-label="Yağ spreyi (zeytinyağı) sprey sayısı"]');
  check((await p.inputValue(SPRAY)) === '10', 'pişirme modunda 3. adımda sprey 10', await p.inputValue(SPRAY));
  const c0 = (await p.locator(V('.cook .rb.kcal b')).textContent()).trim();
  await p.fill(SPRAY, '14');
  await p.waitForTimeout(300);
  const c1 = (await p.locator(V('.cook .rb.kcal b')).textContent()).trim();
  check(Number(c1) > Number(c0), `14 sprey yazınca porsiyon kalorisi ${c0} → ${c1}`);
  check((await p.locator(V('section[aria-label="Bu adımdaki malzemeler"] >> text=Kuru soğan')).count()) === 1, 'aynı adımda soğan da düzenlenebilir');
  await p.close();
  p = await open(musakka);
  check((await p.inputValue(V('.card [aria-label="Yağ spreyi (zeytinyağı) sprey sayısı"]'))) === '14', 'tarife dönünce Porsiyonum’da 14 sprey');
  check((await p.locator(V('.tag:has-text("Yağ spreyi (zeytinyağı) · 14 sprey")')).count()) >= 2, 'adımlarda artık 14 sprey yazıyor');
  check((await portionKcal(p)) === c1 && c1 !== k0, 'tarif sayfasında da aynı kalori', await portionKcal(p));
  await p.close();
  p = await open('');
  check((await tileKcal(p, 'Patlıcan Musakka')) === c1, 'ana sayfada musakka kalorisi de güncel', await tileKcal(p, 'Patlıcan Musakka'));

  console.log(fails ? `\n${fails} HATA` : '\nHEPSİ TAMAM');
  process.exitCode = fails ? 1 : 0;
  await b.close();
})();
