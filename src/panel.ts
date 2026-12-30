// HTML panel: Orca wraps this module in a page and gives it the global `orca` frame API.
import type { AgentId, AgentUsage, QuotaWindow, Snapshot } from './protocol'

const w = globalThis as any
const orca = w.orca
const doc = w.document

const COLORS: Record<string, string> = {
  claude: '#D97757',
  codex: '#10A37F',
  opencode: '#4F7DFF',
  dsh: '#8B5CF6'
}

let current: Snapshot | null = null
let mode: 'tokens' | 'cost' = 'tokens'

let period = '7'
let cny = false
const hidden = { tokens: new Set<string>(), cost: new Set<string>() }
const expanded = new Set<string>()

const css = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
body { margin: 0; padding: 12px; font: 13px/1.45 var(--orca-font-sans, system-ui, sans-serif);
  background: var(--orca-background); color: var(--orca-foreground); }
h2 { font-size: 12px; font-weight: 600; margin: 18px 0 8px; color: var(--orca-muted-foreground);
  text-transform: none; letter-spacing: .02em; }
.top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.top h1 { font-size: 15px; margin: 0; }
.muted { color: var(--orca-muted-foreground); font-size: 11px; }
button { font: inherit; font-size: 11px; color: var(--orca-foreground); background: var(--orca-secondary);
  border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px); padding: 3px 8px; cursor: pointer; }
