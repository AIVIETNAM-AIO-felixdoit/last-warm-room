import '@fontsource-variable/overpass/index.css'
import './style.css'
import { CELL, H, W, emptyHome, fillRoom, roomIds, samples, tidy, walls } from './home.js'
import { ACTIONS, ERAS, HORIZON, STEP, bestPlan, fortLift, simulate, survey } from './model.js'
import { createScene } from './scene.js'
import { pack, unpack } from './link.js'

const $ = (id) => document.getElementById(id)
const scene = createScene($('view'))

const state = {
  home: samples['Family house'](),
  sample: 'Family house',
  settings: { era: 'eighties', type: 'house', people: 4, start: 21, outside: -10, limit: 12 },
}
let power = true
let time = 0
let playing = false
let done = new Set()
let chosen = null // a room the user picked over ours
let plan = null
let run = null // what happens with the steps ticked so far
let idle = null // the same home if nobody does anything
let editing = false
let tool = 'room'

try {
  const saved = location.hash.slice(1) || localStorage.getItem('home')
  if (saved) Object.assign(state, unpack(saved))
} catch { /* start with the sample */ }
function save() { try { localStorage.setItem('home', pack(state)) } catch { /* private window */ } }

/* Words */
const roomName = (id) => state.home.names[id] || 'Room'
// "the study", but "room 2"
const theRoom = (id) => (/^room \d/i.test(roomName(id)) ? '' : 'the ') + roomName(id).toLowerCase()
const span = (h) => (h >= HORIZON ? `${HORIZON}+ hours` : h < 1 ? `${Math.round((h * 60) / 5) * 5} minutes` : `${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`)
const gainText = (h) => (h >= 1 ? `+${Math.round(h)} h` : `+${Math.round((h * 60) / 5) * 5} min`)
const stepTitle = (id) => (ACTIONS[id].room ? `${ACTIONS[id].title} ${theRoom(plan.room)}` : ACTIONS[id].title)
const worthIt = (s) => s.gain >= 0.25

function solve() {
  if (chosen && !state.home.cells.includes(chosen)) chosen = null
  plan = roomIds(state.home).length ? bestPlan(state.home, state.settings, chosen) : null
  if (plan) for (const id of [...done]) if (!plan.steps.some((s) => s.id === id)) done.delete(id)
  apply()
}

function apply() {
  const actions = [...done]
  idle = plan && simulate(state.home, state.settings, { room: plan.room, actions: [] })
  run = plan && simulate(state.home, state.settings, { room: plan.room, actions })
  scene.setPlan({ room: power ? null : plan?.room, actions: new Set(power ? [] : actions) })
  render()
  save()
}

function render() {
  const s = state.settings
  $('people').textContent = s.people
  $('era').value = s.era
  $('type').value = s.type
  const forecast = Array.isArray(s.outside)
  $('outsideOut').textContent = forecast ? `${Math.round(Math.min(...s.outside))} to ${Math.round(Math.max(...s.outside))} °C` : `${s.outside} °C`
  if (!forecast) $('outside').value = s.outside
  $('limit').value = s.limit
  $('limitOut').textContent = `${s.limit} °C`
  for (const b of $('samples').children) b.setAttribute('aria-pressed', b.textContent === state.sample)
  $('breaker').setAttribute('aria-checked', power)
  $('breakerText').textContent = power ? 'Cut the power' : 'Power is out'
  $('plan').hidden = power || !plan
  $('time').hidden = power || !plan

  if (power) {
    $('big').textContent = 'How long would this home stay warm?'
    $('sub').textContent = 'Flip the switch to find out.'
  } else if (!plan) {
    $('big').textContent = 'Nowhere to shelter'
    $('sub').textContent = `No room has enough floor for ${s.people} people. Draw a bigger one.`
  } else {
    const name = theRoom(plan.room)
    $('big').textContent = span(run.hours)
    $('sub').textContent = done.size
      ? `above ${s.limit} °C in ${name}. Doing nothing: ${span(idle.hours)}.`
      : `until ${name} drops below ${s.limit} °C, if you do nothing. You can stretch that to ${span(plan.after)}.`
  }
  if (!plan) return

  $('room').replaceChildren(...[...survey(state.home).values()].map((r) => new Option(roomName(r.id), r.id, false, r.id === plan.room)))
  const useful = plan.steps.filter(worthIt)
  $('steps').replaceChildren(...useful.map((step) => {
    const li = document.createElement('li')
    const label = document.createElement('label')
    const tick = document.createElement('input')
    tick.type = 'checkbox'
    tick.checked = done.has(step.id)
    tick.onchange = () => {
      if (tick.checked) {
        done.add(step.id)
        if (ACTIONS[step.id].needs) done.add(ACTIONS[step.id].needs)
      } else {
        done.delete(step.id)
        for (const id of [...done]) if (ACTIONS[id].needs === step.id) done.delete(id)
      }
      const at = [...$('steps').querySelectorAll('input')].indexOf(tick)
      apply()
      $('steps').querySelectorAll('input')[at]?.focus()
    }
    const text = document.createElement('span')
    text.textContent = stepTitle(step.id)
    const gain = document.createElement('b')
    gain.textContent = gainText(step.gain)
    label.append(tick, text, gain)
    li.append(label)
    return li
  }))
  const skipped = plan.steps.filter((x) => !worthIt(x))
  $('skip').textContent = skipped.length ? `Not needed here: ${skipped.map((x) => stepTitle(x.id).toLowerCase()).join('; ')}.` : ''
  const finished = useful.every((x) => done.has(x.id))
  $('all').disabled = finished
  $('all').textContent = finished ? 'All done. Now stay in there.' : 'Do all of it'
  drawChart()
}

