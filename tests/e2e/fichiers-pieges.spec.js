// Fichiers piégés (fuzzing) : chaque import reçoit en masse des versions déformées de fichiers valides
// (octets changés, morceaux coupés ou répétés, caractères de contrôle, balises HTML, très longues lignes, imbrications profondes,
// valeurs du mauvais type…). Rien ne doit planter, bloquer la page plus de 5 s, exécuter du code injecté ni polluer les objets JavaScript.
// Tirage reproductible : FUZZ_SEED=… pour rejouer un tirage, FUZZ_N=… pour en faire plus (150 par import par défaut).
const fs = require('fs');
const { test, expect, EX } = require('./fixtures');

const N = +process.env.FUZZ_N || 150;
const SEED = +process.env.FUZZ_SEED || 20261212;

const CORPUS = {
  csv: [fs.readFileSync(EX('inventaire-fictif.csv'), 'utf8'), fs.readFileSync(EX('modele-inventaire.csv'), 'utf8')],
  nmap: [fs.readFileSync(EX('scan-nmap-fictif.xml'), 'utf8')],
  json: [fs.readFileSync(EX('demo-isomesh.json'), 'utf8'), fs.readFileSync(EX('tutoriel-isomesh.json'), 'utf8')],
  sorties: [fs.readFileSync(require('path').join(__dirname, 'sorties.spec.js'), 'utf8').split('const SORTIES = `')[1].split('`;')[0],
    'SW1#show lldp neighbors detail\nLocal Intf: Gi1/0/2\nChassis id: 0011.2233.4455\nPort id: Gi0/1\nSystem Name: SW2\nSystem Capabilities: B,R\nManagement Addresses:\n    IP: 10.1.1.2\n\n' +
    'Interface:    eth0, via: LLDP\n  Chassis:\n    SysName:      srv-01\n    MgmtIP:       10.1.1.9\n    Capability:   Bridge, off\n  Port:\n    PortID:       ifname eno1\n\n' +
    '? (10.1.1.7) at 00:11:22:33:44:55 [ether] on eth0\n10.1.1.8 dev eth0 lladdr 00:11:22:33:44:66 REACHABLE\n  10.1.1.20            00-11-22-33-44-77     dynamique\n'],
};

// mutations exécutées dans la page, avec un générateur pseudo-aléatoire reproductible
const MUTATE = `
const rng=(s=>()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296})(SEED);
const ri=n=>Math.floor(rng()*n),pick=a=>a[ri(a.length)];
const DICT=['<','>','"',"'",'&','\\u0000','\\ufeff','\\u202e','\\ud800','\\r','\\t',';;;;',',,,,','\\n\\n\\n','<img src=x onerror="window.__piege=1">',
  '<script>window.__piege=1<\\/script>','"><svg onload="window.__piege=1">','javascript:window.__piege=1',']]>','<![CDATA[','<!DOCTYPE r [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;">]>','&b;','&#0;','-->',
  '__proto__','constructor','prototype','{"__proto__":{"pollue":1}}','-1','0','1e309','NaN','99999999999999999999','-0','255.255.255.256','10.0.0.0/33','::ffff:1.2.3.4',
  'ffff.ffff.ffff','00:00:00:00:00:00','Gi1/0/','Device ID:','Interface:','Port ID (outgoing port):','Internet  ','DYNAMIC','#show ','<host>','</host>','<address addr="','"/>','{','}','[',']',':','null'];
const big=()=>pick(['a','<','é','𝕏','\\u0000',';','"','(','a(']).repeat(pick([1000,20000,200000]));
function mutate(s){const n=1+ri(6);for(let k=0;k<n;k++){const i=ri(s.length+1),j=Math.min(s.length,i+ri(200));switch(ri(10)){
  case 0:s=s.slice(0,i)+String.fromCharCode(ri(65536))+s.slice(i+1);break;
  case 1:s=s.slice(0,i)+s.slice(j);break;
  case 2:s=s.slice(0,i)+s.slice(i,j).repeat(Math.min(1+ri(50),Math.floor(4e6/(j-i+1))))+s.slice(i);break;
  case 3:s=s.slice(0,i)+pick(DICT)+s.slice(i);break;
  case 4:s=s.slice(0,ri(s.length));break;
  case 5:s=s.slice(0,i)+big()+s.slice(i);break;
  case 6:{const L=s.split('\\n');if(L.length>1){const a=ri(L.length);L.splice(ri(L.length),0,...Array(Math.min(1+ri(2000),Math.floor(4e6/(L[a].length+1)))).fill(L[a]))}s=L.join('\\n');break}
  case 7:s=s.replace(/[;,\\t]/g,m=>rng()<.3?pick([';',',','\\t','"','']):m);break;
  case 8:s=s.slice(0,i)+'\\r'+s.slice(i);break;
  default:s=s.split('').map(c=>rng()<.01?String.fromCharCode(ri(128)):c).join('')}s=s.slice(0,4e6)}return s} /* un vrai fichier importé reste sous quelques Mo */
// mutation de structure pour le JSON : une valeur au hasard remplacée par une valeur du mauvais type
const ODD=()=>pick([null,0,-1,1e308,NaN,'',big(),[],{},[[[[[]]]]],true,'<img src=x onerror="window.__piege=1">',JSON.parse('{"__proto__":{"pollue":1},"x":1}'),Array(5000).fill(0),'__proto__',{id:1,kind:'node'},[{}],'1e3']);
function tweak(o){for(let n=1+ri(5);n--;)tweak1(o);return o}
function tweak1(o,d=0){if(o&&typeof o==='object'&&d<12){const ks=Object.keys(o);if(ks.length){const k=pick(ks);if(rng()<.3||!o[k]||typeof o[k]!=='object')o[k]=ODD();else tweak1(o[k],d+1)}}return o}
`;

