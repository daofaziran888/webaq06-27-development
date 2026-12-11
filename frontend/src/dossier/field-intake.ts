import { hasReportContent } from './content'
import { newId, nowIso, type Dossier, type Edition, type Section } from './records'

/**
 * 暂时没有正式处置来源的现场说明接办输入。
 * 这类说明已作为临时措施实际交出，系统先以「临时凭据 + 现场说明段」接办，
 * 等补录正式处置并完成主管衔接裁决后，再决定下一版采用哪一段。
 */
export type FieldStatementInput = {
  report: string
  /** 现场说明名称；同名件核对依赖它。 */
  name: string
  /** 含停止看护条件说明的正文（简单段落与重点标记）。 */
  body: string
  /** 临时凭据编号；留空自动生成。 */
  credential?: string
  /** 同一次现场操作编号。 */
  operation?: string
  /** 交件人 / 来件编号（仅内阅留痕）。 */
  carrier?: string
  audience?: Section['audience']
  /** true 表示这是一份未经确认的同名说明，只登记等待核对。 */
  unconfirmed?: boolean
  /** 是否已经作为临时措施实际交出并归档临时凭据件，默认 true。 */
  handedOver?: boolean
  now?: string
}

export type FieldStatementResult = {
  dossier: Dossier
  section: Section
  temporaryEdition?: Edition
}

function credentialUsed(dossier: Dossier): Set<string> {
  const used = new Set<string>()
  for (const section of dossier.sectionList) if (section.credential) used.add(section.credential)
  for (const edition of dossier.editions) if (edition.credential) used.add(edition.credential)
  return used
}

export function generateCredential(report: string, dossier: Dossier): string {
  const safeReport = report.trim().replace(/[^A-Za-z0-9_-]/g, '') || 'REPORT'
  const count = dossier.sectionList.filter(
    section => section.origin === 'field-temp' || section.origin === 'same-name',
  ).length + 1
  const base = `LS-${safeReport}-${String(count).padStart(2, '0')}`
  const used = credentialUsed(dossier)
  let credential = base
  let suffix = 2
  while (used.has(credential)) {
    credential = `${base}-${suffix++}`
  }
  return credential
}

/** 接办一份暂无正式处置来源的现场说明；不依赖任何业务记录行。 */
export function acceptFieldStatement(dossier: Dossier, input: FieldStatementInput): FieldStatementResult {
  const report = input.report.trim()
  const name = (input.name ?? '').trim()
  const body = input.body ?? ''
  if (!report) throw new Error('缺少报告编号，无法接办现场说明。')
  if (!name || name.length > 80) throw new Error('请填写现场说明名称（1 至 80 字），用于同名材料核对。')
  if (typeof body !== 'string' || body.length > 24000 || !hasReportContent(body, 'review')) {
    throw new Error('现场说明需要可见正文（应包含停止看护的条件说明）。')
  }
  const unconfirmed = Boolean(input.unconfirmed)
  const requested = input.credential?.trim() ?? ''
  const credential = requested || generateCredential(report, dossier)
  if (credential.length > 80) throw new Error('临时凭据编号过长（最多 80 字）。')
  if (credentialUsed(dossier).has(credential)) throw new Error(`临时凭据编号 ${credential} 已登记，请核对后重试。`)

  const now = input.now ?? nowIso()
  const carrier = input.carrier?.trim() ?? ''
  const section: Section = {
    id: newId(),
    kind: 'measure',
    source: null,
    sourceRef: credential,
    title: name,
    body,
    audience: input.audience === 'review' ? 'review' : 'public',
    decision: 'pending',
    origin: unconfirmed ? 'same-name' : 'field-temp',
    docName: name,
    credential,
    operation: input.operation?.trim() || undefined,
    internalNote: carrier ? `交件/来件：${carrier}` : undefined,
    createdAt: now,
  }

  let next: Dossier = { ...dossier, sectionList: [...dossier.sectionList, section] }
  let temporaryEdition: Edition | undefined

  // 首份现场说明已作为临时措施实际交出：同步生成归档的临时凭据件，
  // 原实发文字作为不可变快照留在签发记录中。同名待核对件不生成任何出件。
  if (!unconfirmed && input.handedOver !== false) {
    const number = next.sequence + 1
    temporaryEdition = {
      number,
      state: 'archived',
      kind: 'temporary',
      credential,
      label: '现场临时凭据件（已作为临时措施交出并归档）',
      createdAt: now,
      sections: [{ ...section }],
    }
    next = { ...next, sequence: number, editions: [...next.editions, temporaryEdition] }
  }

  return { dossier: next, section, temporaryEdition }
}

/** 找出与某说明同名的其他材料（用于「未经确认同名件」核对提示）。 */
export function findSameNameSections(dossier: Dossier, name: string, excludeId?: string): Section[] {
  const target = name.trim()
  if (!target) return []
  return dossier.sectionList.filter(section =>
    section.id !== excludeId
    && (section.origin === 'same-name' || (section.docName?.trim() === target)),
  )
}