/* Chart: the room you keep warm, against the same room left alone */
let toX = () => 0
let toY = () => 0
function drawChart() {
  const svg = $('chart')
  const w = svg.clientWidth, h = svg.clientHeight
  if (!w || power || !run) return
  const limit = state.settings.limit
  const m = { l: 34, r: w > 600 ? 130 : 10, t: 12, b: 22 }
  const lo = Math.floor(Math.min(...idle.temps.map((t) => t.at(-1)), limit - 2) / 5) * 5
  const hi = 30
  toX = (hour) => m.l + (hour / HORIZON) * (w - m.l - m.r)
  toY = (t) => m.t + ((hi - Math.min(hi, t)) / (hi - lo)) * (h - m.t - m.b)
  const path = (a) => [...a].map((t, k) => `${k ? 'L' : 'M'}${toX(k * STEP).toFixed(1)} ${toY(t).toFixed(1)}`).join('')
  const ours = run.ids.indexOf(plan.room)
  const others = run.temps.filter((_, i) => i !== ours).map((t) => `<path d="${path(t)}" fill="none" stroke="#5d6f7b" stroke-width="1" opacity=".5"/>`).join('')
  const endPlan = toY(run.felt.at(-1))
  const endIdle = done.size ? Math.max(endPlan + 17, toY(idle.felt.at(-1))) : toY(idle.felt.at(-1))
  const ticks = []
  for (let d = 0; d <= HORIZON; d += 12) ticks.push(`<text x="${toX(d)}" y="${h - 3}" text-anchor="middle">${d ? `${d} h` : 'Now'}</text>`)
  const name = (y, text, cls = '') => (m.r > 100 ? `<text x="${w - m.r + 8}" y="${y + 4}" class="${cls}">${text}</text>` : '')
  svg.innerHTML = `
    <line x1="${m.l}" x2="${w - m.r}" y1="${toY(limit)}" y2="${toY(limit)}" stroke="#14212b" stroke-width="1"/>
    <text x="${m.l - 6}" y="${toY(limit) + 4}" text-anchor="end" class="strong">${limit}°</text>
    <text x="${m.l - 6}" y="${toY(hi) + 6}" text-anchor="end">${hi}°</text>
    <text x="${m.l - 6}" y="${toY(lo)}" text-anchor="end">${lo}°</text>
    ${others}
    <path d="${path(idle.felt)}" fill="none" stroke="#14212b" stroke-width="2" stroke-dasharray="5 4"/>
    ${done.size ? `<path d="${path(run.felt)}" fill="none" stroke="#0b7a55" stroke-width="3.5" stroke-linejoin="round"/>${name(endPlan, done.has('fort') ? 'Inside your fort' : 'With your steps', 'strong')}` : ''}
    ${name(endIdle, 'Doing nothing')}
    ${ticks.join('')}
    <g id="now"><line y1="${m.t - 8}" y2="${h - m.b}" stroke="#14212b" stroke-width="2"/><circle r="5" fill="#14212b"/></g>`
  svg.setAttribute('aria-label', `Room temperature over ${HORIZON} hours. Now: ${span(run.hours)} above ${limit} degrees. Doing nothing: ${span(idle.hours)}.`)
  moveNow()
}
const sample = (a, hour) => {
  const k = Math.min(a.length - 1, hour / STEP)
  const i = Math.floor(k)
  return a[i] + ((a[i + 1] ?? a[i]) - a[i]) * (k - i)
}
function moveNow() {
  const g = document.getElementById('now')
  if (!g || !run) return
  g.setAttribute('transform', `translate(${toX(time)} 0)`)
  g.lastElementChild.setAttribute('cy', toY(sample(run.felt, time)))
}
function scrub(e) {
  const x = e.clientX - $('chart').getBoundingClientRect().left
  time = Math.max(0, Math.min(HORIZON, ((x - toX(0)) / (toX(HORIZON) - toX(0))) * HORIZON))
  setPlaying(false)
}
$('chart').onpointerdown = (e) => { $('chart').setPointerCapture(e.pointerId); scrub(e) }
$('chart').onpointermove = (e) => { if (e.buttons) scrub(e) }
function setPlaying(on) {
  playing = on
  $('play').classList.toggle('on', on)
  $('play').setAttribute('aria-label', on ? 'Pause' : 'Play')
}
$('play').onclick = () => { if (time >= HORIZON) time = 0; setPlaying(!playing) }