async function fuzz(page, kind, corpus, runOne) {
  // FUZZ_TRACE=fichier : chaque entrée y est écrite avant d'être essayée (pour retrouver celle qui fait tomber le navigateur)
  if (process.env.FUZZ_TRACE) await page.exposeFunction('__trace', (k, x) => (!process.env.FUZZ_K || +process.env.FUZZ_K === k) && fs.writeFileSync(process.env.FUZZ_TRACE, k + '\n' + x));
  return page.evaluate(async ({ kind, corpus, N, SEED, MUTATE, runOne }) => {
    const { mutate, tweak, ri } = eval('(()=>{' + MUTATE + ';return{mutate,tweak,rng,ri}})()'), run = new Function('input', 'tweak', 'return (async()=>{' + runOne + '})()');
    // vitesse de la machine : un même calcul de référence (≈ 32 ms sur le Mac de développement) ; la limite de lenteur s'ajuste d'autant,
    // pour attraper les emballements (coût quadratique) sans échouer sur un serveur d'intégration plus lent
    const bench = () => { const t = performance.now(); let a = []; for (let i = 0; i < 3e5; i++) a.push((i * 7919) % 1e4); a.sort((x, y) => x - y); JSON.parse(JSON.stringify(a)); return performance.now() - t };
    const speed = Math.max(1, Math.min(bench(), bench(), bench()) / 32);
    const fails = [], slow = [];
    for (let k = 0; k < N; k++) {
      // chaque essai part d'un schéma vierge, sans historique d'annulation : la mémoire mesurée est celle d'un seul import
      S.doc.pages = [{ id: 'pz', name: 'Page', items: [] }]; S.cur = 0; S.hist = []; S.fut = []; S.sel.clear();
      const input = mutate(corpus[ri(corpus.length)]); if (window.__trace) await window.__trace(k, input); const t0 = performance.now();
      try { await run(input, tweak) } catch (e) { fails.push({ k, err: String(e && e.stack || e).slice(0, 400), sample: input.slice(0, 200) }); (window.__lents = window.__lents || []).push(input) }
      const dt = performance.now() - t0; if (dt > (5000 + 2 * input.split("\n").length) * speed) slow.push({ k, ms: Math.round(dt), vitesse: +speed.toFixed(2), len: input.length, lignes: input.split('\n').length, elements: S.doc.pages.reduce((a, p) => a + p.items.length, 0), sample: input.slice(0, 120) }), (window.__lents = window.__lents || []).push(input);
      try { closeModals(); CMP.close() } catch (e) {}
    }
    return { kind, fails, slow, xss: window.__piege === 1, pollue: ({}).pollue === 1 };
  }, { kind, corpus, N, SEED: SEED + kind.length * 7919, MUTATE, runOne });
}

// FUZZ_DUMP=dossier : les entrées qui ont échoué ou traîné y sont écrites, pour les rejouer à la main
const dump = async (page, kind) => { if (!process.env.FUZZ_DUMP) return; const l = await page.evaluate(() => window.__lents || []);
  fs.mkdirSync(process.env.FUZZ_DUMP, { recursive: true }); l.forEach((x, i) => fs.writeFileSync(require('path').join(process.env.FUZZ_DUMP, `${kind}-${i}.txt`), x)); };
