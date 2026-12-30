// Collects every agent's usage on a timer, keeps the status bar current and answers the panel.
import type { OrcaWorkerApi } from 'orca/worker'
import { promises as fs } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { join, resolve, sep } from 'node:path'
import {
  collectClaude,
  collectCodex,
  collectDsh,
  collectOpenCode,
  latestCodexLimits,
  localDay,
  readOrcaQuotas,
  type Row
} from './collect'
import type { AgentId, AgentQuota, AgentUsage, LiveAgent, PetSheet, QuotaWindow, Snapshot } from './protocol'

/** Built-in characters ship with the plugin. */
const PET_DEFAULTS: Record<AgentId, string> = {
  claude: 'chengli-tsundere',
  codex: 'gpt-pet',
  opencode: 'opencode-chibi',
  dsh: 'deepseek-whale-girl'
}

/** Atlas bytes kept between a pets.get and the pets.chunk calls that fetch them. */
const petBytes = new Map<string, Buffer>()
const CHUNK = 600 * 1024

const bundledPets = resolve(fileURLToPath(new URL('../pets/', import.meta.url)))

export async function loadPet(agent: AgentId, customId?: string): Promise<PetSheet> {
  const id = customId?.trim() || PET_DEFAULTS[agent]
  const bundled = Object.values(PET_DEFAULTS).includes(id)
  const root = bundled ? bundledPets : resolve(process.env.CODEX_HOME || join(homedir(), '.codex'), 'pets')
  const dir = resolve(root, id)
  try {
    if (!dir.startsWith(root + sep)) throw new Error('bad pet id')
    const meta = JSON.parse(await fs.readFile(join(dir, 'pet.json'), 'utf8'))
    const file = resolve(dir, String(meta.spritesheetPath || 'spritesheet.webp'))
    if (!file.startsWith(dir + sep)) throw new Error('bad sheet path')
    const mime = file.toLowerCase().endsWith('.png') ? 'image/png' : 'image/webp'
    const data = await fs.readFile(file)
    petBytes.set(agent, data)
    return { id, name: String(meta.displayName ?? id), mime, size: data.length }
  } catch {
    if (id !== PET_DEFAULTS[agent]) return loadPet(agent)
    petBytes.delete(agent)
    return { id, name: id, mime: '', size: 0 }
  }
}

const DAYS = 31
const USAGE_EVERY_MS = 60_000
const QUOTA_EVERY_MS = 5 * 60_000
const LIVE_EVERY_MS = 5_000

const LABELS: Record<AgentId, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  dsh: 'DeepSeek'
}

const SUBSCRIPTION = new Set<AgentId>(['claude', 'codex'])

type Quotas = Partial<Record<AgentId, AgentQuota>>

/** Storage key for each agent's last good quota, kept across restarts. */
const LAST_QUOTAS = 'lastQuotas'

let snapshot: Snapshot | null = null
let quotas: Quotas = {}
let quotasAt = 0
let running: Promise<Snapshot> | null = null

export function dayList(now = new Date()): string[] {
  const out: string[] = []
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12)
    out.push(localDay(d.getTime()))
  }
  return out
}

function summarize(
  id: AgentId,
  rows: Row[],
  price: (r: Row) => number | null,
  costIsActual: boolean,
  note: string | null
): AgentUsage {
  const days = dayList()
  const today = days[days.length - 1]
  const perDay = new Map(days.map((d) => [d, { tokens: 0, cost: 0, priced: false }]))
  const t = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0, cost: 0, priced: false }
  const models = new Map<string, number>()
  for (const r of rows) {
    const slot = perDay.get(r.day)
    if (!slot) continue
    const tokens = r.input + r.output + r.cacheRead + r.cacheWrite
    const c = price(r)
    slot.tokens += tokens
    if (c !== null) {
      slot.cost += c
      slot.priced = true
    }
    if (r.day === today) {
      t.input += r.input
      t.output += r.output
      t.cacheRead += r.cacheRead
      t.cacheWrite += r.cacheWrite
      t.total += tokens
      if (c !== null) {
        t.cost += c
        t.priced = true
      }
      models.set(r.model, (models.get(r.model) ?? 0) + tokens)
    }
  }
  return {
    id,
    label: LABELS[id],
    today: {
      input: t.input,
      output: t.output,
      cacheRead: t.cacheRead,
      cacheWrite: t.cacheWrite,
      total: t.total,
      cost: t.priced ? t.cost : null,
      costIsActual
    },
    history: days.map((d) => {
      const s = perDay.get(d)!
      return { date: d, tokens: s.tokens, cost: s.priced ? s.cost : null }
    }),
    models: [...models.entries()].map(([model, tokens]) => ({ model, tokens })).sort((a, b) => b.tokens - a.tokens),
    note
  }
}

