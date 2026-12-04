// Prints the model next to RMI's "Hours of Safety in Cold Weather" results
// (hours until a home drops below 40F / 4.4C). Their weather and floor plan differ.
import { samples } from '../src/home.js'
import { ERAS, hoursAbove, simulate, bestPlan } from '../src/model.js'
const rmi = { old: 8, eighties: 23, modern: 45, passive: 152 }
const home = samples['Family house']()
for (const outside of [-10, -15, -20]) {
  for (const era of Object.keys(ERAS)) {
    const run = simulate(home, { era, type: 'house', people: 3, start: 21, outside, limit: 12 }, undefined, 400)
    const mean = run.temps[0].map((_, k) => run.temps.reduce((s, t) => s + t[k], 0) / run.temps.length)
    console.log(outside, ERAS[era].label.padEnd(14), 'model', hoursAbove(mean, 4.4).toFixed(0).padStart(4), 'h   RMI', rmi[era], 'h')
  }
}
for (const [name, make] of Object.entries(samples)) for (const era of Object.keys(ERAS)) {
  const t = performance.now()
  const p = bestPlan(make(), { era, type: name === 'Family house' ? 'house' : 'flat', people: 3, start: 21, outside: -10, limit: 12 })
  console.log(name, era, make().names[p.room], p.before.toFixed(1), '->', p.after.toFixed(1), p.steps.map((s) => `${s.id}+${s.gain.toFixed(1)}`).join(' '), `${(performance.now() - t).toFixed(0)}ms`)
}
