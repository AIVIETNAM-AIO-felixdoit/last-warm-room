// How a home cools once the heating stops.
// Every room has two temperatures: the air, and the heavier things around it
// (plaster, floor, furniture) that hold most of the heat.
import { CELL, HEIGHT, roomIds, walls } from './home.js'

// U-values in W/m2K, ach is air changes per hour through leaks.
export const ERAS = {
  old: { label: 'Before 1960', wall: 1.6, roof: 1.2, window: 4.8, floor: 0.8, ach: 1.0 },
  eighties: { label: '1980s', wall: 0.6, roof: 0.35, window: 2.8, floor: 0.5, ach: 0.5 },
  modern: { label: 'After 2009', wall: 0.35, roof: 0.18, window: 1.8, floor: 0.3, ach: 0.3 },
  passive: { label: 'Passive house', wall: 0.12, roof: 0.09, window: 0.8, floor: 0.12, ach: 0.05 },
}

export const ACTIONS = {
  gather: { title: 'Bring everyone into', room: true, minutes: 2 },
  doors: { title: 'Shut the doors and lay a towel along the gap', minutes: 3 },
  windows: { title: 'Hang blankets over the windows', minutes: 10 },
  drafts: { title: 'Tuck clothes into drafty window frames', minutes: 10 },
  rugs: { title: 'Cover the floor with rugs and spare clothes', minutes: 5 },
  fort: { title: 'Build a blanket fort and sit inside it', minutes: 15, needs: 'gather' },
}

export const HORIZON = 72 // hours
export const STEP = 0.25 // hours between saved samples
const DT = 300 // seconds
const PERSON = 75 // watts of heat from one resting person
const BLANKET = 0.2 // m2K/W
const GROUND = 6 // temperature under the floor
const DOOR = 133 // W/K per metre of open doorway, from buoyancy flow at 1 K difference
const SHUT = 5 // W/K per metre of shut door
const SEALED = 2 // same, with a towel along the gap

const wrap = (u, r) => 1 / (1 / u + r)

export function survey(home) {
  const ids = roomIds(home)
  const rooms = new Map(ids.map((id) => [id, { id, area: 0, wall: 0, window: 0, door: 0, links: new Map() }]))
  for (const id of home.cells) if (id) rooms.get(id).area += CELL * CELL
  for (const { a, b, opening } of walls(home)) {
    if (a && b) {
      for (const [from, to] of [[a, b], [b, a]]) {
        const links = rooms.get(from).links
        if (!links.has(to)) links.set(to, { wall: 0, door: 0 })
        links.get(to)[opening === 'door' ? 'door' : 'wall'] += CELL
      }
    } else {
      rooms.get(a || b)[opening || 'wall'] += CELL
    }
  }
  return rooms
}

// Needs a clear two by two metre patch, so nobody is told to spend the night in a corridor.
export function canShelter(home, id, people, area) {
  if (area < Math.max(4, people * 1.8)) return false
  const w = 24
  for (let i = 0; i < home.cells.length; i++) {
    const x = i % w
    if (x > w - 4 || i + 3 * w + 3 >= home.cells.length) continue
    let clear = true
    for (let dy = 0; dy < 4 && clear; dy++) for (let dx = 0; dx < 4; dx++) if (home.cells[i + dy * w + dx] !== id) { clear = false; break }
    if (clear) return true
  }
  return false
}

const outsideAt = (outside, hour) => {
  if (!Array.isArray(outside)) return outside
  const i = Math.min(outside.length - 1, Math.floor(hour))
  const next = outside[Math.min(outside.length - 1, i + 1)]
  return outside[i] + (next - outside[i]) * (hour - Math.floor(hour))
}

