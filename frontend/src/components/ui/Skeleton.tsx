/**
 * SkeletonCard / SkeletonBar / SkeletonGauge
 * Light-surface loading placeholders shown while API calls are in-flight.
 */
export function SkeletonCard() {
  return (
    <div className="card p-4 flex items-start gap-3.5 animate-pulse">
      <div className="w-9 h-9 rounded bg-slate-200 flex-shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="h-2.5 w-24 rounded bg-slate-200" />
        <div className="h-7 w-32 rounded bg-slate-300" />
        <div className="h-2 w-20 rounded bg-slate-200" />
      </div>
    </div>
  )
}

export function SkeletonBar() {
  return (
    <div className="animate-pulse space-y-2">
      <div className="h-3 rounded-full bg-slate-200 w-full" />
      {[1, 2, 3].map(i => (
        <div key={i} className="flex justify-between">
          <div className="h-2.5 w-24 rounded bg-slate-200" />
          <div className="h-2.5 w-16 rounded bg-slate-200" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonGauge() {
  return (
    <div className="animate-pulse flex flex-col items-center gap-2">
      <div className="w-48 h-32 rounded-lg bg-slate-200" />
      <div className="h-2.5 w-32 rounded bg-slate-200" />
    </div>
  )
}
