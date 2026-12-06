import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, X } from '../../design/icons'
import { chapterLabel, getCharacterScenes, type CharacterScene, type ScenePartner, type SeriesCharacter } from '../../lib/pornhwadb'
import { Avatar } from '../../design/Avatar'
import { EmptyState, ErrorState } from '../../design/States'

const ROLE_FALLBACK: Record<SeriesCharacter['role'], string> = { main: 'Main cast', supporting: 'Supporting cast', unknown: 'Cast' }

/** What kind of scene this is for the open character: couple, affair, or group. */
export function sceneBadges(scene: CharacterScene): { label: string; tone: 'gold' | 'wine' | 'plain' }[] {
  const out: { label: string; tone: 'gold' | 'wine' | 'plain' }[] = []
  if (scene.with.some((p) => p.link === 'couple')) out.push({ label: 'Couple', tone: 'gold' })
  if (scene.with.some((p) => p.link === 'affair')) out.push({ label: 'Affair', tone: 'wine' })
  if (scene.with.length > 1) out.push({ label: `Group of ${scene.with.length + 1}`, tone: 'plain' })
  return out
}

const TONE = {
  gold: 'border-v2-gold/50 text-v2-gold',
  wine: 'border-v2-accent/50 text-v2-accent',
  plain: 'border-v2-line/20 text-v2-muted',
} as const