const check = r => {
  expect(r.fails, `${r.kind} : exceptions (FUZZ_SEED=${SEED})`).toEqual([]);
  expect(r.slow, `${r.kind} : imports anormalement lents (5 s + 2 ms par ligne) (FUZZ_SEED=${SEED})`).toEqual([]);
  expect(r.xss, `${r.kind} : code injecté exécuté`).toBe(false);
  expect(r.pollue, `${r.kind} : prototype d'objet pollué`).toBe(false);
};

test.describe.configure({ timeout: 240_000 });

test('fichiers piégés : inventaire CSV', async ({ localPage }) => {
  check(await fuzz(localPage, 'csv', CORPUS.csv, `parseCSV(input);importCSV(input,'piege.csv');render();if(!S.doc.pages.every(p=>Array.isArray(p.items)))throw new Error('page sans éléments')`));
});

test('fichiers piégés : scan Nmap (XML)', async ({ localPage }) => {
  check(await fuzz(localPage, 'nmap', CORPUS.nmap, `nmapHosts(input);importNmap(input,'piege.xml');render()`));
});

test('fichiers piégés : schéma Isomesh (JSON abîmé et valeurs du mauvais type)', async ({ localPage }) => {
  const prev = await localPage.evaluate(() => JSON.stringify(S.doc).length);
  // texte abîmé : refusé proprement ; texte valide mais valeurs du mauvais type : chargé ou refusé, jamais un plantage
  check(await fuzz(localPage, 'json', CORPUS.json, `let d;try{d=JSON.parse(input)}catch(e){d=tweak(JSON.parse(${JSON.stringify(CORPUS.json[0])}))}
    try{d=normDoc(d)}catch(e){return}loadDoc(d);render();buildLib();runChecks();
    for(let g=0;g<S.doc.pages.length;g++){goPage(g);const its=page().items;for(const it of its.slice(0,6)){S.sel=new Set([it.id]);S.panelKey=null;render()}}S.sel.clear()`));
  expect(prev).toBeGreaterThan(0);
});

test('fichiers piégés : texte vers schéma', async ({ localPage }) => {
  const dsl = await localPage.evaluate(() => DSL_EX);
  const r = await fuzz(localPage, 'dsl', [dsl], `const r=parseDSL(input);if(r.nodes.size){S.doc.pages.push(buildFromDSL(r,'Piège'));render()}`);
  await dump(localPage, 'dsl'); check(r);
});

test("fichiers piégés : sorties d'équipements (CDP, LLDP, ARP, table MAC)", async ({ localPage }) => {
  check(await fuzz(localPage, 'sorties', CORPUS.sorties, `const r=DEVOUT.parse(input),src=DEVOUT.source(r,'+');src.name=src.name||'SW';const rows=DEVOUT.diff(r,src);DEVOUT.apply(rows.filter(x=>x.t!=='same'),src,r)`));
});

