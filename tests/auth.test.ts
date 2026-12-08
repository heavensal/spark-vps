import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, createHash, sign } from 'node:crypto';
import { mkdtempSync, rmSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { configuration } from '../server/config.js';
import { Store } from '../server/store.js';
import { Auth } from '../server/auth.js';
import { createApp } from '../server/app.js';

// Authenticator logiciel réservé aux tests : vraies clés P-256 et signatures,
// aucun mock du vérificateur SimpleWebAuthn ni voie de contournement dans l'app.
function cbor(value: unknown): Buffer {
  const head = (major: number, n: number) => {
    if (n < 24) return Buffer.from([(major << 5) | n]);
    if (n < 256) return Buffer.from([(major << 5) | 24, n]);
    const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b;
  };
  if (typeof value === 'number') return head(value >= 0 ? 0 : 1, value >= 0 ? value : -1 - value);
  if (typeof value === 'string') { const b = Buffer.from(value); return Buffer.concat([head(3, b.length), b]); }
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  if (value instanceof Map) return Buffer.concat([head(5, value.size), ...[...value].flatMap(([k, v]) => [cbor(k), cbor(v)])]);
  throw new Error('Unsupported test CBOR');
}
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest();
function authenticator() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({ format: 'jwk' });
  const id = randomBytes(32).toString('base64url');
  const cose = cbor(new Map<number, unknown>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, 'base64url')], [-3, Buffer.from(jwk.y!, 'base64url')]]));
  const prefix = (rp: string, flags: number, counter: number) => { const count = Buffer.alloc(4); count.writeUInt32BE(counter); return Buffer.concat([sha(rp), Buffer.from([flags]), count]); };
  return {
    id,
    registration(challenge: string, origin: string, rp = 'localhost', uv = true) {
      const credentialId = Buffer.from(id, 'base64url'); const length = Buffer.alloc(2); length.writeUInt16BE(credentialId.length);
      const authData = Buffer.concat([prefix(rp, uv ? 0x45 : 0x41, 0), Buffer.alloc(16), length, credentialId, cose]);
      return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge, origin })).toString('base64url'),
          attestationObject: cbor(new Map<string, unknown>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]])).toString('base64url'), transports: ['internal'] } };
    },
    assertion(challenge: string, origin: string, userHandle: string, counter = 1, uv = true, rp = 'localhost') {
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge, origin }));
      const authenticatorData = prefix(rp, uv ? 5 : 1, counter);
      return { id, rawId: id, type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: clientDataJSON.toString('base64url'), authenticatorData: authenticatorData.toString('base64url'),
          signature: sign('sha256', Buffer.concat([authenticatorData, sha(clientDataJSON)]), privateKey).toString('base64url'), userHandle } };
    },
  };
}
async function fixture(secure = false) {
  const directory = mkdtempSync(join(tmpdir(), 'spark-auth-test-'));
  const config = configuration({ SPARK_DATA_DIR: directory, SPARK_ORIGIN: secure ? 'https://spark.example.test' : 'http://localhost:5173' });
  let now = Date.now();
  const store = new Store(directory);
  const auth = new Auth(config, store, () => now);
  const server = createApp(config, auth);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address(); assert(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  function client() {
    const jar = new Map<string, string>();
    return { jar, async request(path: string, body?: unknown, overrides: Record<string, string> = {}) {
      const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: {
        origin: config.origin, 'content-type': 'application/json', cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), ...overrides,
      }, body: body === undefined ? undefined : JSON.stringify(body) });
      for (const cookie of response.headers.getSetCookie()) { const pair = cookie.split(';')[0]!; const cut = pair.indexOf('='); jar.set(pair.slice(0, cut), pair.slice(cut + 1)); }
      const text = await response.text();
      return { status: response.status, headers: response.headers, body: text ? JSON.parse(text) : null };
    } };
  }
  const owner = client();
  const key = authenticator();
  async function setup() {
    const token = store.issue('setup', now);
    const options = await owner.request('/api/register/options', { invitation: token, name: 'Mac' });
    assert.equal(options.status, 200);
    assert.equal(options.body.authenticatorSelection.userVerification, 'required');
    assert.equal(options.body.authenticatorSelection.residentKey, 'required');
    const result = await owner.request('/api/register/verify', { response: key.registration(options.body.challenge, config.origin, config.rpID) });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return { token, result };
  }
  return { config, store, owner, key, setup, client, advance: (ms: number) => { now += ms; }, now: () => now,
    close: async () => { await new Promise<void>(resolve => server.close(() => resolve())); rmSync(directory, { recursive: true, force: true }); } };
}