/* Controls */
for (const [id, e] of Object.entries(ERAS)) $('era').add(new Option(e.label, id))
for (const name of Object.keys(samples)) {
  const b = document.createElement('button')
  b.textContent = name
  b.onclick = () => {
    state.home = samples[name]()
    state.sample = name
    state.settings.type = name === 'Family house' ? 'house' : 'flat'
    reset()
    homeChanged()
  }
  $('samples').append(b)
}
const set = (key, value) => { state.settings[key] = value; solve() }
$('era').onchange = (e) => set('era', e.target.value)
$('type').onchange = (e) => set('type', e.target.value)
const people = (d) => {
  state.settings.people = Math.max(1, Math.min(8, state.settings.people + d))
  scene.setPeople(state.settings.people)
  solve()
}
$('less').onclick = () => people(-1)
$('more').onclick = () => people(1)
$('outside').oninput = (e) => { $('weather').textContent = ''; set('outside', +e.target.value) }
$('limit').oninput = (e) => set('limit', +e.target.value)
$('room').onchange = (e) => { chosen = +e.target.value; solve() }
$('all').onclick = () => { for (const s of plan.steps) if (worthIt(s)) done.add(s.id); apply() }

function reset() { power = true; time = 0; done = new Set(); chosen = null; setPlaying(false) }
$('breaker').onclick = () => {
  if (power) { power = false; time = 0; setPlaying(true) } else reset()
  solve()
}

$('town').onsubmit = async (e) => {
  e.preventDefault()
  const name = $('place').value.trim()
  if (!name) return
  $('weather').textContent = 'Looking up the forecast…'
  try {
    const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json() }
    const found = (await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&name=${encodeURIComponent(name)}`)).results?.[0]
    if (!found) { $('weather').textContent = `No town called “${name}” found. Check the spelling.`; return }
    const data = await get(`https://api.open-meteo.com/v1/forecast?latitude=${found.latitude}&longitude=${found.longitude}&hourly=temperature_2m&forecast_hours=${HORIZON + 1}`)
    set('outside', data.hourly.temperature_2m)
    $('weather').textContent = `Next 3 days in ${found.name}, ${found.country}. Weather by Open-Meteo.`
  } catch {
    $('weather').textContent = 'The forecast did not load. Set the temperature with the slider instead.'
  }
}

$('share').onclick = async () => {
  const code = pack(state)
  try {
    await navigator.clipboard.writeText(`${location.href.split('#')[0]}#${code}`)
    $('share').textContent = 'Copied'
  } catch {
    location.hash = code
    $('share').textContent = 'It’s in the address bar'
  }
  setTimeout(() => { $('share').textContent = 'Copy link' }, 2000)
}

