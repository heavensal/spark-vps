import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
  type RegistrationResponseJSON, type AuthenticationResponseJSON,
} from '@simplewebauthn/server';
import type { Config } from './config.js';
import { Store, randomToken, digest, type Invite } from './store.js';

class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
const reject = (status: number, message: string): never => { throw new HttpError(status, message); };
type Session = { created: number; seen: number; verified: number; epoch: string; credential: string };
type Challenge = { value: string; expires: number; epoch: string; kind: 'login' | 'reauth' | 'register'; session?: string; invite?: string; name?: string };

export class Auth {
  private sessions = new Map<string, Session>();
  private challenges = new Map<string, Challenge>();
  private attempts: number[] = [];
  private now: () => number;
  constructor(readonly config: Config, readonly store = new Store(config.dataDir), now = Date.now) { this.now = now; }
  private cookieName(kind: string) { return `${this.config.secure ? '__Host-' : ''}spark-${kind}`; }
  private cookie(req: IncomingMessage, kind: string) {
    const name = this.cookieName(kind);
    const values = (req.headers.cookie ?? '').split(';').map(v => v.trim()).filter(v => v.startsWith(`${name}=`));
    return values.length === 1 ? values[0]!.slice(name.length + 1) : '';
  }
  private setCookie(res: ServerResponse, kind: string, value: string, maxAge: number) {
    const cookie = `${this.cookieName(kind)}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${this.config.secure ? '; Secure' : ''}`;
    const previous = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [...(Array.isArray(previous) ? previous : previous ? [String(previous)] : []), cookie]);
  }
  private prune() {
    const now = this.now();
    for (const [id, session] of this.sessions) if (!this.alive(session)) this.sessions.delete(id);
    for (const [id, challenge] of this.challenges) if (challenge.expires <= now) this.challenges.delete(id);
  }
  private alive(session: Session) {
    const now = this.now();
    return session.created + this.config.sessionMs > now && session.seen + this.config.idleMs > now && session.epoch === this.store.account().epoch;
  }
  private session(req: IncomingMessage, recent = false): [string, Session] {
    const id = digest(this.cookie(req, 'session'));
    const session = this.sessions.get(id);
    if (!session || !this.alive(session)) { this.sessions.delete(id); return reject(401, 'Veuillez vous connecter.'); }
    if (recent && session.verified + this.config.recentMs <= this.now()) return reject(403, 'Validez à nouveau votre passkey.');
    session.seen = this.now();
    return [id, session];
  }
  private createSession(req: IncomingMessage, res: ServerResponse, credential: string) {
    this.prune();
    this.sessions.delete(digest(this.cookie(req, 'session')));
    if (this.sessions.size >= 20) this.sessions.delete(this.sessions.keys().next().value!);
    const token = randomToken();
    const now = this.now();
    this.sessions.set(digest(token), { created: now, seen: now, verified: now, epoch: this.store.account().epoch, credential });
    this.setCookie(res, 'session', token, this.config.sessionMs / 1000);
  }
  private issueChallenge(req: IncomingMessage, res: ServerResponse, challenge: Omit<Challenge, 'expires' | 'epoch'>) {
    this.prune();
    if (this.challenges.size >= 100) return reject(429, 'Trop de demandes. Réessayez plus tard.');
    this.challenges.delete(digest(this.cookie(req, 'challenge')));
    const token = randomToken();
    this.challenges.set(digest(token), { ...challenge, epoch: this.store.account().epoch, expires: this.now() + this.config.challengeMs });
    this.setCookie(res, 'challenge', token, this.config.challengeMs / 1000);
  }
  private takeChallenge(req: IncomingMessage, res: ServerResponse, kinds: Challenge['kind'][]) {
    const id = digest(this.cookie(req, 'challenge'));
    const challenge = this.challenges.get(id);
    this.challenges.delete(id); // Consommé même si la signature est invalide.
    this.setCookie(res, 'challenge', '', 0);
    if (!challenge || challenge.expires <= this.now() || challenge.epoch !== this.store.account().epoch || !kinds.includes(challenge.kind)) return reject(401, 'Demande expirée. Recommencez.');
    return challenge;
  }
  private invitation(hash: string): Invite {
    const invitation = this.store.invitationByHash(hash, this.now());
    if (!invitation) return reject(403, 'Invitation invalide ou expirée.');
    if (invitation.purpose === 'setup' && this.store.account().keys.length) return reject(403, 'Compte déjà configuré.');
    if (invitation.purpose === 'add') {
      const issuer = invitation.issuer && this.sessions.get(invitation.issuer);
      if (!issuer || !this.alive(issuer)) return reject(403, 'La session ayant autorisé cet appareil a expiré.');
    }
    return invitation;
  }
  private async body(req: IncomingMessage): Promise<Record<string, unknown>> {
    if (req.headers.origin !== this.config.origin) return reject(403, 'Origine refusée.');
    if (req.headers['sec-fetch-site'] === 'cross-site') return reject(403, 'Origine refusée.');
    if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') return reject(415, 'JSON requis.');
    let length = 0;
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 32_768) return reject(413, 'Requête trop volumineuse.');
      chunks.push(Buffer.from(chunk));
    }
    try {
      const result: unknown = JSON.parse(Buffer.concat(chunks).toString());
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
      return result as Record<string, unknown>;
    } catch { return reject(400, 'Requête JSON invalide.'); }
  }
  private rateLimit() {
    const now = this.now();
    this.attempts = this.attempts.filter(time => time > now - 60_000);
    // Limite globale volontaire pour un outil mono-utilisateur, sans faire confiance à X-Forwarded-For.
    if (this.attempts.length >= 60) return reject(429, 'Trop de tentatives. Réessayez dans une minute.');
    this.attempts.push(now);
  }
  async handle(req: IncomingMessage, res: ServerResponse, path: string) {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    const send = (body: unknown, status = 200) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    try {
      this.prune();
      if (req.method === 'GET' && path === '/api/health') { send({ status: 'ok' }); return; }
      if (req.method === 'GET' && path === '/api/session') {
        const [id, session] = this.session(req);
        send({ authenticated: true, expiresAt: session.created + this.config.sessionMs, recent: session.verified + this.config.recentMs > this.now(),
          passkeys: this.store.account().keys.map(({ id: keyId, name, createdAt, backedUp }) => ({ id: keyId, name, createdAt, backedUp, current: session.credential === keyId })),
          sessions: [...this.sessions].map(([key, value]) => ({ id: key, createdAt: value.created, lastSeenAt: value.seen, current: key === id })),
        }); return;
      }
      if (req.method !== 'POST') return reject(404, 'Introuvable.');
      // Vérification d'origine obligatoire, y compris connexion et déconnexion.
      const body = await this.body(req);
      if (path !== '/api/logout') this.rateLimit();
      if (path === '/api/logout') {
        this.sessions.delete(digest(this.cookie(req, 'session')));
        this.challenges.delete(digest(this.cookie(req, 'challenge')));
        this.setCookie(res, 'session', '', 0); this.setCookie(res, 'challenge', '', 0);
        send({ ok: true }); return;
      }
      if (path === '/api/auth/options') {
        const reauth = body.reauthenticate === true;
        const session = reauth ? this.session(req)[0] : undefined;
        const options = await generateAuthenticationOptions({ rpID: this.config.rpID, userVerification: 'required', timeout: 60_000 });
        this.issueChallenge(req, res, { value: options.challenge, kind: reauth ? 'reauth' : 'login', session });
        send(options); return;
      }
      if (path === '/api/auth/verify') {
        const challenge = this.takeChallenge(req, res, ['login', 'reauth']);
        if (challenge.kind === 'reauth' && this.session(req)[0] !== challenge.session) return reject(401, 'Session invalide.');
        const response = body.response as AuthenticationResponseJSON | undefined;
        const account = this.store.account();
        const key = account.keys.find(key => key.id === response?.id);
        if (!key || !response || response.response?.userHandle !== account.userId) return reject(401, 'Passkey non reconnue.');
        let result;
        try {
          result = await verifyAuthenticationResponse({ response, expectedChallenge: challenge.value, expectedOrigin: this.config.origin,
            expectedRPID: this.config.rpID, requireUserVerification: true,
            credential: { id: key.id, publicKey: new Uint8Array(Buffer.from(key.publicKey, 'base64url')), counter: key.counter, transports: key.transports },
          });
        } catch { return reject(401, 'Vérification de la passkey refusée.'); }
        if (!result.verified) return reject(401, 'Vérification refusée.');
        // Relire après la vérification asynchrone pour respecter révocations et compteurs concurrents.
        const current = this.store.account();
        const currentKey = current.keys.find(k => k.id === key.id);
        if (current.epoch !== challenge.epoch || !currentKey || currentKey.counter !== key.counter) return reject(401, 'Demande obsolète. Recommencez.');
        currentKey.counter = result.authenticationInfo.newCounter;
        currentKey.backedUp = result.authenticationInfo.credentialBackedUp;
        this.store.save(current);
        if (challenge.kind === 'reauth') {
          const [id, session] = this.session(req);
          if (id !== challenge.session) return reject(401, 'Session invalide.');
          session.verified = this.now(); session.credential = key.id;
        } else this.createSession(req, res, key.id);
        send({ ok: true }); return;
      }
      if (path === '/api/register/options') {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (name.length < 1 || name.length > 60) return reject(400, 'Choisissez un nom de 1 à 60 caractères.');
        let invite: string | undefined;
        let session: string | undefined;
        if (typeof body.invitation === 'string') {
          const invitation = this.store.invitation(body.invitation, this.now());
          if (!invitation) return reject(403, 'Invitation invalide ou expirée.');
          this.invitation(invitation.hash); invite = invitation.hash;
        } else session = this.session(req, true)[0];
        const account = this.store.account();
        if (!account.userId) return reject(403, 'Initialisation SSH requise.');
        if (account.keys.length >= 10 && (!invite || this.invitation(invite).purpose !== 'recover')) return reject(409, 'Limite de 10 passkeys atteinte.');
        const options = await generateRegistrationOptions({ rpName: 'Spark', rpID: this.config.rpID, userName: 'Propriétaire Spark', userDisplayName: 'Propriétaire Spark',
          userID: new Uint8Array(Buffer.from(account.userId, 'base64url')), attestationType: 'none',
          authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
          excludeCredentials: account.keys.map(k => ({ id: k.id, transports: k.transports })), timeout: 60_000,
        });
        this.issueChallenge(req, res, { value: options.challenge, kind: 'register', invite, session, name });
        send(options); return;
      }
      if (path === '/api/register/verify') {
        const challenge = this.takeChallenge(req, res, ['register']);
        const authorize = () => {
          if (challenge.invite) return this.invitation(challenge.invite);
          if (this.session(req, true)[0] !== challenge.session) return reject(403, 'Session invalide.');
          return undefined;
        };
        authorize();
        let result;
        try {
          result = await verifyRegistrationResponse({ response: body.response as RegistrationResponseJSON, expectedChallenge: challenge.value,
            expectedOrigin: this.config.origin, expectedRPID: this.config.rpID, requireUserVerification: true, requireUserPresence: true });
        } catch { return reject(400, 'Enregistrement de la passkey refusé.'); }
        if (!result.verified) return reject(400, 'Enregistrement refusé.');
        const invitation = authorize();
        const account = this.store.account();
        if (account.epoch !== challenge.epoch) return reject(403, 'Demande obsolète.');
        const { credential, credentialBackedUp } = result.registrationInfo;
        if (account.keys.some(k => k.id === credential.id)) return reject(409, 'Passkey déjà enregistrée.');
        if (invitation?.purpose === 'recover') { account.keys = []; account.epoch = randomToken(); }
        if (account.keys.length >= 10) return reject(409, 'Limite de 10 passkeys atteinte.');
        // Consommer l'invitation avant l'écriture : un échec disque ne laisse pas un lien réutilisable.
        if (invitation) this.store.clearInvitation();
        account.keys.push({ id: credential.id, publicKey: Buffer.from(credential.publicKey).toString('base64url'), counter: credential.counter,
          transports: credential.transports, name: challenge.name!, createdAt: this.now(), backedUp: credentialBackedUp });
        this.store.save(account);
        if (invitation?.purpose === 'recover') { this.sessions.clear(); this.challenges.clear(); }
        this.createSession(req, res, credential.id);
        send({ ok: true }); return;
      }
      if (path === '/api/invitations') {
        const [id] = this.session(req, true);
        const token = this.store.issue('add', this.now(), id);
        send({ url: `${this.config.origin}/#enroll=${token}`, expiresAt: this.now() + 5 * 60_000 }); return;
      }
      if (path === '/api/passkeys/delete') {
        this.session(req, true);
        const account = this.store.account();
        if (account.keys.length <= 1) return reject(409, 'Conservez au moins une passkey.');
        const key = account.keys.find(k => k.id === body.id);
        if (!key) return reject(404, 'Passkey introuvable.');
        account.keys = account.keys.filter(k => k.id !== key.id);
        this.store.save(account);
        for (const [id, session] of this.sessions) if (session.credential === key.id) this.sessions.delete(id);
        send({ ok: true }); return;
      }
      if (path === '/api/sessions/revoke') {
        this.session(req, true);
        if (typeof body.id !== 'string') return reject(400, 'Session invalide.');
        this.sessions.delete(body.id);
        send({ ok: true }); return;
      }
      // Les futures API privées doivent passer par le même contrôle de session.
      this.session(req);
      return reject(404, 'Fonction non disponible.');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      if (status === 429) res.setHeader('Retry-After', '60');
      // Ne jamais journaliser corps, cookies, invitations ou réponses WebAuthn.
      if (status === 500) console.error('Échec interne du service d’authentification.');
      send({ error: error instanceof HttpError ? error.message : 'Erreur interne.' }, status);
    }
  }
}