test('closed registration, private APIs, origin and JSON checks', async () => {
  const f = await fixture(); try {
    assert.equal((await f.owner.request('/api/session')).status, 401);
    assert.equal((await f.owner.request('/api/register/options', { name: 'Intrus' })).status, 401);
    assert.equal((await f.owner.request('/api/register/options', { invitation: 'x'.repeat(43), name: 'Intrus' })).status, 403);
    assert.equal((await f.owner.request('/api/logout', {}, { origin: 'https://evil.test' })).status, 403);
    assert.equal((await f.owner.request('/api/auth/options', {}, { 'content-type': 'text/plain' })).status, 415);
    assert.equal((await f.owner.request('/api/auth/options', { padding: 'x'.repeat(40_000) })).status, 413);
    assert.equal((await f.owner.request('/api/terminal', {})).status, 401);
    assert.equal((await f.owner.request('/api/health')).status, 200);
  } finally { await f.close(); }
});

test('initial registration, secure cookies, one-use invitation and private persistence', async () => {
  const f = await fixture(true); try {
    const { token, result } = await f.setup();
    const cookie = result.headers.getSetCookie().find(c => c.startsWith('__Host-spark-session='))!;
    assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /SameSite=Strict/); assert(!cookie.includes('Domain='));
    assert.equal((await f.owner.request('/api/session')).body.passkeys[0].name, 'Mac');
    assert.equal((await f.client().request('/api/register/options', { invitation: token, name: 'Replay' })).status, 403);
    assert.equal(statSync(join(f.store.directory, 'account.json')).mode & 0o777, 0o600);
    assert(!readFileSync(join(f.store.directory, 'account.json'), 'utf8').includes(token));
    assert.throws(() => f.store.issue('setup'), /déjà configuré/);
  } finally { await f.close(); }
});

test('login with real signature, rotation, logout and no replay', async () => {
  const f = await fixture(); try {
    await f.setup();
    const client = f.client();
    const options = await client.request('/api/auth/options', {});
    assert.equal(options.body.userVerification, 'required');
    const proof = f.key.assertion(options.body.challenge, f.config.origin, f.store.account().userId);
    assert.equal((await client.request('/api/auth/verify', { response: proof })).status, 200);
    assert.equal((await client.request('/api/auth/verify', { response: proof })).status, 401);
    assert.equal((await client.request('/api/session')).status, 200);
    const stolen = f.client(); for (const [k,v] of client.jar) stolen.jar.set(k,v);
    assert.equal((await client.request('/api/logout', {})).status, 200);
    assert.equal((await stolen.request('/api/session')).status, 401);
  } finally { await f.close(); }
});

test('reject bad origin, RP, user verification, handle, signature and counter', async () => {
  const f = await fixture(); try {
    await f.setup();
    for (const variant of ['origin', 'rp', 'uv', 'handle', 'signature']) {
      const client = f.client(); const options = await client.request('/api/auth/options', {});
      const proof = f.key.assertion(options.body.challenge, variant === 'origin' ? 'https://evil.test' : f.config.origin,
        variant === 'handle' ? 'wrong-user' : f.store.account().userId, 1, variant !== 'uv', variant === 'rp' ? 'evil.test' : 'localhost');
      if (variant === 'signature') proof.response.signature = randomBytes(64).toString('base64url');
      assert.equal((await client.request('/api/auth/verify', { response: proof })).status, 401, variant);
      assert.equal((await client.request('/api/session')).status, 401);
    }
    const client = f.client();
    for (const expected of [200, 401]) {
      const options = await client.request('/api/auth/options', {});
      const proof = f.key.assertion(options.body.challenge, f.config.origin, f.store.account().userId, 1);
      assert.equal((await client.request('/api/auth/verify', { response: proof })).status, expected);
    }
  } finally { await f.close(); }
});

test('registration requires verified user and correct origin, challenges are browser-bound', async () => {
  const f = await fixture(); try {
    const token = f.store.issue('setup', f.now());
    for (const variant of ['uv', 'origin', 'browser']) {
      const options = await f.owner.request('/api/register/options', { invitation: token, name: 'Test' });
      const proof = f.key.registration(options.body.challenge, variant === 'origin' ? 'https://evil.test' : f.config.origin, 'localhost', variant !== 'uv');
      const client = variant === 'browser' ? f.client() : f.owner;
      assert.equal((await client.request('/api/register/verify', { response: proof })).status, variant === 'browser' ? 401 : 400);
    }
    assert.equal(f.store.account().keys.length, 0);
  } finally { await f.close(); }
});

