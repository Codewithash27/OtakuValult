import { useCallback, useEffect, useMemo, useState } from 'react'
import { MediaItem, anilistId } from '../types/media'
import { ADULT_OK_KEY, MODE_KEY, OVERRIDES_KEY, PREFS_CHANGED_EVENT as CHANGE_EVENT, schedulePrefsPush } from '../lib/prefsSync'
import { supabase } from '../lib/supabase'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { MediaMeta, useAniListMeta } from '../lib/anilistMeta'
import { fetchCatalogueTags } from '../lib/pornhwadb'
import { isBackendConfigured } from '../lib/api'

export { ADULT_GENRES } from '../lib/anilistMeta'

export type ContentMode = 'creamy' | 'clean'

function readOverrides(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(OVERRIDES_KEY) || '{}')
  } catch {
    return {}
  }
}

/** Fired when someone tries to open 18+ mode before confirming their age; AgeGate listens. */
export const AGE_GATE_EVENT = 'vault:age-gate'

export const isAdultConfirmed = () => !!localStorage.getItem(ADULT_OK_KEY)

/** Saves "I am 18 or older" on the account (and on this device). */
export async function confirmAdult() {
  const { data, error } = await supabase.auth.updateUser({ data: { adult_confirmed_at: new Date().toISOString() } })
  if (error || !data.user) throw new Error(error?.message || 'Could not save your answer')
  localStorage.setItem(ADULT_OK_KEY, data.user.id)
}

/** Clean is the default. Creamy (18+) only after the user confirmed their age. */
function readMode(): ContentMode {
  return localStorage.getItem(MODE_KEY) === 'creamy' && isAdultConfirmed() ? 'creamy' : 'clean'
}

function useStored<T>(read: () => T): T {
  const [value, setValue] = useState(read)
  useEffect(() => {
    const sync = () => setValue(read())
    window.addEventListener(CHANGE_EVENT, sync)
    return () => window.removeEventListener(CHANGE_EVENT, sync)
  }, [read])
  return value
}

const notify = () => {
  window.dispatchEvent(new Event(CHANGE_EVENT))
  schedulePrefsPush()
}

/** Fired with the target mode when a switch starts; the curtain overlay listens for it. */
export const MODE_CURTAIN_EVENT = 'vault:mode-curtain'
/** Delay before the mode is applied, so the change happens behind the closed curtain. */
export const CURTAIN_CLOSE_MS = 560

let pendingSwitch: number | undefined

export function applyContentMode(m: ContentMode) {
  window.clearTimeout(pendingSwitch)
  localStorage.setItem(MODE_KEY, m)
  notify()
}

export function useContentMode() {
  const mode = useStored(readMode)
  const setMode = useCallback((m: ContentMode, opts?: { instant?: boolean }) => {
    if (m === readMode()) return
    if (m === 'creamy' && !isAdultConfirmed()) {
      window.dispatchEvent(new Event(AGE_GATE_EVENT))
      return
    }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (opts?.instant || reduced) return applyContentMode(m)
    window.dispatchEvent(new CustomEvent<ContentMode>(MODE_CURTAIN_EVENT, { detail: m }))
    window.clearTimeout(pendingSwitch)
    pendingSwitch = window.setTimeout(() => applyContentMode(m), CURTAIN_CLOSE_MS)
  }, [])
  return [mode, setMode] as const
}

export function setAdultOverrides(itemIds: string[], value: boolean) {
  if (!itemIds.length) return
  const next = readOverrides()
  itemIds.forEach((id) => (next[id] = value))
  localStorage.setItem(OVERRIDES_KEY, JSON.stringify(next))
  notify()
}

export function useAdultOverride(itemId: string) {
  const overrides = useStored(readOverrides)
  const setOverride = useCallback(
    (value: boolean | null) => {
      const next = readOverrides()
      if (value === null) delete next[itemId]
      else next[itemId] = value
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(next))
      notify()
    },
    [itemId]
  )
  return [overrides[itemId] as boolean | undefined, setOverride] as const
}

/** Returns a lookup from item to its AniList 18+ flag and tags. */
export function useItemMeta(items: MediaItem[]) {
  const ids = useMemo(
    () => [...new Set(items.map(anilistId).filter((id): id is number => id !== null))].sort((a, b) => a - b),
    [items]
  )
  const meta = useAniListMeta(ids)
  const catalogue = useCatalogueTags(items)
  return useCallback(
    (item: MediaItem): MediaMeta | undefined => {
      const id = anilistId(item)
      const fromList = id !== null ? meta[String(id)] : undefined
      const fromCat = catalogueTagsFor(item, catalogue)
      const tags = mergeTagNames(fromList?.t, fromCat)
      if (!fromList && !tags.length) return undefined
      return { a: fromList?.a ?? true, t: tags }
    },
    [meta, catalogue]
  )
}

type CatalogueTags = { bySlug: Record<string, string[]>; byTitle: Record<string, string[]> }

function mergeTagNames(primary: string[] | undefined, extra: string[] | undefined): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const tag of [...(primary ?? []), ...(extra ?? [])]) {
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
  }
  return out
}

function catalogueTagsFor(item: MediaItem, cat: CatalogueTags | undefined): string[] | undefined {
  if (!cat || item.media_type !== 'manhwa') return undefined
  if (item.source === 'pornhwadb' && item.external_id) {
    const tags = cat.bySlug[item.external_id.toLowerCase()]
    if (tags?.length) return tags
  }
  return cat.byTitle[titleKey(item.title)]
}

const titleKey = (title: string) => title.toLowerCase().replace(/[^a-z0-9]/g, '')

/** Catalogue tags for shelf manhwa, including AniList titles matched by name. */
function useCatalogueTags(items: MediaItem[]) {
  const { slugs, titles } = useMemo(() => {
    const s = new Set<string>()
    const t = new Set<string>()
    for (const i of items) {
      if (i.media_type !== 'manhwa') continue
      if (i.source === 'pornhwadb' && i.external_id) s.add(i.external_id.toLowerCase())
      t.add(titleKey(i.title))
    }
    return { slugs: [...s].sort(), titles: [...t].sort() }
  }, [items])
  const { data } = useQuery({
    queryKey: ['catalogue-tags', slugs, titles],
    queryFn: () => fetchCatalogueTags(slugs, titles),
    enabled: isBackendConfigured() && (slugs.length > 0 || titles.length > 0),
    staleTime: 60 * 60 * 1000,
    placeholderData: keepPreviousData,
  })
  return data
}

/** Returns a function telling whether an item is 18+ (AniList data, overridden by the user's manual flag). */
export function useIsAdult(items: MediaItem[]) {
  const metaOf = useItemMeta(items)
  const overrides = useStored(readOverrides)
  return useCallback((item: MediaItem) => overrides[item.id] ?? !!metaOf(item)?.a, [metaOf, overrides])
}
