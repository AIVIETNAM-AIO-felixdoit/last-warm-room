// Thermal camera colours. Green is left out on purpose: it marks what people do.
const STOPS = [
  [-12, 0x0e1745], [0, 0x1d3a8f], [6, 0x3f5fc4], [10, 0x7a4fb8], [13, 0xb8428c],
  [16, 0xe5533d], [19, 0xf68b2c], [22, 0xffc95c], [27, 0xfff0c2],
]
const LOW = -12
const PER = 8
const LUT = new Uint8Array((27 - LOW) * PER * 3 + 3)
for (let i = 0; i < LUT.length / 3; i++) {
  const t = LOW + i / PER
  let s = 0
  while (s < STOPS.length - 2 && STOPS[s + 1][0] < t) s++
  const [t0, a] = STOPS[s]
  const [t1, b] = STOPS[s + 1]
  const f = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)))
  for (let c = 0; c < 3; c++) {
    const shift = 16 - c * 8
    LUT[i * 3 + c] = ((a >> shift) & 255) * (1 - f) + ((b >> shift) & 255) * f
  }
}
export function heat(t, out, at = 0) {
  const i = Math.max(0, Math.min(LUT.length / 3 - 1, Math.round((t - LOW) * PER))) * 3
  out[at] = LUT[i]
  out[at + 1] = LUT[i + 1]
  out[at + 2] = LUT[i + 2]
  return out
}
export const heatCss = (t) => `rgb(${heat(t, []).join(' ')})`
