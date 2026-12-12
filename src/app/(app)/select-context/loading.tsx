export default function SelectContextLoading() {
  return (
    <main
      className="min-h-screen bg-slate-100 dark:bg-[#0B0F17]"
      role="status"
      aria-label="Carregando seus condomínios"
    >
      {/* Cabeçalho Navy */}
      <div className="border-b border-white/10 bg-[#0F172A]">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 animate-pulse rounded-xl bg-white/10" />
            <div className="space-y-1.5">
              <div className="h-5 w-32 animate-pulse rounded-xl bg-white/15" />
              <div className="h-3.5 w-44 animate-pulse rounded-xl bg-white/10" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="h-9 w-28 animate-pulse rounded-xl bg-white/10" />
            <div className="h-9 w-36 animate-pulse rounded-xl bg-white/10" />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl space-y-8 px-4 py-8">
        {/* Grid de condomínios */}
        <div className="space-y-3">
          <div className="h-4 w-64 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#131A26]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="h-5 w-44 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                  <div className="h-5 w-16 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                </div>
                <div className="h-3.5 w-52 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                <div className="flex gap-2 pt-1">
                  <div className="h-6 w-20 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                  <div className="h-6 w-24 animate-pulse rounded-xl bg-slate-200/80 dark:bg-white/10" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
