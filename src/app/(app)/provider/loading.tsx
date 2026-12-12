export default function ProviderPortalLoading() {
  return (
    <main
      className="min-h-screen bg-slate-100 dark:bg-[#0B0F17]"
      role="status"
      aria-label="Carregando portal do prestador"
    >
      {/* Cabeçalho Navy */}
      <div className="border-b border-white/10 bg-[#0F172A]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 animate-pulse rounded-xl bg-white/10" />
            <div className="space-y-2">
              <div className="h-3.5 w-40 animate-pulse rounded-xl bg-white/10" />
              <div className="h-5 w-56 max-w-full animate-pulse rounded-xl bg-white/15" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-32 animate-pulse rounded-xl bg-white/10" />
            <div className="h-9 w-20 animate-pulse rounded-xl bg-white/10" />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-6 md:py-8">
        {/* Condomínios vinculados */}
        <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#131A26]">
          <div className="h-4 w-48 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-2 rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5 dark:border-white/10 dark:bg-[#0F1623]"
              >
                <div className="h-4 w-36 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                <div className="h-3.5 w-24 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
              </div>
            ))}
          </div>
        </div>

        {/* Abas */}
        <div className="flex items-center gap-2">
          <div className="h-9 w-36 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="h-9 w-40 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
        </div>

        {/* Filtros */}
        <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-white/10 dark:bg-[#131A26]">
          <div className="h-9 flex-1 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="h-9 w-full animate-pulse rounded-xl bg-slate-200/80 sm:w-56 dark:bg-white/10" />
          <div className="h-9 w-full animate-pulse rounded-xl bg-slate-200/80 sm:w-44 dark:bg-white/10" />
        </div>

        {/* Linhas de OS */}
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-white/10 dark:bg-[#131A26]"
            >
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="h-5 w-20 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                  <div className="h-5 w-24 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                  <div className="h-5 w-20 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                </div>
                <div className="h-4 w-3/5 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                <div className="h-3.5 w-2/5 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
              </div>
              <div className="h-8 w-24 shrink-0 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
