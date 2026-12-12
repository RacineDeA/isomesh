// Sauvegardes chiffrées et journal d'audit infalsifiable.
// Le scénario principal est une reprise après sinistre : sauvegarde sur un premier serveur, fichier emporté,
// restauration sur un second serveur neuf, puis connexion avec les comptes d'origine.
const { test, expect, startServer } = require('./fixtures');
const { request } = require('@playwright/test');
const fs = require('fs'), path = require('path');

const PHRASE = 'cheval-agrafe-batterie-correct';
const doc = title => ({ title, pages: [{ id: 'p1', name: 'Page 1', items: [{ kind: 'node', id: 'n1', icon: 'server', x: 2, y: 2, label: 'SRV-PAIE-01' }] }] });
const newDiag = async (api, title) => { const r = await api.post('/api/diagrams', { data: { title, doc: doc(title) } }); expect(r.ok(), await r.text()).toBe(true); return (await r.json()).id; };
const titles = async api => (await (await api.get('/api/diagrams')).json()).map(d => d.title);

test('sauvegarde chiffrée : illisible sans la phrase, restaurée sur un serveur neuf avec les comptes et les schémas', async () => {
  const a = await startServer(), b = await startServer();
  try {
    const nina = await a.user('nina', 'Nina Faure');
    await newDiag(a.admin.api, 'Réseau du siège'); await newDiag(nina.api, 'Agence de Lyon');

    // pas de sauvegarde sans phrase secrète, et une phrase trop courte est refusée
    expect((await a.admin.api.post('/api/backups/run', { data: {} })).status()).toBe(400);
    expect((await a.admin.api.put('/api/backups', { data: { on: true, passphrase: 'court' } })).status()).toBe(400);
    // un membre n'a pas accès aux sauvegardes
    expect((await nina.api.get('/api/backups')).status()).toBe(403);

    const set = await (await a.admin.api.put('/api/backups', { data: { on: true, every: 'jour', hour: 3, keep: 7, passphrase: PHRASE } })).json();
    expect(set.hasKey).toBe(true); expect(set.next).toBeGreaterThan(Date.now() - 5000); // la première planifiée est faite tout de suite
    expect(JSON.stringify(set)).not.toContain(PHRASE); // ni la phrase ni la clé ne repartent vers le navigateur
    expect(fs.readFileSync(path.join(a.dir, 'reglages.json'), 'utf8')).not.toContain(PHRASE);

    const run = await (await a.admin.api.post('/api/backups/run', { data: {} })).json();
    const bk = run.list[0]; expect(bk.kind).toBe('manuelle'); expect(bk.diagrams).toBe(2); expect(bk.users).toBe(2);

    // le fichier est chiffré : aucun nom de schéma, d'équipement ou de compte en clair
    const file = await (await a.admin.api.get('/api/backups/file/' + bk.name)).body();
    const raw = file.toString('latin1');
    for (const s of ['Réseau du siège', 'SRV-PAIE-01', 'nina', 'Nina Faure']) expect(raw).not.toContain(s);
    expect(raw.startsWith('ISOMESH-SAUVEGARDE-1')).toBe(true);

    // vérification sans restaurer : mauvaise phrase refusée, bonne phrase acceptée
    expect((await a.admin.api.post('/api/backups/check', { data: { name: bk.name, passphrase: 'pas-la-bonne-phrase' } })).status()).toBe(400);
    const chk = await (await a.admin.api.post('/api/backups/check', { data: { name: bk.name, passphrase: PHRASE } })).json();
    expect(chk).toMatchObject({ ok: true, diagrams: 2, users: 2 });

    // un octet modifié dans le fichier : la sauvegarde est refusée (chiffrement authentifié)
    const bad = Buffer.from(file); bad[bad.length - 40] ^= 1;
    expect((await a.admin.api.post('/api/backups/check', { data: { data: bad.toString('base64'), passphrase: PHRASE } })).status()).toBe(400);

    // ---- sinistre : le serveur A est perdu ; on restaure le fichier emporté sur le serveur B, neuf ----
    await newDiag(b.admin.api, 'Schéma du serveur neuf');
    const rest = await b.admin.api.post('/api/backups/restore', { data: { data: file.toString('base64'), fileName: bk.name, passphrase: PHRASE, confirm: true } });
    expect(rest.ok(), await rest.text()).toBe(true);
    const rr = await rest.json(); expect(rr.diagrams).toBe(2); expect(rr.safety).toMatch(/avant-restauration/);

    // les comptes d'origine se connectent avec leurs mots de passe d'origine et retrouvent leurs schémas
    const ctx = await request.newContext({ baseURL: b.url, extraHTTPHeaders: { 'x-isomesh': '1' } });
    expect((await ctx.post('/api/login', { data: { username: 'nina', password: nina.password } })).ok()).toBe(true);
    expect(await titles(ctx)).toEqual(['Agence de Lyon']);
    const adm = await request.newContext({ baseURL: b.url, extraHTTPHeaders: { 'x-isomesh': '1' } });
    expect((await adm.post('/api/login', { data: { username: 'alex', password: a.admin.password } })).ok()).toBe(true);
    expect((await titles(adm)).sort()).toEqual(['Agence de Lyon', 'Réseau du siège']);
    // l'état d'avant la restauration a été mis de côté sur B, et le journal d'audit restauré est toujours intègre
    const lst = await (await adm.get('/api/backups')).json();
    expect(lst.list.some(x => x.kind === 'avant-restauration')).toBe(true);
    const ver = await (await adm.get('/api/audit/verify')).json();
    expect(ver.ok, JSON.stringify(ver.broken)).toBe(true);
    const log = await (await adm.get('/api/audit?q=sauvegarde')).json();
    expect(log.some(e => e.a === 'sauvegarde.restauration')).toBe(true);
    await ctx.dispose(); await adm.dispose();
  } finally { await a.stop(); await b.stop(); }
});

