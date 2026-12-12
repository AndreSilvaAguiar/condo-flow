export default function CondoSegmentLoading() {
  return (
    <div
      className="mx-auto max-w-6xl space-y-5"
      role="status"
      aria-label="Carregando página"
    >
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-52 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="h-4 w-80 max-w-full animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-28 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="h-9 w-32 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
        </div>
      </div>

      {/* Barra de filtros */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#131A26]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="h-9 min-w-[220px] flex-1 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="h-9 w-44 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
        </div>
      </div>

      {/* Lista / Tabela */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:divide-white/[0.06] dark:border-white/10 dark:bg-[#131A26]">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4 px-5 py-4">
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <div className="h-5 w-20 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                <div className="h-5 w-24 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
              </div>
              <div className="h-4 w-2/3 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
              <div className="h-3 w-1/3 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
            </div>
            <div className="h-8 w-24 shrink-0 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          </div>
        ))}
      </div>
    </div>
  );
}
