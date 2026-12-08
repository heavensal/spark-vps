import { useId } from 'react';

export type ResourceMetric = {
  id: 'storage' | 'ram' | 'cpu';
  title: string;
  description: string;
  used: number;
  total: number;
  unit: string;
  usedLabel: string;
  freeLabel: string;
};

// Maquette uniquement : remplacer ces valeurs par les métriques authentifiées du VPS.
const previewMetrics: ResourceMetric[] = [
  { id: 'storage', title: 'Stockage', description: 'Espace disque', used: 28, total: 80, unit: 'Gio', usedLabel: 'Utilisé', freeLabel: 'Libre' },
  { id: 'ram', title: 'RAM', description: 'Mémoire vive', used: 2.8, total: 8, unit: 'Gio', usedLabel: 'Utilisée', freeLabel: 'Disponible' },
  { id: 'cpu', title: 'CPU', description: 'Utilisation du processeur', used: 24, total: 100, unit: '%', usedLabel: 'Actif', freeLabel: 'Inactif' },
];

const accents = {
  storage: { text: 'text-spark', fill: 'bg-spark' },
  ram: { text: 'text-violet-300', fill: 'bg-violet-300' },
  cpu: { text: 'text-emerald-300', fill: 'bg-emerald-300' },
};
const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export function ResourceChart({ metric }: { metric: ResourceMetric }) {
  const titleId = useId();
  const graphicId = useId();
  const valid = Number.isFinite(metric.used) && Number.isFinite(metric.total) && metric.total > 0 && metric.used >= 0 && metric.used <= metric.total;
  const used = valid ? metric.used : 0;
  const percent = valid ? used / metric.total * 100 : 0;
  const display = (value: number) => `${number.format(value)} ${metric.unit}`;
  const accent = accents[metric.id];

  return (
    <article aria-labelledby={titleId} className="min-w-0 rounded-2xl border border-line bg-panel p-6">
      <header className="flex items-start justify-between gap-4">
        <div>
          <h3 id={titleId} className="text-lg font-medium">{metric.title}</h3>
          <p className="mt-1 text-sm text-muted">{metric.description}</p>
        </div>
        <span aria-hidden="true" className={`flex size-9 items-center justify-center rounded-xl border border-current/20 ${accent.text}`}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            {metric.id === 'storage' ? <><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M3 14h18M7 17h.01M11 17h.01" /></> : metric.id === 'ram' ? <><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M7 10v4m5-4v4m5-4v4M7 18v3m5-3v3m5-3v3" /></> : <><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M10 10h4v4h-4zM9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3" /></>}
          </svg>
        </span>
      </header>
      <div className="relative mx-auto my-7 size-44">
        <svg role="img" aria-labelledby={graphicId} viewBox="0 0 160 160" className="size-full -rotate-90">
          <title id={graphicId}>{valid ? `${metric.title} : ${number.format(percent)} % ${metric.usedLabel.toLowerCase()}, ${display(used)} sur ${display(metric.total)}.` : `${metric.title} : données indisponibles.`}</title>
          <circle cx="80" cy="80" r="68" fill="none" stroke="currentColor" strokeWidth="12" className="text-line" />
          {valid && percent > 0 && <circle cx="80" cy="80" r="68" pathLength="100" fill="none" stroke="currentColor" strokeWidth="12" strokeDasharray={`${percent} ${100 - percent}`} className={accent.text} />}
        </svg>
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-4xl font-medium tracking-tight tabular-nums">{valid ? number.format(percent) : '—'}{valid && <span className="ml-1 text-xl text-muted">%</span>}</span>
          <span className="mt-1 text-sm text-muted">{valid ? metric.usedLabel : 'Indisponible'}</span>
        </div>
      </div>
      <dl className="space-y-3 border-t border-line pt-5 text-sm">
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2 text-muted"><span aria-hidden="true" className={`size-2.5 rounded-sm ${accent.fill}`} />{metric.usedLabel}</dt>
          <dd className="font-medium tabular-nums">{valid ? display(used) : '—'}</dd>
        </div>
        <div className="flex items-center justify-between gap-3">
          <dt className="flex items-center gap-2 text-muted"><span aria-hidden="true" className="size-2.5 rounded-sm border border-muted/50 bg-line" />{metric.freeLabel}</dt>
          <dd className="font-medium tabular-nums">{valid ? display(metric.total - used) : '—'}</dd>
        </div>
      </dl>
    </article>
  );
}

export function ResourceCharts() {
  return (
    <section aria-labelledby="resources-heading" className="mt-9">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h2 id="resources-heading" className="text-xl font-medium">Ressources du serveur</h2>
        <span className="rounded-full border border-line px-3 py-1 text-sm text-muted">Données de démonstration</span>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {previewMetrics.map(metric => <ResourceChart key={metric.id} metric={metric} />)}
      </div>
      <p className="mt-3 text-sm text-muted">Aperçu du design · Les mesures en direct du VPS ne sont pas encore connectées.</p>
    </section>
  );
}