export function simulate(home, settings, plan = { room: null, actions: [] }, hours = HORIZON) {
  const era = ERAS[settings.era]
  const list = [...survey(home).values()]
  const index = new Map(list.map((r, i) => [r.id, i]))
  const total = list.reduce((sum, r) => sum + r.area, 0)
  const on = new Set(plan.actions)
  const flat = settings.type === 'flat'

  const nodes = list.map((r) => {
    const here = r.id === plan.room
    const windowU = here && on.has('windows') ? wrap(era.window, BLANKET) : era.window
    const floorU = here && on.has('rugs') ? wrap(era.floor, BLANKET) : era.floor
    const ach = here && on.has('drafts') ? Math.max(0.05, era.ach * 0.6) : era.ach
    const volume = r.area * HEIGHT
    const glass = r.window * 1.3 // windows are 1.3 m tall, the rest of that strip is wall
    const solid = (r.wall + r.window) * HEIGHT - glass
    const people = on.has('gather') ? (here ? settings.people : 0) : (settings.people * r.area) / total
    return {
      airCap: (volume * 1200 * 3) / DT,
      massCap: (r.area * 165000) / DT,
      bond: 3.5 * r.area * 3,
      leak: glass * windowU + r.door * 2 * 2.5 + 0.33 * ach * volume,
      shell: solid * era.wall + (flat ? 0 : r.area * era.roof),
      ground: flat ? 0 : r.area * floorU,
      heat: people * PERSON,
      links: [...r.links].map(([to, link]) => {
        const closed = (here || to === plan.room) && on.has('doors')
        return { to: index.get(to), air: link.door * (closed ? SEALED : DOOR), mass: link.wall * HEIGHT * 1.8 }
      }),
    }
  })

  // Nothing in the house changes during a run, so one matrix describes every time step.
  // Rows 0..n-1 are air, n..2n-1 are the heavy parts.
  const n = nodes.length
  const size = 2 * n
  const m = Array.from({ length: size }, () => new Float64Array(size))
  const cap = new Float64Array(size)
  const toOutside = new Float64Array(size)
  const steady = new Float64Array(size)
  nodes.forEach((r, i) => {
    const j = i + n
    cap[i] = r.airCap
    cap[j] = r.massCap
    toOutside[i] = r.leak
    toOutside[j] = r.shell
    steady[i] = r.heat
    steady[j] = r.ground * GROUND
    m[i][i] = r.airCap + r.leak + r.bond
    m[j][j] = r.massCap + r.shell + r.ground + r.bond
    m[i][j] = m[j][i] = -r.bond
    for (const l of r.links) {
      m[i][i] += l.air
      m[i][l.to] -= l.air
      m[j][j] += l.mass
      m[j][l.to + n] -= l.mass
    }
  })
  const inv = invert(m)

  const samples = Math.round(hours / STEP) + 1
  const temps = list.map(() => new Float32Array(samples))
  const out = new Float32Array(samples)
  const every = (STEP * 3600) / DT
  let now = new Float64Array(size).fill(settings.start)
  let next = new Float64Array(size)
  const push = new Float64Array(size)
  for (let k = 0, saved = 0; saved < samples; k++) {
    const outside = outsideAt(settings.outside, (k * DT) / 3600)
    if (k % every === 0) {
      for (let i = 0; i < n; i++) temps[i][saved] = now[i]
      out[saved++] = outside
    }
    for (let i = 0; i < size; i++) push[i] = cap[i] * now[i] + toOutside[i] * outside + steady[i]
    for (let i = 0; i < size; i++) {
      let t = 0
      for (let j = 0; j < size; j++) t += inv[i][j] * push[j]
      next[i] = t
    }
    ;[now, next] = [next, now]
  }

  const result = { ids: list.map((r) => r.id), temps, out, felt: null, hours: 0 }
  if (plan.room && index.has(plan.room)) {
    const room = temps[index.get(plan.room)]
    const lift = on.has('fort') && on.has('gather') ? fortLift(settings.people) : 0
    result.felt = room.map((t) => t + lift)
    result.hours = hoursAbove(result.felt, settings.limit)
  }
  return result
}

// Gauss-Jordan. The matrix is diagonally dominant, so no pivoting is needed.
function invert(m) {
  const n = m.length
  const inv = m.map((_, i) => { const row = new Float64Array(n); row[i] = 1; return row })
  for (let c = 0; c < n; c++) {
    const p = m[c][c]
    for (let j = 0; j < n; j++) { m[c][j] /= p; inv[c][j] /= p }
    for (let r = 0; r < n; r++) {
      const f = m[r][c]
      if (r === c || f === 0) continue
      for (let j = 0; j < n; j++) { m[r][j] -= f * m[c][j]; inv[r][j] -= f * inv[c][j] }
    }
  }
  return inv
}

// Body heat trapped under blankets, minus the fresh air people need to breathe.
export const fortLift = (people) => (people * PERSON) / (26 + people * 6)

export function hoursAbove(temps, limit) {
  if (temps[0] < limit) return 0
  for (let i = 1; i < temps.length; i++) {
    if (temps[i] < limit) return (i - 1 + (temps[i - 1] - limit) / (temps[i - 1] - temps[i])) * STEP
  }
  return Infinity
}

// Hours come first. Average warmth breaks ties when everything lasts past the horizon.
const score = (run) => Math.min(run.hours, HORIZON) + run.felt.reduce((a, b) => a + b, 0) / run.felt.length / 10

export function actionsFor(room) {
  return Object.keys(ACTIONS).filter((id) => {
    if (id === 'windows' || id === 'drafts') return room.window > 0
    if (id === 'doors') return [...room.links.values()].some((l) => l.door > 0)
    return true
  })
}

export function bestPlan(home, settings, fixedRoom = null) {
  const rooms = survey(home)
  let pick = null
  for (const room of rooms.values()) {
    if (fixedRoom ? room.id !== fixedRoom : !canShelter(home, room.id, settings.people, room.area)) continue
    const actions = actionsFor(room)
    const run = simulate(home, settings, { room: room.id, actions })
    if (!pick || score(run) > pick.score) pick = { room: room.id, actions, score: score(run) }
  }
  if (!pick) return null

  // Order the steps: each time, take whichever one adds the most on top of those already done.
  const done = []
  const steps = []
  let current = simulate(home, settings, { room: pick.room, actions: [] })
  const before = current
  let left = pick.actions
  while (left.length) {
    let best = null
    for (const id of left) {
      if (ACTIONS[id].needs && !done.includes(ACTIONS[id].needs)) continue
      const run = simulate(home, settings, { room: pick.room, actions: [...done, id] })
      if (!best || score(run) > score(best.run)) best = { id, run }
    }
    steps.push({ id: best.id, hours: best.run.hours, gain: Math.min(best.run.hours, HORIZON) - Math.min(current.hours, HORIZON) })
    done.push(best.id)
    left = left.filter((id) => id !== best.id)
    current = best.run
  }
  return { room: pick.room, steps, before: before.hours, after: current.hours }
}