/* The fridge card: paper still works when the phone is flat */
$('print').onclick = () => window.print()
addEventListener('beforeprint', fillCard)
const centre = (id) => {
  let x = 0, y = 0, n = 0
  state.home.cells.forEach((c, i) => { if (c === id) { x += (i % W) + 0.5; y += Math.floor(i / W) + 0.5; n++ } })
  return { x: x / n, y: y / n }
}
function fillCard() {
  if (!plan) return
  const esc = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  const used = state.home.cells.map((c, i) => (c ? i : -1)).filter((i) => i >= 0)
  const xs = used.map((i) => i % W), ys = used.map((i) => Math.floor(i / W))
  const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0 + 1, h = Math.max(...ys) - y0 + 1
  const fill = used.filter((i) => state.home.cells[i] === plan.room).map((i) => `<rect x="${i % W}" y="${Math.floor(i / W)}" width="1.02" height="1.02" fill="#ccc"/>`).join('')
  const lines = walls(state.home).filter((s) => s.opening !== 'door').map((s) => `<path d="M${s.x} ${s.y}${s.kind === 'v' ? 'v1' : 'h1'}" stroke="#000" stroke-linecap="square" stroke-width="${s.opening ? 0.08 : 0.25}"/>`).join('')
  const names = roomIds(state.home).map((id) => {
    const c = centre(id)
    return `<text x="${c.x}" y="${c.y + 0.2}" font-size=".62" text-anchor="middle" font-weight="${id === plan.room ? 900 : 400}">${esc(roomName(id))}</text>`
  }).join('')
  $('card').innerHTML = `<h2>Power out? Go to ${esc(theRoom(plan.room))}.</h2>
    <p>${state.settings.people} people, about ${span(plan.after)} above ${state.settings.limit} °C. Doing nothing: ${span(plan.before)}.</p>
    <svg viewBox="${x0 - 0.3} ${y0 - 0.3} ${w + 0.6} ${h + 0.6}">${fill}${lines}${names}</svg>
    <ol>${plan.steps.filter(worthIt).map((s) => `<li>${esc(stepTitle(s.id))}</li>`).join('')}</ol>
    <p><b>Never run a generator, charcoal or a camp stove indoors.</b></p>
    <p>If someone is shivering hard, confused or very sleepy, call for emergency help.</p>
    <p>This is an estimate. Leave early if you have somewhere warm to go.</p>`
}

/* Room labels float over the model */
const tags = new Map()
function homeChanged() {
  scene.setHome(state.home)
  scene.setPeople(state.settings.people)
  for (const t of tags.values()) t.el.remove()
  tags.clear()
  for (const id of roomIds(state.home)) {
    const el = document.createElement('div')
    el.className = 'tag'
    if (editing) {
      const input = document.createElement('input')
      input.value = roomName(id)
      input.setAttribute('aria-label', 'Room name')
      input.oninput = () => { state.home.names[id] = input.value }
      el.append(input)
    } else el.append(roomName(id), document.createElement('b'))
    $('labels').append(el)
    const c = centre(id)
    tags.set(id, { el, temp: el.querySelector('b'), x: c.x * CELL, z: c.y * CELL })
  }
  if (!editing) solve()
}

/* Drawing */
const hints = {
  room: 'Drag a box to add a room. One square is half a metre.',
  window: 'Click or drag along an outside wall.',
  door: 'Click or drag along any wall.',
  erase: 'Drag over anything you want gone.',
}
function edit(on) {
  editing = on
  scene.view.edit = on
  $('app').classList.toggle('editing', on)
  $('tools').hidden = !on
  if (on) reset()
  else { tidy(state.home); scene.setGhost(null) }
  homeChanged()
  layout()
}
$('draw').onclick = () => { state.sample = null; edit(true) }
$('done').onclick = () => edit(false)
$('clear').onclick = () => { state.home = emptyHome(); homeChanged() }
for (const b of document.querySelectorAll('[data-tool]')) {
  b.onclick = () => {
    tool = b.dataset.tool
    for (const o of document.querySelectorAll('[data-tool]')) o.setAttribute('aria-pressed', o === b)
    $('hint').textContent = hints[tool]
  }
}
$('hint').textContent = hints.room

