import { dashboardFeatures } from '@/data/dashboardFeatures';
import { FeatureCard } from '@/components/dashboard/FeatureCard';

export function FeatureGrid() {
  return (
    <div className="mt-12 grid gap-4 md:grid-cols-3">
      {dashboardFeatures.map((feature) => (
        <FeatureCard key={feature.title} feature={feature} />
      ))}
    </div>
  );
}