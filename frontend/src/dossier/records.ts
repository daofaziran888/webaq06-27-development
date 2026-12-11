import type { EntryRow } from '@/data/types'
import { hasReportContent } from './content'

export const evidenceKinds = {
  indicator: { label: '指标采集', title: '指标名称', detail: '当前数值' },
  alert: { label: '预警信号', title: '指标名称', detail: '当前状态' },
  measure: { label: '处置措施', title: '措施内容', detail: '执行期限' },
  review: { label: '复核结论', title: '复核意见', detail: '复核日期' },
  stress: { label: '压力测试', title: '测试场景', detail: '模拟结果' },
  history: { label: '历史追溯', title: '追溯期间', detail: '数据快照' },
  track: { label: '跟踪整改', title: '整改事项', detail: '当前进展' },
  handover: { label: '任务交接', title: '接手分析师', detail: '交接编号' },
} as const

export type EvidenceKind = keyof typeof evidenceKinds

/** 证据来源形态：业务记录行、暂无正式来源的现场说明、后补正式处置、同名待核对件。 */
export type SectionOrigin = 'business-record' | 'field-temp' | 'formal-supplement' | 'same-name'

export type Section = {
  id: string
  kind: EvidenceKind
  /** 对应的业务记录 id；现场临时接办的说明没有正式来源，为 null。 */
  source: number | null
  title: string
  body: string
  audience: 'public' | 'review'
  decision: 'pending' | 'accepted' | 'returned'
  origin?: SectionOrigin
  /** 来源出处的人类可读编号（业务记录 id / 临时凭据号 / 正式条目号）。 */
  sourceRef?: string
  /** 现场说明名称，用于同名材料核对。 */
  docName?: string
  /** 原临时凭据编号。 */
  credential?: string
  /** 同一次现场操作编号。 */
  operation?: string
  /** 确认本段获准的复核人。 */
  reviewer?: string
  /** 该获准段实际确认的适用范围。 */
  scope?: string
  confirmedAt?: string
  /** 仅内阅的内部说明，任何公开独立文件都不得渲染。 */
  internalNote?: string
  createdAt?: string
  /** 衔接裁决中未被采用、不得进入后续公开签发的段（仍保留在内阅列表）。 */
  withheld?: boolean
  withheldReason?: string
  /** 该段被采用签发的版次。 */
  issuedInEdition?: number
}

export type EditionKind = 'standard' | 'temporary' | 'linked'

/** 两条互斥获准段的采用路径：沿原说明接续 / 另受理正式处置。 */
export type LinkMode = 'continue-temp' | 'separate-formal'
export type LinkStatus = 'supervisor-confirmed' | 'issued'

export type OutboundState = {
  submittedBy: string | null
  submittedAt: string | null
  pickupBy: string | null
  pickupAt: string | null
}

export type CredentialVerdict = {
  credential: string
  mode: LinkMode | null
  /** 持原临时凭据能否继续办理正式停看护。 */
  formalStopCare: boolean
  /** 是否与本次获准新件属同一办理。 */
  sameProcessing: boolean
  editionNumber: number | null
  archivedTempEditionNumber: number | null
  message: string
}

export type LinkEvent = { at: string; actor: string; action: string; detail?: string }

/** 一次「停止看护」处置的两份材料衔接裁决，每份报告至多一条有效衔接。 */
export type DispositionLink = {
  id: string
  report: string
  operation: string
  tempSectionId: string
  formalSectionId: string
  /** 检出的未经确认同名现场说明，只核对、不入选。 */
  sameNameSectionIds: string[]
  supervisor: string
  supervisorConfirmedAt: string | null
  mode: LinkMode | null
  chosenSectionId: string | null
  status: LinkStatus
  editionNumber: number | null
  outbound: OutboundState
  reviewWindowClosedAt: string | null
  credentialCheck: CredentialVerdict | null
  events: LinkEvent[]
}

export type Edition = {
  number: number
  sections: Section[]
  state: 'issued' | 'archived'
  kind?: EditionKind
  credential?: string
  sourceRef?: string
  label?: string
  mode?: LinkMode
  operation?: string
  createdAt?: string
}

export type Dossier = {
  sectionList: Section[]
  editions: Edition[]
  sequence: number
  link?: DispositionLink | null
}

const key = 'risk-report-desk:dossiers'

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return `id-${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 10)}`
}

export function nowIso(): string {
  return new Date().toISOString()
}

export function formatDateTime(value?: string | null): string {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  })
}

function readRecords(): Record<string, Dossier> {
  try {
    const records: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (records && typeof records === 'object' && !Array.isArray(records)) return records as Record<string, Dossier>
  } catch {
    // Unreadable storage is handled as an empty collection.
  }
  return {}
}

