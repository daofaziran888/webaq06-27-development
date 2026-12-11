import { newId, nowIso, type CredentialVerdict, type DispositionLink, type Dossier, type Edition, type LinkMode, type Section } from './records'

/**
 * 处置衔接裁决：
 * 首份现场说明（原临时件）的获准段 与 后补正式处置的获准段，
 * 是同一次现场操作下两份措辞不同、适用范围互斥的停止看护正文。
 * 两位复核人分别确认后，主管核准同一操作；系统不替现场选择，
 * 由接办人在两条合法路径中明确选择一条，签发时只把唯一获准段交给对外领取人。
 */

export type ModeOption = {
  value: LinkMode
  label: string
  summary: string
  publicRule: string
  credentialRule: string
}

export const MODE_OPTIONS: ModeOption[] = [
  {
    value: 'continue-temp',
    label: '沿原说明接续',
    summary: '让首份现场说明承接正规处置，下一版采用旧说明中已经复核核准的正式段。',
    publicRule: '下一版只包含首份现场说明的获准段；后补处置中措辞不同的段落保留在内阅列表。',
    credentialRule: '持原临时凭据可从同一办理取得这次获准的新件，凭据与新件关联，不会被误导去做第二次申请。',
  },
  {
    value: 'separate-formal',
    label: '另受理正式处置',
    summary: '另行受理后补的正式处置，下一版只能采用正式条目本次核准的段。',
    publicRule: '下一版只包含后补正式处置本次核准的段；原说明获准段不得进入下一版。',
    credentialRule: '原临时件仍可从签发记录下载，但持原临时凭据不能再办正式停看护；领取人须凭新出处办理。',
  },
]

export function modeLabel(mode: LinkMode | null | undefined): string {
  return MODE_OPTIONS.find(option => option.value === mode)?.label ?? '尚未选择采用路径'
}

export function modeOption(mode: LinkMode | null | undefined): ModeOption | undefined {
  return MODE_OPTIONS.find(option => option.value === mode)
}

/** 适用范围文字的归一化比较：用于把「范围冲突」显式核出来。 */
export function compareScope(a?: string, b?: string): { a: string; b: string; normalizedA: string; normalizedB: string; same: boolean; differs: boolean } {
  const normalize = (value?: string) =>
    (value ?? '')
      .replace(/\s+/g, '')
      .replace(/[，,。；;、:：·•\-—_（）()【】\[\]「」『』""''“”‘’!！?？]/g, '')
  const normalizedA = normalize(a)
  const normalizedB = normalize(b)
  return {
    a: (a ?? '').trim(),
    b: (b ?? '').trim(),
    normalizedA,
    normalizedB,
    same: normalizedA !== '' && normalizedA === normalizedB,
    differs: normalizedA !== normalizedB,
  }
}

export function findSection(dossier: Dossier, id: string | null | undefined): Section | undefined {
  if (!id) return undefined
  return dossier.sectionList.find(section => section.id === id)
}

export function findEdition(dossier: Dossier, number: number | null | undefined): Edition | undefined {
  if (number == null) return undefined
  return dossier.editions.find(edition => edition.number === number)
}

/** 候选段：现场临时说明段、后补正式处置段、同名待核对件。 */
export function linkageCandidates(dossier: Dossier): {
  temp: Section[]
  formal: Section[]
  sameName: Section[]
} {
  return {
    temp: dossier.sectionList.filter(section => section.kind === 'measure' && section.origin === 'field-temp'),
    formal: dossier.sectionList.filter(section => section.kind === 'measure' && (section.origin === 'formal-supplement' || section.origin === 'business-record')),
    sameName: dossier.sectionList.filter(section => section.origin === 'same-name'),
  }
}

export type CreateLinkInput = {
  report: string
  operation: string
  supervisor: string
  tempSectionId: string
  formalSectionId: string
  now?: string
}