test('sauvegardes planifiées : faites toutes seules, et seules les N dernières sont gardées', async () => {
  // horloge accélérée pour le test : une vérification toutes les 300 ms, une sauvegarde par période de 1,5 s
  const s = await startServer({ ISOMESH_BACKUP_TICK_MS: '300', ISOMESH_BACKUP_PERIOD_MS: '1500' });
  try {
    await newDiag(s.admin.api, 'Planifié');
    await s.admin.api.put('/api/backups', { data: { on: true, every: 'jour', hour: 3, keep: 2, passphrase: PHRASE } });
    // la première arrive tout de suite, puis une par période ; les plus anciennes sont effacées au-delà de 2
    await expect.poll(async () => (await (await s.admin.api.get('/api/audit?q=sauvegarde.creation')).json()).length, { timeout: 15000 }).toBeGreaterThanOrEqual(4);
    const l = (await (await s.admin.api.get('/api/backups')).json()).list.filter(x => x.kind === 'auto');
    expect(l.length).toBe(2);
    // une sauvegarde planifiée se relit avec la phrase choisie
    expect((await (await s.admin.api.post('/api/backups/check', { data: { name: l[0].name, passphrase: PHRASE } })).json()).ok).toBe(true);
  } finally { await s.stop(); }
});

test('journal d\'audit infalsifiable : une ligne modifiée, supprimée ou ajoutée à la main est détectée', async () => {
  const s = await startServer();
  try {
    const api = s.admin.api, f = path.join(s.dir, 'audit.log');
    await s.user('zoe', 'Zoé Petit'); await newDiag(api, 'A'); await newDiag(api, 'B');
    const ok = await (await api.get('/api/audit/verify')).json();
    expect(ok.ok).toBe(true); expect(ok.chained).toBeGreaterThan(3); expect(ok.start).toBe('origine');
    const good = fs.readFileSync(f, 'utf8');
    const lines = good.trim().split('\n');

    // 1. modifier le détail d'une ligne (effacer une trace)
    const e = JSON.parse(lines[1]); e.d = 'rien à signaler'; lines[1] = JSON.stringify(e);
    fs.writeFileSync(f, lines.join('\n') + '\n');
    let v = await (await api.get('/api/audit/verify')).json();
    expect(v.ok).toBe(false); expect(v.broken.map(x => x.k)).toContain('modifiee');

    // 2. supprimer une ligne au milieu
    const l2 = good.trim().split('\n'); l2.splice(2, 1); fs.writeFileSync(f, l2.join('\n') + '\n');
    v = await (await api.get('/api/audit/verify')).json();
    expect(v.ok).toBe(false); expect(v.broken.map(x => x.k)).toContain('chaine');

    // 3. ajouter une fausse ligne non scellée
    fs.writeFileSync(f, good + JSON.stringify({ t: Date.now(), ip: '1.2.3.4', by: 'alex', name: 'Alex', a: 'connexion', d: '' }) + '\n');
    v = await (await api.get('/api/audit/verify')).json();
    expect(v.ok).toBe(false); expect(v.broken.map(x => x.k)).toContain('non-scellee');

    // 4. couper la fin du journal
    fs.writeFileSync(f, good.trim().split('\n').slice(0, -2).join('\n') + '\n');
    v = await (await api.get('/api/audit/verify')).json();
    expect(v.ok).toBe(false); expect(v.broken.map(x => x.k)).toContain('tronque');
  } finally { await s.stop(); }
});

