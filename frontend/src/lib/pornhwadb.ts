import { apiFetch, apiUrl } from './api'
import type { FoundMedia } from './imageFinder'
import { supabase } from './supabase'

export type PornhwaSeries = {
  slug: string
  title: string
  alternativeTitles: string[]
  description: string | null
  status: string | null
  releaseYear: number | null
  totalChapters: number | null
  coverImage: string | null
  averageRating: number | null
  totalRatings: number | null
  tags: string[]
  externalLinks: { siteName?: string; url?: string }[]
  exportImageCount?: number
}

export type PornhwaExportImage = {
  id: string
  url: string
  label: string
  kind: string
  caption: string | null
}

export type PornhwaStatus = {
  configured: boolean
  path?: string
  hint?: string
  remoteBootstrap?: boolean
  generatedAt?: string
  seriesCount?: number
}

export async function pornhwadbStatus(): Promise<PornhwaStatus> {
  return apiFetch('/api/pornhwadb/status')
}

export async function searchPornhwadb(query: string): Promise<PornhwaSeries[]> {
  const params = new URLSearchParams({ q: query })
  const data = await apiFetch<{ items: PornhwaSeries[] }>(`/api/pornhwadb/search?${params}`)
  return data.items
}

export async function getPornhwadbSeries(slug: string): Promise<PornhwaSeries> {
  return apiFetch(`/api/pornhwadb/series/${encodeURIComponent(slug)}`)
}

export type SimilarSeries = Pick<PornhwaSeries, 'slug' | 'title' | 'coverImage' | 'averageRating' | 'tags'>

export async function getPornhwadbSimilar(
  slug: string,
  limit = 10,
): Promise<{ storyline: SimilarSeries[]; sharedTags: SimilarSeries[]; sameKink: SimilarSeries[] }> {
  return apiFetch(`/api/pornhwadb/series/${encodeURIComponent(slug)}/similar?limit=${limit}`)
}

export async function fetchCatalogueTags(
  slugs: string[],
  titles: string[],
): Promise<{ bySlug: Record<string, string[]>; byTitle: Record<string, string[]> }> {
  return apiFetch('/api/pornhwadb/tags', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ slugs, titles }),
  })
}

export function proxiedPornhwaCover(url: string): string {
  return apiUrl(`/api/images/proxy?url=${encodeURIComponent(url)}`)
}

export type InfidelityMark = 'ntr' | 'cuckold' | 'swap' | 'cheating'

export type ActBeat = {
  start: number
  end: number | null
  label: string
  acts: string[]
  marks: InfidelityMark[]
  cast?: string[]
  pairs?: string[]
  line: string
  /** Consent-problem label; the card covers its text until tapped. */
  warning?: string | null
}

export async function fetchSeriesActs(slug: string): Promise<{
  slug: string
  title: string
  blocked: boolean
  beats: ActBeat[]
  roles?: Record<string, string>
}> {
  return apiFetch(`/api/pornhwadb/series/${encodeURIComponent(slug)}/acts`)
}

export async function fetchPornhwadbExportImages(slug: string): Promise<{
  total: number
  items: PornhwaExportImage[]
  note?: string
}> {
  return apiFetch(`/api/pornhwadb/series/${encodeURIComponent(slug)}/images`)
}

export function pornhwadbExportToFoundImages(
  items: PornhwaExportImage[],
): import('./imageFinder').FoundImage[] {
  return items.map((item) => ({
    sourceUrl: item.url,
    thumb: proxiedPornhwaCover(item.url),
    download: proxiedPornhwaCover(item.url),
    group: 'PornhwaDB' as const,
    label: item.label,
    kind: item.kind === 'character' ? ('art' as const) : ('art' as const),
    tags: ['pornhwadb', item.kind],
    caption: item.caption,
    adult: true,
  }))
}

export function foundMediaFromPornhwadb(row: PornhwaSeries, shelfItemId?: string): FoundMedia {
  const cover = row.coverImage
  return {
    id: 0,
    shelfItemId,
    pornhwadbSlug: row.slug,
    type: 'MANGA',
    mediaType: 'manhwa',
    title: row.title,
    titles: [row.title, ...row.alternativeTitles].filter(Boolean),
    cover,
    coverXl: cover,
    banner: null,
    year: row.releaseYear,
    format: null,
    total: row.totalChapters,
    adult: true,
    sameSex: false,
    tags: row.tags.slice(0, 12),
    description: row.description,
  }
}

export type SeriesCharacter = {
  id: string
  name: string
  role: 'main' | 'supporting' | 'unknown'
  altNames: string[]
  image: string | null
  description: string | null
  sceneCount: number
  firstChapter: number | null
  /** Role in the story when the catalogue says it, e.g. "Park Si-hoo's wife". */
  relation?: string
  /** Who they have the most scenes with. */
  topPartners?: { name: string; count: number }[]
}

/** The character routes need a login: send the session token. */
async function withLogin(): Promise<RequestInit> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return token ? { headers: { Authorization: `Bearer ${token}` } } : {}
}

/** Cast of a catalogue title, main characters first. */
export async function getPornhwadbCharacters(slug: string): Promise<SeriesCharacter[]> {
  const data = await apiFetch<{ items: SeriesCharacter[] }>(`/api/pornhwadb/series/${encodeURIComponent(slug)}/characters`, await withLogin())
  return data.items ?? []
}

export type ScenePartner = {
  id: string
  name: string
  image: string | null
  /** e.g. "Park Si-hoo's wife", "Main character", "A landlady"; empty when unknown. */
  relation: string
  /** couple = one is the other's partner; affair = one of them is someone else's partner. */
  link: 'couple' | 'affair' | null
}

export type CharacterScene = {
  start: number
  end: number | null
  acts: string[]
  with: ScenePartner[]
  note: string | null
  /** Consent-problem label, e.g. "Non-consent, Blackmail". The page covers these scenes until tapped. */
  warning: string | null
}

export type CharacterScenes = {
  id: string
  name: string
  image: string | null
  relation: string
  bio: string | null
  scenes: CharacterScene[]
  blocked?: boolean
}

/** Chapters one character has a scene in, oldest first. */
export async function getCharacterScenes(slug: string, characterId: string): Promise<CharacterScenes> {
  return apiFetch(`/api/pornhwadb/series/${encodeURIComponent(slug)}/characters/${encodeURIComponent(characterId)}/scenes`, await withLogin())
}

/** "12", "12.5", "12–13". */
export function chapterLabel(start: number, end: number | null): string {
  const n = (x: number) => (Number.isInteger(x) ? String(x) : String(Number(x.toFixed(1))))
  return end != null ? `Ch ${n(start)}–${n(end)}` : `Ch ${n(start)}`
}
