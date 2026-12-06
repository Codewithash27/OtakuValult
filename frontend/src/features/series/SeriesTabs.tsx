import { useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ManhwaSeriesDetail } from '../../components/ManhwaSeriesDetail'
import { CoverCard, CoverRow, Section } from '../../components/TitleDetailParts'
import { chartCoverUrl } from '../../lib/manhwaCharts'
import {
  getPornhwadbCharacters,
  getPornhwadbSimilar,
  proxiedPornhwaCover,
  type SeriesCharacter,
  type SimilarSeries,
} from '../../lib/pornhwadb'
import { CardGridSkeleton, EmptyState, ErrorState } from '../../design/States'
import { TabPanel, Tabs } from '../../design/Tabs'
import { CharacterScenesPanel } from './CharacterScenes'

type TabId = 'overview' | 'characters' | 'similar'
const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'characters', label: 'Characters' },
  { id: 'similar', label: 'Similar' },
]
const HOUR = 60 * 60 * 1000
const seriesHref = (slug: string) => `/community-lists/series/${encodeURIComponent(slug)}`

/** Catalogue series page with Overview / Characters / Similar tabs. The tab is in the URL (?tab=characters). */
export function SeriesWithTabs({ slug, backHref }: { slug: string; backHref: string }) {
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find((t) => t.id === params.get('tab'))?.id ?? 'overview') as TabId
  const setTab = (id: TabId) => setParams(id === 'overview' ? {} : { tab: id }, { replace: true, state: location.state })

  return (
    <div className="mx-auto max-w-7xl text-v2-text">
      <Tabs label="Series sections" items={TABS} value={tab} onChange={setTab} />
      <TabPanel id={tab}>
        {tab === 'overview' && <ManhwaSeriesDetail key={slug} slug={slug} backHref={backHref} />}
        {tab === 'characters' && <CharactersTab slug={slug} />}
        {tab === 'similar' && <SimilarTab slug={slug} />}
      </TabPanel>
    </div>
  )
}

const ROLE_LABEL: Record<SeriesCharacter['role'], string> = { main: 'Main', supporting: 'Supporting', unknown: 'Cast' }

/** Cast cards; click one for every chapter they have a scene in. */
export function CharactersTab({ slug }: { slug: string }) {
  const cast = useQuery({ queryKey: ['v2-characters', slug], queryFn: () => getPornhwadbCharacters(slug), staleTime: HOUR })
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const openId = params.get('char')
  const open = cast.data?.find((c) => c.id === openId) ?? null
  const setOpen = (id: string | null) => {
    const next = new URLSearchParams(params)
    next.set('tab', 'characters')
    if (id) next.set('char', id)
    else next.delete('char')
    setParams(next, { replace: !id, state: location.state })
  }

  if (cast.isLoading) return <CardGridSkeleton count={6} />
  if (cast.error) return <ErrorState error={cast.error} onRetry={() => cast.refetch()} />
  if (!cast.data?.length) return <EmptyState title="No characters listed yet" />

  return (
    <>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cast.data.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => setOpen(c.id)}
              className="v2-panel v2-lift flex h-full w-full gap-3 p-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-v2-accent"
            >
              <Portrait name={c.name} image={c.image} />
              <div className="min-w-0 space-y-1">
                <p className="font-semibold leading-tight">{c.name}</p>
                <p className="text-xs">
                  <span className={c.role === 'main' ? 'font-semibold text-v2-gold' : 'text-v2-muted'}>{ROLE_LABEL[c.role]}</span>
                  {c.altNames.length > 0 && <span className="text-v2-muted"> · {c.altNames.slice(0, 2).join(', ')}</span>}
                </p>
                {c.relation && c.relation !== 'Main cast' && <p className="text-xs font-semibold text-v2-text/90">{c.relation}</p>}
                {!!c.topPartners?.length && (
                  <p className="text-xs text-v2-muted">With {c.topPartners.map((p) => `${p.name} ${p.count}`).join(' · ')}</p>
                )}
                <p className="text-xs text-v2-muted">
                  {c.sceneCount > 0
                    ? `${c.sceneCount} scene${c.sceneCount === 1 ? '' : 's'}${c.firstChapter != null ? ` · from ch. ${c.firstChapter}` : ''}`
                    : 'No scenes listed'}
                  <span className="sr-only"> (show scenes)</span>
                </p>
                {c.description && <p className="line-clamp-2 text-xs text-v2-muted">{c.description}</p>}
              </div>
            </button>
          </li>
        ))}
      </ul>
      {open && <CharacterScenesPanel slug={slug} character={open} onClose={() => setOpen(null)} />}
    </>
  )
}

/** Character picture, or initials when there is none or it fails to load. */
function Portrait({ name, image }: { name: string; image: string | null }) {
  const [broken, setBroken] = useState(false)
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <div className="grid h-20 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-v2-line/10 font-display text-lg text-v2-muted">
      {image && !broken ? (
        <img src={proxiedPornhwaCover(image)} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <span aria-hidden>{initials}</span>
      )}
    </div>
  )
}

function SimilarRow({ title, items }: { title: string; items: SimilarSeries[] }) {
  if (!items.length) return null
  return (
    <Section title={title}>
      <CoverRow>
        {items.map((s) => (
          <CoverCard
            key={s.slug}
            to={seriesHref(s.slug)}
            image={chartCoverUrl(s.coverImage)}
            title={s.title}
            badge={s.averageRating ? `★ ${Number(s.averageRating).toFixed(1)}` : undefined}
            subtitle={s.tags.slice(0, 2).join(' · ')}
          />
        ))}
      </CoverRow>
    </Section>
  )
}

/** Same storyline, same kink and shared tags from the catalogue. */
export function SimilarTab({ slug }: { slug: string }) {
  const similar = useQuery({ queryKey: ['pornhwadb-similar', slug, 20], queryFn: () => getPornhwadbSimilar(slug, 20), staleTime: HOUR })
  if (similar.isLoading) return <CardGridSkeleton />
  if (similar.error) return <ErrorState error={similar.error} onRetry={() => similar.refetch()} />
  const rows = [
    { title: 'Similar storyline', items: similar.data?.storyline ?? [] },
    { title: 'Same kink', items: similar.data?.sameKink ?? [] },
    { title: 'Shares these tags', items: similar.data?.sharedTags ?? [] },
  ]
  if (!rows.some((r) => r.items.length)) return <EmptyState title="No similar titles found" />
  return (
    <div className="space-y-6">
      {rows.map((r) => (
        <SimilarRow key={r.title} title={r.title} items={r.items} />
      ))}
    </div>
  )
}
