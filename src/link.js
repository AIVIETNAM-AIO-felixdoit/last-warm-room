// The whole home fits in a link, so there is no server and no account.
import { H, W } from './home.js'
import { ERAS } from './model.js'

export function pack(state) {
  const runs = []
  for (const c of state.home.cells) {
    if (runs.length && runs.at(-1)[0] === c) runs.at(-1)[1]++
    else runs.push([c, 1])
  }
  const data = { ...state, home: { ...state.home, cells: runs.map((r) => r.join('x')).join('.') } }
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(data))))
}

export function unpack(text) {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
  const data = JSON.parse(new TextDecoder().decode(bytes))
  data.home.cells = data.home.cells.split('.').flatMap((r) => {
    const [id, n] = r.split('x').map(Number)
    return Array(Math.min(n, W * H)).fill(id)
  })
  if (data.home.cells.length !== W * H || !ERAS[data.settings.era]) throw new Error('Not a home')
  return { home: data.home, sample: data.sample, settings: data.settings }
}
