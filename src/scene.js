import * as THREE from 'three'
import { CELL, H, W, roomAt, roomIds, walls } from './home.js'
import { ERAS, fortLift } from './model.js'
import { heat } from './heat.js'

const CUT = 1.15 // walls are sliced at this height so you can look in
const SILL = 0.4
const PX = 8 // floor texels per cell
const GREEN = 0x0b7a55
const DAY = new THREE.Color(0xe6ecef)
const NIGHT = new THREE.Color(0xaebdca)

// Basic materials have no lighting, so shade each side of a box by hand.
function box(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d)
  const shade = [0.86, 0.8, 1, 0.6, 0.92, 0.74]
  g.setAttribute('color', new THREE.Float32BufferAttribute(shade.flatMap((s) => Array(12).fill(s)), 3))
  return g
}
const paint = (color) => new THREE.MeshBasicMaterial({ color, vertexColors: true })

export function clearSpot(home, id) {
  let sx = 0, sy = 0, n = 0
  home.cells.forEach((c, i) => { if (c === id) { sx += i % W; sy += Math.floor(i / W); n++ } })
  let best = null
  for (const size of [4, 3, 2, 1]) {
    for (let y = 0; y <= H - size; y++) for (let x = 0; x <= W - size; x++) {
      let ok = true
      for (let b = 0; b < size && ok; b++) for (let a = 0; a < size; a++) if (roomAt(home, x + a, y + b) !== id) { ok = false; break }
      if (!ok) continue
      const d = Math.hypot(x + size / 2 - 0.5 - sx / n, y + size / 2 - 0.5 - sy / n)
      if (!best || d < best.d - 1e-6) best = { d, x: (x + size / 2) * CELL, z: (y + size / 2) * CELL, size }
    }
    if (best) return best
  }
  return null
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  const scene = new THREE.Scene()
  scene.background = DAY.clone()
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200)

  // Floor, painted one texel at a time like a thermal camera sensor
  const texels = new Uint8Array(W * PX * H * PX * 4)
  const texture = new THREE.DataTexture(texels, W * PX, H * PX)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.flipY = false
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(W * CELL, H * CELL),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide }),
  )
  // Rotating by +90 degrees puts the first texture row at z = 0, matching the grid
  floor.rotation.x = Math.PI / 2
  floor.position.set((W * CELL) / 2, 0.02, (H * CELL) / 2)
  scene.add(floor)

  const grid = new THREE.Group()
  const gridMat = new THREE.LineBasicMaterial({ color: 0x8fa2b0, transparent: true, opacity: 0.45 })
  const pts = []
  for (let x = 0; x <= W; x++) pts.push(x * CELL, 0.01, 0, x * CELL, 0.01, H * CELL)
  for (let y = 0; y <= H; y++) pts.push(0, 0.01, y * CELL, W * CELL, 0.01, y * CELL)
  grid.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), gridMat))
  scene.add(grid)

  const ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 0.06, 1), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.45 }))
  ghost.visible = false
  scene.add(ghost)

  const FLAKES = 700
  const flakes = new Float32Array(FLAKES * 3)
  for (let i = 0; i < FLAKES; i++) { flakes[i * 3] = Math.random() * 30 - 9; flakes[i * 3 + 1] = Math.random() * 12; flakes[i * 3 + 2] = Math.random() * 26 - 9 }
  const snowGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(flakes, 3))
  const snowMat = new THREE.PointsMaterial({ color: 0xffffff, size: 3.5, sizeAttenuation: false, transparent: true })
  const snow = new THREE.Points(snowGeo, snowMat)
  scene.add(snow)

  let shell = new THREE.Group()
  let extras = new THREE.Group()
  const crowd = new THREE.Group()
  scene.add(shell, extras, crowd)

  let home = null
  let field = null
  let tinted = []
  let furniture = []
  let plan = { room: null, actions: new Set() }
  const shown = new Map()
  const view = { az: 0.62, el: 0.92, aim: { az: 0.62, el: 0.92 }, pad: { l: 0, r: 0, t: 0, b: 0 }, edit: false, night: 0, zoom: 0, cx: 0, cy: 0 }

  function dispose(group) {
    group.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.() })
    scene.remove(group)
  }

  function setHome(next) {
    home = next
    dispose(shell)
    shell = new THREE.Group()
    scene.add(shell)
    tinted = []
    furniture = []
    const list = walls(home)

    const plaster = paint(0xfbfcfc)
    const add = (w, h, d, x, y, z, material, group = shell) => {
      const mesh = new THREE.Mesh(box(w, h, d), material)
      mesh.position.set(x, y, z)
      group.add(mesh)
      return mesh
    }
    for (const s of list) {
      const x = (s.x + (s.kind === 'h' ? 0.5 : 0)) * CELL
      const z = (s.y + (s.kind === 'v' ? 0.5 : 0)) * CELL
      const size = (h, len, thick) => (s.kind === 'v' ? [thick, h, len] : [len, h, thick])
      const outer = !s.a || !s.b
      const thick = outer ? 0.16 : 0.1
      if (s.opening === 'door') {
        if (outer) add(...size(CUT - 0.1, CELL, 0.06), x, (CUT - 0.1) / 2, z, paint(0x5d6f7b))
        continue
      }
      const top = s.opening === 'window' ? SILL : CUT
      add(...size(top, CELL + thick * 0.98, thick), x, top / 2, z, plaster)
      if (s.opening === 'window') {
        const glass = add(...size(CUT - SILL, CELL, 0.05), x, (CUT + SILL) / 2, z, paint(0xffffff))
        tinted.push({ mesh: glass, room: s.a || s.b, cold: 'window' })
      }
      // Inner surface of the wall, as a thermal camera would see it
      for (const [room, dir] of [[s.a, -1], [s.b, 1]]) {
        if (!room) continue
        const off = dir * (thick / 2 + 0.006)
        const face = add(...size(top - 0.02, CELL, 0.01), x + (s.kind === 'v' ? off : 0), top / 2 - 0.01, z + (s.kind === 'h' ? off : 0), paint(0xffffff))
        tinted.push({ mesh: face, room, cold: outer ? 'wall' : null })
      }
    }

    for (const id of roomIds(home)) furnish(id, add)
    buildField(list)
    setPlan(plan)
    const xs = [], ys = []
    home.cells.forEach((c, i) => { if (c) { xs.push(i % W); ys.push(Math.floor(i / W)) } })
    view.bounds = xs.length
      ? { x0: Math.min(...xs) * CELL, x1: (Math.max(...xs) + 1) * CELL, z0: Math.min(...ys) * CELL, z1: (Math.max(...ys) + 1) * CELL }
      : { x0: 0, x1: W * CELL, z0: 0, z1: H * CELL }
  }

  function furnish(id, add) {
    const name = (home.names[id] || '').toLowerCase()
    let x0 = W, y0 = H, x1 = 0, y1 = 0, n = 0
    home.cells.forEach((c, i) => {
      if (c !== id) return
      const x = i % W, y = Math.floor(i / W)
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); n++
    })
    if (n !== (x1 - x0 + 1) * (y1 - y0 + 1)) return // only plain rectangles get furniture
    const w = (x1 - x0 + 1) * CELL, d = (y1 - y0 + 1) * CELL
    const ox = x0 * CELL, oz = y0 * CELL
    const put = (bw, h, bd, x, y, z) => {
      const mesh = add(bw, h, bd, ox + x + bw / 2, y + h / 2 + 0.02, oz + z + bd / 2, paint(0xffffff))
      tinted.push({ mesh, room: id, cold: null, lift: 1.2 })
      furniture.push({ mesh, room: id })
    }
    if (/bed|kid|studio/.test(name) && w >= 2 && d >= 2.2) {
      put(1.2, 0.3, 1.9, w - 1.4, 0, d - 2.05); put(0.9, 0.12, 0.4, w - 1.25, 0.3, d - 0.65)
    } else if (/living|lounge/.test(name) && w >= 3 && d >= 2.5) {
      put(2, 0.28, 0.8, 0.9, 0, d - 1.1); put(2, 0.35, 0.2, 0.9, 0.28, d - 0.5); put(1, 0.25, 0.5, 1.4, 0, d - 2.1)
    } else if (/kitchen/.test(name) && w >= 1.8 && d >= 1.5) {
      put(0.55, 0.6, Math.min(2.2, d - 0.4), w - 0.7, 0, 0.2)
      if (d >= 3) put(0.9, 0.42, 0.9, 0.35, 0, 1.1)
    } else if (/bath/.test(name) && w >= 1.5 && d >= 2) {
      put(0.7, 0.35, 1.5, w - 0.85, 0, 0.3)
    } else if (/study|office/.test(name) && w >= 2) {
      put(1.3, 0.45, 0.6, w - 1.55, 0, d - 0.85)
    }
  }

  // For every floor texel: its room, how close it is to cold glass or an outer wall, and any open door.
  function buildField(list) {
    const size = W * PX * H * PX
    field = { room: new Uint8Array(size), glass: new Float32Array(size), wall: new Float32Array(size), door: new Float32Array(size), other: new Uint8Array(size) }
    for (let i = 0; i < size; i++) field.room[i] = roomAt(home, Math.floor((i % (W * PX)) / PX), Math.floor(i / (W * PX) / PX))
    const reach = PX * 4
    for (const s of list) {
      const ax = s.x * PX, ay = s.y * PX
      const bx = ax + (s.kind === 'h' ? PX : 0), by = ay + (s.kind === 'v' ? PX : 0)
      const outer = !s.a || !s.b
      if (!outer && s.opening !== 'door') continue
      for (let y = Math.max(0, ay - reach); y < Math.min(H * PX, by + reach); y++) {
        for (let x = Math.max(0, ax - reach); x < Math.min(W * PX, bx + reach); x++) {
          const i = y * W * PX + x
          const room = field.room[i]
          if (!room || (room !== s.a && room !== s.b)) continue
          const px = x + 0.5, py = y + 0.5
          const d = (Math.hypot(px - Math.max(ax, Math.min(bx, px)), py - Math.max(ay, Math.min(by, py))) / PX) * CELL
          if (!outer) {
            const v = 0.5 * Math.exp(-d / 0.45)
            if (v > field.door[i]) { field.door[i] = v; field.other[i] = room === s.a ? s.b : s.a }
          } else if (s.opening) field.glass[i] = Math.max(field.glass[i], Math.exp(-d / 0.55))
          else field.wall[i] = Math.max(field.wall[i], Math.exp(-d / 0.3))
        }
      }
    }
  }

  function setPlan(next) {
    const was = plan
    plan = next
    dispose(extras)
    extras = new THREE.Group()
    scene.add(extras)
    const on = plan.actions
    fort = null
    const fresh = (id) => (was.room === plan.room && was.actions.has(id) ? 1 : 0)
    const add = (w, h, d, x, y, z, color, id) => {
      const mesh = new THREE.Mesh(box(w, h, d), paint(color))
      mesh.position.set(x, y, z)
      mesh.userData.grow = fresh(id)
      extras.add(mesh)
      return mesh
    }
    if (home && plan.room) {
      for (const s of walls(home)) {
        if (s.a !== plan.room && s.b !== plan.room) continue
        const x = (s.x + (s.kind === 'h' ? 0.5 : 0)) * CELL
        const z = (s.y + (s.kind === 'v' ? 0.5 : 0)) * CELL
        const size = (h, len, thick) => (s.kind === 'v' ? [thick, h, len] : [len, h, thick])
        const into = s.a === plan.room ? -1 : 1
        const ix = s.kind === 'v' ? into : 0, iz = s.kind === 'h' ? into : 0
        if (s.opening === 'window' && on.has('windows')) add(...size(CUT - SILL + 0.16, CELL + 0.02, 0.1), x + ix * 0.08, (CUT + SILL) / 2, z + iz * 0.08, GREEN, 'windows')
        if (s.opening === 'window' && on.has('drafts')) add(...size(0.1, CELL, 0.14), x + ix * 0.15, SILL, z + iz * 0.15, 0x4fb08a, 'drafts')
        if (s.opening === 'door' && s.a && s.b && on.has('doors')) {
          add(...size(CUT - 0.08, CELL, 0.07), x, (CUT - 0.08) / 2, z, GREEN, 'doors')
          add(...size(0.12, CELL, 0.16), x + ix * 0.12, 0.08, z + iz * 0.12, 0x4fb08a, 'doors')
        }
      }
      const spot = clearSpot(home, plan.room)
      if (spot && on.has('rugs')) add(spot.size * CELL * 0.95, 0.03, spot.size * CELL * 0.95, spot.x, 0.04, spot.z, 0x4fb08a, 'rugs')
      if (spot && on.has('fort')) {
        const r = Math.min(1.75, spot.size * CELL * 0.88)
        const shape = new THREE.Shape([new THREE.Vector2(-r / 2, 0), new THREE.Vector2(r / 2, 0), new THREE.Vector2(0, 1.1)])
        const tent = new THREE.ExtrudeGeometry(shape, { depth: r, bevelEnabled: false })
        const normal = tent.attributes.normal
        const colors = []
        for (let i = 0; i < normal.count; i++) { const c = 0.82 + normal.getX(i) * 0.14 + normal.getZ(i) * 0.06; colors.push(c, c, c) }
        tent.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
        const mesh = new THREE.Mesh(tent, paint(0xffffff))
        fort = mesh
        mesh.position.set(spot.x, 0.03, spot.z - r / 2)
        mesh.userData.grow = fresh('fort')
        extras.add(mesh)
        // A slit of light at the front, where you crawl in
        const gap = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-r / 7, 0), new THREE.Vector2(r / 7, 0), new THREE.Vector2(0, 0.85)])), new THREE.MeshBasicMaterial({ color: 0xffd98a }))
        gap.position.set(spot.x, 0.04, spot.z + r / 2 + 0.01)
        gap.userData.grow = fresh('fort')
        extras.add(gap)
      }
    }
    for (const f of furniture) f.mesh.visible = !(on.has('fort') && f.room === plan.room)
    placePeople()
  }

  let fort = null
  let people = 0
  function setPeople(n) { people = n; placePeople() }
  function placePeople() {
    while (crowd.children.length > people) crowd.remove(crowd.children.at(-1))
    while (crowd.children.length < people) {
      const pawn = new THREE.Group()
      const k = crowd.children.length
      const tall = [1, 0.95, 0.68, 0.6, 0.9, 0.75, 0.95, 0.7][k % 8]
      const body = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.75, 16), new THREE.MeshBasicMaterial({ color: 0x14212b }))
      body.position.y = 0.4
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 12), new THREE.MeshBasicMaterial({ color: 0xfff3cf }))
      head.position.y = 0.85
      pawn.add(body, head)
      pawn.scale.setScalar(tall)
      pawn.userData.new = true
      crowd.add(pawn)
    }
    if (!home) return
    const spots = roomIds(home)
      .map((id) => ({ id, n: home.cells.filter((c) => c === id).length }))
      .sort((a, b) => b.n - a.n)
      .map((r) => clearSpot(home, r.id))
    const refuge = plan.room && plan.actions.has('gather') ? clearSpot(home, plan.room) : null
    const inside = refuge && plan.actions.has('fort')
    crowd.children.forEach((pawn, i) => {
      const spot = refuge || spots[i % Math.max(1, spots.length)]
      if (!spot) return
      const angle = (i / people) * Math.PI * 2 + 0.6
      const spread = refuge ? 0.45 : 0.15
      pawn.userData.to = new THREE.Vector3(spot.x + Math.cos(angle) * spread, 0.03, spot.z + Math.sin(angle) * spread)
      pawn.userData.hide = inside
      if (pawn.userData.new) { pawn.position.copy(pawn.userData.to); pawn.userData.new = false }
    })
  }

  const rgb = [0, 0, 0]
  const color = (t, target) => { heat(t, rgb); return target.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace) }

  function drawHeat(outside, era) {
    const u = ERAS[era]
    const glassDrop = Math.min(0.62, u.window * 0.13)
    const wallDrop = u.wall * 0.13
    const covered = plan.actions.has('windows') ? plan.room : -1
    for (let i = 0, j = 0; i < field.room.length; i++, j += 4) {
      const room = field.room[i]
      if (!room) { texels[j + 3] = 0; continue }
      let t = shown.get(room) ?? 20
      const shut = plan.actions.has('doors') && (room === plan.room || field.other[i] === plan.room)
      if (field.door[i] && !shut) t += ((shown.get(field.other[i]) ?? t) - t) * field.door[i]
      t -= (t - outside) * Math.max(field.glass[i] * glassDrop * (room === covered ? 0.35 : 0.8), field.wall[i] * wallDrop * 0.8)
      heat(t, texels, j)
      texels[j + 3] = 255
    }
    texture.needsUpdate = true
    if (fort) color((shown.get(plan.room) ?? 20) + fortLift(people), fort.material.color)
    for (const p of tinted) {
      const t = shown.get(p.room) ?? 20
      const drop = p.cold === 'window' ? glassDrop : p.cold === 'wall' ? wallDrop : 0
      color(t - (t - outside) * drop + (p.lift || 0), p.mesh.material.color)
    }
  }

  const corner = new THREE.Vector3()
  function frameCamera(ease) {
    view.az += ((view.edit ? 0 : view.aim.az) - view.az) * ease
    view.el += ((view.edit ? Math.PI / 2 - 0.0005 : view.aim.el) - view.el) * ease
    const b = view.edit ? { x0: 0, x1: W * CELL, z0: 0, z1: H * CELL } : view.bounds
    const mx = (b.x0 + b.x1) / 2, mz = (b.z0 + b.z1) / 2
    camera.position.set(mx + Math.sin(view.az) * Math.cos(view.el) * 60, Math.sin(view.el) * 60, mz + Math.cos(view.az) * Math.cos(view.el) * 60)
    camera.up.set(-Math.sin(view.az), 0.0001, -Math.cos(view.az)).normalize()
    if (view.el < 1.5) camera.up.set(0, 1, 0)
    camera.lookAt(mx, 0, mz)
    camera.updateMatrixWorld()
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) for (const y of [0, view.edit ? 0 : CUT]) {
      corner.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
      x0 = Math.min(x0, corner.x); x1 = Math.max(x1, corner.x); y0 = Math.min(y0, corner.y); y1 = Math.max(y1, corner.y)
    }
    const w = canvas.clientWidth, h = canvas.clientHeight
    const freeW = w - view.pad.l - view.pad.r, freeH = h - view.pad.t - view.pad.b
    const zoom = Math.min(freeW / (x1 - x0), freeH / (y1 - y0)) // pixels per metre
    const snap = view.zoom ? ease : 1
    view.zoom += (zoom - view.zoom) * snap
    view.cx += ((x0 + x1) / 2 - view.cx) * snap
    view.cy += ((y0 + y1) / 2 - view.cy) * snap
    const left = view.cx - (view.pad.l + freeW / 2) / view.zoom
    const top = view.cy + (view.pad.t + freeH / 2) / view.zoom
    camera.left = left
    camera.right = left + w / view.zoom
    camera.top = top
    camera.bottom = top - h / view.zoom
    camera.updateProjectionMatrix()
  }

  function frame(dt, temps, outside, era, dark) {
    const ease = 1 - Math.exp(-dt * 6)
    for (const [id, t] of temps) shown.set(id, shown.has(id) ? shown.get(id) + (t - shown.get(id)) * Math.min(1, dt * 8) : t)
    view.night += (dark - view.night) * Math.min(1, dt * 3)
    scene.background.lerpColors(DAY, NIGHT, view.night)
    grid.visible = view.edit
    crowd.visible = !view.edit
    snow.visible = !view.edit
    extras.visible = !view.edit
    snowMat.opacity = 0.5 + view.night * 0.5
    for (let i = 0; i < FLAKES; i++) {
      flakes[i * 3 + 1] -= dt * (0.7 + (i % 7) * 0.12)
      flakes[i * 3] += dt * 0.25 * Math.sin(i + flakes[i * 3 + 1])
      if (flakes[i * 3 + 1] < 0) flakes[i * 3 + 1] = 12
    }
    snowGeo.attributes.position.needsUpdate = true
    for (const m of extras.children) {
      m.userData.grow = Math.min(1, m.userData.grow + dt * 2.2)
      m.scale.y = Math.max(0.001, 1 - (1 - m.userData.grow) ** 3)
    }
    for (const pawn of crowd.children) {
      if (!pawn.userData.to) continue
      const left = pawn.position.distanceTo(pawn.userData.to)
      pawn.position.lerp(pawn.userData.to, Math.min(1, dt * 3))
      pawn.position.y = 0.03 + Math.abs(Math.sin(left * 9)) * Math.min(0.12, left * 0.2)
      pawn.visible = !(pawn.userData.hide && left < 0.25)
    }
    drawHeat(outside, era)
    frameCamera(ease)
    renderer.render(scene, camera)
  }

  function resize() { renderer.setSize(canvas.clientWidth, canvas.clientHeight, false) }

  const ray = new THREE.Raycaster()
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  // Screen pixels to grid cells, as fractions
  function cellAt(px, py) {
    ray.setFromCamera(new THREE.Vector2((px / canvas.clientWidth) * 2 - 1, 1 - (py / canvas.clientHeight) * 2), camera)
    const hit = ray.ray.intersectPlane(ground, new THREE.Vector3())
    return hit && { x: hit.x / CELL, y: hit.z / CELL }
  }
  function toScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera)
    return { x: ((v.x + 1) / 2) * canvas.clientWidth, y: ((1 - v.y) / 2) * canvas.clientHeight }
  }
  function setGhost(rect) {
    ghost.visible = !!rect
    if (!rect) return
    ghost.scale.set(rect.w * CELL, 1, rect.h * CELL)
    ghost.position.set((rect.x + rect.w / 2) * CELL, rect.wall ? 1.3 : 0.1, (rect.y + rect.h / 2) * CELL)
  }

  return { setHome, setPlan, setPeople, frame, resize, cellAt, toScreen, setGhost, view }
}
