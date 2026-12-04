// A home is a grid of half-metre cells. Each cell holds a room id, 0 is outdoors.
// Walls are never stored: they exist wherever two neighbouring cells differ.
export const W = 24
export const H = 16
export const CELL = 0.5
export const HEIGHT = 2.5

export const emptyHome = () => ({ cells: new Array(W * H).fill(0), names: {}, openings: {} })

export const roomAt = (home, x, y) =>
  x < 0 || y < 0 || x >= W || y >= H ? 0 : home.cells[y * W + x]

// 'v,x,y' is the left side of cell x,y. 'h,x,y' is its top side.
export function sides(home, key) {
  const [kind, x, y] = key.split(',')
  const cx = +x
  const cy = +y
  return kind === 'v'
    ? [roomAt(home, cx - 1, cy), roomAt(home, cx, cy)]
    : [roomAt(home, cx, cy - 1), roomAt(home, cx, cy)]
}

export function walls(home) {
  const out = []
  for (let y = 0; y <= H; y++) {
    for (let x = 0; x <= W; x++) {
      for (const kind of ['v', 'h']) {
        const key = `${kind},${x},${y}`
        const [a, b] = sides(home, key)
        if (a !== b) out.push({ key, kind, x, y, a, b, opening: home.openings[key] || null })
      }
    }
  }
  return out
}

export function fillRoom(home, id, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) home.cells[y * W + x] = id
  tidy(home)
}

// Drops names of rooms that were painted over and openings that lost their wall.
export function tidy(home) {
  const alive = new Set(home.cells)
  for (const id of Object.keys(home.names)) if (!alive.has(+id)) delete home.names[id]
  for (const key of Object.keys(home.openings)) {
    const [a, b] = sides(home, key)
    if (a === b || (home.openings[key] === 'window' && a && b)) delete home.openings[key]
  }
}

export const roomIds = (home) => [...new Set(home.cells)].filter(Boolean).sort((a, b) => a - b)

function build(rooms, openings) {
  const home = emptyHome()
  rooms.forEach(([name, x0, y0, x1, y1], i) => {
    home.names[i + 1] = name
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) home.cells[y * W + x] = i + 1
  })
  for (const [type, kind, x, y, length] of openings) {
    for (let i = 0; i < length; i++) {
      home.openings[kind === 'v' ? `v,${x},${y + i}` : `h,${x + i},${y}`] = type
    }
  }
  return home
}

export const samples = {
  'Family house': () => build(
    [
      ['Living room', 3, 1, 11, 7],
      ['Kitchen', 12, 1, 16, 7],
      ['Bathroom', 17, 1, 20, 7],
      ['Hall', 3, 8, 20, 9],
      ['Bedroom', 3, 10, 9, 14],
      ['Kids room', 10, 10, 14, 14],
      ['Study', 15, 10, 20, 14],
    ],
    [
      ['window', 'h', 5, 1, 4], ['window', 'v', 3, 3, 3], ['window', 'h', 13, 1, 2], ['window', 'h', 18, 1, 1],
      ['window', 'h', 5, 15, 3], ['window', 'h', 12, 15, 2], ['window', 'h', 17, 15, 2], ['window', 'v', 21, 11, 2],
      ['door', 'v', 3, 8, 2],
      ['door', 'h', 8, 8, 2], ['door', 'h', 13, 8, 2], ['door', 'h', 18, 8, 2],
      ['door', 'h', 7, 10, 2], ['door', 'h', 11, 10, 2], ['door', 'h', 16, 10, 2],
    ],
  ),
  'City flat': () => build(
    [
      ['Living room', 5, 3, 12, 9],
      ['Bedroom', 13, 3, 18, 8],
      ['Bathroom', 13, 9, 18, 12],
      ['Kitchen', 5, 10, 12, 12],
    ],
    [
      ['window', 'h', 7, 3, 4], ['window', 'h', 15, 3, 2], ['window', 'v', 5, 11, 1],
      ['door', 'v', 13, 7, 2], ['door', 'v', 13, 10, 2], ['door', 'h', 8, 10, 2], ['door', 'h', 10, 13, 2],
    ],
  ),
  'One room': () => build(
    [['Studio', 7, 4, 15, 11], ['Bathroom', 16, 4, 19, 8]],
    [['window', 'h', 9, 4, 4], ['door', 'v', 16, 6, 2], ['door', 'h', 11, 12, 2]],
  ),
}
