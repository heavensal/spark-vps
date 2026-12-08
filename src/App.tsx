import { ResourceCharts } from '@/components/dashboard/ResourceCharts';
import { SparkAvatar } from '@/components/ui/SparkAvatar';
import { useEffect, useState, type ReactNode } from 'react';
import { startAuthentication, startRegistration, browserSupportsWebAuthn } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { api, ApiError, type SessionView } from './api';

// Le fragment n'est pas transmis au serveur ; le retirer de l'historique immédiatement.
const invitationAtLoad = new URLSearchParams(location.hash.slice(1)).get('enroll') ?? undefined;
if (location.hash) history.replaceState(null, '', location.pathname + location.search);

function Button({ children, onClick, disabled, subtle = false }: { children: ReactNode; onClick: () => void; disabled?: boolean; subtle?: boolean }) {
  return <button disabled={disabled} onClick={onClick} className={`rounded-xl px-5 py-3 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-spark disabled:cursor-wait disabled:opacity-50 ${subtle ? 'border border-line text-ink hover:bg-white/5' : 'bg-spark text-space hover:bg-sky-200'}`}>{children}</button>;
}

export default function App() {
  const [session, setSession] = useState<SessionView | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [invitation, setInvitation] = useState(invitationAtLoad);
  const [name, setName] = useState('');
  const [addingHere, setAddingHere] = useState(false);
  const [deviceLink, setDeviceLink] = useState<{ url: string; expiresAt: number } | null>(null);
  const supported = browserSupportsWebAuthn();
  const refresh = async () => {
    try { setSession(await api<SessionView>('session')); }
    catch (e) { if (e instanceof ApiError && e.status === 401) setSession(null); else throw e; }
  };
  useEffect(() => { void refresh().catch(() => setError('Impossible de joindre Spark. Vérifie que le backend est lancé.')).finally(() => setLoading(false)); }, []);
  useEffect(() => {
    const acceptInvitation = () => {
      const token = new URLSearchParams(location.hash.slice(1)).get('enroll');
      if (token) {
        setInvitation(token); setError(''); setNotice('');
        history.replaceState(null, '', location.pathname + location.search);
      }
    };
    window.addEventListener('hashchange', acceptInvitation);
    return () => window.removeEventListener('hashchange', acceptInvitation);
  }, []);
  useEffect(() => {
    if (!deviceLink) return;
    const timer = setTimeout(() => setDeviceLink(null), Math.max(0, deviceLink.expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [deviceLink]);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await work(); }
    catch (e) {
      if (e instanceof ApiError && e.status === 401) { setSession(null); setDeviceLink(null); }
      const message = e instanceof Error ? e.message : 'Une erreur est survenue.';
      setError(e instanceof Error && (e.name === 'NotAllowedError' || message.includes('ceremony was not completed')) ? 'Validation annulée ou expirée. Tu peux réessayer.' : message);
    } finally { setBusy(false); }
  };
  const authenticate = async (reauthenticate = false) => {
    const optionsJSON = await api<PublicKeyCredentialRequestOptionsJSON>('auth/options', { reauthenticate });
    const response = await startAuthentication({ optionsJSON });
    await api('auth/verify', { response });
  };
  const enroll = async () => {
    if (!invitation) await authenticate(true);
    const optionsJSON = await api<PublicKeyCredentialCreationOptionsJSON>('register/options', { name, ...(invitation ? { invitation } : {}) });
    const response = await startRegistration({ optionsJSON });
    await api('register/verify', { response });
    setInvitation(undefined); setAddingHere(false); setName('');
    await refresh(); setNotice('Passkey enregistrée. Tu es connecté à Spark.');
  };
  const logout = async () => {
    await api('logout', {}); setSession(null); setDeviceLink(null); setAddingHere(false);
    setNotice('Tu es déconnecté. Cette session ne peut plus accéder à Spark.');
  };
  const enrollmentForm = (
    <form className="mt-8 space-y-4" onSubmit={event => { event.preventDefault(); void run(enroll); }}>
      <label htmlFor="device-name" className="block text-sm text-muted">Nom de cette passkey</label>
      <input id="device-name" value={name} onChange={event => setName(event.target.value)} required maxLength={60} placeholder="Mac personnel, Samsung…" autoComplete="off" className="w-full rounded-xl border border-line bg-space px-4 py-3 text-base outline-none focus:border-spark" />
      <button disabled={busy || !supported || !name.trim()} className="w-full rounded-xl bg-spark px-5 py-3 font-semibold text-space focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-spark disabled:opacity-50">{busy ? 'Validation en cours…' : 'Enregistrer ma passkey'}</button>
      <p className="text-sm leading-relaxed text-muted">L’appareil te demandera ton empreinte, ton code ou une autre méthode de validation. Spark ne reçoit aucune donnée biométrique.</p>
    </form>
  );
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 py-6 sm:px-10 sm:py-8">
      <header className="flex items-center justify-between gap-4 border-b border-line pb-6">
        <span className="text-xl font-semibold tracking-widest">SPARK<span className="text-spark">.</span></span>
        {session ? <Button subtle disabled={busy} onClick={() => void run(logout)}>Se déconnecter</Button> : <span className="text-sm text-muted">Accès personnel</span>}
      </header>
      <div role="alert" className={error ? 'mt-6 rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-red-100' : ''}>{error}</div>
      <div role="status" aria-live="polite" className={notice ? 'mt-6 rounded-xl border border-spark/30 bg-spark/5 p-4 text-spark' : ''}>{notice}</div>
      {loading ? <p className="py-16 text-muted">Connexion à Spark…</p> : invitation || !session ? (
        <section className="grid flex-1 items-center gap-12 py-12 md:grid-cols-2 md:py-20">
          <div><SparkAvatar /><p className="mb-4 mt-8 text-sm font-medium tracking-widest text-spark">UN ACCÈS QUI T’APPARTIENT</p><h1 className="text-4xl font-medium leading-tight tracking-tight sm:text-5xl">Ton serveur.<br />Ta signature.</h1><p className="mt-6 max-w-md text-lg leading-relaxed text-muted">Une passkey suffit. Sur ton Mac ou ton Samsung, garde le contrôle sans mot de passe à retenir.</p></div>
          <div className="rounded-3xl border border-line bg-panel p-6 sm:p-8">
            <h2 className="text-2xl font-medium">{invitation ? 'Autoriser cet appareil' : 'Bienvenue sur Spark'}</h2>
            <p className="mt-3 leading-relaxed text-muted">{invitation ? 'Ce lien privé autorise l’ajout d’une passkey pendant cinq minutes. Un lien de récupération remplace les anciennes passkeys.' : 'Valide ta passkey pour ouvrir ton espace personnel.'}</p>
            {!supported && <p className="mt-4 text-amber-200">Les passkeys nécessitent un navigateur compatible et HTTPS, ou localhost en développement.</p>}
            {invitation ? enrollmentForm : <div className="mt-8"><Button disabled={busy || !supported} onClick={() => void run(async () => { await authenticate(); await refresh(); })}>{busy ? 'Validation en cours…' : 'Se connecter avec une passkey'}</Button><p className="mt-6 text-sm leading-relaxed text-muted">Première connexion ? Génère ton lien d’enregistrement depuis le terminal d’administration avec <code className="text-ink">pnpm enroll</code>.</p></div>}
          </div>
        </section>
      ) : (
        <section className="flex-1 py-10 sm:py-14">
          <p className="text-sm tracking-widest text-spark">ESPACE PERSONNEL</p><h1 className="mt-3 text-3xl font-medium sm:text-4xl">Bienvenue à bord.</h1><p className="mt-4 max-w-2xl leading-relaxed text-muted">Ton accès est protégé par passkey. Le terminal et le monitoring seront ajoutés à la prochaine étape.</p>
          <ResourceCharts />
          <div className="mt-9 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <section className="rounded-2xl border border-line bg-panel p-6"><h2 className="text-xl font-medium">Tes passkeys</h2><p className="mt-2 text-sm text-muted">Une passkey peut être synchronisée sur plusieurs appareils par son gestionnaire.</p>
              <ul className="mt-5 divide-y divide-line">{session.passkeys.map(key => <li key={key.id} className="flex flex-wrap items-center justify-between gap-4 py-5"><div><p className="font-medium">{key.name}</p><p className="mt-1 text-sm text-muted">{key.current ? 'Utilisée pour cette session' : 'Passkey autorisée'} · {key.backedUp ? 'Sauvegardée par le gestionnaire' : 'Sauvegarde non signalée'}</p></div><Button subtle disabled={busy || session.passkeys.length <= 1} onClick={() => { if (confirm(`Révoquer la passkey « ${key.name} » et ses sessions ?`)) void run(async () => { await authenticate(true); await api('passkeys/delete', { id: key.id }); await refresh(); }); }}>Révoquer</Button></li>)}</ul>
              <div className="mt-5 flex flex-wrap gap-3"><Button disabled={busy} onClick={() => setAddingHere(!addingHere)}>{addingHere ? 'Annuler' : 'Ajouter une passkey ici'}</Button><Button subtle disabled={busy} onClick={() => void run(async () => { await authenticate(true); setDeviceLink(await api('invitations', {})); })}>Autoriser un autre appareil</Button></div>
              {addingHere && enrollmentForm}
              {deviceLink && <div className="mt-6 rounded-xl border border-spark/30 bg-space p-4"><p className="font-medium">Ouvre ce lien sur ton Samsung ou ton autre appareil.</p><p className="mt-2 text-sm text-muted">Privé, à usage unique, valable jusqu’à {new Date(deviceLink.expiresAt).toLocaleTimeString('fr-FR')}. Tout détenteur peut ajouter une passkey pendant ce délai.</p><input aria-label="Lien privé d’enregistrement" readOnly value={deviceLink.url} onFocus={event => event.target.select()} className="my-4 w-full rounded-lg border border-line bg-panel p-3 text-sm" /><Button subtle onClick={() => void run(async () => { await navigator.clipboard.writeText(deviceLink.url); setNotice('Lien copié. Transmets-le uniquement à ton appareil.'); })}>Copier le lien privé</Button></div>}
            </section>
            <section className="rounded-2xl border border-line bg-panel p-6"><h2 className="text-xl font-medium">Sessions actives</h2><p className="mt-2 text-sm leading-relaxed text-muted">Expiration après 30 minutes sans activité, ou 8 heures au maximum. Un redémarrage du serveur déconnecte tout le monde.</p><ul className="mt-5 divide-y divide-line">{session.sessions.map(item => <li key={item.id} className="py-5"><p className="font-medium">{item.current ? 'Cette session' : 'Autre session'}</p><p className="mb-3 mt-1 text-sm text-muted">Ouverte le {new Date(item.createdAt).toLocaleString('fr-FR')}</p>{!item.current && <Button subtle disabled={busy} onClick={() => void run(async () => { await authenticate(true); await api('sessions/revoke', { id: item.id }); await refresh(); })}>Fermer cette session</Button>}</li>)}</ul></section>
          </div>
        </section>
      )}
      <footer className="border-t border-line pt-5 text-sm text-muted">Spark · Passkeys WebAuthn · Aucun terminal exposé dans cette version</footer>
    </main>
  );
}
