import { SparkAvatar } from '@/components/ui/SparkAvatar';

export function DashboardHero() {
  return (
    <div className="mb-10 flex flex-col gap-8 sm:flex-row sm:items-center sm:gap-12">
      <SparkAvatar />
      <div className="max-w-2xl">
        <p className="mb-4 text-sm font-medium tracking-widest text-spark">
          VOTRE SERVEUR, À PORTÉE DE MAIN
        </p>
        <h1 className="text-4xl font-medium leading-tight tracking-tight sm:text-6xl">
          Un œil sur le système.
          <br />
          La main sur le terminal.
        </h1>
        <p className="mt-6 text-lg leading-relaxed text-muted">
          Une interface légère et personnelle, construite pas à pas. Le socle est prêt ;
          la connexion par passkey est disponible, le terminal est la prochaine étape.
        </p>
      </div>
    </div>
  );
}
