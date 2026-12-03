import { assert, test } from 'orca/testing'
import { dshCostCny, dshOffPeak, localDay, type Row } from './collect'

const row = (model: string, extra: Partial<Row> = {}): Row => ({
  day: localDay(Date.now()),
  model,
  input: 1_000_000,
  output: 1_000_000,
  cacheRead: 0,
  cacheWrite: 0,
  ...extra
})

test('prices DeepSeek in CNY by peak and off-peak hours', () => {
  const r = row('deepseek-flash', { cacheRead: 1_000_000 })
  const offPeak = Date.UTC(2026, 0, 1, 20, 0) // 04:00 Beijing
  const peak = Date.UTC(2026, 0, 1, 6, 0) // 14:00 Beijing
  assert.equal(dshCostCny(r, offPeak), 1 + 4 + 0.02)
  assert.equal(dshCostCny(r, peak), 2 + 8 + 0.04)
  assert.equal(dshOffPeak(Date.UTC(2026, 0, 1, 16, 29)), false) // 00:29 Beijing
  assert.equal(dshOffPeak(Date.UTC(2026, 0, 1, 0, 30)), false) // 08:30 Beijing
})

test('bills DeepSeek cache writes as cache-miss input', () => {
  const r = row('deepseek-flash', { input: 0, output: 0, cacheWrite: 1_000_000 })
  assert.equal(dshCostCny(r, Date.UTC(2026, 0, 1, 6, 0)), 2)
})
