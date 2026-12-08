const steps = [
  { title: 'Accès personnel', description: 'Connexion protégée et sessions révocables.' },
  { title: 'Terminal interactif', description: 'Un véritable shell, accessible après authentification.' },
  { title: 'Vue du serveur', description: 'Charge, mémoire et stockage, sans collecte excessive.' },
];

export default function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col px-6 py-8 sm:px-12">
      <header className="flex items-center justify-between border-b border-line pb-6">
        <span className="text-xl font-semibold tracking-widest">SPARK<span className="text-spark">.</span></span>
        <span className="rounded-full border border-line px-3 py-1 text-sm text-muted">En développement</span>
      </header>
      <section className="flex flex-1 flex-col justify-center py-16">
        <div aria-hidden="true" className="mb-10 flex size-20 items-center justify-center rounded-full border border-spark/40 bg-panel">
          <div className="flex size-12 items-center justify-center rounded-full border border-spark/60">
            <div className="size-5 rounded-full bg-spark shadow-[0_0_30px_8px_#80d5ff40]" />
          </div>
        </div>
        <p className="mb-4 text-sm font-medium tracking-widest text-spark">VOTRE SERVEUR, À PORTÉE DE MAIN</p>
        <h1 className="max-w-3xl text-4xl font-medium leading-tight tracking-tight sm:text-6xl">Un œil sur le système.<br />La main sur le terminal.</h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">Une interface légère et personnelle, construite pas à pas. Le socle est prêt ; la connexion et le terminal sont les prochaines étapes.</p>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          {steps.map((step) => (
            <article key={step.title} className="rounded-2xl border border-line bg-panel p-6">
              <h2 className="text-lg font-medium">{step.title}</h2>
              <p className="mt-3 leading-relaxed text-muted">{step.description}</p>
              <p className="mt-6 text-sm text-spark">À construire</p>
            </article>
          ))}
        </div>
      </section>
      <footer className="border-t border-line pt-5 text-sm text-muted">Socle de développement · Aucun accès au VPS depuis cette version</footer>
    </main>
  );
}