.office.compact { max-width:260px; margin:auto; }
.office.card { padding: 4px; overflow: hidden; }
.office > svg { display: block; width: 100%; height: auto; background: #ad8160; shape-rendering: crispEdges; }
.office svg.pet image { image-rendering: pixelated; }
@keyframes office-rise { 0% { transform: translateY(2px); opacity: 0 } 25% { opacity: 1 } 100% { transform: translateY(-9px); opacity: 0 } }
.office .steam, .office .note, .office .zz { animation: office-rise 1.8s steps(6) infinite; }
.office .note, .office .zz { animation-duration: 2.4s; }
.office .desk-code, .office .shower { display:none; }
.office [data-active] .desk-code, .office[data-rain] .shower { display:inline; }
.office [data-active] .saver { display:none; }
.office .drop-zone { opacity:0; pointer-events:none; }
.office .drop-zone text { fill:white; font-size:9px; font-weight:600; }
.office.carrying .drop-zone[data-free] { opacity:.8; }
.office.carrying .drop-zone[data-over] { opacity:1; }
@media (prefers-reduced-motion: no-preference) {
  .office .cursor { animation: office-blink 1s steps(2) infinite; }
  .office .shower { animation: office-rain .85s steps(5) infinite; }
}
@keyframes office-blink { 50% { opacity:0; } }
@keyframes office-rain { to { transform:translate(-2px,5px); } }
.office .late { animation-delay: .9s; }
@media (prefers-reduced-motion: reduce) { .office .steam, .office .note, .office .zz { animation: none; } }
button.on { background: var(--orca-primary); color: var(--orca-primary-foreground); border-color: transparent; }
.card { background: var(--orca-card); color: var(--orca-card-foreground); border: 1px solid var(--orca-border);
  border-radius: var(--orca-radius, 8px); padding: 10px; }
.summary { display:grid; grid-template-columns:1.12fr 1fr .8fr; margin-top:12px; padding:12px 0; background:linear-gradient(115deg,color-mix(in srgb,#10a37f 8%,var(--orca-card)),var(--orca-card)); }
.summary > div { text-align:center; min-width:0; }
.summary > div + div { border-left:1px solid var(--orca-border); }
.summary strong { display:block; font-size:clamp(15px,4.6vw,21px); letter-spacing:-.025em; }
body { font-variant-numeric:tabular-nums; }
button:hover, select:hover { border-color:var(--orca-muted-foreground); }
select { font:inherit; font-size:11px; border:1px solid var(--orca-border); padding:3px; border-radius:6px; background:var(--orca-card); color:inherit; cursor:pointer; }
.section { margin:15px 0 7px; display:flex; align-items:center; justify-content:space-between; gap:5px; flex-wrap:wrap; }
.section h2 { margin:0; }
.group { display:flex; align-items:center; gap:4px; }
.flat { border:0; padding:2px 0; background:none; color:var(--orca-muted-foreground); }
.flat:hover { color:var(--orca-foreground); }
.office [data-agent] { cursor:grab; touch-action:none; user-select:none; }
.office.carrying, .office.carrying * { cursor:grabbing; }
.office [data-held] .pet-shadow { visibility:hidden; }
.office [data-held] .struggle { display:inline; }
/* Native SVG focus outlines include the whole atlas, even outside the clipped frame. */
.office [data-agent]:focus { outline:none; }
.office [data-agent]:focus-visible .pet-focus { stroke:white; stroke-width:2; }
.office [data-agent]:hover .pet-shadow { stroke:white; stroke-width:1.5; opacity:.85; }
.office .badge text { fill:white; font-size:11px; font-weight:bold; }
.name { display:inline-flex; align-items:center; gap:6px; font-weight:600; }
.dot { display:inline-block; width:8px; height:8px; border-radius:50%; flex:none; }
.quotas { display:grid; gap:8px; }
.quota { min-width:0; overflow-wrap:anywhere; }
.quota .top { flex-wrap:wrap; gap:2px 6px; }
.quota .name { flex-wrap:wrap; }
.bill + .bill { border-top:1px solid var(--orca-border); padding-top:9px; margin-top:9px; }
.qrow { display:grid; grid-template-columns:40px 1fr 35px 95px; align-items:center; gap:6px; margin-top:5px; }
@media (min-width:420px) {
  .quotas { grid-template-columns:repeat(2, minmax(0, 1fr)); }
  .quota .top { align-items:baseline; }
  .quota .qrow { grid-template-columns:auto auto 1fr; gap:4px 8px; margin-top:9px; }
  .quota .bar { grid-area:2 / 1 / 3 / -1; }
}
@media (min-width:420px) and (max-width:459px) {
  .quota .top { flex-direction:column; }
}
.bar { height:7px; border-radius:6px; background:var(--orca-muted); overflow:hidden; }
.bar > i { display:block; height:100%; border-radius:6px; }
.pct, .reset { text-align:right; white-space:nowrap; }
.pct { font-weight:600; font-size:12px; }
.detail { margin-top:6px; overflow-wrap:anywhere; }
.bill summary { cursor:pointer; list-style:none; font-size:12px; }
.bill summary::after { content:'⌄'; color:var(--orca-muted-foreground); }
.bill[open] summary::after { content:'⌃'; }
.bill .name { flex:1; }
.legend { display:flex; flex-wrap:wrap; gap:4px 10px; margin-top:4px; }
.legend button { display:flex; align-items:center; gap:4px; font-size:11px; }
.legend [aria-pressed=false] { opacity:.55; text-decoration:line-through; }
.live { display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 2px; font-size:12px; overflow-wrap:anywhere; }
.live + .live { border-top:1px solid var(--orca-border); }
.live button { text-align:left; font-size:12px; color:inherit; }
.live button:hover { text-decoration:underline; }
@media(max-width:320px) { body { padding:8px; } .qrow { grid-template-columns:36px 1fr 32px 82px; gap:4px; } .reset { font-size:10px; } }
.state { font-size: 11px; padding: 1px 6px; border-radius: 9px; background: var(--orca-muted); white-space: nowrap; }
.state.working { background: color-mix(in srgb, #10A37F 25%, transparent); }
.state.blocked, .state.waiting { background: color-mix(in srgb, #e0a100 30%, transparent); }
svg text { fill: var(--orca-muted-foreground); font-size: 11px; }
.note { font-size: 11px; color: var(--orca-muted-foreground); margin-top: 4px; }
.err { color: var(--orca-destructive); }
`

function el(tag: string, attrs: Record<string, any> = {}, ...kids: any[]): any {
  const n = doc.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v
    else if (k === 'style') n.setAttribute('style', v)
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v)
    else n.setAttribute(k, v)
  }
  for (const k of kids.flat()) {
    if (k === null || k === undefined || k === false) continue
    n.append(typeof k === 'string' || typeof k === 'number' ? doc.createTextNode(String(k)) : k)
  }
  return n
}

function fmtTokens(n: number): string {
  if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'
  if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'
  if (n >= 1e3) return (n / 1e3).toFixed(1) + 'K'
  return String(Math.round(n))
}

function fmtMoney(v: number): string {
  const amount = v * (cny ? current!.cnyPerUsd : 1)
  return (cny ? '¥' : '$') + amount.toFixed(amount > 0 && amount < 0.01 ? 4 : 2)
}

function fmtReset(ms: number | null): string {
  if (!ms) return ''
  const diff = ms - Date.now()
  if (diff <= 0) return '已重置'
  const h = Math.floor(diff / 3.6e6)
  const m = Math.floor((diff % 3.6e6) / 6e4)
  const duration = h >= 24 ? Math.floor(h / 24) + 'd ' + h % 24 + 'h' : h ? h + 'h ' + m + 'm' : Math.max(1, m) + 'm'
  return duration + ' 后重置'
}

function ago(ms: number): string {
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 60) return '刚刚'
  if (s < 3600) return `${Math.floor(s / 60)} 分钟前`
  return `${Math.floor(s / 3600)} 小时前`
}

/** Orca's plan id as a label, e.g. max_5x -> Max 5x. */
function planLabel(plan: string | null | undefined): string {
  return plan ? (plan[0].toUpperCase() + plan.slice(1)).replaceAll('_', ' ') : ''
}

/** When Orca read the quotas (the older one if they differ). An expired login shows its own time in its card. */
function quotaReadAt(s: Snapshot): string {
  const times = [s.quotas.claude, s.quotas.codex].flatMap((q) => (q?.readAt && !q.expired ? [q.readAt] : []))
  if (!times.length) return ''
  const at = new Date(Math.min(...times))
  const day = at.toDateString() === new Date().toDateString() ? {} : { month: 'numeric', day: 'numeric' } as const
  return at.toLocaleString('zh-CN', { ...day, hour: '2-digit', minute: '2-digit' }) + ' 读取'
}

function nameOf(a: AgentUsage): any {
  return el('span', { class: 'name' }, el('i', { class: 'dot', style: 'background:' + COLORS[a.id] }), NAMES[a.id])
}

function summary(s: Snapshot): any {
  const metric = (label: string, value: string, title: string) =>
    el('div', { title }, el('span', { class: 'muted' }, label), el('strong', {}, value))
  const total = s.agents.reduce((sum, a) => sum + a.today.total, 0)
  return el('div', { class: 'summary card' },
    metric('今日 Token', fmtTokens(total), total.toLocaleString() + ' Token（含缓存）'),
    metric('今日按量费用', fmtMoney(s.todayCost) + (s.todayCostPartial ? '+' : ''), '含 DeepSeek 估算，不含订阅费'),
    metric('运行中', String(s.live.length), '含等待回复的任务'))
}

function quotaRow(label: string, q: QuotaWindow | null, color: string, warnAt: number): any {
  if (!q) return null
  const p = Math.max(0, Math.min(100, q.usedPercent))
  const fill = p >= 95 ? '#e34c50' : p >= warnAt ? '#e0a100' : color
  return el('div', { class: 'qrow' },
    el('span', { class: 'muted' }, label),
    el('div', { class: 'bar' }, el('i', { style: `width:${p}%;background:${fill}` })),
    el('span', { class: 'pct' }, Math.round(p) + '%'),
    el('span', { class: 'muted reset', title: q.resetsAt ? new Date(q.resetsAt).toLocaleString() : '' }, fmtReset(q.resetsAt)))
}

function quotas(s: Snapshot): any {
  const cards = s.agents.filter((a) => a.id === 'claude' || a.id === 'codex').map((a) => {
    const q = s.quotas[a.id]
    const row = (label: string, window: QuotaWindow | null) => quotaRow(label, window, COLORS[a.id], s.warnAt)
    // An expired login renews itself the next time the agent runs, so it is not shown as an error.
    const expired = q?.expired
    const readAt = q?.readAt ? new Date(q.readAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '上次'
    return el('div', { class: 'quota card' },
      el('div', { class: 'top' }, el('div', { class: 'name' }, nameOf(a), el('span', { class: 'muted' }, planLabel(q?.plan))),
        el('span', { class: 'muted' }, '今日 ' + fmtTokens(a.today.total) + ' Token')),
      q && (q.session || q.weekly) ? [row('5 小时', q.session), row('每周', q.weekly),
          expired ? el('div', { class: 'note' }, `${readAt} 的额度，用一次 ${NAMES[a.id]} 后更新`) : null]
        : expired ? el('div', { class: 'note' }, `登录凭证已过期，用一次 ${NAMES[a.id]} 后自动更新`)
        : el('div', { class: 'note' + (q?.error ? ' err' : '') }, q?.error ?? '暂无额度数据'))
  })
  return el('div', {},
    el('div', { class: 'section' }, el('h2', {}, '订阅额度'),
      el('span', { class: 'muted', title: 'Orca 读取额度的时间，点刷新不会让 Orca 重新读取' }, quotaReadAt(s))),
    el('div', { class: 'quotas' }, cards))
}

function breakdown(a: AgentUsage): any {
  const t = a.today
  return el('div', { class: 'muted detail' },
    `输入 ${fmtTokens(t.input)} · 输出 ${fmtTokens(t.output)} · 缓存 ${fmtTokens(t.cacheRead + t.cacheWrite)}`,
    a.models.length ? el('div', {}, a.models.map((m) => m.model + ' ' + fmtTokens(m.tokens)).join(' · ')) : null,
    a.note ? el('div', {}, a.note) : null)
}

function today(s: Snapshot): any {
  const rows = s.agents.filter((a) => a.id === 'opencode' || a.id === 'dsh').map((a) => {
    const t = a.today
    const amount = t.cost === null ? (t.total ? '单价未知' : '—') : (t.costIsActual ? '' : '≈ ') + fmtMoney(t.cost)
    const item = el('details', { class: 'bill' }, el('summary', { class: 'top' }, nameOf(a),
      el('span', { class: 'muted' }, fmtTokens(t.total) + ' Token'), el('b', {}, amount)), breakdown(a))
    item.open = expanded.has(a.id)
    item.ontoggle = () => item.open ? expanded.add(a.id) : expanded.delete(a.id)
    return item
  })
  return el('div', {}, el('div', { class: 'section' }, el('h2', {}, '今日按量计费'),
    el('span', { class: 'muted', title: 'OpenCode 为实际计费，DeepSeek 根据分时价格估算。' },
      `1 USD = ${s.cnyPerUsd} CNY ⓘ`)), el('div', { class: 'card' }, rows))
}

function chart(s: Snapshot): any {
  const all = s.agents[0].history
  const count = period === 'month' ? Number(all.at(-1)!.date.slice(-2)) : Number(period)
  const days = all.slice(-count)
  const list = s.agents.filter((a) => mode === 'tokens' || a.id === 'opencode' || a.id === 'dsh')
  const visible = list.filter((a) => !hidden[mode].has(a.id))
  const value = (a: AgentUsage, i: number) => {
    const day = a.history[all.length - days.length + i]
    return mode === 'tokens' ? day.tokens : day.cost ?? 0
  }
  const format = mode === 'tokens' ? fmtTokens : fmtMoney
  const totals = days.map((_, i) => visible.reduce((sum, a) => sum + value(a, i), 0))
  const max = Math.max(...totals) || (mode === 'tokens' ? 2 : 1)
  const W = 324, H = 136, padL = Math.max(55, format(max).length * 7 + 5), padB = 20
  const bw = (W - padL - 12) / days.length
  const NS = 'http://www.w3.org/2000/svg'
  const svg = doc.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`)
  svg.setAttribute('width', '100%')
  const mk = (tag: string, attrs: Record<string, any>, text?: string) => {
    const n = doc.createElementNS(NS, tag)
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v))
    if (text !== undefined) n.textContent = text
    svg.append(n)
    return n
  }
  for (const f of [0, 0.5, 1]) {
    const y = 10 + (H - padB - 10) * (1 - f)
    mk('line', { x1: padL, x2: W, y1: y, y2: y, stroke: 'currentColor', 'stroke-opacity': 0.12 })
    mk('text', { x: padL - 4, y: y + 3, 'text-anchor': 'end' }, mode === 'tokens' ? fmtTokens(max * f) : fmtMoney(max * f))
  }
  days.forEach(({ date }, i) => {
    let y = H - padB
    const x = padL + (i + .5) * bw
    const width = Math.min(42, bw * .78)
    for (const a of visible) {
      const h = value(a, i) / max * (H - padB - 10)
      y -= h
      if (h > 0) mk('rect', { x: x - width / 2, y, width, height: h, fill: COLORS[a.id], rx: 1 })
    }
    const label = [date, '合计 ' + format(totals[i]), ...visible.map((a) => NAMES[a.id] + ' ' + format(value(a, i)))].join('\n')
    const area = mk('rect', { x: x - bw / 2, y: 0, width: bw, height: H - padB, fill: 'transparent' })
    const tip = doc.createElementNS(NS, 'title')
    tip.textContent = label
    area.append(tip)
    if ((days.length - 1 - i) % Math.ceil(days.length / 7) === 0)
      mk('text', { x, y: H - 5, 'text-anchor': 'middle' }, date.slice(5))
  })
  const range = el('select', { 'aria-label': '统计周期', onchange: () => { period = range.value; render() } },
    ...[['1','今日'], ['7','近 7 天'], ['30','近 30 天'], ['month','本月']].map(([value, label]) => el('option', { value }, label)))
  range.value = period
  const toggle = el('div', { class: 'group' }, range,
    ...(['tokens', 'cost'] as const).map((key) => el('button', {
      class: mode === key ? 'on' : '', onclick: () => { mode = key; render() }
    }, key === 'tokens' ? 'Token' : '花费')))
  const legend = el('div', { class: 'legend' }, list.map((a) => {
    const off = hidden[mode]
    return el('button', { class: 'flat', 'aria-pressed': !off.has(a.id), onclick: () => {
      if (off.has(a.id)) off.delete(a.id)
      else if (visible.length > 1) off.add(a.id)
      else off.clear()
      render()
    } }, el('i', { class: 'dot', style: 'background:' + COLORS[a.id] }), NAMES[a.id])
  }))
  return el('div', {}, el('div', { class: 'section' }, el('h2', {}, '用量趋势'), toggle),
    el('div', { class: 'card' }, el('div', { class: 'muted' }, '合计 ' +
      format(totals.reduce((sum, v) => sum + v, 0)) + (mode === 'tokens' ? ' Token' : ' · 含估算，不含订阅费')), svg, legend))
}

const STATE: Record<string, string> = { working: '工作中', blocked: '等你处理', waiting: '等你处理', done: '完成' }

let selected = ''
let focusNote = ''

async function focusTerminal(terminalId: string): Promise<void> {
  try {
    const result = await orca.plugin.request('terminal.focus', { terminalId })
    if (result.focused) return
  } catch {}
  focusNote = '未能定位终端，请刷新后重试'
  render()
}

function live(s: Snapshot): any {
  const a = s.agents.find((item) => item.id === selected)
  const details = a ? el('div', { class: 'card detail' },
    el('div', { class: 'top' }, nameOf(a), fmtTokens(a.today.total) + ' Token',
      el('button', { class: 'flat', onclick: () => { selected = ''; focusNote = ''; render() } }, '收起')), breakdown(a)) : null
  const rows = s.live.map((l) => {
    const key = agentKey(l.agent)
    const title = (key ? NAMES[key] : l.agent ?? '代理') + ' · ' + l.workspace
    const target = l.terminalId
    return el('div', { class: 'live', style: selected && selected === key ? 'font-weight:600' : '' },
      el('div', {}, target ? el('button', { class: 'flat', title: '定位终端', onclick: () => focusTerminal(target) }, title + ' ↗') : title,
        l.task || l.title ? el('div', { class: 'muted' }, l.task || l.title) : null),
      el('span', { class: 'state ' + l.state, title: ago(l.since) }, STATE[l.state] ?? l.state))
  })
  return el('div', { id: 'live' }, details, focusNote ? el('div', { class: 'note' }, focusNote) : null, rows)
}

// ---------------------------------------------------------------- office hall
// Characters are Codex desktop pets (pet.json + atlas in ~/.codex/pets), drawn frame by frame.

type Direction = 'left' | 'right' | 'up' | 'down'
type Mood = 'working' | 'waiting' | 'idle'

const MOOD_TEXT: Record<Mood, string> = { working: '敲代码中', waiting: '等你回复', idle: '摸鱼闲逛' }

/** Places an idle agent can go to do something; each holds one agent at a time. */
type Activity = 'coffee' | 'treadmill' | 'rope' | 'music' | 'nap'
const ACTIVITY_TEXT: Record<Activity, string> = {
  coffee: '喝咖啡', treadmill: '跑步机健身', rope: '跳绳', music: '戴耳机听歌', nap: '沙发打盹'
}
const SPOTS: { kind: Activity; x: number; y: number; left: number; right: number; taken: string | null }[] = [
  { kind: 'coffee', x: 98, y: 240, left: 14, right: 116, taken: null },
  { kind: 'treadmill', x: 182, y: 240, left: 146, right: 216, taken: null },
  { kind: 'rope', x: 246, y: 238, left: 220, right: 266, taken: null },
  { kind: 'music', x: 287, y: 238, left: 268, right: 306, taken: null },
  { kind: 'nap', x: 342, y: 236, left: 308, right: 380, taken: null }
]
const NAMES: Record<string, string> = { claude: 'Claude', codex: 'Codex', opencode: 'OpenCode', dsh: 'DeepSeek' }

/** Codex pet atlas: 8 columns of 192x208 cells; rows are fixed animation slots. */
const CELL_W = 192
const CELL_H = 208
const ROW = { idle: 0, runRight: 1, runLeft: 2, waving: 3, jumping: 4, failed: 5, waiting: 6, working: 7, review: 8 }
const FRAME_MS: Record<number, number> = { 0: 180, 1: 110, 2: 110, 3: 150, 4: 140, 5: 150, 6: 160, 7: 120, 8: 150 }
const FLOURISH = [ROW.waving, ROW.jumping, ROW.review]
/** Size the 192x208 cell is drawn at in room units. */
const PET_W = 58
const PET_H = PET_W * CELL_H / CELL_W

function agentKey(raw: string | null): string | null {
  const s = (raw ?? '').toLowerCase()
  if (s.includes('claude')) return 'claude'
  if (s.includes('codex')) return 'codex'
  if (s.includes('opencode')) return 'opencode'
  if (s.includes('dsh') || s.includes('deepseek')) return 'dsh'
  return null
}

function moodOf(s: Snapshot, id: string): { mood: Mood; task: string | null } {
  const mine = s.live.filter((l) => agentKey(l.agent) === id)
  const busy = mine.find((l) => l.state === 'working')
  if (busy) return { mood: 'working', task: busy.task ?? busy.title }
  const wait = mine.find((l) => l.state === 'blocked' || l.state === 'waiting')
  if (wait) return { mood: 'waiting', task: wait.task ?? wait.title }
  return { mood: 'idle', task: null }
}

type Point = { x: number; y: number }

const AISLE = 145
const DESK_Y = 112
/** Sideways offset to step past a desk before going down to the aisle. */
const DESK_SIDE = 44
/** How far a seated agent sinks behind the table. */
const SEAT_DROP = 9
/** A seated agent sits right of centre so the monitor on the left doesn't hide her. */
const SEAT_X = 7
const ROOM = [
  { id: 'claude', x: 51, rest: { x: 52, y: 196 }, stops: [{ x: 70, y: 172 }, { x: 52, y: 226 }] },
  { id: 'codex', x: 150, rest: { x: 145, y: 190 }, stops: [{ x: 196, y: 160 }, { x: 128, y: 214 }] },
  { id: 'opencode', x: 250, rest: { x: 251, y: 200 }, stops: [{ x: 268, y: 168 }, { x: 228, y: 218 }] },
  { id: 'dsh', x: 349, rest: { x: 352, y: 192 }, stops: [{ x: 360, y: 176 }, { x: 318, y: 170 }] }
]

const INK = '#25273c'
const pixel = (x: number, y: number, width: number, height: number, fill: string) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"/>`

function bitmap(rows: readonly string[], palette: Readonly<Record<string, string>>, x: number, y: number): string {
  const paths = new Map<string, string>()
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length;) {
      const color = palette[row[i]]
      let end = i + 1
      while (end < row.length && row[end] === row[i]) end++
      if (color) {
        const width = end - i
        const path = `M${x + i} ${y + j}h${width}v1h-${width}z`
        paths.set(color, (paths.get(color) ?? '') + path)
      }
      i = end
    }
  })
  return [...paths].map(([color, path]) => `<path fill="${color}" d="${path}"/>`).join('')
}

/** Each desk's monitor (on the left, turned toward the seat) and keyboard; also redrawn over whoever sits there. */
function seatedWorkstation(id: string): string {
  const motif: Record<string, string[]> = {
    claude: ['....g.g...', '..ggg.ggg.', '...gggg...', '....gg....', '...oooo...', '...rrrr...'],
    codex: ['....g....', '....w....', '.wwwwwww.', 'gwkkkkkwg', 'gwkgkgkwg', '.wwwwwww.', '...kkk...'],
    opencode: ['..kkkkk..', '.kkwwwkk.', '.k.....k.', 'kkk...kkk', 'krk...krk', 'kkk...kkk'],
    dsh: ['kkkkkkkkkkk', 'kbbbbbbwbwk', 'kbwwwwbbbbk', 'kwwkwwwbwwk', 'kbwwwwwwwbk', 'kbbbbbbbbbk', 'kkkkkkkkkkk']
  }
  return [
    // Stand and base.
    pixel(-20, -8, 3, 5, '#2b2d42'), pixel(-24, -5, 11, 2, '#2b2d42'),
    // Monitor seen from the side-front: frame, screen with code lines, side edge.
    pixel(-28, -27, 17, 20, INK), pixel(-26, -25, 13, 15, '#283951'),
    pixel(-26, -25, 2, 15, COLORS[id]),
    `<g class="saver">${pixel(-21, -20, 5, 5, COLORS[id])}${pixel(-20, -19, 3, 3, '#283951')}</g>`,
    `<g class="desk-code">${pixel(-24, -25, 11, 15, '#38627a')}${pixel(-23, -22, 7, 1, '#9fe3e0')}${pixel(-23, -19, 9, 1, '#78a6b5')}${pixel(-23, -16, 5, 1, '#9fe3e0')}<rect class="cursor" x="-17" y="-16" width="2" height="2" fill="white"/></g>`,
    id === 'opencode' ? pixel(-40, -24, 12, 17, INK) + pixel(-38, -22, 9, 13, '#465577') + pixel(-37, -19, 6, 2, '#93d2e1') : '',
    id === 'claude' ? pixel(-29, -12, 6, 6, '#ffdc73') + pixel(-9, -10, 5, 6, '#fff2db') + pixel(-8, -10, 3, 1, '#693d29') : '',
    `<g transform="translate(16 -4) scale(1.5)">${bitmap(motif[id], { k: INK, w: '#ebfaff', b: '#419acd', g: '#73d59b', o: '#ffbf7e', r: '#db6144' }, 0, -motif[id].length)}</g>`,
    pixel(-21, 4, 42, 2, COLORS[id]),
    pixel(-11, -26, 2, 18, '#1b1c2c'),
    // Keyboard on the tabletop in front of her.
    pixel(-4, -5, 18, 2, id === 'codex' ? '#81f4cc' : '#c9ced9'), pixel(-4, -3, 18, 1, '#8c93a6')
  ].join('')
}

/** Pixel props shown on an agent during an activity; origin is her feet. */
function activityProp(kind: Activity | null, color: string): string {
  switch (kind) {
    case 'coffee':
      return [
        pixel(7, -29, 7, 7, '#f4efe6'), pixel(8, -29, 5, 1, '#6b4a3a'), pixel(14, -27, 2, 3, '#f4efe6'),
        pixel(7, -23, 7, 1, '#c9c1b4'),
        `<g class="steam">${pixel(9, -33, 1, 2, '#e8e8f0')}${pixel(10, -35, 1, 2, '#e8e8f0')}</g>`,
        `<g class="steam late">${pixel(12, -33, 1, 2, '#e8e8f0')}${pixel(11, -35, 1, 2, '#e8e8f0')}</g>`
      ].join('')
    case 'music':
      return [
        '<path d="M-12 -43 A12 12 0 0 1 12 -43" fill="none" stroke="#2f3540" stroke-width="2.2"/>',
        pixel(-14, -46, 4, 8, color), pixel(10, -46, 4, 8, color),
        pixel(-14, -46, 1, 8, '#2f3540'), pixel(13, -46, 1, 8, '#2f3540'),
        `<text class="note" x="17" y="-40" font-size="8" fill="#ffd27f">♪</text>`,
        `<text class="note late" x="22" y="-46" font-size="7" fill="#9fe3e0">♫</text>`
      ].join('')
    case 'nap':
      return `<text class="zz" x="16" y="-16" font-size="8" font-weight="700" fill="#c9d4ff">Z</text>` +
        `<text class="zz late" x="22" y="-23" font-size="6" font-weight="700" fill="#c9d4ff">z</text>`
    case 'rope':
      return `<path class="rope-up" d="M-11 -24 Q0 -82 11 -24" fill="none" stroke="#e0566f" stroke-width="1.4"/>` +
        `<path class="rope-down" d="M-11 -24 Q0 12 11 -24" fill="none" stroke="#e0566f" stroke-width="1.4" display="none"/>`
    default:
      return ''
  }
}

/** How far a napping agent sinks into the sofa so its front hides her from the waist down. */
const SOFA_DROP = 24

/** Sofa seat, arms and the rug below it, redrawn over a napping agent (absolute room coordinates). */
function sofaFront(): string {
  return [
    pixel(304, 252, 75, 11, '#72586f'), pixel(307, 252, 69, 8, '#8d6b81'), pixel(310, 257, 63, 2, '#ad8295'),
    pixel(315, 243, 54, 11, INK),
    pixel(319, 243, 46, 7, '#6d9b9c'), pixel(319, 243, 46, 1, '#83a9a7'), pixel(340, 244, 2, 6, '#547885'),
    pixel(315, 238, 5, 12, '#83a9a7'), pixel(364, 238, 5, 12, '#83a9a7')
  ].join('')
}

/** The table itself (no screen), drawn again in front of whoever sits behind it. */
function deskTable(): string {
  return [
    pixel(-27, -4, 54, 7, '#d49a69'),
    pixel(-25, 3, 50, 3, '#8f5d56'),
    pixel(-25, 6, 4, 8, '#704b50'), pixel(21, 6, 4, 8, '#704b50'),
    // Modesty panel between the legs, so a seated agent's feet stay hidden.
    pixel(-21, 6, 42, 6, '#7d5a55'), pixel(-21, 11, 42, 1, '#6a4a4e'),
    pixel(-25, -4, 50, 2, '#efb884')
  ].join('')
}

/** Pixel circle (rows of rects) for round wall things like the clock. */
function pixelDisc(cx: number, cy: number, r: number, fill: string): string {
  const out: string[] = []
  for (let dy = -r; dy <= r; dy++) {
    const half = Math.round(Math.sqrt(r * r - dy * dy))
    out.push(pixel(cx - half, cy + dy, half * 2 + 1, 1, fill))
  }
  return out.join('')
}

function pottedPlant(x: number, y: number): string {
  return [
    pixel(x + 2, y + 18, 12, 12, '#b5654a'), pixel(x + 1, y + 17, 14, 3, '#cf7b5c'), pixel(x + 3, y + 28, 10, 2, '#8f4c38'),
    pixel(x + 7, y + 6, 2, 12, '#4d7a4a'),
    pixel(x, y + 4, 7, 5, '#5f9b5a'), pixel(x + 9, y, 7, 6, '#76b36c'), pixel(x + 2, y + 10, 6, 5, '#76b36c'),
    pixel(x + 9, y + 9, 7, 5, '#5f9b5a'), pixel(x + 5, y - 3, 5, 5, '#8cc77f')
  ].join('')
}

function officeWindow(x: number): string {
  return [
    pixel(x - 3, 7, 82, 40, '#7a5440'),
    `<rect class="sky" x="${x}" y="10" width="76" height="34" fill="#8fcaf0"/>`,
    // Daytime clouds, night-time stars and moon; toggled by the clock.
    `<g class="sky-day">${pixel(x + 8, 17, 14, 4, '#ffffff')}${pixel(x + 11, 14, 8, 3, '#ffffff')}${pixel(x + 46, 24, 18, 4, '#f4fbff')}${pixel(x + 50, 21, 9, 3, '#f4fbff')}</g>`,
    `<g class="sky-night" display="none">${pixel(x + 10, 15, 1, 1, '#fff6c8')}${pixel(x + 30, 22, 1, 1, '#fff6c8')}${pixel(x + 52, 13, 1, 1, '#fff6c8')}${pixel(x + 66, 28, 1, 1, '#fff6c8')}${pixel(x + 20, 31, 1, 1, '#fff6c8')}${x > 200 ? pixelDisc(x + 58, 19, 4, '#fff1b8') + pixelDisc(x + 60, 18, 3, '#2a3a66') : ''}</g>`,
    // Distant skyline along the bottom of the glass.
    pixel(x, 36, 12, 8, '#6d86a8'), pixel(x + 14, 32, 9, 12, '#6d86a8'), pixel(x + 26, 38, 14, 6, '#6d86a8'),
    pixel(x + 44, 34, 10, 10, '#6d86a8'), pixel(x + 58, 30, 8, 14, '#6d86a8'), pixel(x + 68, 37, 8, 7, '#6d86a8'),
    `<g class="shower">${Array.from({ length: 18 }, (_, i) => pixel(x + 3 + (i * 17 % 72), 11 + (i * 7 % 25), 1, 3, '#c3dfff')).join('')}</g>`,
    pixel(x + 37, 10, 2, 34, '#7a5440'), pixel(x, 26, 76, 2, '#7a5440'),
    pixel(x - 5, 46, 86, 3, '#d3a882'), pixel(x - 5, 49, 86, 1, '#9c6f52')
  ].join('')
}

function officeRoom(): string {
  const books = ['#d9644a', '#4f86c6', '#e8b04b', '#5fa36b', '#9a6fc4', '#e07a9a', '#4fb0a8']
  const shelfRow = (y: number, seed: number) => Array.from({ length: 9 }, (_, i) => {
    const h = 7 + ((i * 7 + seed) % 3)
    return pixel(312 + i * 5, y + 9 - h, 4, h, books[(i + seed) % books.length])
  }).join('')
  return [
    // Wall: warm wallpaper with faint stripes, wood wainscot and skirting.
    pixel(0, 0, 400, 62, '#efe2cb'),
    ...Array.from({ length: 50 }, (_, i) => pixel(i * 8 + 3, 0, 2, 50, '#e8d9bf')),
    pixel(0, 0, 400, 4, '#d8c4a4'),
    pixel(0, 50, 400, 10, '#a8775a'), pixel(0, 50, 400, 2, '#c79b78'),
    ...Array.from({ length: 20 }, (_, i) => pixel(i * 20 + 10, 53, 1, 6, '#93654b')),
    pixel(0, 59, 400, 3, '#6e4a39'),
    // Wooden floor.
    '<rect y="62" width="400" height="206" fill="url(#office-floor)"/>',
    pixel(0, 62, 400, 2, '#7d5840'),
    // Kanban board with sticky notes.
    pixel(12, 9, 70, 34, '#8a8f9c'), pixel(14, 11, 66, 30, '#fbfaf5'),
    pixel(36, 13, 1, 26, '#d5d8e0'), pixel(58, 13, 1, 26, '#d5d8e0'),
    pixel(17, 13, 14, 2, '#9aa0ad'), pixel(39, 13, 14, 2, '#9aa0ad'), pixel(61, 13, 14, 2, '#9aa0ad'),
    pixel(17, 18, 8, 7, '#ffe37a'), pixel(26, 20, 8, 7, '#ff9fb2'), pixel(18, 28, 8, 7, '#9fe3e0'),
    pixel(40, 18, 8, 7, '#b9e58a'), pixel(45, 28, 8, 7, '#ffe37a'),
    pixel(62, 18, 8, 7, '#9fe3e0'), pixel(68, 27, 8, 7, '#b9e58a'),
    pixel(46, 42, 8, 2, '#5f6472'),
    // Clock showing the real time; the hands are turned in update().
    pixelDisc(97, 24, 9, '#6e4a39'), pixelDisc(97, 24, 7, '#fffaf0'),
    pixel(97, 18, 1, 2, '#6e4a39'), pixel(97, 29, 1, 2, '#6e4a39'), pixel(91, 24, 2, 1, '#6e4a39'), pixel(102, 24, 2, 1, '#6e4a39'),
    '<line class="clock-h" x1="97.5" y1="24.5" x2="97.5" y2="20.5" stroke="#2b2d42" stroke-width="1.4"/>',
    '<line class="clock-m" x1="97.5" y1="24.5" x2="97.5" y2="18" stroke="#c2410c" stroke-width="0.9"/>',
    // Two windows whose sky follows the time of day.
    officeWindow(118), officeWindow(206),
    // Bookshelf with a little plant on top.
    pixel(306, 10, 56, 38, '#7a5440'), pixel(309, 13, 50, 15, '#5c3d2e'), pixel(309, 31, 50, 14, '#5c3d2e'),
    shelfRow(18, 0), shelfRow(35, 3), pixel(306, 28, 56, 3, '#8f6449'),
    pixel(342, 3, 10, 7, '#b5654a'), pixel(344, 0, 3, 4, '#76b36c'), pixel(348, -1, 3, 5, '#5f9b5a'),
    // Hanging plant on the right wall.
    pixel(380, 4, 1, 10, '#6e4a39'), pixel(374, 14, 13, 7, '#cf7b5c'),
    pixel(372, 18, 4, 10, '#5f9b5a'), pixel(385, 18, 4, 13, '#76b36c'), pixel(378, 20, 4, 8, '#5f9b5a'),
    '<rect class="ambient" width="400" height="268" fill="#182052" opacity="0"/>',
    // Desks, each with its own shadow on the floor.
    ...ROOM.map(({ id, x }) => `<g transform="translate(${x} 112)">
      <ellipse class="lamp" cy="-10" rx="46" ry="37" fill="url(#desk-light)"/>
      ${pixel(-30, 11, 60, 5, '#7d5840')}
      ${deskTable()}${seatedWorkstation(id)}
    </g>`),
    // Floor plants at the room edges.
    pottedPlant(2, 150), pottedPlant(382, 150),
    // Pantry: tiled floor patch, counter, coffee machine and snacks.
    pixel(10, 206, 104, 60, '#d8cfbf'),
    ...Array.from({ length: 13 * 7 }, (_, i) => ((i % 13) + Math.floor(i / 13)) % 2 ? '' : pixel(10 + (i % 13) * 8, 206 + Math.floor(i / 13) * 8, 8, 8, '#e9e2d4')),
    pixel(24, 234, 56, 28, '#5c3d2e'), pixel(28, 240, 48, 18, '#8a5f48'),
    pixel(50, 242, 2, 16, '#6e4a39'), pixel(28, 233, 48, 5, '#d69a70'),
    pixel(32, 219, 22, 16, '#303047'), pixel(34, 221, 18, 5, '#9796aa'),
    pixel(36, 227, 14, 7, '#555871'), pixel(46, 222, 3, 2, '#80d8ae'),
    pixel(40, 230, 6, 4, '#f6d7ad'), pixel(61, 224, 10, 9, '#956953'),
    pixel(62, 225, 8, 3, '#d0a06d'),
    // Gym corner on a rubber mat: treadmill and a skipping mat.
    pixel(146, 218, 128, 40, '#4a4e5c'), pixel(148, 220, 124, 36, '#565b6b'),
    pixel(156, 243, 52, 4, '#25263a'), pixel(158, 236, 48, 7, '#2d2f45'), pixel(160, 236, 44, 2, '#4a4d68'),
    pixel(157, 237, 4, 5, '#5b5e7a'), pixel(203, 237, 4, 5, '#5b5e7a'),
    pixel(204, 210, 3, 27, '#6f7290'), pixel(196, 214, 11, 2, '#8a8daa'),
    pixel(200, 204, 14, 8, '#2d2f45'), pixel(202, 206, 10, 3, '#7fe0c0'),
    pixel(230, 236, 34, 7, '#4f7e6c'), pixel(230, 236, 34, 1, '#6aa48c'), pixel(230, 242, 34, 1, '#3f6658'),
    pixel(254, 224, 12, 4, '#2d2f45'), pixel(252, 223, 3, 6, '#8a8daa'), pixel(265, 223, 3, 6, '#8a8daa'),
    // Lounge rug and sofa.
    pixel(304, 233, 75, 30, '#72586f'), pixel(307, 236, 69, 24, '#8d6b81'),
    pixel(310, 257, 63, 2, '#ad8295'), pixel(315, 229, 54, 25, INK),
    pixel(319, 230, 46, 10, '#5b838d'), pixel(323, 232, 38, 2, '#83a9a7'),
    pixel(319, 241, 46, 9, '#6d9b9c'), pixel(340, 241, 2, 9, '#547885'),
    pixel(315, 238, 5, 12, '#83a9a7'), pixel(364, 238, 5, 12, '#83a9a7'),
    pixel(354, 233, 7, 7, '#d7aa80')
  ].join('')
}

/** Sky colour and day/night decorations for the windows, plus the clock hands, from local time. */
function updateRoomTime(room: HTMLElement): void {
  const now = new Date()
  const h = now.getHours()
  const m = now.getMinutes()
  const night = h >= 19 || h < 5
  const dusk = !night && (h >= 17 || h < 7)
  // Decorative showers, no location or weather requests.
  const rain = (now.getDate() + Math.floor(h / 3)) % 4 === 0
  room.toggleAttribute('data-rain', rain)
  room.querySelector('.ambient')?.setAttribute('opacity', night ? '.38' : dusk ? '.16' : rain ? '.12' : '0')
  room.querySelectorAll('.lamp').forEach((el) => el.setAttribute('opacity', night ? '.72' : dusk ? '.4' : '0'))
  room.querySelectorAll('.sky').forEach((el: any) => el.setAttribute('fill', night ? '#24345e' : rain ? '#799ab4' : dusk ? '#f2a873' : '#8fcaf0'))
  room.querySelectorAll('.sky-day').forEach((el: any) => el.setAttribute('display', night || rain ? 'none' : 'inline'))
  room.querySelectorAll('.sky-night').forEach((el: any) => el.setAttribute('display', night && !rain ? 'inline' : 'none'))
  room.querySelector('.clock-h')?.setAttribute('transform', `rotate(${(h % 12) * 30 + m * 0.5} 97.5 24.5)`)
  room.querySelector('.clock-m')?.setAttribute('transform', `rotate(${m * 6} 97.5 24.5)`)
}

function deskMood(mood: Mood): boolean {
  return mood === 'working' || mood === 'waiting'
}

function officeRoute(from: Point, to: Point): Point[] {
  const route: Point[] = []
  // Leave a desk or the window via its own aisle before crossing the room.
  // Desks sit above the aisle: walk round the side of the table, never through it.
  if (from.y < AISLE) route.push({ x: Math.min(380, from.x + DESK_SIDE), y: from.y }, { x: Math.min(380, from.x + DESK_SIDE), y: AISLE })
  if (to.y < AISLE) route.push({ x: Math.min(380, to.x + DESK_SIDE), y: AISLE }, { x: Math.min(380, to.x + DESK_SIDE), y: to.y })
  // Cross the room above the activity mats; opposite directions use different lanes.
  if (from.y >= AISLE && to.y >= AISLE && Math.abs(to.x - from.x) > 75 && Math.max(from.y, to.y) > 200) {
    const y = to.x > from.x ? 158 : 190
    route.push({ x: from.x, y }, { x: to.x, y })
  }
  route.push(to)
  return route
}

/** Pixel grid each 192x208 atlas cell is reduced to (same aspect ratio). */
const PIX_W = 36
const PIX_H = 39
const PALETTE_SIZE = 40

/** Median-cut palette over opaque RGB samples. */
function medianCut(samples: number[][], n: number): number[][] {
  let boxes = [samples]
  while (boxes.length < n) {
    let best = -1
    let bestRange = 0
    let bestCh = 0
    boxes.forEach((box, i) => {
      if (box.length < 2) return
      for (let ch = 0; ch < 3; ch++) {
        let lo = 255
        let hi = 0
        for (const p of box) { if (p[ch] < lo) lo = p[ch]; if (p[ch] > hi) hi = p[ch] }
        if (hi - lo > bestRange) { bestRange = hi - lo; best = i; bestCh = ch }
      }
    })
    if (best < 0) break
    const box = boxes[best].sort((p, q) => p[bestCh] - q[bestCh])
    const mid = box.length >> 1
    boxes.splice(best, 1, box.slice(0, mid), box.slice(mid))
  }
  return boxes.filter((b) => b.length).map((b) => [0, 1, 2].map((ch) => Math.round(b.reduce((t, p) => t + p[ch], 0) / b.length)))
}

/**
 * Turns a smooth illustrated pet atlas into pixel art: each cell is shrunk to a PIX_W x PIX_H grid
 * (with a little extra saturation and contrast), alpha is made hard, colours are snapped to a
 * per-character palette, and a dark outline is added. Returns the new atlas and frames per row.
 */
async function pixelateSheet(img: HTMLImageElement): Promise<{ url: string; counts: number[] }> {
  const cols = 8
  // Bundled sheets are the lossless output of this renderer. Custom pets use the original grid.
  const packed = img.naturalWidth === cols * PIX_W && img.naturalHeight === 9 * PIX_H
  const rows = packed ? 9 : Math.min(9, Math.floor(img.naturalHeight / CELL_H))
  const out = doc.createElement('canvas')
  out.width = cols * PIX_W
  out.height = rows * PIX_H
  const g = out.getContext('2d', { willReadFrequently: true })!
  if (packed) g.drawImage(img, 0, 0)
  else renderPixelGrid(img, g, cols, rows)
  const W = out.width
  const d = g.getImageData(0, 0, W, out.height).data
  // Frames per row: the last cell in the row with anything drawn.
  const counts: number[] = []
  for (let r = 0; r < rows; r++) {
    let n = 0
    for (let c = 0; c < cols; c++) {
      let filled = false
      for (let y = r * PIX_H; y < (r + 1) * PIX_H && !filled; y++) {
        for (let x = c * PIX_W; x < (c + 1) * PIX_W; x++) if (d[(y * W + x) * 4 + 3]) { filled = true; break }
      }
      if (filled) n = c + 1
    }
    counts.push(Math.max(1, n))
  }
  const blob: Blob = await new Promise((res) => out.toBlob((b: Blob) => res(b), 'image/png'))
  return { url: w.URL.createObjectURL(blob), counts }
}

function renderPixelGrid(img: HTMLImageElement, g: CanvasRenderingContext2D, cols: number, rows: number): void {
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = 'high'
  g.filter = 'saturate(1.35) contrast(1.18)'
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      g.drawImage(img, c * CELL_W, r * CELL_H, CELL_W, CELL_H, c * PIX_W, r * PIX_H, PIX_W, PIX_H)
    }
  }
  g.filter = 'none'
  const im = g.getImageData(0, 0, g.canvas.width, g.canvas.height)
  const d = im.data
  // Hard alpha; un-premultiply nothing (canvas data is straight alpha).
  for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i + 3] >= 120 ? 255 : 0
  // Very pale characters lose their faces when shrunk: darken their mid-tones a little.
  let sum = 0
  let cnt = 0
  for (let y = 0; y < PIX_H; y++) for (let x = 0; x < PIX_W; x++) {
    const i = (y * g.canvas.width + x) * 4
    if (d[i + 3]) { sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; cnt++ }
  }
  const mean = cnt ? sum / cnt : 128
  const gamma = mean < 185 ? 1 : 1 + (mean - 185) / 25
  if (gamma !== 1) {
    const lut = Array.from({ length: 256 }, (_, v) => Math.round(255 * Math.pow(v / 255, gamma)))
    for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i]]; d[i + 1] = lut[d[i + 1]]; d[i + 2] = lut[d[i + 2]] }
  }
  // Palette from the idle and walking rows, then snap every pixel to it.
  const samples: number[][] = []
  for (let y = 0; y < Math.min(rows, 2) * PIX_H; y++) for (let x = 0; x < g.canvas.width; x++) {
    const i = (y * g.canvas.width + x) * 4
    if (d[i + 3]) samples.push([d[i], d[i + 1], d[i + 2]])
  }
  const pal = medianCut(samples, PALETTE_SIZE)
  const cache = new Map<number, number[]>()
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]
    let best = cache.get(key)
    if (!best) {
      let bd = Infinity
      for (const p of pal) {
        const e = (p[0] - d[i]) ** 2 * 0.3 + (p[1] - d[i + 1]) ** 2 * 0.59 + (p[2] - d[i + 2]) ** 2 * 0.11
        if (e < bd) { bd = e; best = p }
      }
      cache.set(key, best!)
    }
    d[i] = best![0]; d[i + 1] = best![1]; d[i + 2] = best![2]
  }
  // Outline: an empty pixel touching the character (within the same cell) takes a dark tone of it.
  const src = new Uint8ClampedArray(d)
  const W = g.canvas.width
  for (let y = 0; y < g.canvas.height; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4
    if (src[i + 3]) continue
    const cx = Math.floor(x / PIX_W)
    const cy = Math.floor(y / PIX_H)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const xx = x + dx
      const yy = y + dy
      if (xx < 0 || yy < 0 || xx >= W || yy >= g.canvas.height) continue
      if (Math.floor(xx / PIX_W) !== cx || Math.floor(yy / PIX_H) !== cy) continue
      const j = (yy * W + xx) * 4
      if (!src[j + 3]) continue
      d[i] = src[j] * 0.3; d[i + 1] = src[j + 1] * 0.27; d[i + 2] = src[j + 2] * 0.35; d[i + 3] = 255
      break
    }
  }
  g.putImageData(im, 0, 0)
}

