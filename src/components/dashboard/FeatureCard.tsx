import type { DashboardFeature } from '@/data/dashboardFeatures';

type FeatureCardProps = {
  feature: DashboardFeature;
};

export function FeatureCard({ feature }: FeatureCardProps) {
  return (
    <article className="rounded-2xl border border-line bg-panel p-6">
      <h2 className="text-lg font-medium">{feature.title}</h2>
      <p className="mt-3 leading-relaxed text-muted">{feature.description}</p>
      <p className="mt-6 text-sm text-spark">{feature.status}</p>
    </article>
  );
}