/** 主管核准两份材料确属同一次现场操作，并建立衔接配对（此时不选择采用哪份）。 */
export function createDispositionLink(dossier: Dossier, input: CreateLinkInput): Dossier {
  const report = input.report.trim()
  const operation = input.operation.trim()
  const supervisor = input.supervisor.trim()
  if (!report) throw new Error('缺少报告编号，无法建立处置衔接。')
  if (!operation) throw new Error('请填写同一次现场操作编号，供主管核对两份材料。')
  if (!supervisor) throw new Error('请填写主管姓名后再核准。')

  const temp = findSection(dossier, input.tempSectionId)
  const formal = findSection(dossier, input.formalSectionId)
  if (!temp || !formal) throw new Error('请选择衔接的两份材料：首份现场说明与后补正式处置。')
  if (temp.id === formal.id) throw new Error('首份现场说明与后补正式处置必须是两份不同材料。')
  if (temp.kind !== 'measure' || formal.kind !== 'measure') throw new Error('衔接对象必须是停止看护相关的处置措施段。')

  const now = input.now ?? nowIso()
  const sameNameIds = dossier.sectionList
    .filter(section => section.id !== temp.id && (
      section.origin === 'same-name'
      || (Boolean(temp.docName) && section.docName?.trim() === temp.docName?.trim())
    ))
    .map(section => section.id)

  const existing = dossier.link
  if (existing && existing.status === 'issued') {
    throw new Error(`本次衔接已按「${modeLabel(existing.mode)}」签发第 ${existing.editionNumber} 版，不能重新配对。`)
  }

  if (existing) {
    const link: DispositionLink = {
      ...existing,
      report,
      operation,
      supervisor,
      tempSectionId: temp.id,
      formalSectionId: formal.id,
      sameNameSectionIds: sameNameIds,
      supervisorConfirmedAt: existing.supervisorConfirmedAt ?? now,
      events: [
        ...existing.events,
        { at: now, actor: supervisor, action: '主管重新核对衔接对象', detail: `操作编号 ${operation}；检出同名待核对件 ${sameNameIds.length} 份，均不入选。` },
      ],
    }
    return { ...dossier, link }
  }

  const link: DispositionLink = {
    id: newId(),
    report,
    operation,
    tempSectionId: temp.id,
    formalSectionId: formal.id,
    sameNameSectionIds: sameNameIds,
    supervisor,
    supervisorConfirmedAt: now,
    mode: null,
    chosenSectionId: null,
    status: 'supervisor-confirmed',
    editionNumber: null,
    outbound: { submittedBy: null, submittedAt: null, pickupBy: null, pickupAt: null },
    reviewWindowClosedAt: null,
    credentialCheck: null,
    events: [
      { at: now, actor: supervisor, action: '主管核准两份材料同属一次现场操作', detail: `操作编号 ${operation}；两位复核人各自确认获准段，系统不代选。` },
      { at: now, actor: '系统', action: '登记同名待核对件', detail: `检出未经确认同名现场说明 ${sameNameIds.length} 份，仅在内阅列表核对。` },
    ],
  }
  return { ...dossier, link }
}

export type ResolveIssueInput = { mode: LinkMode; actor?: string; now?: string }
export type ResolveResult = { dossier: Dossier; edition: Edition; link: DispositionLink }

/**
 * 按明确选择的路径签发下一版停看护出件：
 * 只把唯一被采用的获准段快照进新版；落败段标记 withheld 并保留内阅；
 * 旧版快照永不改写。
 */
