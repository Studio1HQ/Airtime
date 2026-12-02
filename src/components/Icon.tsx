import { useMemo } from 'react'
import { Image } from 'nitro-ui-renderer'
import { ImageFactory } from 'nitro-ui-renderer/hybrids'

/** An SF Symbol, tinted. Loaded once per name. */
const cache = new Map<string, ReturnType<typeof ImageFactory.loadFromSymbol>>()

function symbol(name: string) {
  let image = cache.get(name)
  if (image === undefined) {
    image = ImageFactory.loadFromSymbol(name)
    cache.set(name, image)
  }
  return image
}

export function Icon({ name, size = 20, color }: { name: string; size?: number; color: string }) {
  const image = useMemo(() => symbol(name), [name])
  return <Image image={image} resizeMode="contain" layout={{ width: size, height: size }} style={{ tintColor: color }} />
}
