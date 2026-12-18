import { assert, test } from 'orca/testing'
import { dayList, loadPet } from './worker'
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

test('all office characters load without an external pet directory', async () => {
  const ids = { claude: 'chengli-tsundere', codex: 'gpt-pet', opencode: 'opencode-chibi', dsh: 'deepseek-whale-girl' }
  for (const agent of Object.keys(ids) as (keyof typeof ids)[]) {
    const pet = await loadPet(agent)
    assert.equal(pet.id, ids[agent])
    assert.equal(pet.mime, 'image/webp')
    assert.equal(pet.size > 0, true)
  }
})

test('a missing custom pet falls back to the bundled character', async () => {
  const pet = await loadPet('opencode', 'missing-pet-for-test')
  assert.equal(pet.id, 'opencode-chibi')
  assert.equal(pet.size > 0, true)
})

test('history covers a full 31-day month and rolls over New Year in local time', () => {
  const january = dayList(new Date(2026, 0, 31))
  assert.equal(january.length, 31)
  assert.equal(january[0], '2026-01-01')
  assert.equal(january.at(-1), '2026-01-31')
  assert.equal(dayList(new Date(2026, 0, 1)).at(-2), '2025-12-31')
})