function nearestWall(p) {
  let best = null
  for (const s of walls(state.home)) {
    if (tool === 'window' && s.a && s.b) continue
    const d = Math.hypot(p.x - s.x - (s.kind === 'h' ? 0.5 : 0), p.y - s.y - (s.kind === 'v' ? 0.5 : 0))
    if (d < 1.2 && (!best || d < best.d)) best = { ...s, d }
  }
  return best
}
let drag = null
const view = $('view')
const pointer = (e) => { const r = view.getBoundingClientRect(); return scene.cellAt(e.clientX - r.left, e.clientY - r.top) }
const snap = (p) => ({ x: Math.max(0, Math.min(W - 1, Math.floor(p.x))), y: Math.max(0, Math.min(H - 1, Math.floor(p.y))) })
const rectOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 })
const boxTool = () => tool === 'room' || tool === 'erase'
view.onpointerdown = (e) => {
  view.setPointerCapture(e.pointerId)
  if (!editing) { drag = { x: e.clientX, az: scene.view.aim.az }; return }
  if (boxTool()) drag = { from: snap(pointer(e)) }
  else {
    const s = nearestWall(pointer(e))
    drag = { put: !s || state.home.openings[s.key] !== tool }
  }
  view.onpointermove(e)
}
view.onpointermove = (e) => {
  if (!editing) {
    if (drag) scene.view.aim.az = drag.az - (e.clientX - drag.x) * 0.008
    return
  }
  if (boxTool()) {
    const c = snap(pointer(e))
    scene.setGhost(rectOf(drag?.from || c, c))
    return
  }
  const s = nearestWall(pointer(e))
  scene.setGhost(s && { x: s.x - (s.kind === 'v' ? 0.2 : 0), y: s.y - (s.kind === 'h' ? 0.2 : 0), w: s.kind === 'h' ? 1 : 0.4, h: s.kind === 'v' ? 1 : 0.4, wall: true })
  if (!drag || !s) return
  const now = state.home.openings[s.key]
  if (drag.put && now !== tool) state.home.openings[s.key] = tool
  else if (!drag.put && now === tool) delete state.home.openings[s.key]
  else return
  homeChanged()
}
view.onpointerup = (e) => {
  if (editing && drag?.from) {
    const r = rectOf(drag.from, snap(pointer(e)))
    const fill = (id) => fillRoom(state.home, id, r.x, r.y, r.x + r.w - 1, r.y + r.h - 1)
    if (tool === 'erase') fill(0)
    else if (r.w > 1 && r.h > 1) {
      const id = Math.max(0, ...state.home.cells) + 1
      state.home.names[id] = `Room ${roomIds(state.home).length + 1}`
      fill(id)
    }
    homeChanged()
  }
  drag = null
}
view.onpointerleave = () => scene.setGhost(null)

/* Frame loop */
function layout() {
  scene.resize()
  const wide = innerWidth > 1080
  scene.view.pad = editing ? { l: 30, r: 30, t: 30, b: wide ? 130 : 30 } : wide ? { l: 320, r: 360, t: 170, b: 185 } : { l: 24, r: 24, t: 24, b: 24 }
  drawChart()
}
addEventListener('resize', layout)

let last = performance.now()
function tick(now) {
  const dt = Math.min(0.1, (now - last) / 1000)
  last = now
  if (playing) {
    time = Math.min(HORIZON, time + dt * 3)
    if (time >= HORIZON) setPlaying(false)
  }
  const s = state.settings
  const temps = new Map(roomIds(state.home).map((id) => {
    const i = run ? run.ids.indexOf(id) : -1
    return [id, power || i < 0 ? s.start : sample(run.temps[i], time)]
  }))
  const outside = power || !run ? (Array.isArray(s.outside) ? s.outside[0] : s.outside) : sample(run.out, time)
  scene.frame(dt, temps, outside, s.era, power ? 0 : 1)
  for (const [id, t] of tags) {
    const refuge = !power && plan?.room === id
    const at = scene.toScreen(t.x, editing ? 0 : refuge ? 2 : 1.3, t.z)
    t.el.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`
    t.el.classList.toggle('refuge', refuge)
    const lift = refuge && done.has('fort') ? fortLift(s.people) : 0
    if (t.temp) t.temp.textContent = `${Math.round(temps.get(id) + lift)}°`
  }
  if (!power) moveNow()
  requestAnimationFrame(tick)
}
layout()
homeChanged()
requestAnimationFrame(tick)

// The first visit loads before the worker exists, so hand it those files now.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js')
  addEventListener('load', async () => {
    await navigator.serviceWorker.ready
    const files = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.startsWith(location.origin))
    const cache = await caches.open('last-warm-room')
    await cache.addAll([...new Set([location.pathname, ...files])])
  })
}
