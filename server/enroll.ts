import { configuration } from './config.js';
import { Store } from './store.js';

const args = process.argv.slice(2);
if (args.some(arg => arg !== '--recover')) throw new Error('Usage : pnpm enroll [--recover]');
const config = configuration();
const store = new Store(config.dataDir);
const recover = args.includes('--recover');
const token = store.issue(recover ? 'recover' : 'setup');
console.log(recover
  ? 'Récupération : après validation de la nouvelle passkey, toutes les anciennes passkeys et sessions seront révoquées.'
  : 'Enregistrement initial de votre passkey.');
console.log('Lien privé, valable 5 minutes et une seule fois. Ne pas le partager dans un chat ou un dépôt.');
console.log(`${config.origin}/#enroll=${token}`);
