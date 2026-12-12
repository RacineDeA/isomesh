// Faux fournisseur d'identité OpenID Connect pour les tests (aucune dépendance) :
// découverte, page d'autorisation qui répond tout de suite, échange du code (PKCE vérifié), jetons RS256 signés.
// Le test choisit l'utilisateur de la prochaine connexion (mock.next) et peut piéger le jeton (mock.tamper).
const http = require('http'), crypto = require('crypto');

function startOidcMock() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey; // clé d'un imposteur
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
  const mock = { url: '', clientId: 'isomesh-test', secret: 'secret-de-test-' + crypto.randomBytes(6).toString('hex'), next: null, deny: false, tamper: null, codes: new Map(), tokenCalls: 0 };
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const sign = (header, payload, key = privateKey) => {
    const data = b64(header) + '.' + b64(payload);
    return data + '.' + (header.alg === 'none' ? '' : crypto.sign('sha256', Buffer.from(data), key).toString('base64url'));
  };
  const json = (res, code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, mock.url);
    if (u.pathname === '/.well-known/openid-configuration') return json(res, 200, {
      issuer: mock.url, authorization_endpoint: mock.url + '/authorize', token_endpoint: mock.url + '/token', jwks_uri: mock.url + '/jwks',
      response_types_supported: ['code'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['client_secret_basic'],
    });
    if (u.pathname === '/jwks') return json(res, 200, { keys: [jwk] });
    if (u.pathname === '/authorize') {
      const q = u.searchParams, back = new URL(q.get('redirect_uri'));
      back.searchParams.set('state', q.get('state') || '');
      if (mock.deny) back.searchParams.set('error', 'access_denied');
      else {
        const code = crypto.randomBytes(16).toString('base64url');
        mock.codes.set(code, { claims: mock.next, nonce: q.get('nonce'), challenge: q.get('code_challenge'), method: q.get('code_challenge_method'), redirect: q.get('redirect_uri'), client: q.get('client_id'), scope: q.get('scope') });
        back.searchParams.set('code', code);
      }
      res.writeHead(302, { location: back.toString() }); return res.end();
    }
    if (u.pathname === '/token' && req.method === 'POST') {
      let body = ''; req.on('data', c => { body += c; });
      req.on('end', () => {
        mock.tokenCalls++;
        const f = new URLSearchParams(body), auth = Buffer.from(String(req.headers.authorization || '').replace(/^Basic /, ''), 'base64').toString();
        if (auth !== encodeURIComponent(mock.clientId) + ':' + encodeURIComponent(mock.secret)) return json(res, 401, { error: 'invalid_client' });
        const c = mock.codes.get(f.get('code')); mock.codes.delete(f.get('code')); // un code ne sert qu'une fois
        if (!c) return json(res, 400, { error: 'invalid_grant', error_description: 'Code inconnu ou déjà utilisé' });
        if (c.redirect !== f.get('redirect_uri')) return json(res, 400, { error: 'invalid_grant', error_description: 'redirect_uri différente' });
        if (c.method !== 'S256' || crypto.createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.challenge) return json(res, 400, { error: 'invalid_grant', error_description: 'PKCE incorrect' });
        const now = Math.floor(Date.now() / 1000);
        let header = { alg: 'RS256', kid: 'k1', typ: 'JWT' }, payload = { iss: mock.url, aud: mock.clientId, exp: now + 300, iat: now, nonce: c.nonce, ...c.claims };
        let key = privateKey;
        if (mock.tamper) ({ header = header, payload = payload, key = key } = mock.tamper({ header, payload, other }) || {});
        json(res, 200, { access_token: 'jeton-d-acces', token_type: 'Bearer', expires_in: 300, id_token: sign(header, payload, key) });
      });
      return;
    }
    res.writeHead(404); res.end();
  });
  return new Promise(ok => server.listen(0, '127.0.0.1', () => {
    mock.url = 'http://127.0.0.1:' + server.address().port;
    mock.stop = () => new Promise(r => server.close(r));
    ok(mock);
  }));
}
module.exports = { startOidcMock };