async function liveAgents(orca: OrcaWorkerApi): Promise<Pick<Snapshot, 'live' | 'completed'>> {
  const out: LiveAgent[] = []
  const completed: string[] = []
  try {
    const list: any = await orca.host.call('workspace.list' as any)
    const workspaces: any[] = list?.workspaces ?? list ?? []
    for (const w of workspaces.slice(0, 40)) {
      const id = w?.id ?? w?.workspaceId
      if (!id) continue
      try {
        const res: any = await orca.host.call('agents.list', { workspaceId: id })
        for (const a of res?.agents ?? []) {
          if (a.state === 'done') {
            if (a.agent && Date.now() - a.stateStartedAt < 2 * LIVE_EVERY_MS) completed.push(a.agent)
            continue
          }
          out.push({
            terminalId: a.terminalId ?? null,
            workspace: String(w.name ?? w.displayName ?? w.branch ?? id),
            agent: a.agent ?? null,
            title: a.title ?? null,
            state: a.state,
            since: a.stateStartedAt,
            task: a.task?.title ?? null
          })
        }
      } catch {}
    }
  } catch {}
  return { live: out, completed }
}

async function num(orca: OrcaWorkerApi, key: string): Promise<number> {
  try {
    const v = await orca.settings.get(key)
    return typeof v === 'number' ? v : 0
  } catch {
    return 0
  }
}

/** Merges what Orca just read into the shown quotas; an expired login shows its last good one. */
export function mergeQuotas(shown: Quotas, read: Quotas, saved: Quotas, now = Date.now()): Quotas {
  // A window that has reset since it was read starts again from zero.
  const current = (w: QuotaWindow | null) => (w?.resetsAt && w.resetsAt <= now ? { ...w, usedPercent: 0 } : w)
  const next = { ...shown }
  for (const id of Object.keys(read) as AgentId[]) {
    const r = read[id]!
    const last = saved[id]
    if (!r.error) next[id] = r
    else if (r.expired && last) {
      next[id] = { ...last, session: current(last.session), weekly: current(last.weekly), expired: true }
    } else if (!shown[id] || shown[id]!.error) next[id] = r
  }
  return next
}

async function collect(orca: OrcaWorkerApi, forceQuota: boolean): Promise<Snapshot> {
  const start = new Date()
  start.setDate(start.getDate() - DAYS + 1)
  const since = start.setHours(0, 0, 0, 0)
  const [claude, codex, opencode, dsh] = await Promise.all([
    collectClaude(since),
    collectCodex(since),
    collectOpenCode(since),
    collectDsh(since)
  ])

  if (forceQuota || Date.now() - quotasAt > QUOTA_EVERY_MS) {
    const q = await readOrcaQuotas()
    // Right after Orca starts its limits are not fetched yet. Keep the last good
    // values for a failed agent and retry on the next cycle instead of caching the failure.
    const saved = ((await orca.storage.get(LAST_QUOTAS).catch(() => null)) ?? {}) as Quotas
    quotas = mergeQuotas(quotas, q, saved)
    const good = Object.entries(q).filter(([, r]) => !r.error)
    if (good.length) {
      await orca.storage.set(LAST_QUOTAS, { ...saved, ...Object.fromEntries(good) } as any).catch(() => {})
      if (good.length === Object.keys(q).length) quotasAt = Date.now()
    }
  }
  // Codex writes its own limits into each session; use them when Orca has none.
  const cl = latestCodexLimits()
  const qOut: Partial<Record<AgentId, AgentQuota>> = { ...quotas }
  if (cl && (!qOut.codex || (!qOut.codex.session && !qOut.codex.weekly))) {
    qOut.codex = { session: cl.primary, weekly: cl.secondary, plan: qOut.codex?.plan ?? null, error: null }
  }

  // Claude Code and Codex run on subscriptions, so only their tokens are shown.
  // DeepSeek rows carry their cost in CNY (peak/off-peak priced per message).
  const cnyPerUsd = (await num(orca, 'cnyPerUsd')) || 7.1

  const agents: AgentUsage[] = [
    summarize('claude', claude, () => null, false, null),
    summarize('codex', codex, () => null, false, null),
    summarize('opencode', opencode.rows, (r) => r.cost ?? 0, true, opencode.note),
    summarize('dsh', dsh.rows, (r) => (r.cost ?? 0) / cnyPerUsd, false, dsh.note ?? `按官方人民币价格（区分高峰/空闲时段）计算，按 1 美元 = ${cnyPerUsd} 元换算。`)
  ]

  let todayCost = 0
  let partial = false
  for (const a of agents) {
    if (a.today.cost !== null) todayCost += a.today.cost
    else if (a.today.total > 0 && !SUBSCRIPTION.has(a.id)) partial = true
  }

  return {
    updatedAt: Date.now(),
    quotas: qOut,
    cnyPerUsd,
    warnAt: (await num(orca, 'quotaWarnPercent')) || 80,
    agents,
    ...await liveAgents(orca),
    todayCost,
    todayCostPartial: partial
  }
}

