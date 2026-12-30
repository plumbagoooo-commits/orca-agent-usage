// Reads each agent's own local records and turns them into per-day, per-model token totals.
// Nothing here writes to those files or sends anything off the machine.
import { execFile } from 'node:child_process'
import { existsSync, promises as fs } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import * as zlib from 'node:zlib'
import type { AgentId, AgentQuota, QuotaWindow } from './protocol'

const HOME = homedir()

export interface Row {
  day: string
  model: string
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  /** Billed cost when the agent records it (OpenCode); otherwise undefined. */
  cost?: number
  /** Claude only: the part of cacheWrite that used the one-hour cache. */
  cacheWrite1h?: number
}

export function localDay(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function add(map: Map<string, Row>, r: Row): void {
  const key = `${r.day}\u0000${r.model}`
  const cur = map.get(key)
  if (!cur) {
    map.set(key, { ...r })
    return
  }
  cur.input += r.input
  cur.output += r.output
  cur.cacheRead += r.cacheRead
  cur.cacheWrite += r.cacheWrite
  cur.cacheWrite1h = (cur.cacheWrite1h ?? 0) + (r.cacheWrite1h ?? 0)
  if (r.cost !== undefined) cur.cost = (cur.cost ?? 0) + r.cost
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

// ---------------------------------------------------------------- file cache

interface Cached {
  mtimeMs: number
  size: number
  rows: Row[]
}
const fileCache = new Map<string, Cached>()

async function listFiles(dir: string, depth: number, test: (name: string) => boolean, since: number): Promise<string[]> {
  const out: string[] = []
  async function walk(d: string, left: number): Promise<void> {
    let entries
    try {
      entries = await fs.readdir(d, { withFileTypes: true })
    } catch {
      return
    }
    for (const e of entries) {
      const p = join(d, e.name)
      if (e.isDirectory()) {
        if (left > 0) await walk(p, left - 1)
      } else if (test(e.name)) {
        try {
          const st = await fs.stat(p)
          if (st.mtimeMs >= since) out.push(p)
        } catch {}
      }
    }
  }
  await walk(dir, depth)
  return out
}

async function parseCached(file: string, parse: (file: string) => Promise<Row[]>): Promise<Row[]> {
  let st
  try {
    st = await fs.stat(file)
  } catch {
    fileCache.delete(file)
    return []
  }
  const hit = fileCache.get(file)
  if (hit && hit.mtimeMs === st.mtimeMs && hit.size === st.size) return hit.rows
  let rows: Row[] = []
  try {
    rows = await parse(file)
  } catch {
    rows = []
  }
  fileCache.set(file, { mtimeMs: st.mtimeMs, size: st.size, rows })
  return rows
}

function lines(text: string): unknown[] {
  const out: unknown[] = []
  for (const line of text.split('\n')) {
    if (!line) continue
    try {
      out.push(JSON.parse(line))
    } catch {}
  }
  return out
}

// ---------------------------------------------------------------- Claude Code

async function parseClaude(file: string): Promise<Row[]> {
  const text = await fs.readFile(file, 'utf8')
  // One response is written as several lines (one per content block) with the same usage:
  // keep the last line per message id.
  const byId = new Map<string, { ms: number; model: string; u: any }>()
  for (const raw of text.split('\n')) {
    if (!raw || raw.indexOf('"usage"') < 0) continue
    let o: any
    try {
      o = JSON.parse(raw)
    } catch {
      continue
    }
    const m = o?.message
    if (o?.type !== 'assistant' || !m?.usage) continue
    const model = String(m.model ?? 'unknown')
    if (model === '<synthetic>') continue
    const id = String(m.id ?? o.uuid ?? Math.random())
    byId.set(id, { ms: Date.parse(o.timestamp) || 0, model, u: m.usage })
  }
  const map = new Map<string, Row>()
  for (const { ms, model, u } of byId.values()) {
    if (!ms) continue
    const w1h = num(u.cache_creation?.ephemeral_1h_input_tokens)
    add(map, {
      day: localDay(ms),
      model,
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      cacheRead: num(u.cache_read_input_tokens),
      cacheWrite: num(u.cache_creation_input_tokens),
      cacheWrite1h: w1h
    })
  }
  return [...map.values()]
}

export async function collectClaude(since: number): Promise<Row[]> {
  const files = await listFiles(join(HOME, '.claude', 'projects'), 3, (n) => n.endsWith('.jsonl'), since)
  const rows: Row[] = []
  for (const f of files) rows.push(...(await parseCached(f, parseClaude)))
  return rows
}

// ---------------------------------------------------------------- Codex

export interface CodexLimits {
  primary: QuotaWindow | null
  secondary: QuotaWindow | null
  at: number
}
let codexLimits: CodexLimits | null = null
export const latestCodexLimits = () => codexLimits

function codexWindow(w: any): QuotaWindow | null {
  if (!w || typeof w.used_percent !== 'number') return null
  return {
    usedPercent: w.used_percent,
    windowMinutes: num(w.window_minutes),
    resetsAt: typeof w.resets_at === 'number' ? w.resets_at * 1000 : null
  }
}

async function parseCodex(file: string): Promise<Row[]> {
  const map = new Map<string, Row>()
  let model = 'unknown'
  let prev = { input: 0, cached: 0, output: 0 }
  for (const o of lines(await fs.readFile(file, 'utf8')) as any[]) {
    if (o?.type === 'turn_context' && o.payload?.model) model = String(o.payload.model)
    if (o?.type !== 'event_msg' || o.payload?.type !== 'token_count') continue
    const ms = Date.parse(o.timestamp) || 0
    const rl = o.payload.rate_limits
    if (rl && (!codexLimits || ms > codexLimits.at)) {
      codexLimits = { primary: codexWindow(rl.primary), secondary: codexWindow(rl.secondary), at: ms }
    }
    const tot = o.payload.info?.total_token_usage
    if (!tot || !ms) continue
    const cur = { input: num(tot.input_tokens), cached: num(tot.cached_input_tokens), output: num(tot.output_tokens) }
    let d = { input: cur.input - prev.input, cached: cur.cached - prev.cached, output: cur.output - prev.output }
    if (d.input < 0 || d.output < 0 || d.cached < 0) {
      const last = o.payload.info?.last_token_usage ?? {}
      d = { input: num(last.input_tokens), cached: num(last.cached_input_tokens), output: num(last.output_tokens) }
    }
    prev = cur
    if (!d.input && !d.output) continue
    add(map, {
      day: localDay(ms),
      model,
      // Codex counts cached tokens inside input_tokens.
      input: Math.max(0, d.input - d.cached),
      output: d.output,
      cacheRead: d.cached,
      cacheWrite: 0
    })
  }
  return [...map.values()]
}

export async function collectCodex(since: number): Promise<Row[]> {
  const files = await listFiles(join(HOME, '.codex', 'sessions'), 4, (n) => n.endsWith('.jsonl'), since)
  const rows: Row[] = []
  for (const f of files) rows.push(...(await parseCached(f, parseCodex)))
  return rows
}

// ---------------------------------------------------------------- OpenCode

export async function collectOpenCode(since: number): Promise<{ rows: Row[]; note: string | null }> {
  const db = join(HOME, '.local', 'share', 'opencode', 'opencode.db')
  if (!existsSync(db)) return { rows: [], note: null }
  let sqlite: any
  try {
    sqlite = await import('node:sqlite')
  } catch {
    return { rows: [], note: 'This Orca’s Node has no SQLite, so OpenCode can’t be read.' }
  }
  const map = new Map<string, Row>()
  let conn: any
  try {
    conn = new sqlite.DatabaseSync(db, { readOnly: true })
    const rows = conn
      .prepare("SELECT time_created AS t, data FROM session_message WHERE type = 'assistant' AND time_created >= ?")
      .all(since)
    for (const r of rows) {
      let d: any
      try {
        d = JSON.parse(r.data)
      } catch {
        continue
      }
      const t = d.tokens ?? {}
      add(map, {
        day: localDay(num(r.t)),
        model: String(d.model?.id ?? 'unknown'),
        input: num(t.input),
        output: num(t.output) + num(t.reasoning),
        cacheRead: num(t.cache?.read),
        cacheWrite: num(t.cache?.write),
        cost: num(d.cost)
      })
    }
  } catch (e) {
    return { rows: [], note: `OpenCode database could not be read: ${String((e as Error)?.message ?? e)}` }
  } finally {
    try {
      conn?.close()
    } catch {}
  }
  return { rows: [...map.values()], note: null }
}

// ---------------------------------------------------------------- DeepSeek Harness

async function parseDsh(file: string): Promise<Row[]> {
  const z: any = zlib
  if (typeof z.zstdDecompressSync !== 'function') throw new Error('no zstd')
  const text = z.zstdDecompressSync(await fs.readFile(file)).toString('utf8')
  const map = new Map<string, Row>()
  for (const o of lines(text) as any[]) {
    if (o?.type !== 'assistant/message') continue
    const u = o.data?.usage
    if (!u) continue
    const r: Row = {
      day: localDay(num(o.time)),
      model: String(o.data?.message?.source?.model ?? 'unknown'),
      input: num(u.inputTokens),
      output: num(u.outputTokens),
      cacheRead: num(u.cacheReadTokens),
      cacheWrite: num(u.cacheWriteTokens)
    }
    r.cost = dshCostCny(r, num(o.time))
    add(map, r)
  }
  return [...map.values()]
}

export async function collectDsh(since: number): Promise<{ rows: Row[]; note: string | null }> {
  if (typeof (zlib as any).zstdDecompressSync !== 'function') {
    return { rows: [], note: 'This Orca’s Node can’t read zstd, so DeepSeek sessions are skipped.' }
  }
  const files = await listFiles(join(HOME, '.dsh', 'sessions'), 3, (n) => n.endsWith('.jsonl.zstd'), since)
  const rows: Row[] = []
  for (const f of files) rows.push(...(await parseCached(f, parseDsh)))
  return { rows, note: null }
}

// ---------------------------------------------------------------- quotas from Orca

function orcaBin(): string {
  const env = process.env.ORCA_CLI_COMMAND
  if (env && existsSync(env)) return env
  const exe = process.platform === 'win32' ? 'orca.exe' : 'orca'
  // Orca can be installed anywhere, so look next to the running app first.
  const candidates: string[] = []
  const res = (process as any).resourcesPath
  if (typeof res === 'string' && res) candidates.push(join(res, 'bin', exe))
  candidates.push(join(dirname(process.execPath), 'resources', 'bin', exe))
  const local = process.env.LOCALAPPDATA
  if (local) candidates.push(join(local, 'Programs', 'orca', 'resources', 'bin', exe))
  for (const p of candidates) if (existsSync(p)) return p
  return 'orca'
}

function orcaWindow(w: any): QuotaWindow | null {
  if (!w || typeof w.usedPercent !== 'number') return null
  return {
    usedPercent: w.usedPercent,
    windowMinutes: num(w.windowMinutes),
    resetsAt: typeof w.resetsAt === 'number' ? w.resetsAt : null
  }
}

export function readOrcaQuotas(): Promise<Partial<Record<AgentId, AgentQuota>>> {
  return new Promise((resolve) => {
    execFile(orcaBin(), ['account', 'list', '--json'], { timeout: 30000, windowsHide: true, maxBuffer: 8 << 20 }, (err, stdout) => {
      if (err) return resolve({})
      try {
        const rl = JSON.parse(stdout)?.result?.rateLimits ?? {}
        const out: Partial<Record<AgentId, AgentQuota>> = {}
        for (const id of ['claude', 'codex'] as const) {
          const r = rl[id]
          if (!r) continue
          out[id] = {
            session: orcaWindow(r.session),
            weekly: orcaWindow(r.weekly),
            plan: r.planType ?? null,
            error: r.status === 'ok' ? null : (r.error ?? r.status ?? null),
            expired: r.status !== 'ok' && /updates the next time \w+ runs/.test(r.error ?? ''),
            readAt: typeof r.updatedAt === 'number' ? r.updatedAt : null
          }
        }
        resolve(out)
      } catch {
        resolve({})
      }
    })
  })
}

// ---------------------------------------------------------------- prices

/** True during DeepSeek's off-peak window, 00:30–08:30 Beijing time (UTC+8). */
export function dshOffPeak(ms: number): boolean {
  const m = (((Math.floor(ms / 60000) + 480) % 1440) + 1440) % 1440
  return m >= 30 && m < 510
}

/** DeepSeek price in CNY per 1M tokens: off-peak / peak. */
const DSH_CNY = { hit: [0.02, 0.04], miss: [1, 2], output: [4, 8] }

/** One DeepSeek message's cost in CNY. Cache writes are billed as cache-miss input. */
export function dshCostCny(r: Row, ms: number): number {
  const i = dshOffPeak(ms) ? 0 : 1
  return ((r.input + r.cacheWrite) * DSH_CNY.miss[i] + r.cacheRead * DSH_CNY.hit[i] + r.output * DSH_CNY.output[i]) / 1e6
}
