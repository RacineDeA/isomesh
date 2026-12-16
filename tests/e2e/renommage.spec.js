// Renommage sur place des pages (onglets du bas) et des calques : double-clic, Entrée valide, Échap annule
const { test, expect } = require('./fixtures');

test('double-clic sur un onglet de page : renommage sur place', async ({ localPage: page }) => {
  const tab = page.locator('#pages .ptab').last();
  await tab.dblclick();
  const inp = page.locator('#pages input.inl-ed');
  await expect(inp).toBeFocused();
  await inp.fill('Infrastructure (configurations) — siège');
  await inp.press('Enter');
  await expect(page.locator('#pages .ptab').last()).toContainText('Infrastructure (configurations) — siège');
  expect(await page.evaluate(() => S.doc.pages.at(-1).name)).toBe('Infrastructure (configurations) — siège');

  await page.locator('#pages .ptab').last().dblclick();
  await page.locator('#pages input.inl-ed').fill('Annulé');
  await page.locator('#pages input.inl-ed').press('Escape');
  await expect(page.locator('#pages input.inl-ed')).toHaveCount(0);
  expect(await page.evaluate(() => S.doc.pages.at(-1).name)).toBe('Infrastructure (configurations) — siège');
});

test('double-clic sur un calque : renommage sur place', async ({ localPage: page }) => {
  await page.click('#bLayers');
  await page.click('[data-ladd]');
  await page.locator('#layersPop .lyr .ln').nth(1).dblclick();
  const inp = page.locator('#layersPop input.inl-ed');
  await expect(inp).toBeFocused();
  await inp.fill('Sécurité');
  await inp.press('Enter');
  await expect(page.locator('#layersPop .lyr .ln').nth(1)).toHaveText('Sécurité');
  expect(await page.evaluate(() => page().layers[1].name)).toBe('Sécurité');
});
