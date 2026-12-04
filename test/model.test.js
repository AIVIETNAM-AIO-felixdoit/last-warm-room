import test from 'node:test'
import assert from 'node:assert/strict'
import { samples } from '../src/home.js'
import { ERAS, STEP, bestPlan, hoursAbove, simulate } from '../src/model.js'

const base = { era: 'old', type: 'house', people: 3, start: 21, outside: -10, limit: 12 }
const house = samples['Family house']()
const average = (run) => run.temps[0].map((_, k) => run.temps.reduce((s, t) => s + t[k], 0) / run.temps.length)

test('better insulation always buys more time', () => {
  const hours = Object.keys(ERAS).map((era) => hoursAbove(average(simulate(house, { ...base, era }, undefined, 240)), 4.4))
  for (let i = 1; i < hours.length; i++) assert.ok(hours[i] > hours[i - 1], hours.join(' < '))
})

test('a home with nobody in it never gets colder than outdoors or warmer than it started', () => {
  const run = simulate(house, { ...base, people: 0, type: 'flat' })
  for (const room of run.temps) for (const t of room) assert.ok(t >= -10 && t <= 21.001)
})

test('no heat leaks when indoors and outdoors match', () => {
  const run = simulate(house, { ...base, people: 0, start: 6, outside: 6 })
  for (const room of run.temps) assert.ok(Math.abs(room.at(-1) - 6) < 0.01)
})

test('a forecast is followed hour by hour', () => {
  const run = simulate(house, { ...base, outside: [0, -10, -20] })
  assert.equal(run.out[0], 0)
  assert.equal(run.out[0.5 / STEP], -5)
  assert.equal(run.out.at(-1), -20)
})

test('the plan helps in every sample home, and no step makes it worse', () => {
  for (const make of Object.values(samples)) {
    const plan = bestPlan(make(), base)
    assert.ok(plan.after > plan.before)
    for (const step of plan.steps) assert.ok(step.gain >= -0.01, `${step.id} ${step.gain}`)
  }
})