/** Side panel (full screen on phones): every chapter this character has a scene in, and with whom. */
export function CharacterScenesPanel({
  slug,
  character,
  onClose,
}: {
  slug: string
  character: SeriesCharacter
  onClose: () => void
}) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const [partner, setPartner] = useState<string | null>(null)
  const [shownWarned, setShownWarned] = useState<Set<number>>(new Set())
  const reveal = (i: number) => setShownWarned((prev) => new Set(prev).add(i))
  const data = useQuery({
    queryKey: ['v2-character-scenes', slug, character.id],
    queryFn: () => getCharacterScenes(slug, character.id),
    staleTime: 60 * 60 * 1000,
  })

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  }, [onClose])

  const scenes = useMemo(() => data.data?.scenes ?? [], [data.data])
  const partners = useMemo(() => {
    const byId = new Map<string, { p: ScenePartner; n: number }>()
    for (const s of scenes) for (const p of s.with) byId.set(p.id, { p, n: (byId.get(p.id)?.n ?? 0) + 1 })
    return [...byId.values()].sort((a, b) => b.n - a.n)
  }, [scenes])
  const shown = scenes
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !partner || s.with.some((p) => p.id === partner))
  const warnedCount = scenes.filter((s) => s.warning).length
  const me = data.data
  const myRelation = me?.relation || ROLE_FALLBACK[character.role]

  // Portal to <body>: an animated parent (tab fade-in) would otherwise trap this fixed panel inside it.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end" role="presentation">
      <button type="button" aria-label="Close" tabIndex={-1} onClick={onClose} className="absolute inset-0 bg-black/60" />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="scenes-title"
        className="v2-page relative flex h-full w-full max-w-xl flex-col bg-v2-bg text-v2-text shadow-2xl sm:border-l sm:border-v2-line/10"
      >
        <header className="flex items-start gap-3 border-b border-v2-line/10 p-4 pt-[max(1rem,env(safe-area-inset-top))]">
          <Avatar name={character.name} image={me?.image ?? character.image} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 id="scenes-title" className="font-display text-2xl leading-tight">{character.name}</h2>
            <p className="text-sm font-semibold text-v2-gold">{myRelation}</p>
            <p className="mt-0.5 text-xs text-v2-muted">
              {me
                ? `${scenes.length} scene${scenes.length === 1 ? '' : 's'}${scenes[0] ? ` · first in ${chapterLabel(scenes[0].start, null).replace('Ch', 'ch.')}` : ''}`
                : 'Loading scenes…'}
            </p>
            {me?.bio && <p className="mt-1 line-clamp-3 text-xs text-v2-muted">{me.bio}</p>}
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close scenes" className="v2-btn-ghost !min-h-[44px] !px-3">
            <X className="h-5 w-5" aria-hidden />
          </button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {data.isLoading ? (
            <ul className="space-y-3" aria-busy="true">
              {Array.from({ length: 5 }, (_, i) => (
                <li key={i} className="h-24 animate-pulse rounded-v2 bg-v2-line/10" />
              ))}
            </ul>
          ) : data.error ? (
            <ErrorState error={data.error} onRetry={() => data.refetch()} />
          ) : (
            <>
              {warnedCount > 0 && (
                <p className="flex items-center gap-2 rounded-v2 border border-v2-line/10 px-3 py-2 text-xs text-v2-muted">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-v2-gold" aria-hidden />
                  {warnedCount} scene{warnedCount === 1 ? ' has' : 's have'} a content warning (non-consent, coercion, sleep or drunk). They stay covered until you tap them.
                </p>
              )}

              {partners.length > 0 && (
                <section aria-label="Who they are with" className="space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-v2-muted">With</h3>
                  <div role="group" aria-label="Filter by partner" className="flex gap-2 overflow-x-auto pb-1">
                    <button type="button" className="v2-chip shrink-0" aria-pressed={!partner} onClick={() => setPartner(null)}>
                      Everyone <span className="opacity-70">{scenes.length}</span>
                    </button>
                    {partners.map(({ p, n }) => (
                      <button
                        key={p.id}
                        type="button"
                        className="v2-chip shrink-0 !pl-1"
                        aria-pressed={partner === p.id}
                        title={p.relation || undefined}
                        onClick={() => setPartner(partner === p.id ? null : p.id)}
                      >
                        <Avatar name={p.name} image={p.image} />
                        <span className="text-left leading-tight">
                          <span className="block">{p.name} <span className="opacity-70">{n}</span></span>
                          {p.relation && <span className="block max-w-[11rem] truncate text-[10px] font-normal opacity-80">{p.relation}</span>}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {!shown.length ? (
                <EmptyState title="No scenes listed">The catalogue has no scene records for this character yet.</EmptyState>
              ) : (
                <ol className="space-y-3">
                  {shown.map(({ s, i }) =>
                    s.warning && !shownWarned.has(i) ? (
                      <li key={`${s.start}-${i}`} className="v2-panel flex flex-wrap items-center gap-2 p-3">
                        <span className="font-display text-lg text-v2-accent">{chapterLabel(s.start, s.end)}</span>
                        <span className="flex items-center gap-1 rounded-full border border-v2-gold/50 px-2 py-0.5 text-[11px] font-bold text-v2-gold">
                          <AlertTriangle className="h-3 w-3" aria-hidden />
                          Warning: {s.warning}
                        </span>
                        <button type="button" className="v2-btn-ghost ml-auto !min-h-[36px] text-xs" onClick={() => reveal(i)}>
                          Show scene
                        </button>
                      </li>
                    ) : (
                    <li key={`${s.start}-${i}`} className="v2-panel space-y-3 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-lg text-v2-accent">{chapterLabel(s.start, s.end)}</span>
                        {s.warning && (
                          <span className="flex items-center gap-1 rounded-full border border-v2-gold/50 px-2 py-0.5 text-[11px] font-bold text-v2-gold">
                            <AlertTriangle className="h-3 w-3" aria-hidden />
                            {s.warning}
                          </span>
                        )}
                        {sceneBadges(s).map((b) => (
                          <span key={b.label} className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${TONE[b.tone]}`}>{b.label}</span>
                        ))}
                      </div>

                      <div className="flex items-start gap-2" aria-label="Who">
                        <div className="flex w-20 shrink-0 flex-col items-center gap-1 text-center">
                          <Avatar name={character.name} image={me?.image ?? character.image} size="md" />
                          <span className="text-[11px] font-semibold leading-tight">{character.name}</span>
                        </div>
                        <span className="mt-3 text-lg text-v2-muted" aria-label="with">×</span>
                        <ul className="flex min-w-0 flex-1 flex-wrap gap-3">
                          {s.with.length === 0 && <li className="mt-3 text-sm text-v2-muted">Alone</li>}
                          {s.with.map((p) => (
                            <li key={p.id} className="flex min-w-0 items-center gap-2">
                              <Avatar name={p.name} image={p.image} size="md" />
                              <span className="min-w-0 leading-tight">
                                <span className="block text-sm font-semibold">{p.name}</span>
                                <span className="block text-[11px] text-v2-muted">{p.relation || 'No role given'}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {s.acts.length > 0 && (
                        <ul className="flex flex-wrap gap-1.5" aria-label="Acts">
                          {s.acts.map((a) => (
                            <li key={a} className="rounded-full bg-v2-line/10 px-2 py-0.5 text-[11px] font-semibold text-v2-text/90">{a}</li>
                          ))}
                        </ul>
                      )}
                      {s.note ? (
                        <p className="text-sm text-v2-muted">{s.note}</p>
                      ) : (
                        !s.acts.length && <p className="text-xs italic text-v2-muted/80">No scene description in the catalogue for this chapter yet.</p>
                      )}
                    </li>
                    ),
                  )}
                </ol>
              )}
              <p className="text-[11px] text-v2-muted">
                From the catalogue&apos;s scene records and character bios. Not checked by a person yet.
              </p>
            </>
          )}
        </div>
      </section>
    </div>,
    document.body,
  )
}