// côté serveur : corps de requête abîmés, schémas aux valeurs du mauvais type, fichiers de sauvegarde corrompus
test('fichiers piégés : le serveur refuse proprement et reste debout', async ({ srv }) => {
  const api = srv.admin.api, demo = JSON.parse(CORPUS.json[0]);
  let s = SEED; const rng = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 };
  const pick = a => a[Math.floor(rng() * a.length)];
  const ODD = () => pick([null, 0, -1, 1e308, '', 'x'.repeat(100000), [], {}, [[[[]]]], true, '<script>x</script>', Array(3000).fill({ kind: 'node' }), '__proto__']);
  const tweak = (o, d = 0) => { if (o && typeof o === 'object' && d < 12) { const ks = Object.keys(o); if (ks.length) { const k = pick(ks); if (rng() < .3 || !o[k] || typeof o[k] !== 'object') o[k] = ODD(); else tweak(o[k], d + 1) } } return o };
  const raw = ['', '{', '[]', 'null', '"x"', '{"title":', '\u0000\u0000', '{"__proto__":{"admin":true},"title":"p","doc":{}}', '['.repeat(200000) + ']'.repeat(200000),
    '{"a":' + '1'.repeat(400000) + '}', JSON.stringify({ title: 'x'.repeat(5e6) })];
  const statuses = [];
  for (const body of raw) {
    const r = await api.fetch('/api/diagrams', { method: 'POST', headers: { 'x-isomesh': '1', 'content-type': 'application/json' }, data: body });
    statuses.push([r.status(), 'brut ' + body.slice(0, 40) + '… (' + body.length + ')']);
  }
  for (let k = 0; k < Math.max(60, N / 2); k++) {
    const doc = tweak(JSON.parse(JSON.stringify(demo)));
    const r = await api.post('/api/diagrams', { data: { title: pick(['Piège', '', null, 'x'.repeat(500), { a: 1 }]), doc } });
    statuses.push([r.status(), 'schéma ' + k]);
    if (r.ok()) { const { id } = await r.json(); const g = await api.get('/api/diagrams/' + id); expect(g.status()).toBeLessThan(500); await api.delete('/api/diagrams/' + id) }
  }
  // fichiers de sauvegarde corrompus : refusés, jamais restaurés
  await api.put('/api/backups', { data: { passphrase: 'une phrase de test assez longue', on: false } });
  const good = Buffer.from('ISOMESH-SAUVEGARDE-1\n' + 'x'.repeat(200));
  for (const data of [Buffer.alloc(0), Buffer.from('n importe quoi'), good, Buffer.concat([good, Buffer.alloc(5000, 255)]), Buffer.from('ISOMESH-SAUVEGARDE-1\n{"kdf":{"N":1e12}}\n')]) {
    const r = await api.post('/api/backups/check', { data: { data: data.toString('base64'), fileName: 'piege.isobak', passphrase: 'une phrase de test assez longue' } });
    statuses.push([r.status(), 'sauvegarde ' + data.length]); expect(r.ok()).toBe(false);
  }
  expect(statuses.filter(c => c[0] >= 500), 'réponses 5xx du serveur').toEqual([]);
  expect((await api.get('/healthz')).ok(), 'le serveur répond toujours').toBe(true);
});

// dessin Visio : on déforme le XML de la page dans une archive .vsdx reconstruite (entrées non compressées)
const unzipNode = buf => { const out = {}, zlib = require('zlib'); let e = buf.length - 22; while (buf.readUInt32LE(e) !== 0x06054b50) e--;
  let p = buf.readUInt32LE(e + 16); for (let k = buf.readUInt16LE(e + 10); k--;) { const m = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), lh = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl), st = lh + 30 + buf.readUInt16LE(lh + 26) + buf.readUInt16LE(lh + 28), d = buf.subarray(st, st + cs);
    out[name] = (m === 8 ? zlib.inflateRawSync(d) : d).toString('utf8'); p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32); } return out; };
test('fichiers piégés : dessin Visio (.vsdx)', async ({ localPage }) => {
  const parts = unzipNode(fs.readFileSync(EX('schema-visio-fictif.vsdx')));
  const zip = `const te=new TextEncoder(),files=Object.entries(P).map(([n,t])=>[te.encode(n),te.encode(t)]),chunks=[],cd=[];let off=0;
    const u16=v=>[v&255,v>>8&255],u32=v=>[v&255,v>>8&255,v>>16&255,v>>>24&255];
    for(const[n,d]of files){const h=new Uint8Array([...u32(0x04034b50),...u16(20),0,0,0,0,0,0,0,0,0,0,0,0,...u32(d.length),...u32(d.length),...u16(n.length),0,0]);chunks.push(h,n,d);
      cd.push(new Uint8Array([...u32(0x02014b50),...u16(20),...u16(20),0,0,0,0,0,0,0,0,0,0,0,0,...u32(d.length),...u32(d.length),...u16(n.length),0,0,0,0,0,0,0,0,0,0,0,0,...u32(off)]),n);off+=h.length+n.length+d.length}
    const cdl=cd.reduce((a,c)=>a+c.length,0);chunks.push(...cd,new Uint8Array([...u32(0x06054b50),0,0,0,0,...u16(files.length),...u16(files.length),...u32(cdl),...u32(off),0,0]));
    const buf=await new Blob(chunks).arrayBuffer();`;
  for (const part of ['visio/pages/page1.xml', 'visio/masters/master4.xml']) {
    const r = await fuzz(localPage, 'visio:' + part.split('/').pop(), [parts[part]],
      `const P=${JSON.stringify(parts)};P[${JSON.stringify(part)}]=input;${zip}await importVisio(buf,'piege.vsdx');render()`);
    await dump(localPage, 'visio');
    check(r);
  }
});