function money(v: number): string {
  return v >= 100 ? `$${v.toFixed(0)}` : v >= 10 ? `$${v.toFixed(1)}` : `$${v.toFixed(2)}`
}

async function updateStatusBar(orca: OrcaWorkerApi, s: Snapshot): Promise<void> {
  const warnAt = s.warnAt
  const parts: string[] = []
  let worst = 0
  for (const [id, short] of [['claude', 'Claude'], ['codex', 'Codex']] as const) {
    const q = s.quotas[id]
    const p = q?.session?.usedPercent
    if (typeof p === 'number') {
      parts.push(`${short} ${Math.round(p)}%`)
      worst = Math.max(worst, p, q?.weekly?.usedPercent ?? 0)
    }
  }
  parts.push(`今日 ${money(s.todayCost)}${s.todayCostPartial ? '+' : ''}`)
  const tip = s.agents
    .map((a) => `${a.label}: ${a.today.total.toLocaleString()} token${a.today.cost !== null ? ` · ${money(a.today.cost)}` : ''}`)
    .join('\n')
  try {
    await orca.host.call('statusBar.update', {
      id: 'usage',
      text: parts.join(' · '),
      tone: worst >= 95 ? 'danger' : worst >= warnAt ? 'warning' : 'neutral',
      tooltip: `${tip}\n点击打开或收起右侧边栏`
    })
  } catch {}
}

function refresh(orca: OrcaWorkerApi, forceQuota = false): Promise<Snapshot> {
  if (running) return running
  running = (async () => {
    try {
      const s = await collect(orca, forceQuota)
      snapshot = s
      await updateStatusBar(orca, s)
      orca.panels.post('usage.changed', s)
      return s
    } finally {
      running = null
    }
  })()
  return running
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('usage.get', async ({ force }) => {
    if (force || !snapshot) return refresh(orca, !!force)
    return snapshot
  })
  orca.panels.handle('terminal.focus', async ({ terminalId }) => {
    if (!terminalId || !snapshot?.live.some((item) => item.terminalId === terminalId)) return { focused: false }
    if (!orca.host.has('terminal.focus')) return { focused: false }
    return orca.host.call('terminal.focus', { terminalId })
  })
  orca.panels.handle('pets.get', async () => {
    const out: Record<string, PetSheet> = {}
    for (const id of Object.keys(PET_DEFAULTS) as AgentId[]) {
      const value = await orca.settings.get(`pet_${id}`).catch(() => undefined)
      out[id] = await loadPet(id, typeof value === 'string' ? value : undefined)
    }
    return out
  })
  orca.panels.handle('pets.chunk', async ({ agent, offset }) => {
    const buf = petBytes.get(agent)
    if (!buf || offset < 0 || offset >= buf.length) return { data: '', next: null }
    const end = Math.min(buf.length, offset + CHUNK)
    return { data: buf.subarray(offset, end).toString('base64'), next: end < buf.length ? end : null }
  })
  orca.commands.register('agent-usage.refresh', async () => {
    const s = await refresh(orca, true)
    return `Updated: today ${money(s.todayCost)}`
  })
  orca.commands.register('agent-usage.toggle', async () => {
    await orca.host.call('commands.run', { action: 'sidebar.right.toggle' } as any)
    return ''
  })
  void refresh(orca, true)
  // Who is working changes often; check that every few seconds so the office hall reacts quickly.
  let checking = false
  const liveTimer = setInterval(async () => {
    if (checking || running || !snapshot) return
    checking = true
    try {
      const { live, completed } = await liveAgents(orca)
      if (snapshot && JSON.stringify(live) !== JSON.stringify(snapshot.live)) {
        snapshot = { ...snapshot, live, completed }
        orca.panels.post('usage.changed', snapshot)
      }
    } finally {
      checking = false
    }
  }, LIVE_EVERY_MS)
  ;(liveTimer as any).unref?.()
  const timer = setInterval(() => void refresh(orca), USAGE_EVERY_MS)
  ;(timer as any).unref?.()
}