export function resolveAndIssue(dossier: Dossier, input: ResolveIssueInput): ResolveResult {
  const link = dossier.link
  if (!link) throw new Error('请先由主管核准两份材料属同一次现场操作。')
  if (link.status === 'issued' && link.editionNumber != null) {
    throw new Error(`本次衔接已签发第 ${link.editionNumber} 版（${modeLabel(link.mode)}），不能重复签发。`)
  }
  const temp = findSection(dossier, link.tempSectionId)
  const formal = findSection(dossier, link.formalSectionId)
  if (!temp || !formal) throw new Error('衔接的材料已缺失，请重新配对。')

  const pair: Array<{ label: string; section: Section }> = [
    { label: '首份现场说明', section: temp },
    { label: '后补正式处置', section: formal },
  ]
  for (const { label, section } of pair) {
    if (section.decision !== 'accepted') {
      throw new Error(`${label}「${section.title}」的获准段尚未经复核人确认，不能签发。`)
    }
    if (!section.reviewer?.trim()) {
      throw new Error(`${label}「${section.title}」缺少复核人及获准范围记录，不能签发。`)
    }
  }

  const mode = input.mode
  const chosen = mode === 'continue-temp' ? temp : formal
  const loser = mode === 'continue-temp' ? formal : temp
  const now = input.now ?? nowIso()
  const number = dossier.sequence + 1
  const reason = mode === 'continue-temp'
    ? '本次沿原说明接续：下一版采用首份现场说明已核准的正式段；后补正式处置中措辞不同的核准段仅保留在内阅。'
    : '本次另受理正式处置：下一版只采用后补正式条目本次核准的段；首份现场说明获准段仅保留在内阅，原临时凭据不再办理正式停看护。'

  const snapshot: Section = { ...chosen, audience: 'public', decision: 'accepted', withheld: false, issuedInEdition: number }
  const edition: Edition = {
    number,
    state: 'issued',
    kind: 'linked',
    mode,
    operation: link.operation,
    sourceRef: chosen.sourceRef ?? (chosen.source != null ? String(chosen.source) : undefined),
    credential: chosen.credential,
    label: `${modeLabel(mode)} · 停看护下一版`,
    createdAt: now,
    sections: [snapshot],
  }

  const sectionList = dossier.sectionList.map((section): Section => {
    if (section.id === chosen.id) return { ...section, issuedInEdition: number, withheld: false }
    if (section.id === loser.id) return { ...section, withheld: true, withheldReason: reason }
    return section
  })

  const sourceDesc = chosen.origin === 'formal-supplement' || chosen.source != null
    ? `后补正式处置出处 ${chosen.sourceRef ?? chosen.source ?? ''}`
    : `首份现场说明临时凭据 ${chosen.credential ?? ''}`
  const updatedLink: DispositionLink = {
    ...link,
    mode,
    chosenSectionId: chosen.id,
    status: 'issued',
    editionNumber: number,
    events: [
      ...link.events,
      {
        at: now,
        actor: input.actor?.trim() || link.supervisor || '接办值班',
        action: `按「${modeLabel(mode)}」签发下一版第 ${number} 版`,
        detail: `实际采用：${chosen.title}；获准出处：${sourceDesc}；复核人：${chosen.reviewer}；确认范围：${chosen.scope ?? '（未登记）'}。互斥的另一段不进入本版。`,
      },
    ],
  }

  const next: Dossier = {
    ...dossier,
    sequence: number,
    editions: [...dossier.editions, edition],
    sectionList,
    link: updatedLink,
  }
  return { dossier: next, edition, link: updatedLink }
}

/** 接班人从原材料提交唯一一次停看护出件。 */
export function submitStopCareOutbound(dossier: Dossier, input: { submittedBy: string; now?: string }): Dossier {
  const link = dossier.link
  if (!link || link.status !== 'issued' || link.editionNumber == null) {
    throw new Error('请先选择采用路径并签发下一版停看护出件。')
  }
  const submittedBy = input.submittedBy.trim()
  if (!submittedBy) throw new Error('请填写接班人姓名。')
  if (link.outbound.submittedBy) {
    throw new Error(`停看护出件已由 ${link.outbound.submittedBy} 提交过一次，不能重复提交申请。`)
  }
  const now = input.now ?? nowIso()
  const updatedLink: DispositionLink = {
    ...link,
    outbound: { ...link.outbound, submittedBy, submittedAt: now },
    events: [...link.events, {
      at: now, actor: submittedBy, action: '接班人提交唯一一次停看护出件',
      detail: `从原材料提交，对应报告 ${link.report}、第 ${link.editionNumber} 版。`,
    }],
  }
  return { ...dossier, link: updatedLink }
}