test('onglet « Sauvegardes » : phrase secrète, sauvegarde, vérification puis restauration depuis l\'interface', async ({ browser }) => {
  const s = await startServer();
  try {
    const ctx = await browser.newContext({ storageState: await s.admin.api.storageState() }), page = await ctx.newPage();
    const errs = []; page.on('pageerror', e => errs.push(e.message));
    await newDiag(s.admin.api, 'Avant la sauvegarde');
    await page.goto(s.url + '/'); await page.waitForFunction(() => typeof NET !== 'undefined' && NET.me);
    const dlg = async v => { await page.fill('#uiDlgIn', v); await page.click('#uiDlg [data-dlg="1"]'); };
    await page.evaluate(() => NET.openTeam('sauvegardes'));
    const box = page.locator('#bkBox');
    await expect(box).toContainText('Pas encore choisie');
    // phrase secrète saisie deux fois
    await box.locator('[data-bkpass]').click(); await dlg(PHRASE); await dlg(PHRASE);
    await expect(box).toContainText('✓ Choisie');
    await box.locator('[data-bkrun]').click();
    await expect(box.locator('.ditem')).toHaveCount(1);
    await expect(box.locator('.ditem')).toContainText('1 schéma(s)');
    // vérification : mauvaise phrase refusée, bonne phrase acceptée
    await box.locator('[data-bkchk]').click(); await dlg('une-autre-phrase-fausse');
    await expect(page.locator('#toast, .toast').last()).toContainText('Phrase secrète incorrecte');
    await box.locator('[data-bkchk]').click(); await dlg(PHRASE);
    await expect(page.locator('#uiDlg')).toContainText('Sauvegarde lisible');
    await page.click('#uiDlg [data-dlg="1"]');
    // un schéma créé après la sauvegarde disparaît à la restauration
    await newDiag(s.admin.api, 'Après la sauvegarde');
    await box.locator('[data-bkrest]').click(); await dlg(PHRASE);
    await expect(page.locator('#uiDlg')).toContainText('Tout ce qui a été fait depuis sera remplacé');
    await page.click('#uiDlg [data-dlg="1"]');
    await page.waitForEvent('load');
    await expect.poll(async () => (await titles(s.admin.api)).sort()).toEqual(['Avant la sauvegarde']);
    expect(errs).toEqual([]);
    await ctx.close();
  } finally { await s.stop(); }
});
