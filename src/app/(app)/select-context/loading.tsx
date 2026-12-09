export default function SelectContextLoading() {
  return (
    <main
      className="min-h-screen bg-slate-50 px-4 py-8"
      role="status"
      aria-label="Carregando seus condomínios"
    >
      <div className="mx-auto max-w-4xl space-y-8">
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 animate-pulse rounded-xl bg-slate-200" />
            <div className="space-y-1.5">
              <div className="h-5 w-32 animate-pulse rounded-xl bg-slate-200" />
              <div className="h-3.5 w-44 animate-pulse rounded-xl bg-slate-200" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-28 animate-pulse rounded-xl bg-slate-200" />
            <div className="h-9 w-36 animate-pulse rounded-xl bg-slate-200" />
          </div>
        </div>

        {/* Grid de condomínios */}
        <div className="space-y-3">
          <div className="h-4 w-64 animate-pulse rounded-xl bg-slate-200" />
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="h-5 w-44 animate-pulse rounded-xl bg-slate-200" />
                  <div className="h-5 w-16 animate-pulse rounded-xl bg-slate-200" />
                </div>
                <div className="h-3.5 w-52 animate-pulse rounded-xl bg-slate-200" />
                <div className="flex gap-2 pt-1">
                  <div className="h-6 w-20 animate-pulse rounded-xl bg-slate-200" />
                  <div className="h-6 w-24 animate-pulse rounded-xl bg-slate-200" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