test('expired challenges, invitations, idle sessions and absolute session limit', async () => {
  const f = await fixture(); try {
    const token = f.store.issue('setup', f.now()); f.advance(300_001);
    assert.equal((await f.owner.request('/api/register/options', { invitation: token, name: 'Expired' })).status, 403);
    await f.setup();
    const client = f.client(); const options = await client.request('/api/auth/options', {}); f.advance(300_001);
    assert.equal((await client.request('/api/auth/verify', { response: f.key.assertion(options.body.challenge, f.config.origin, f.store.account().userId) })).status, 401);
    assert.equal((await f.owner.request('/api/invitations', {})).status, 403);
    // Garder la session active sans réauthentification ne dépasse pas huit heures.
    for (let i=0; i<16; i++) { f.advance(29*60_000); await f.owner.request('/api/session'); }
    f.advance(20*60_000); assert.equal((await f.owner.request('/api/session')).status, 401);
    const login = await client.request('/api/auth/options', {});
    await client.request('/api/auth/verify', { response: f.key.assertion(login.body.challenge, f.config.origin, f.store.account().userId) });
    f.advance(30*60_000+1); assert.equal((await client.request('/api/session')).status, 401);
  } finally { await f.close(); }
});

test('second device, session revocation, key revocation and last-key protection', async () => {
  const f = await fixture(); try {
    await f.setup();
    assert.equal((await f.owner.request('/api/passkeys/delete', { id: f.key.id })).status, 409);
    const link = await f.owner.request('/api/invitations', {}); assert.equal(link.status, 200);
    const token = new URLSearchParams(new URL(link.body.url).hash.slice(1)).get('enroll');
    const phone = f.client(); const phoneKey = authenticator();
    const options = await phone.request('/api/register/options', { invitation: token, name: 'Samsung' });
    assert.equal((await phone.request('/api/register/verify', { response: phoneKey.registration(options.body.challenge, f.config.origin) })).status, 200);
    const view = await f.owner.request('/api/session'); assert.equal(view.body.passkeys.length, 2);
    const phoneSession = view.body.sessions.find((s: {current:boolean}) => !s.current);
    assert.equal((await f.owner.request('/api/sessions/revoke', { id: phoneSession.id })).status, 200);
    assert.equal((await phone.request('/api/session')).status, 401);
    assert.equal((await f.owner.request('/api/passkeys/delete', { id: phoneKey.id })).status, 200);
    assert.equal(f.store.account().keys.length, 1);
  } finally { await f.close(); }
});

test('SSH recovery replaces all keys, revokes sessions and invalidates pending challenges', async () => {
  const f = await fixture(); try {
    await f.setup(); const old = f.client(); const pending = await old.request('/api/auth/options', {});
    const recovery = f.store.issue('recover', f.now()); const newClient = f.client(); const key = authenticator();
    const options = await newClient.request('/api/register/options', { invitation: recovery, name: 'Recovered' });
    assert.equal((await newClient.request('/api/register/verify', { response: key.registration(options.body.challenge, f.config.origin) })).status, 200);
    assert.equal(f.store.account().keys.length, 1); assert.equal(f.store.account().keys[0]!.id, key.id);
    assert.equal((await f.owner.request('/api/session')).status, 401);
    assert.equal((await old.request('/api/auth/verify', { response: f.key.assertion(pending.body.challenge, f.config.origin, f.store.account().userId) })).status, 401);
    assert.equal((await newClient.request('/api/session')).status, 200);
  } finally { await f.close(); }
});

test('reauthentication unlocks sensitive action, logout invalidates device invitations', async () => {
  const f = await fixture(); try {
    await f.setup(); f.advance(6*60_000);
    assert.equal((await f.owner.request('/api/invitations', {})).status, 403);
    const options = await f.owner.request('/api/auth/options', { reauthenticate: true });
    assert.equal((await f.owner.request('/api/auth/verify', { response: f.key.assertion(options.body.challenge, f.config.origin, f.store.account().userId) })).status, 200);
    const link = await f.owner.request('/api/invitations', {}); assert.equal(link.status, 200);
    await f.owner.request('/api/logout', {});
    const token = new URLSearchParams(new URL(link.body.url).hash.slice(1)).get('enroll');
    assert.equal((await f.client().request('/api/register/options', { invitation: token, name: 'Phone' })).status, 403);
  } finally { await f.close(); }
});

test('rate limit cannot be bypassed with forwarded IP headers', async () => {
  const f = await fixture(); try {
    for (let i=0;i<60;i++) assert.equal((await f.owner.request('/api/auth/options', {}, { 'x-forwarded-for': `192.0.2.${i}` })).status, 200);
    assert.equal((await f.owner.request('/api/auth/options', {})).status, 429);
    f.advance(60_001); assert.equal((await f.owner.request('/api/auth/options', {})).status, 200);
  } finally { await f.close(); }
});

test('configuration rejects insecure production and excessive RP scope', () => {
  assert.throws(() => configuration({ SPARK_ORIGIN: 'http://spark.example.test' }), /HTTPS/);
  assert.throws(() => configuration({ NODE_ENV: 'production' }), /HTTPS/);
  assert.throws(() => configuration({ SPARK_ORIGIN: 'https://spark.example.test/' }), /origine/);
  assert.equal(configuration({ SPARK_ORIGIN: 'https://spark.example.test' }).rpID, 'spark.example.test');
});