let petsRequested = false

function createOffice(snapshot: Snapshot) {
  const title = el('h2') as HTMLHeadingElement
  const room = el('div', { class: 'card office' }) as HTMLDivElement
  room.innerHTML = `<svg viewBox="0 0 400 268" role="group" aria-label="办公大厅">
    <defs><pattern id="office-floor" width="120" height="30" patternUnits="userSpaceOnUse" x="0" y="62">
      ${pixel(0, 0, 120, 30, '#ad8160')}
      ${pixel(0, 9, 120, 1, '#9a7152')}${pixel(0, 19, 120, 1, '#9a7152')}${pixel(0, 29, 120, 1, '#9a7152')}
      ${pixel(0, 10, 120, 9, '#a97c5b')}
      ${pixel(14, 0, 1, 9, '#9a7152')}${pixel(74, 10, 1, 9, '#9a7152')}${pixel(44, 20, 1, 9, '#9a7152')}${pixel(104, 20, 1, 9, '#9a7152')}
      ${pixel(30, 4, 9, 1, '#a57858')}${pixel(88, 14, 12, 1, '#a1755a')}${pixel(60, 24, 10, 1, '#a57858')}
    </pattern>
    <radialGradient id="desk-light"><stop stop-color="#ffdb8d"/><stop offset="1" stop-color="#ffdb8d" stop-opacity="0"/></radialGradient></defs>
    ${officeRoom()}
    ${SPOTS.map(({ kind, left, right }) => `<g class="drop-zone" data-zone="${kind}">
      <rect x="${left}" y="205" width="${right - left}" height="57" rx="5" stroke="#fff6cb" stroke-width="2" fill="#222339" fill-opacity=".66"/>
      <text x="${(left + right) / 2}" y="257" text-anchor="middle">${ACTIVITY_TEXT[kind]}</text>
    </g>`).join('')}
    ${ROOM.map(({ id }) => `<g data-agent="${id}">
      <title></title>
      <ellipse class="pet-shadow" cx="0" cy="-1" rx="15" ry="3.5" fill="#3b2618" opacity=".3"/>
      <svg class="pet" x="${-PET_W / 2}" y="${-PET_H + 4}" width="${PET_W}" height="${PET_H}" viewBox="0 0 ${CELL_W} ${CELL_H}" overflow="hidden">
        <image class="pet-sheet" width="${CELL_W * 8}" height="${CELL_H * 11}" preserveAspectRatio="none"/>
      </svg>
      <g class="prop"></g>
      <g class="sofa-front" display="none" transform="translate(-342 -236)">${sofaFront()}</g>
      <g class="desk-front" display="none" transform="translate(${-SEAT_X} 0)">${deskTable()}${seatedWorkstation(id)}</g>
      <g class="badge" display="none" transform="translate(18 -51)">
        <circle r="8"/><text text-anchor="middle" y="4"></text>
      </g>
      <g class="chat" display="none" pointer-events="none">
        ${pixel(-10, -72, 20, 11, '#fff7dc')}${pixel(-5, -62, 4, 4, '#fff7dc')}
        ${[-6, -1, 4].map(x => pixel(x, -68, 2, 2, INK)).join('')}
      </g>
      <path class="struggle" display="none" pointer-events="none" stroke="#fff4b8" stroke-width="2.5" stroke-linecap="round"
        d="M-22 -41l-5 -3 M-20 -46l-3 -5 M22 -41l5 -3 M20 -46l3 -5"/>
      <path class="greeting" display="none" pointer-events="none" fill="#ff5378" stroke="#fff" stroke-width="1"
        d="M-6 -4h4v2h4v-2h4v2h2v5h-2v2h-2v2h-2v2h-4v-2h-2v-2h-2v-2h-2v-5h2Z"/>
      <rect class="pet-focus" x="${-PET_W / 2}" y="${-PET_H + 4}" width="${PET_W}" height="${PET_H}" rx="8" fill="none" pointer-events="none"/>
      <text class="pet-missing" y="-20" text-anchor="middle" font-size="7" fill="#fff" display="none">未找到形象</text>
    </g>`).join('')}
  </svg>`
  const collapse = el('button', { class: 'flat', 'aria-expanded': true, onclick: () => {
    room.hidden = !room.hidden
    compact.hidden = room.hidden
    collapse.textContent = room.hidden ? '展开 ▾' : '收起 ▴'
    collapse.setAttribute('aria-expanded', String(!room.hidden))
    if (!room.hidden) paint()
    syncAnimation()
  } }, '收起 ▴')
  const compact = el('button', { class: 'flat', 'aria-pressed': false, onclick: () => {
    const small = room.classList.toggle('compact')
    compact.textContent = small ? '标准' : '紧凑'
    compact.setAttribute('aria-pressed', String(small))
  } }, '紧凑')
  const node = el('div', {}, el('div', { class: 'section' }, title,
    el('div', { class: 'group' }, compact, collapse)), room)
  const reduced = w.matchMedia('(prefers-reduced-motion: reduce)') as MediaQueryList
  const agents = ROOM.map(({ id, x, rest, stops }, index) => {
    const group = room.querySelector(`[data-agent="${id}"]`) as SVGGElement
    group.setAttribute('role', 'button')
    group.setAttribute('tabindex', '0')
    group.setAttribute('aria-label', NAMES[id] + ' 今日用量')
    const showDetails = () => {
      const agent = agents[index]
      if (!reduced.matches) {
        agent.cheer = agent.waveStart >= 0
        agent.waveStart = elapsed
      }
      selected = id
      focusNote = ''
      doc.getElementById('live').replaceWith(live(current!))
    }
    group.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary || drag) return
      drag = { agent: agents[index], pointer: event.pointerId, x: event.clientX, y: event.clientY, held: false }
    })
    group.addEventListener('click', showDetails)
    group.addEventListener('pointerenter', () => { group.dataset.hovered = '1' })
    group.addEventListener('pointerleave', () => { delete group.dataset.hovered })
    group.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault()
        showDetails()
      }
    })
    group.addEventListener('dblclick', () => {
      const targets = current!.live.filter((l) => agentKey(l.agent) === id && l.terminalId)
      if (targets.length === 1) return void focusTerminal(targets[0].terminalId!)
      focusNote = targets.length ? '请选择下方要定位的终端' : '当前没有可定位的终端'
      render()
    })
    const desk = { x: x + SEAT_X, y: DESK_Y }
    const { mood } = moodOf(snapshot, id)
    return {
      id, desk, rest, stops, group, mood,
      position: { ...(deskMood(mood) ? desk : rest) },
      route: [] as Point[], pause: 1.6 + 0.75 * index, stop: -1, direction: 'down' as Direction,
      facing: (index % 2 ? 'left' : 'right') as 'left' | 'right', walked: 0,
      landing: null as { floor: number; speed: number } | null,
      chat: group.querySelector('.chat')!, chattingUntil: 0,
      heart: group.querySelector('.greeting')!, waveStart: -1, cheer: false,
      flourish: -1, flourishStart: 0, counts: [] as number[], cell: '',
      badge: group.querySelector('.badge')!, warning: 0, finishedUntil: 0, usage: '',
      tip: group.querySelector('title')!,
      pet: group.querySelector('svg.pet') as SVGSVGElement,
      sheet: group.querySelector('image.pet-sheet') as SVGImageElement,
      missing: group.querySelector('.pet-missing') as SVGTextElement,
      front: group.querySelector('.desk-front') as SVGGElement,
      shadow: group.querySelector('.pet-shadow') as SVGEllipseElement,
      seated: false,
      spot: null as typeof SPOTS[number] | null, activity: null as Activity | null, pending: false,
      lastSpot: false, propKey: '', statusKey: '',
      prop: group.querySelector('.prop') as SVGGElement,
      sofa: group.querySelector('.sofa-front') as SVGGElement, onSofa: false,
      task: null as string | null
    }
  })
  let animation = 0
  let previous: number | undefined
  let elapsed = 0

  type Character = typeof agents[number]
  let drag: { agent: Character; pointer: number; x: number; y: number; held: boolean } | null = null
  const scene = room.querySelector('svg')!

  const zones = SPOTS.map(spot => ({ spot, node: scene.querySelector(`[data-zone="${spot.kind}"]`)! }))
  function dropAt(point: Point) {
    return zones.find(({ spot }) => point.y >= 205 && point.y <= 262 && point.x >= spot.left && point.x <= spot.right)
  }

  scene.addEventListener('click', (event) => {
    if ((event.target as Element).closest('[data-agent]')) return
    const agent = agents.find(a => a.id === selected)
    const matrix = scene.getScreenCTM()
    if (!agent || !matrix || agent.landing || drag || deskMood(agent.mood)) return
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    if (point.y < AISLE || point.y > 204) return
    const target = freeFloor(agent, { x: Math.max(30, Math.min(370, point.x)), y: point.y })
    leaveSpot(agent)
    agent.route = officeRoute(agent.position, target)
    agent.pause = 5
    if (reduced.matches) {
      agent.position = target
      agent.route = []
      paint()
    }
  })

  doc.addEventListener('pointermove', (event: PointerEvent) => {
    if (!drag || drag.pointer !== event.pointerId) return
    if (!(event.buttons & 1)) return release()
    const matrix = scene.getScreenCTM()
    if (!matrix) return
    const a = drag.agent
    if (!drag.held) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return
      // Capture on the stable room, not the sprite that moves in the SVG draw order.
      room.setPointerCapture(event.pointerId)
      drag.held = true
      room.classList.add('carrying')
      a.group.dataset.held = 'true'
      leaveSpot(a)
      a.route = []
      a.landing = null
      a.waveStart = a.flourish = -1
      a.heart.setAttribute('display', 'none')
    }
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse())
    const over = dropAt(point)
    for (const zone of zones) {
      const free = !deskMood(a.mood) && !zone.spot.taken
      zone.node.toggleAttribute('data-free', free)
      zone.node.toggleAttribute('data-over', free && zone === over)
    }
    a.position = { x: Math.max(34, Math.min(366, point.x)), y: Math.max(65, Math.min(199, point.y + 43)) }
    if (reduced.matches) paint()
  })

  function release(event?: PointerEvent): void {
    if (!drag || (event && event.pointerId !== drag.pointer)) return
    const { agent, held, pointer } = drag
    drag = null
    if (!held) return
    if (room.hasPointerCapture(pointer)) room.releasePointerCapture(pointer)
    room.classList.remove('carrying')
    delete agent.group.dataset.held
    agent.pet.removeAttribute('transform')
    const matrix = scene.getScreenCTM()
    const spot = event?.type === 'pointerup' && matrix && !deskMood(agent.mood)
      ? dropAt(new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()))?.spot : null
    for (const { node } of zones) {
      node.removeAttribute('data-free')
      node.removeAttribute('data-over')
    }
    if (spot && !spot.taken) {
      spot.taken = agent.id
      agent.spot = spot
      agent.position.x = spot.x
      agent.landing = { floor: spot.y, speed: 0 }
    } else {
      const target = freeFloor(agent, { x: agent.position.x, y: Math.max(AISLE + 18, Math.min(199, agent.position.y + 22)) })
      agent.position.x = target.x
      agent.landing = { floor: target.y, speed: 0 }
    }
    if (reduced.matches) {
      land(agent)
      paint()
    }
  }

  function land(agent: Character): void {
    agent.position.y = agent.landing!.floor
    agent.landing = null
    agent.pause = 3
    if (deskMood(agent.mood)) {
      leaveSpot(agent)
      if (reduced.matches) agent.position = { ...agent.desk }
      else agent.route = officeRoute(agent.position, agent.desk)
    } else if (agent.spot) {
      agent.activity = agent.spot.kind
      agent.lastSpot = true
      agent.pause = 12
    } else greetNearby(agent)
  }

  doc.addEventListener('pointerup', release)
  doc.addEventListener('pointercancel', release)
  room.addEventListener('lostpointercapture', release)
  w.addEventListener('blur', () => release())

  function leaveSpot(agent: typeof agents[number]): void {
    if (agent.spot && agent.spot.taken === agent.id) agent.spot.taken = null
    agent.chattingUntil = 0
    agent.spot = null
    agent.activity = null
    agent.pending = false
  }

  function takeSpot(agent: typeof agents[number]): typeof SPOTS[number] | null {
    const free = zones.filter(({ spot, node }) => !spot.taken && !node.hasAttribute('data-over'))
    if (!free.length) return null
    const sp = free[Math.floor(Math.random() * free.length)].spot
    sp.taken = agent.id
    agent.spot = sp
    return sp
  }

  for (const agent of agents) {
    if (deskMood(agent.mood)) continue
    const sp = takeSpot(agent)
    if (!sp) continue
    agent.position = { x: sp.x, y: sp.y }
    agent.activity = sp.kind
    agent.lastSpot = true
    agent.pause = 6 + Math.random() * 8
  }

  function statusText(agent: typeof agents[number]): string {
    if (deskMood(agent.mood)) return MOOD_TEXT[agent.mood]
    if (agent.chattingUntil > elapsed) return '聊天中'
    if (agent.activity) return ACTIVITY_TEXT[agent.activity]
    return agent.route.length ? '溜达中' : MOOD_TEXT.idle
  }

  async function loadPets(): Promise<void> {
    if (petsRequested) return
    petsRequested = true
    try {
      const pets = await orca.plugin.request('pets.get', {}, { timeoutMs: 60000 })
      for (const agent of agents) {
        const pet = pets?.[agent.id]
        if (!pet?.size) {
          agent.missing.setAttribute('display', 'inline')
          agent.missing.textContent = `未找到形象 ${pet?.id ?? ''}`
          continue
        }
        const parts: string[] = []
        let offset: number | null = 0
        while (offset !== null) {
          const piece: { data: string; next: number | null } = await orca.plugin.request('pets.chunk', { agent: agent.id, offset }, { timeoutMs: 30000 })
          parts.push(w.atob(piece.data))
          offset = piece.next
        }
        const bin = parts.join('')
        const bytes = new Uint8Array(bin.length)
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
        const url = w.URL.createObjectURL(new w.Blob([bytes], { type: pet.mime }))
        const img = new w.Image() as HTMLImageElement
        img.onload = async () => {
          const pix = await pixelateSheet(img)
          w.URL.revokeObjectURL(url)
          agent.counts = pix.counts
          // The small atlas is stretched over the original cell grid and drawn with hard pixels.
          agent.sheet.setAttribute('width', String(CELL_W * 8))
          agent.sheet.setAttribute('height', String(CELL_H * pix.counts.length))
          agent.sheet.setAttribute('href', pix.url)
          agent.cell = ''
          paint()
        }
        img.onerror = () => {
          agent.missing.setAttribute('display', 'inline')
          agent.missing.textContent = `形象加载失败 ${pet.id}`
          console.error('agent-usage: pet image failed', pet.id)
        }
        img.src = url
        agent.tip.setAttribute('data-pet', pet.name)
      }
    } catch (e: any) {
      petsRequested = false
      console.error('agent-usage: pets.get failed', e?.message ?? e)
      for (const agent of agents) {
        agent.missing.setAttribute('display', 'inline')
        agent.missing.textContent = `读取形象失败：${String(e?.message ?? e).slice(0, 40)}`
      }
    }
  }

  function cellFor(agent: typeof agents[number]): [number, number] {
    const walking = agent.route.length > 0
    let row: number
    let frame: number
    const count = (r: number) => agent.counts[r] ?? 6
    if (agent.group.dataset.held || agent.landing) {
      row = ROW.jumping
      frame = Math.floor(elapsed * 12) % count(row)
    } else if (agent.waveStart >= 0) {
      row = agent.cheer ? ROW.jumping : ROW.waving
      frame = Math.floor((elapsed - agent.waveStart) * 1000 / FRAME_MS[row]) % count(row)
    } else if (agent.chattingUntil > elapsed) {
      row = ROW.waving
      frame = Math.floor(elapsed * 6) % count(row)
    } else if (agent.finishedUntil > elapsed && !reduced.matches) {
      row = ROW.jumping
      frame = Math.floor(elapsed * 1000 / FRAME_MS[row]) % count(row)
    } else if (walking) {
      row = agent.facing === 'left' ? ROW.runLeft : ROW.runRight
      frame = Math.floor(agent.walked / 4) % count(row)
    } else if (agent.mood === 'working' || agent.mood === 'waiting') {
      row = agent.mood === 'working' ? ROW.working : ROW.waiting
      frame = Math.floor(elapsed * 1000 / FRAME_MS[row]) % count(row)
    } else if (agent.activity === 'treadmill') {
      row = ROW.runRight
      frame = Math.floor(elapsed * 1000 / FRAME_MS[row]) % count(row)
    } else if (agent.activity === 'rope') {
      row = ROW.jumping
      frame = Math.floor(elapsed * 1000 / FRAME_MS[row]) % count(row)
    } else if (agent.activity === 'nap') {
      row = ROW.idle
      frame = 0
    } else if (agent.flourish >= 0) {
      row = agent.flourish
      const n = Math.floor((elapsed - agent.flourishStart) * 1000 / FRAME_MS[row])
      if (n >= count(row) * 2) {
        agent.flourish = -1
        row = ROW.idle
        frame = Math.floor(elapsed * 1000 / FRAME_MS[row]) % count(row)
      } else frame = n % count(row)
    } else {
      row = ROW.idle
      frame = Math.floor(elapsed * 1000 / FRAME_MS[row]) % count(row)
    }
    if (reduced.matches) frame = 0
    return [row, frame]
  }

  function paint(): void {
    for (const agent of agents) {
      const { x, y } = agent.position
      const walking = agent.route.length > 0
      const held = !!agent.group.dataset.held
      const atDesk = deskMood(agent.mood) && !walking && !held && !agent.landing
      if (held && !reduced.matches) {
        const angle = Math.round(14 * Math.sin(elapsed * 18))
        agent.pet.setAttribute('transform', `rotate(${angle} 0 -43)`)
      }
      agent.group.setAttribute('transform', `translate(${Math.round(x)} ${Math.round(y)})`)
      if (atDesk !== agent.seated) {
        agent.seated = atDesk
        agent.front.toggleAttribute('data-active', atDesk)
        agent.front.setAttribute('display', atDesk ? 'inline' : 'none')
        // Sink her a little so the tabletop hides her legs; the floor shadow would sit on the table.
        agent.pet.setAttribute('y', String(-PET_H + 4 + (atDesk ? SEAT_DROP : 0)))
        agent.shadow.setAttribute('display', atDesk ? 'none' : 'inline')
      }
      const napping = !walking && agent.activity === 'nap'
      if (agent.waveStart >= 0) {
        const progress = (elapsed - agent.waveStart) / 1.2
        if (progress >= 1 || reduced.matches) {
          agent.waveStart = -1
          agent.heart.setAttribute('display', 'none')
        } else {
          agent.heart.setAttribute('display', 'inline')
          agent.heart.setAttribute('transform', `translate(-19 ${-46 - Math.round(progress * 18)})`)
          agent.heart.setAttribute('opacity', String(Math.min(1, (1 - progress) * 4)))
        }
      }
      const chatting = agent.chattingUntil > elapsed && agent.waveStart < 0
      if (agent.chat.getAttribute('display') !== (chatting ? 'inline' : 'none'))
        agent.chat.setAttribute('display', chatting ? 'inline' : 'none')
      const [row, frame] = cellFor(agent)
      if (napping !== agent.onSofa) {
        agent.onSofa = napping
        agent.sofa.setAttribute('display', napping ? 'inline' : 'none')
        agent.shadow.setAttribute('display', napping ? 'none' : 'inline')
      }
      if (!atDesk) agent.pet.setAttribute('y', String(-PET_H + 4 + (napping ? SOFA_DROP : 0)))
      const propKey = agent.waveStart >= 0 || agent.route.length ? '' : (agent.activity ?? '')
      if (propKey !== agent.propKey) {
        agent.prop.innerHTML = activityProp((propKey || null) as Activity | null, COLORS[agent.id])
        agent.propKey = propKey
      }
      if (propKey === 'rope') {
        // Rope over her head on the way up, under her feet as she lands.
        const up = frame < Math.ceil((agent.counts[ROW.jumping] ?? 5) / 2)
        agent.prop.querySelector('.rope-up')?.setAttribute('display', up ? 'inline' : 'none')
        agent.prop.querySelector('.rope-down')?.setAttribute('display', up ? 'none' : 'inline')
      }
      const finished = agent.finishedUntil > elapsed && !reduced.matches
      const mark = finished ? '✓' : agent.warning ? '!' : agent.mood === 'waiting' ? '?' : ''
      if (agent.badge.getAttribute('data-mark') !== mark) {
        agent.badge.setAttribute('data-mark', mark)
        agent.badge.querySelector('text')!.textContent = mark
        agent.badge.setAttribute('display', mark ? 'inline' : 'none')
      }
      if (mark) agent.badge.setAttribute('fill', finished ? '#10a37f' : mark === '?' ? '#426dc6' : agent.warning >= 95 ? '#e34c50' : '#cb8500')
      const statusKey = statusText(agent)
      if (statusKey !== agent.statusKey) {
        const pet = agent.tip.getAttribute('data-pet')
        agent.tip.textContent = [NAMES[agent.id], statusKey, agent.usage, agent.task, pet ? `形象：${pet}` : null].filter(Boolean).join(' · ')
        agent.statusKey = statusKey
      }
      const cell = `${frame * CELL_W} ${row * CELL_H}`
      if (cell !== agent.cell) {
        agent.pet.setAttribute('viewBox', `${cell} ${CELL_W} ${CELL_H}`)
        agent.cell = cell
      }
    }
    // Draw nearer characters (lower on screen) on top.
    const svg = room.querySelector('svg')!
    const depth = (a: Character) => a.group.dataset.held ? 300 : a.position.y
    const sorted = [...agents].sort((a, b) => depth(b) - depth(a))
    let next: Element | null = null
    for (const { group } of sorted) {
      if (group.nextElementSibling !== next) svg.insertBefore(group, next)
      next = group
    }
  }

  // Reserve destinations as well as occupied spots, so simultaneous walks don't end on top of each other.
  function freeFloor(agent: Character, target: Point): Point {
    const occupied = agents.filter(a => a !== agent && !a.group.dataset.held).map(a =>
      a.spot ?? a.route[a.route.length - 1] ?? { x: a.position.x, y: a.landing?.floor ?? a.position.y })
    for (let step = 0; step <= 14; step++) {
      const x = target.x + Math.ceil(step / 2) * (step % 2 ? 46 : -46)
      if (x >= 30 && x <= 370 && occupied.every(p => Math.abs(p.x - x) >= 42 || Math.abs(p.y - target.y) >= 45))
        return { x, y: target.y }
    }
    return agent.rest
  }

  function greetNearby(agent: Character): void {
    if (reduced.matches) return
    const friend = agents.find(a => a !== agent && !a.spot && !a.landing && !a.route.length && !deskMood(a.mood)
      && !a.group.dataset.held && a.chattingUntil <= elapsed && Math.abs(a.position.y - agent.position.y) < 25
      && Math.abs(a.position.x - agent.position.x) <= 68)
    if (!friend) return
    for (const a of [agent, friend]) {
      a.chattingUntil = elapsed + 2.5
      a.pause = Math.max(a.pause, 3)
      a.flourish = -1
    }
  }

  function advance(agent: typeof agents[number], dt: number): void {
    if (!agent.route.length && !deskMood(agent.mood)) {
      agent.pause -= dt
      if (agent.pause <= 0) {
        leaveSpot(agent)
        agent.flourish = -1
        // After an activity, half the time just wander; after wandering, usually go do something.
        const sp = Math.random() < (agent.lastSpot ? 0.5 : 0.85) ? takeSpot(agent) : null
        let target: Point
        if (sp) {
          target = { x: sp.x, y: sp.y }
          agent.pending = true
        } else {
          agent.stop = (agent.stop + 1) % (agent.stops.length + 2)
          target = [...agent.stops, agent.rest, {
            x: agent.desk.x + Math.round(Math.random() * 30 - 15),
            y: Math.max(170, agent.rest.y - Math.round(Math.random() * 14))
          }][agent.stop]
        }
        if (!sp) {
          const friend = agents.find(a => a !== agent && !a.spot && !a.route.length && !a.landing
            && !deskMood(a.mood) && !a.group.dataset.held && a.chattingUntil <= elapsed)
          if (friend && Math.random() < .4) {
            const { x, y } = friend.position
            target = { x: x + (x > 200 ? -52 : 52), y }
            friend.pause = Math.max(friend.pause, Math.hypot(target.x - agent.position.x, y - agent.position.y) / 32 + 1)
          }
          target = freeFloor(agent, target)
        }
        agent.route = officeRoute(agent.position, target)
        // Sidestep a stationary character blocking a horizontal walk.
        const from = agent.position
        if (agent.route.length === 1 && Math.abs(target.x - from.x) > 60) {
          const blocker = agents.find(a => a !== agent && !a.route.length && !a.group.dataset.held &&
            (a.position.x - from.x) * (a.position.x - target.x) < 0 &&
            Math.abs(a.position.y - (from.y + (target.y - from.y) * (a.position.x - from.x) / (target.x - from.x))) < 38)
          if (blocker) {
            const y = blocker.position.y > 175 ? AISLE : 201
            agent.route.unshift({ x: from.x, y }, { x: target.x, y })
          }
        }
        agent.pause = 3 + Math.random() * 3
      }
    }
    let remaining = dt * 32
    const wasWalking = agent.route.length > 0
    while (agent.route.length && remaining > 0) {
      const target = agent.route[0]
      const dx = target.x - agent.position.x
      const dy = target.y - agent.position.y
      const distance = Math.hypot(dx, dy)
      if (distance > 0) {
        agent.direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : (dy < 0 ? 'up' : 'down')
        if (Math.abs(dx) > 0.5) agent.facing = dx < 0 ? 'left' : 'right'
      }
      if (distance <= remaining) {
        agent.position = { ...target }
        agent.route.shift()
        remaining -= distance
        agent.walked += distance
      } else {
        agent.position.x += dx * remaining / distance
        agent.position.y += dy * remaining / distance
        agent.walked += remaining
        remaining = 0
      }
    }
    if (wasWalking && !agent.route.length && !deskMood(agent.mood)) {
      if (agent.pending && agent.spot) {
        // Arrived at an activity spot: stay a while.
        agent.activity = agent.spot.kind
        agent.pending = false
        agent.lastSpot = true
        agent.pause = 8 + Math.random() * 7
      } else {
        // Arriving somewhere while wandering: now and then wave, hop or cheer.
        agent.lastSpot = false
        greetNearby(agent)
        if (agent.chattingUntil <= elapsed && Math.random() < 0.6) {
          agent.flourish = FLOURISH[Math.floor(Math.random() * FLOURISH.length)]
          agent.flourishStart = elapsed
        }
      }
    }
  }

  function frame(now: number): void {
    const dt = previous === undefined ? 0 : Math.min((now - previous) / 1000, 0.05)
    previous = now
    elapsed += dt
    for (const agent of agents) {
      if (drag?.agent === agent) continue
      if (agent.landing) {
        agent.landing.speed += 1550 * dt
        agent.position.y += agent.landing.speed * dt
        if (agent.position.y >= agent.landing.floor) land(agent)
      } else if (agent.waveStart < 0 && (!agent.group.dataset.hovered || agent.route.length)) advance(agent, dt)
    }
    paint()
    animation = w.requestAnimationFrame(frame)
  }

  function syncAnimation(): void {
    if (doc.hidden || room.hidden || reduced.matches) {
      if (animation) w.cancelAnimationFrame(animation)
      animation = 0
      previous = undefined
    } else if (!animation) {
      animation = w.requestAnimationFrame(frame)
    }
  }

  function placeStatically(): void {
    for (const agent of agents) {
      if (agent.group.dataset.held) continue
      agent.chattingUntil = 0
      agent.landing = null
      agent.route = []
      if (deskMood(agent.mood)) {
        leaveSpot(agent)
        agent.position = { ...agent.desk }
      } else if (agent.spot) {
        agent.position = { x: agent.spot.x, y: agent.spot.y }
        agent.activity = agent.spot.kind
      } else {
        agent.position = { ...agent.rest }
      }
    }
  }

  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) release()
    syncAnimation()
  })
  reduced.addEventListener('change', () => {
    if (reduced.matches) {
      release()
      placeStatically()
    }
    paint()
    syncAnimation()
  })
  void loadPets()

  return {
    node,
    update(s: Snapshot): void {
      let busy = 0
      for (const agent of agents) {
        const { mood, task } = moodOf(s, agent.id)
        const q = s.quotas[agent.id as AgentId]
        const high = Math.max(q?.session?.usedPercent ?? 0, q?.weekly?.usedPercent ?? 0)
        agent.warning = high >= Math.min(s.warnAt, 95) ? high : 0
        const usage = s.agents.find((a) => a.id === agent.id)!
        agent.usage = ['今日 ' + fmtTokens(usage.today.total) + ' Token',
          q?.session && '5 小时 ' + Math.round(q.session.usedPercent) + '%',
          q?.weekly && '每周 ' + Math.round(q.weekly.usedPercent) + '%'].filter(Boolean).join(' · ')
        agent.statusKey = ''
        if (mood === 'working') busy++
        if (mood !== 'idle') agent.finishedUntil = 0
        else if (agent.mood !== 'idle' && !reduced.matches && !room.hidden && s.completed.some((name) => agentKey(name) === agent.id))
          agent.finishedUntil = elapsed + 1.6
        if (!agent.group.dataset.held && !agent.landing && deskMood(mood) !== deskMood(agent.mood)) {
          leaveSpot(agent)
          agent.route = officeRoute(agent.position, deskMood(mood) ? agent.desk : agent.rest)
          agent.flourish = -1
          agent.pause = 3
        }
        agent.mood = mood
        if (task !== agent.task) {
          agent.task = task
          agent.statusKey = ''
        }
      }
      if (reduced.matches && agents.some(a => a.route.length)) placeStatically()
      title.textContent = busy ? '像素办公室 · ' + busy + ' 位工作中' : '像素办公室'
      updateRoomTime(room)
      paint()
      syncAnimation()
    }
  }
}

