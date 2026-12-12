export default function SuperadminLoading() {
  return (
    <main
      className="min-h-screen bg-slate-100 dark:bg-[#0B0F17]"
      role="status"
      aria-label="Carregando painel superadmin"
    >
      {/* Cabeçalho Navy */}
      <div className="border-b border-white/10 bg-[#0F172A]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 md:px-6">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 animate-pulse rounded-xl bg-white/10" />
            <div className="space-y-1.5">
              <div className="h-5 w-64 animate-pulse rounded-xl bg-white/15" />
              <div className="h-3.5 w-48 animate-pulse rounded-xl bg-white/10" />
            </div>
          </div>
          <div className="h-9 w-48 animate-pulse rounded-xl bg-white/10" />
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 md:px-6">
        {/* Card de criação */}
        <div className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#131A26]">
          <div className="h-5 w-52 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="h-9 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
            <div className="h-9 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
            <div className="h-9 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          </div>
        </div>

        {/* Tabela de condomínios */}
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-sm dark:divide-white/[0.06] dark:border-white/10 dark:bg-[#131A26]">
          <div className="p-6">
            <div className="h-5 w-56 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          </div>
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="flex items-center justify-between gap-4 px-6 py-4">
              <div className="space-y-1.5">
                <div className="h-4 w-44 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                <div className="h-3 w-28 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
              </div>
              <div className="h-6 w-20 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
              <div className="h-8 w-36 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
              <div className="h-8 w-20 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