export function readDossier(report: string): Dossier {
  const records = readRecords()
  const dossier = Object.prototype.hasOwnProperty.call(records, report) ? records[report] : undefined
  if (dossier && Array.isArray(dossier.sectionList) && Array.isArray(dossier.editions) && Number.isSafeInteger(dossier.sequence)) {
    return { sectionList: dossier.sectionList, editions: dossier.editions, sequence: dossier.sequence, link: dossier.link ?? null }
  }
  return { sectionList: [], editions: [], sequence: 0, link: null }
}

export function saveDossier(report: string, dossier: Dossier): void {
  const records = readRecords()
  Object.defineProperty(records, report, { value: dossier, enumerable: true, configurable: true })
  localStorage.setItem(key, JSON.stringify(records))
}

export function addEvidence(
  dossier: Dossier,
  kind: EvidenceKind,
  row: EntryRow,
  body: string,
  audience: Section['audience'],
  meta: Partial<Section> = {},
): Dossier {
  if (!hasReportContent(body, 'review')) throw new Error('证据说明需要可见正文。')
  const fields = evidenceKinds[kind]
  const section: Section = {
    ...meta,
    id: newId(),
    kind,
    source: Number(row.id),
    title: String(row[fields.title] || `记录 ${row.id}`),
    body,
    audience,
    decision: 'pending',
    createdAt: meta.createdAt ?? nowIso(),
  }
  return { ...dossier, sectionList: [...dossier.sectionList, section] }
}

/**
 * 可直接进入公开签发的段：已复核确认、拟公开、正文有公开可见内容，
 * 且没有被衔接裁决扣下（互斥的落败段）或处于未裁决的冲突配对中。
 */
export function eligibleSections(dossier: Dossier): Section[] {
  const unresolvedPairIds = new Set<string>()
  const link = dossier.link
  if (link && link.status !== 'issued') {
    unresolvedPairIds.add(link.tempSectionId)
    unresolvedPairIds.add(link.formalSectionId)
  }
  return dossier.sectionList.filter(section =>
    section.decision === 'accepted'
    && section.audience === 'public'
    && hasReportContent(section.body, 'public')
    && !section.withheld
    && !unresolvedPairIds.has(section.id),
  )
}

export function issueEdition(dossier: Dossier): Dossier {
  const sections = eligibleSections(dossier)
  if (!sections.length) throw new Error('没有可签发的公开证据。')
  const number = dossier.sequence + 1
  const edition: Edition = {
    number,
    kind: 'standard',
    state: 'issued',
    createdAt: nowIso(),
    sections: sections.map(section => ({ ...section })),
  }
  return { ...dossier, sequence: number, editions: [...dossier.editions, edition] }
}

export function archiveEdition(dossier: Dossier, number: number): Dossier {
  return {
    ...dossier,
    editions: dossier.editions.map(edition => edition.number === number ? { ...edition, state: 'archived' } : edition),
  }
}

/** 两位复核人之一确认某一段的获准范围与出处。 */
export function confirmSectionReview(
  dossier: Dossier,
  id: string,
  info: { reviewer: string; scope: string; now?: string },
): Dossier {
  const reviewer = info.reviewer.trim()
  const scope = info.scope.trim()
  if (!reviewer) throw new Error('请填写复核人姓名。')
  if (!scope) throw new Error('请填写本段获准的适用范围。')
  let found = false
  const sectionList = dossier.sectionList.map((section): Section => {
    if (section.id !== id) return section
    found = true
    return { ...section, decision: 'accepted', reviewer, scope, confirmedAt: info.now ?? nowIso() }
  })
  if (!found) throw new Error('复核材料不存在，无法确认。')
  return { ...dossier, sectionList }
}

export function saveSectionInternalNote(dossier: Dossier, id: string, note: string): Dossier {
  return {
    ...dossier,
    sectionList: dossier.sectionList.map(section => section.id === id ? { ...section, internalNote: note } : section),
  }
}

/**
 * 把已实际交出的现场说明登记为临时凭据件并归档（签发记录中可下载原实发文字）。
 * 已登记过临时件时幂等返回，不重复生成版次。
 */
export function registerTemporaryEdition(
  dossier: Dossier,
  sectionId: string,
  options: { credential?: string; now?: string; label?: string } = {},
): Dossier {
  const section = dossier.sectionList.find(item => item.id === sectionId)
  if (!section) throw new Error('现场说明不存在，无法登记临时凭据件。')
  const existing = dossier.editions.find(edition =>
    edition.kind === 'temporary' && edition.sections.some(item => item.id === sectionId),
  )
  if (existing) return dossier
  const number = dossier.sequence + 1
  const credential = options.credential?.trim() || section.credential || `LS-${number}`
  const snapshot: Section = { ...section, credential }
  const edition: Edition = {
    number,
    state: 'archived',
    kind: 'temporary',
    credential,
    label: options.label ?? '现场临时凭据件（已交出并归档）',
    createdAt: options.now ?? nowIso(),
    sections: [snapshot],
  }
  return {
    ...dossier,
    sequence: number,
    editions: [...dossier.editions, edition],
    sectionList: dossier.sectionList.map(item => item.id === sectionId ? { ...item, credential } : item),
  }
}
