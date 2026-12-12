// Langue de l'interface : français ou anglais selon le navigateur, au choix ensuite ; le contenu des schémas n'est jamais traduit
const { test, expect } = require('./fixtures');

const blank = title => ({ v: 1, title, pages: [{ id: 'p1', name: 'Accueil', items: [] }], customIcons: [] });

test('navigateur en français : interface en français', async ({ localPage: page }) => {
  await expect(page.locator('#mFile .hm-b span').first()).toHaveText('Fichier');
  expect(await page.evaluate(() => [I18N.lang, document.documentElement.lang])).toEqual(['fr', 'fr']);
});

test.describe('navigateur en anglais', () => {
  test.use({ locale: 'en-US' });

  test("interface en anglais, y compris pour ce qui apparaît ensuite ; le nom d'une page n'est pas traduit", async ({ localPage: page }) => {
    expect(await page.evaluate(() => [I18N.lang, document.documentElement.lang])).toEqual(['en', 'en']);
    await expect(page.locator('#mFile .hm-b span').first()).toHaveText('File');
    await expect(page.locator('#mTools .hm-b span').first()).toHaveText('Tools');
    await expect(page.locator('[data-cmd="present"] span')).toHaveText('Present');
    await expect(page.locator('[data-cmd="undo"]')).toHaveAttribute('title', 'Undo (⌘Z)');
    // nouveaux éléments ajoutés à la page : traduits à leur apparition
    await page.evaluate(() => toast('Le dossier est vide.'));
    await expect(page.locator('#toast')).toHaveText('The folder is empty.');
    // le nom d'une page reste tel quel, même s'il ressemble à un texte de l'interface
    await page.evaluate(() => { S.doc.pages[S.cur].name = 'Accueil'; buildPages(); });
    await expect(page.locator('.ptab.on')).toContainText('Accueil');
  });

  test('le bouton de langue repasse en français et le choix est retenu', async ({ localPage: page }) => {
    await page.click('#mMore [data-menu]');
    await page.click('#mMore [data-cmd="lang"]');
    await page.waitForFunction(() => typeof I18N !== 'undefined' && I18N.lang === 'fr' && S.doc);
    await expect(page.locator('#mFile .hm-b span').first()).toHaveText('Fichier');
    expect(await page.evaluate(() => localStorage.getItem('isomesh.lang'))).toBe('fr');
  });

  test('éditeur en anglais : nouvel équipement, fiche, messages avec un nom entre guillemets', async ({ localPage: page }) => {
    const n = await page.evaluate(() => { addNode('router', [2, 2]); return S.doc.pages[S.cur].items.at(-1); });
    expect(n.label).toBe('Router');
    await expect(page.locator('#props')).toContainText('Device sheet');
    await expect(page.locator('#props')).toContainText('IP address');
    await page.evaluate(() => toast('Dossier « Clients » créé'));
    await expect(page.locator('#toast')).toHaveText('Folder "Clients" created');
    await page.evaluate(() => toast('⚠️ Fichier invalide'));
    await expect(page.locator('#toast')).toHaveText('⚠️ Invalid file');
  });

  test('inventaire CSV en anglais : export avec en-têtes anglais, réimport reconnu', async ({ localPage: page }) => {
    const csv = await page.evaluate(async () => { let t = ''; const d = window.download; window.download = async (n, b) => { t = n + '\n' + await b.text(); }; exportCSV(); await new Promise(r => setTimeout(r, 200)); window.download = d; return t; });
    expect(csv).toMatch(/ - inventory\.csv\n/);
    expect(csv).toContain('Page,Name,Type,Subtitle,Hostname,IP,VLAN,OS,Role,Owner,Model,Status,Notes');
    // page déjà remplie : l'import passe par la comparaison, validée dans le panneau (en anglais)
    await page.evaluate(() => importCSV('Name,Type,IP,Status\nedge-fw,Firewall,10.9.0.1,In service\nnas-01,Storage / NAS,10.9.0.5,Planned', 'inventory.csv'));
    await expect(page.locator('#cmpPanel')).toContainText('New devices');
    await page.click('#cmpPanel [data-cmpok]');
    const r = await page.evaluate(() => {
      const add = S.doc.pages[S.cur].items.filter(i => i.kind === 'node' && /edge-fw|nas-01/.test(i.label));
      return add.map(i => [i.label, i.icon, i.info.status]); });
    expect(r).toEqual(expect.arrayContaining([['edge-fw', 'firewall', 'ok'], ['nas-01', 'storage', 'plan']]));
  });

  test('accueil du serveur en anglais ; les titres des schémas restent ceux de leurs auteurs', async ({ srv, openAs }) => {
    expect((await srv.admin.api.post('/api/diagrams', { data: { title: 'Nouveau schéma', doc: blank('Nouveau schéma') } })).status()).toBe(201);
    const page = await openAs(srv.admin, '#accueil');
    await expect(page.locator('.hm-hello h1')).toHaveText(/^(Hello|Good evening) Alex/);
    await expect(page.locator('.hm-top [data-hm="new"]')).toHaveText('+ New diagram');
    await expect(page.locator('.hm-card .hm-info b').first()).toHaveText('Nouveau schéma');
    await expect(page.locator('.hm-card .hm-info small').first()).toHaveText('1 page · 0 elements');
  });
  test('messages du serveur et page 404 en anglais', async ({ page, srv }) => {
    await page.goto(srv.url + '/');
    await page.waitForSelector('#fLogin input[name=password]');
    // saisie directe : le formulaire replace le focus sur l'identifiant juste après son affichage
    await page.evaluate(pw => { const f = document.querySelector('#fLogin'); f.username.value = 'alex'; f.password.value = pw; f.requestSubmit(); }, 'pas-le-bon-' + Date.now());
    await expect(page.locator('#fLogin .err')).toHaveText('Wrong username or password');
    await expect(page.locator('#mNet h3')).toHaveText('Sign in');
    const r = await page.goto(srv.url + '/page-qui-n-existe-pas');
    expect(r.status()).toBe(404);
    await expect(page.locator('h1')).toHaveText('Error 404: packet lost');
    await expect(page.locator('#retry')).toHaveText('Run diagnostics again');
    await expect(page.locator('#out')).toContainText('not found: 100% packet loss');
  });
  test('contenu fourni en anglais : démo, tutoriel, modèles, exemple texte ; types d\'équipement anglais à l\'import CSV', async ({ localPage: page }) => {
    const r = await page.evaluate(() => {
      const d = sampleDoc(), t = tutorialDoc(), lan = TEMPLATES.find(x => x.id === 'lan').build();
      return { title: d.title, page: d.pages[0].name, scene: d.scenes[1].title, focus: d.scenes[1].focus.length, wiki: d.wiki.split('\n')[0],
        tuto: t.title, tpages: t.pages.map(p => p.name), lan: lan.items.filter(i => i.kind === 'zone').map(z => z.label),
        dsl: DSL_EX.split('\n')[0], icons: ['Access point', 'Domain controller', 'Workstation', 'Firewall'].map(iconFromType) };
    });
    expect(r.title).toBe('Project — Infrastructure');
    expect(r.page).toBe('3-tier web infrastructure');
    expect(r.scene).toBe('Incoming traffic');
    expect(r.focus).toBe(6);
    expect(r.wiki).toBe('# Runbook — 3-tier web infrastructure');
    expect(r.tuto).toBe('Isomesh tutorial');
    expect(r.tpages).toEqual(['1 · The basics', '2 · Links and traffic', '3 · Sheets and IP plan', '4 · Network analysis', '5 · Present and share']);
    expect([...r.lan].sort()).toEqual(['VLAN 10 — Users', 'VLAN 20 — Servers', 'VLAN 30 — Wi-Fi']);
    expect(r.dsl).toBe('# Diagram described as text — one line per element or link');
    expect(r.icons).toEqual(['wifi', 'ad', 'desktop', 'firewall']);
  });
});
