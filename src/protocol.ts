// The panel <-> worker contract, declared once.
export {}

export type AgentId = 'claude' | 'codex' | 'opencode' | 'dsh'

export interface QuotaWindow {
  usedPercent: number
  resetsAt: number | null
  windowMinutes: number
}

export interface AgentQuota {
  session: QuotaWindow | null
  weekly: QuotaWindow | null
  plan?: string | null
  error?: string | null
  /** The login expired; any windows are the last ones read before that. */
  expired?: boolean
  /** When Orca read the windows. */
  readAt?: number | null
}

export interface DayUsage {
  /** Local date, YYYY-MM-DD. */
  date: string
  tokens: number
  /** USD; null when no price is known for anything used that day. */
  cost: number | null
}

export interface AgentUsage {
  id: AgentId
  label: string
  today: {
    input: number
    output: number
    cacheRead: number
    cacheWrite: number
    total: number
    cost: number | null
    /** True when cost is the real billed amount, not an estimate. */
    costIsActual: boolean
  }
  /** Oldest first, one entry per day for the last `days` days. */
  history: DayUsage[]
  models: { model: string; tokens: number }[]
  note?: string | null
}

export interface LiveAgent {
  terminalId: string | null
  workspace: string
  agent: string | null
  title: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  since: number
  task: string | null
}

export interface Snapshot {
  updatedAt: number
  quotas: Partial<Record<AgentId, AgentQuota>>
  agents: AgentUsage[]
  live: LiveAgent[]
  completed: string[]
  cnyPerUsd: number
  warnAt: number
  todayCost: number
  todayCostPartial: boolean
}

/** A Codex-format desktop pet (pet.json + sprite atlas) used as an agent's office character. */
export interface PetSheet {
  id: string
  name: string
  /** Atlas MIME type and byte size; size 0 when the pet is not installed. Atlas: 8 columns of 192x208 cells. */
  mime: string
  size: number
}

declare module 'orca' {
  interface PluginRequests {
    'usage.get': { input: { force?: boolean }; output: Snapshot }
    'terminal.focus': { input: { terminalId: string }; output: { focused: boolean } }
    'pets.get': { input: Record<string, never>; output: Record<string, PetSheet> }
    /** One base64 slice of an agent's atlas; requests answer at most 1 MiB, so atlases come in pieces. */
    'pets.chunk': { input: { agent: string; offset: number }; output: { data: string; next: number | null } }
  }
  interface PluginPanelEvents {
    'usage.changed': Snapshot
  }
}
