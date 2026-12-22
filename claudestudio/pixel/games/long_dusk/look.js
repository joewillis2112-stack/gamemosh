export default async ({ page, go, pick, tap, shot }) => {
  await go(1600); await shot(); await pick(0); await go(300); await shot(); await pick(5); await go(700); await shot(); await go(2600); await pick(0);
  await go(3000); await shot(); await pick(0); await go(400); await shot(); await pick(0); await pick(1); await pick(5); await pick(3); await go(500); await shot(); await pick(0); await go(700); await shot();
  for (let i = 0; i < 30; i++) { await go(900); if (await page.evaluate(() => P.frame) > 1e9) break; if (i === 6 || i === 14 || i === 24) await shot(); if (i > 6) await tap(); }
};
