// Suppression d'un dossier : avec son contenu (schémas à la corbeille) ou en gardant le contenu
const { test, expect } = require('./fixtures');

const blank = title => ({ v: 1, title, pages: [{ id: 'p1', name: 'Page 1', items: [] }], customIcons: [] });
async function diagram(u, title, access) {
  const r = await u.api.post('/api/diagrams', { data: { title, doc: blank(title) } });
  expect(r.status()).toBe(201);
  const id = (await r.json()).id;
  if (access) expect((await u.api.put(`/api/diagrams/${id}/access`, { data: { team: 'none', users: access } })).ok()).toBe(true);
  return id;
}
const ids = async u => (await (await u.api.get('/api/diagrams')).json()).map(d => d.id);
const trash = async u => (await (await u.api.get('/api/trash')).json()).map(d => d.id);
const folders = async u => (await (await u.api.get('/api/folders')).json());

// ouvre l'accueil, lance « Supprimer le dossier » et répond à la fenêtre de confirmation
async function deleteFolder(page, fid, answer) {
  await page.evaluate(async () => { await HOME.loadFolders(); HOME.list = await NET.api('/api/diagrams'); HOME.render(); });
  await page.evaluate(id => { HOME.folderAct('del', id); }, fid);
  await expect(page.locator('#uiDlg.open')).toBeVisible();
  const text = await page.locator('#uiDlg').textContent();
  await page.click(`#uiDlg [data-dlg="${answer}"]`);
  return text;
}

test('dossier personnel supprimé avec son contenu : schémas à la corbeille, ceux des collègues conservés', async ({ srv, openAs }) => {
  const ines = await srv.user('ines', 'Inès Garnier'), lucas = await srv.user('lucas', 'Lucas Petit');
  const a = await diagram(ines, 'Client A — LAN'), b = await diagram(ines, 'Client A — WiFi'), keep = await diagram(ines, 'Hors dossier');
  const col = await diagram(lucas, 'Schéma de Lucas', { [ines.id]: 'edit' });
  const put = await ines.api.put('/api/folders', { data: {
    folders: [{ id: 'clientA001', name: 'Client A' }, { id: 'clientA002', name: 'Sites', parent: 'clientA001' }],
    place: { [a]: 'clientA001', [b]: 'clientA002', [col]: 'clientA001' } } });
  expect(put.ok()).toBe(true);

  const page = await openAs(ines);
  const msg = await deleteFolder(page, 'clientA001', 1);
  expect(msg).toContain('3 schémas et 1 sous-dossier');
  expect(msg).toContain('2 schémas partent dans la corbeille');
  expect(msg).toContain('1 schéma que vous ne pouvez pas supprimer remonte');

  await expect.poll(() => trash(ines)).toEqual(expect.arrayContaining([a, b]));
  const left = await ids(ines);
  expect(left).toEqual(expect.arrayContaining([keep, col]));
  expect(left).not.toContain(a);
  expect(left).not.toContain(b);
  const f = await folders(ines);
  expect(f.folders).toEqual([]);
  expect(f.place[col]).toBeUndefined(); // le schéma du collègue est revenu à l'accueil
  await expect(page.locator('#toast')).toContainText('2 schémas dans la corbeille');
});

test('« Garder le contenu » : rien ne part à la corbeille, tout remonte d\'un niveau', async ({ srv, openAs }) => {
  const thomas = await srv.user('thomasr', 'Thomas Roy');
  const a = await diagram(thomas, 'Plan A'), b = await diagram(thomas, 'Plan B');
  await thomas.api.put('/api/folders', { data: {
    folders: [{ id: 'parent0001', name: 'Projets' }, { id: 'archiv0001', name: 'Archives', parent: 'parent0001' }, { id: 'archiv0002', name: '2025', parent: 'archiv0001' }],
    place: { [a]: 'archiv0001', [b]: 'archiv0002' } } });

  const page = await openAs(thomas);
  await deleteFolder(page, 'archiv0001', 2);
  await expect.poll(async () => (await folders(thomas)).folders.map(x => x.id).sort()).toEqual(['archiv0002', 'parent0001']);
  const f = await folders(thomas);
  expect(f.folders.find(x => x.id === 'archiv0002').parent).toBe('parent0001');
  expect(f.place).toMatchObject({ [a]: 'parent0001', [b]: 'archiv0002' });
  expect(await trash(thomas)).toEqual([]);
});

test('dossier d\'équipe supprimé avec son contenu, sous-dossier compris', async ({ srv, openAs }) => {
  const a = await diagram(srv.admin, 'Équipe — cœur'), b = await diagram(srv.admin, 'Équipe — accès');
  const top = (await (await srv.admin.api.post('/api/team-folders', { data: { name: 'Infra commune' } })).json()).id;
  const sub = (await (await srv.admin.api.post('/api/team-folders', { data: { name: 'Bâtiment B', parent: top } })).json()).id;
  for (const [d, f] of [[a, top], [b, sub]]) expect((await srv.admin.api.put('/api/team-folders/place', { data: { diagram: d, folder: f } })).ok()).toBe(true);

  const page = await openAs();
  const msg = await deleteFolder(page, top, 1);
  expect(msg).toContain('Pour toute l\'équipe');
  await expect.poll(async () => (await folders(srv.admin)).team.folders.filter(x => [top, sub].includes(x.id)).length).toBe(0);
  expect(await trash(srv.admin)).toEqual(expect.arrayContaining([a, b]));
});

test('dossier vide : simple confirmation, sans choix', async ({ srv, openAs }) => {
  const nora = await srv.user('noram', 'Nora Diallo');
  await nora.api.put('/api/folders', { data: { folders: [{ id: 'vide000001', name: 'Vide' }], place: {} } });
  const page = await openAs(nora);
  const msg = await deleteFolder(page, 'vide000001', 1);
  expect(msg).toContain('Le dossier est vide');
  await expect.poll(async () => (await folders(nora)).folders).toEqual([]);
});