let officeScene: ReturnType<typeof createOffice> | undefined

function office(s: Snapshot): HTMLElement {
  officeScene ??= createOffice(s)
  officeScene.update(s)
  return officeScene.node
}

function render(): void {
  const root = doc.getElementById('app')
  // Keep the room attached so a usage refresh cannot interrupt pointer capture.
  for (const child of [...root.children]) if (child !== officeScene?.node) child.remove()
  const header = el('div', { class: 'top' },
    el('h1', {}, '代理用量'),
    el('div', { style: 'display:flex;align-items:center;gap:6px' },
      current ? el('span', { class: 'muted' }, `更新于 ${ago(current.updatedAt)}`) : null,
      el('button', { title: '切换美元和人民币', onclick: () => { cny = !cny; render() } }, cny ? 'CNY' : 'USD'),
      el('button', { onclick: () => load(true) }, '刷新')))
  root.prepend(header)
  if (!current) {
    root.append(el('div', { class: 'muted', style: 'margin-top:16px' }, '正在读取各代理的记录…'))
    return
  }
  header.after(summary(current))
  const scene = office(current)
  if (!scene.isConnected) root.append(scene)
  root.append(live(current), quotas(current), today(current), chart(current))
}

async function load(force = false): Promise<void> {
  try {
    current = await orca.plugin.request('usage.get', { force }, { timeoutMs: 120000 })
  } catch (e: any) {
    const root = doc.getElementById('app')
    root.append(el('div', { class: 'note err' }, `读取失败：${e?.message ?? e}`))
    return
  }
  render()
}

const style = doc.createElement('style')
style.textContent = css
doc.head.append(style)
const app = doc.createElement('div')
app.id = 'app'
doc.body.append(app)
render()
orca.plugin.on('usage.changed', (s: Snapshot) => {
  current = s
  render()
})
void load()
setInterval(render, 60_000)