/** 领取人凭这次报告编号实际领取。 */
export function recordPickup(dossier: Dossier, input: { pickupBy: string; report: string; now?: string }): Dossier {
  const link = dossier.link
  if (!link || !link.outbound.submittedBy) throw new Error('接班人尚未提交停看护出件，领取流程未开始。')
  const pickupBy = input.pickupBy.trim()
  if (!pickupBy) throw new Error('请填写领取人姓名。')
  if (link.outbound.pickupBy) {
    throw new Error(`领取人 ${link.outbound.pickupBy} 已凭报告编号实际领取，不能重复领取。`)
  }
  const report = input.report.trim()
  if (report && report !== link.report) throw new Error('领取所用报告编号与本次出件的报告编号不一致。')
  const now = input.now ?? nowIso()
  const updatedLink: DispositionLink = {
    ...link,
    outbound: { ...link.outbound, pickupBy, pickupAt: now },
    events: [...link.events, {
      at: now, actor: pickupBy, action: '领取人凭报告编号实际领取',
      detail: `报告编号 ${link.report}；第 ${link.editionNumber ?? '-'} 版出件已交付。`,
    }],
  }
  return { ...dossier, link: updatedLink }
}

/** 主管关闭复核窗口后，核对原临时凭据在两条路径下的办理效力。 */
export function supervisorCloseAndVerify(
  dossier: Dossier,
  input: { supervisor?: string; credential?: string; now?: string } = {},
): { dossier: Dossier; verdict: CredentialVerdict } {
  const link = dossier.link
  if (!link) throw new Error('还没有处置衔接记录，无法核对原临时凭据。')
  const temp = findSection(dossier, link.tempSectionId)
  const credential = input.credential?.trim() || temp?.credential || ''
  const now = input.now ?? nowIso()
  const supervisor = input.supervisor?.trim() || link.supervisor
  const archivedTemp = dossier.editions.find(edition =>
    edition.kind === 'temporary' && edition.sections.some(section => section.id === link.tempSectionId),
  ) ?? null
  const archivedNumber = archivedTemp?.number ?? null

  let verdict: CredentialVerdict
  if (link.status === 'issued' && link.mode === 'continue-temp') {
    verdict = {
      credential,
      mode: link.mode,
      formalStopCare: true,
      sameProcessing: true,
      editionNumber: link.editionNumber,
      archivedTempEditionNumber: archivedNumber,
      message: `复核窗口已关闭。核对结果：原临时凭据 ${credential || '（未编号）'} 与第 ${link.editionNumber} 版获准新件属于同一办理，持该凭据可直接领取这次获准的新件，无需第二次申请。`,
    }
  } else if (link.status === 'issued' && link.mode === 'separate-formal') {
    verdict = {
      credential,
      mode: link.mode,
      formalStopCare: false,
      sameProcessing: false,
      editionNumber: link.editionNumber,
      archivedTempEditionNumber: archivedNumber,
      message: `复核窗口已关闭。核对结果：原临时凭据 ${credential || '（未编号）'} 对应的临时措施已由后补正式处置（第 ${link.editionNumber} 版）替代；持它不能再办正式停看护。原临时件第 ${archivedNumber ?? '?'} 版仍可从签发记录下载，领取人须凭新出处办理。`,
    }
  } else {
    verdict = {
      credential,
      mode: link.mode,
      formalStopCare: false,
      sameProcessing: false,
      editionNumber: link.editionNumber,
      archivedTempEditionNumber: archivedNumber,
      message: '衔接路径尚未签发，原临时凭据的正式办理效力暂不能核对。',
    }
  }

  const updatedLink: DispositionLink = {
    ...link,
    supervisor,
    reviewWindowClosedAt: link.reviewWindowClosedAt ?? now,
    credentialCheck: verdict,
    events: [...link.events, { at: now, actor: supervisor || '主管', action: '主管关闭复核窗口并到场核对原临时凭据', detail: verdict.message }],
  }
  return { dossier: { ...dossier, link: updatedLink }, verdict }
}

/** 仅做凭据核验（不改状态），供凭据换领入口重复查询。 */
export function verifyTempCredential(dossier: Dossier, credential: string): CredentialVerdict {
  const link = dossier.link
  const current = link?.credentialCheck
  if (current && current.credential === credential.trim()) return current
  const { verdict } = supervisorCloseAndVerify(dossier, { credential })
  return verdict
}
