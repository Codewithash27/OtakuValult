import { useState } from 'react'
import { proxiedPornhwaCover as proxyImageUrl } from '../lib/pornhwadb'

const SIZES = { sm: 'h-9 w-9 text-xs', md: 'h-12 w-12 text-sm', lg: 'h-16 w-16 text-lg' } as const

/** Round character photo through the image proxy, or initials when there is none or it fails. */
export function Avatar({ name, image, size = 'sm' }: { name: string; image: string | null | undefined; size?: keyof typeof SIZES }) {
  const [broken, setBroken] = useState(false)
  const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase()
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full bg-v2-line/10 font-display text-v2-muted ring-2 ring-v2-bg ${SIZES[size]}`}>
      {image && !broken ? (
        <img src={proxyImageUrl(image)} alt="" loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover object-top" />
      ) : (
        <span aria-hidden>{initials}</span>
      )}
    </span>
  )
}
