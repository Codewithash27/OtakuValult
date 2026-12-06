import { AlertTriangle, Inbox, RotateCw } from './icons'
import type { ReactNode } from 'react'

/** Grey cards while a list loads. */
export function CardGridSkeleton({ count = 12 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-4" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="animate-pulse">
          <div className="aspect-[2/3] rounded-v2 bg-v2-line/10" />
          <div className="mt-2 h-3 w-3/4 rounded bg-v2-line/10" />
          <div className="mt-1.5 h-3 w-1/2 rounded bg-v2-line/10" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center gap-3 py-14 px-4 text-v2-muted">
      <Inbox className="w-10 h-10" aria-hidden />
      <p className="font-display text-xl text-v2-text">{title}</p>
      {children && <div className="max-w-md text-sm">{children}</div>}
      {action}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const message = error instanceof Error ? error.message : 'Something went wrong'
  return (
    <div role="alert" className="flex flex-col items-center text-center gap-3 py-12 px-4">
      <AlertTriangle className="w-9 h-9 text-v2-accent" aria-hidden />
      <p className="font-display text-xl text-v2-text">Could not load this</p>
      <p className="max-w-md text-sm text-v2-muted">{message}</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="v2-btn">
          <RotateCw className="w-4 h-4" aria-hidden /> Try again
        </button>
      )}
    </div>
  )
}
