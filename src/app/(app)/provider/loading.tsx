export default function ProviderPortalLoading() {
  return (
    <main
      className="min-h-screen bg-slate-50 px-4 py-6 md:px-6 md:py-8"
      role="status"
      aria-label="Carregando portal do prestador"
    >
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Cabeçalho */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 animate-pulse rounded-xl bg-slate-200" />
            <div className="space-y-2">
              <div className="h-3.5 w-40 animate-pulse rounded-xl bg-slate-200" />
              <div className="h-6 w-56 max-w-full animate-pulse rounded-xl bg-slate-200" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-32 animate-pulse rounded-xl bg-slate-200" />
            <div className="h-9 w-20 animate-pulse rounded-xl bg-slate-200" />
          </div>
        </div>

        {/* Cards KPI */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
              <div className="h-3.5 w-28 animate-pulse rounded-xl bg-slate-200" />
              <div className="h-8 w-14 animate-pulse rounded-xl bg-slate-200" />
            </div>
          ))}
        </div>

        {/* Abas */}
        <div className="flex items-center gap-2">
          <div className="h-9 w-36 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-9 w-40 animate-pulse rounded-xl bg-slate-200" />
        </div>

        {/* Filtros */}
        <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
          <div className="h-9 flex-1 animate-pulse rounded-xl bg-slate-200" />
          <div className="h-9 w-full animate-pulse rounded-xl bg-slate-200 sm:w-56" />
          <div className="h-9 w-full animate-pulse rounded-xl bg-slate-200 sm:w-44" />
        </div>

        {/* Linhas de OS */}
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center"
            >
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-20 animate-pulse rounded-xl bg-slate-200" />
                  <div className="h-5 w-24 animate-pulse rounded-xl bg-slate-200" />
                  <div className="h-5 w-20 animate-pulse rounded-xl bg-slate-200" />
                </div>
                <div className="h-4 w-3/5 animate-pulse rounded-xl bg-slate-200" />
                <div className="h-3.5 w-2/5 animate-pulse rounded-xl bg-slate-200" />
              </div>
              <div className="h-8 w-24 shrink-0 animate-pulse rounded-xl bg-slate-200" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
