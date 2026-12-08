import { DashboardHero } from '@/components/dashboard/DashboardHero';
import { FeatureGrid } from '@/components/dashboard/FeatureGrid';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';

export function DashboardPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-6 py-8 sm:px-12">
      <SiteHeader />
      <section className="flex flex-1 flex-col justify-center py-16">
        <DashboardHero />
        <FeatureGrid />
      </section>
      <SiteFooter />
    </main>
  );
}