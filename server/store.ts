import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import type { WebAuthnCredential } from '@simplewebauthn/server';

export const randomToken = () => randomBytes(32).toString('base64url');
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export type Key = {
  id: string; publicKey: string; counter: number; transports?: WebAuthnCredential['transports'];
  name: string; createdAt: number; backedUp: boolean;
};
export type Account = { userId: string; epoch: string; keys: Key[] };
export type Invite = { hash: string; expires: number; epoch: string; purpose: 'setup' | 'add' | 'recover'; issuer?: string };

// Un seul processus serveur. Petites écritures synchrones et atomiques, sans base externe.
export class Store {
  constructor(readonly directory: string) { mkdirSync(directory, { recursive: true, mode: 0o700 }); }
  private read<T>(name: string): T | undefined {
    try { return JSON.parse(readFileSync(join(this.directory, name), 'utf8')) as T; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined; throw error; }
  }
  private write(name: string, value: unknown) {
    const temp = join(this.directory, `${name}.${randomToken()}.tmp`);
    writeFileSync(temp, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    renameSync(temp, join(this.directory, name));
  }
  account(): Account { return this.read<Account>('account.json') ?? { userId: '', epoch: '', keys: [] }; }
  initialize(): Account {
    let account = this.account();
    if (!account.userId) { account = { userId: randomToken(), epoch: randomToken(), keys: [] }; this.save(account); }
    return account;
  }
  save(account: Account) { this.write('account.json', account); }
  issue(purpose: Invite['purpose'], now = Date.now(), issuer?: string) {
    const account = this.initialize();
    if (purpose === 'setup' && account.keys.length) throw new Error('Compte déjà configuré. Utiliser --recover uniquement pour remplacer toutes les passkeys.');
    if (purpose === 'add' && !account.keys.length) throw new Error('Aucun compte configuré.');
    const token = randomToken();
    this.write('invitation.json', { hash: digest(token), expires: now + 5 * 60_000, epoch: account.epoch, purpose, issuer } satisfies Invite);
    return token;
  }
  invitation(token: string, now: number): Invite | undefined {
    if (!/^[\w-]{43}$/.test(token)) return;
    return this.invitationByHash(digest(token), now);
  }
  invitationByHash(hash: string, now: number): Invite | undefined {
    const invitation = this.read<Invite>('invitation.json');
    if (!invitation || invitation.expires <= now || invitation.epoch !== this.account().epoch) return;
    if (!timingSafeEqual(Buffer.from(invitation.hash), Buffer.from(hash))) return;
    return invitation;
  }
  clearInvitation() {
    try { unlinkSync(join(this.directory, 'invitation.json')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  }
}
