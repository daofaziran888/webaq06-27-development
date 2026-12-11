import { describe, expect, it } from 'vitest'
import type { EntryRow } from '@/data/types'
import { acceptFieldStatement } from './field-intake'
import { publicEditionDocument } from './edition'
import {
  createDispositionLink,
  recordPickup,
  resolveAndIssue,
  submitStopCareOutbound,
  supervisorCloseAndVerify,
  compareScope,
} from './linkage'
import {
  addEvidence,
  confirmSectionReview,
  eligibleSections,
  issueEdition,
  type Dossier,
} from './records'

const REPORT = 'REPO-0003'
const OLD_TEXT = '<p>停止看护条件：连续 24 小时无异常且现场负责人签字，<strong>即可停止看护</strong>。</p>'
const NEW_TEXT = '<p>正式处置核准段：停止看护须同时满足备用电源在线满 48 小时、双值守人复核；<strong>范围更严</strong>。</p>'
const OLD_SCOPE = '连续24小时无异常且负责人签字'
const NEW_SCOPE = '备用电源在线48小时且双值守人复核'

function formalRow(id = 903): EntryRow {
  return {
    id,
    status: '已核准',
    pending: false,
    abnormal: false,
    '报告编号': REPORT,
    '措施内容': '停止看护条件正式处置（补录）',
    '执行期限': '2026-12-31',
  }
}

/** 按故事时间线搭出完整材料集：首份临时说明 + 同名待核对件 + 后补正式处置段 + 两位复核确认。 */
function buildScenario(): {
  dossier: Dossier
  tempId: string
  formalId: string
  sameNameId: string
  tempCredential: string
} {
  let dossier: Dossier = { sectionList: [], editions: [], sequence: 0, link: null }

  const first = acceptFieldStatement(dossier, {
    report: REPORT,
    name: '停止看护条件现场说明',
    body: OLD_TEXT,
    credential: 'LS-REPO-0003-01',
    operation: 'XC-20261211-03',
    carrier: '现场值班 IN-1211',
    now: '2026-12-11T08:00:00.000Z',
  })
  dossier = first.dossier
  const tempId = first.section.id
  const tempCredential = first.section.credential!

  const duplicate = acceptFieldStatement(dossier, {
    report: REPORT,
    name: '停止看护条件现场说明',
    body: '<p>另一份同名说明，内容未经核对。</p>',
    credential: 'LS-REPO-0003-99',
    unconfirmed: true,
    now: '2026-12-11T09:00:00.000Z',
  })
  dossier = duplicate.dossier
  const sameNameId = duplicate.section.id

  dossier = addEvidence(dossier, 'measure', formalRow(), NEW_TEXT, 'public', {
    origin: 'formal-supplement',
    sourceRef: '903',
    operation: 'XC-20261211-03',
  })
  const formalId = dossier.sectionList[dossier.sectionList.length - 1].id

  dossier = confirmSectionReview(dossier, tempId, { reviewer: '复核人甲', scope: OLD_SCOPE, now: '2026-12-11T10:00:00.000Z' })
  dossier = confirmSectionReview(dossier, formalId, { reviewer: '复核人乙', scope: NEW_SCOPE, now: '2026-12-11T10:30:00.000Z' })

  return { dossier, tempId, formalId, sameNameId, tempCredential }
}

describe('现场说明接办入口', () => {
  it('为没有处置记录的报告接办临时说明，生成凭据与归档临时件，不依赖业务记录行', () => {
    const dossier: Dossier = { sectionList: [], editions: [], sequence: 0 }
    const result = acceptFieldStatement(dossier, {
      report: REPORT,
      name: '停止看护条件现场说明',
      body: OLD_TEXT,
    })
    expect(result.section.source).toBeNull()
    expect(result.section.origin).toBe('field-temp')
    expect(result.section.credential).toMatch(/^LS-REPO-0003-\d{2}$/)
    expect(result.temporaryEdition?.kind).toBe('temporary')
    expect(result.temporaryEdition?.state).toBe('archived')
    expect(result.dossier.sequence).toBe(1)
    // 原实发文字作为快照留在归档版里。
    expect(result.dossier.editions[0].sections[0].body).toBe(OLD_TEXT)
  })

  it('拒绝空白正文与重复凭据，失败后可修正重试', () => {
    const dossier: Dossier = { sectionList: [], editions: [], sequence: 0 }
    expect(() => acceptFieldStatement(dossier, { report: REPORT, name: 'x', body: '<p> </p>' })).toThrow(/可见正文/)
    const first = acceptFieldStatement(dossier, { report: REPORT, name: 'x', body: OLD_TEXT, credential: 'LS-DUP' })
    expect(() => acceptFieldStatement(first.dossier, { report: REPORT, name: 'y', body: NEW_TEXT, credential: 'LS-DUP' })).toThrow(/已登记/)
    // 修正后用新凭据可以接收。
    const retry = acceptFieldStatement(first.dossier, { report: REPORT, name: 'y', body: NEW_TEXT, credential: 'LS-NEW' })
    expect(retry.section.credential).toBe('LS-NEW')
  })

  it('同名未经确认件只登记等待核对，不生成出件', () => {
    const built = buildScenario()
    const same = built.dossier.sectionList.find(s => s.id === built.sameNameId)!
    expect(same.origin).toBe('same-name')
    expect(same.decision).toBe('pending')
    expect(built.dossier.editions).toHaveLength(1) // 只有首份临时件
  })
})

describe('主管衔接与范围冲突', () => {
  it('比较两段适用范围并识别冲突', () => {
    expect(compareScope(OLD_SCOPE, NEW_SCOPE).differs).toBe(true)
    expect(compareScope('连续24小时 无异常', '连续 24 小时无异常。').same).toBe(true)
  })

  it('主管核准同一操作时自动检出同名待核对件', () => {
    const built = buildScenario()
    const linked = createDispositionLink(built.dossier, {
      report: REPORT,
      operation: 'XC-20261211-03',
      supervisor: '主管周',
      tempSectionId: built.tempId,
      formalSectionId: built.formalId,
      now: '2026-12-11T11:00:00.000Z',
    })
    expect(linked.link?.status).toBe('supervisor-confirmed')
    expect(linked.link?.sameNameSectionIds).toContain(built.sameNameId)
    expect(linked.link?.sameNameSectionIds).not.toContain(built.tempId)
  })

  it('未完成两位复核确认时不能签发', () => {
    let dossier: Dossier = { sectionList: [], editions: [], sequence: 0 }
    const first = acceptFieldStatement(dossier, { report: REPORT, name: 'A', body: OLD_TEXT, credential: 'LS-A' })
    dossier = first.dossier
    dossier = addEvidence(dossier, 'measure', formalRow(904), NEW_TEXT, 'public', { origin: 'formal-supplement' })
    const formalId = dossier.sectionList[dossier.sectionList.length - 1].id
    dossier = createDispositionLink(dossier, {
      report: REPORT, operation: 'OP-1', supervisor: '主管',
      tempSectionId: first.section.id, formalSectionId: formalId,
    })
    expect(() => resolveAndIssue(dossier, { mode: 'continue-temp' })).toThrow(/尚未经复核/)
  })

  it('未裁决的冲突配对不会被旧的一键签发一起交出', () => {
    const built = buildScenario()
    const linked = createDispositionLink(built.dossier, {
      report: REPORT, operation: 'XC-20261211-03', supervisor: '主管周',
      tempSectionId: built.tempId, formalSectionId: built.formalId,
    })
    // 配对中的两段都从普通公开候选中扣下，同名件本就 pending。
    expect(eligibleSections(linked).map(s => s.id)).not.toContain(built.tempId)
    expect(eligibleSections(linked).map(s => s.id)).not.toContain(built.formalId)
    expect(() => issueEdition(linked)).toThrow(/没有可签发的公开证据/)
  })
})

describe('路径一：沿原说明接续', () => {
  it('下一版只采用旧说明获准段，原临时凭据在同一办理取得新件', () => {
    const built = buildScenario()
    let dossier = createDispositionLink(built.dossier, {
      report: REPORT, operation: 'XC-20261211-03', supervisor: '主管周',
      tempSectionId: built.tempId, formalSectionId: built.formalId,
      now: '2026-12-11T11:00:00.000Z',
    })
    const result = resolveAndIssue(dossier, { mode: 'continue-temp', actor: '主管周', now: '2026-12-11T12:00:00.000Z' })
    dossier = result.dossier

    expect(result.edition.number).toBe(2) // 第 1 版是归档临时件
    expect(result.edition.kind).toBe('linked')
    expect(result.edition.sections).toHaveLength(1)
    expect(result.edition.sections[0].id).toBe(built.tempId)
    expect(result.edition.sections[0].body).toContain('即可停止看护')
    expect(result.edition.sections[0].body).not.toContain('备用电源在线满 48 小时')

    // 落败的正式段被扣下并保留内阅，实际确认出处可核。
    const formal = dossier.sectionList.find(s => s.id === built.formalId)!
    expect(formal.withheld).toBe(true)
    expect(formal.decision).toBe('accepted')
    expect(formal.reviewer).toBe('复核人乙')
    const temp = dossier.sectionList.find(s => s.id === built.tempId)!
    expect(temp.issuedInEdition).toBe(2)

    // 公开独立文件：只有旧获准文字，没有互斥新段、同名件或内部备注。
    temp.internalNote = '内部待办：还要催同名件核对'
    const html = publicEditionDocument(REPORT, result.edition)
    expect(html).toContain('即可停止看护')
    expect(html).not.toContain('备用电源在线满 48 小时')
    expect(html).not.toContain('另一份同名说明')
    expect(html).not.toContain('内部待办')

    // 旧版（归档临时件）保留原实发文字。
    const oldEdition = dossier.editions.find(e => e.number === 1)!
    expect(oldEdition.state).toBe('archived')
    expect(oldEdition.sections[0].body).toBe(OLD_TEXT)

    // 接班人只提交一次出件，领取人凭报告编号领取。
    dossier = submitStopCareOutbound(dossier, { submittedBy: '接班人小林', now: '2026-12-11T12:10:00.000Z' })
    expect(() => submitStopCareOutbound(dossier, { submittedBy: '接班人小林' })).toThrow(/不能重复提交/)
    dossier = recordPickup(dossier, { pickupBy: '领取人老陈', report: REPORT, now: '2026-12-11T12:20:00.000Z' })
    expect(dossier.link?.outbound.pickupBy).toBe('领取人老陈')
    expect(() => recordPickup(dossier, { pickupBy: '重复领取', report: REPORT })).toThrow(/已凭报告编号实际领取/)

    // 主管关窗核对：原临时凭据在同一办理有效，可领第 2 版新件。
    const check = supervisorCloseAndVerify(dossier, { supervisor: '主管周', credential: built.tempCredential, now: '2026-12-11T13:00:00.000Z' })
    expect(check.verdict.formalStopCare).toBe(true)
    expect(check.verdict.sameProcessing).toBe(true)
    expect(check.verdict.editionNumber).toBe(2)
    expect(check.verdict.archivedTempEditionNumber).toBe(1)
    expect(check.dossier.link?.reviewWindowClosedAt).toBeTruthy()

    // 已签发的衔接不能再次签发。
    expect(() => resolveAndIssue(check.dossier, { mode: 'continue-temp' })).toThrow(/不能重复签发/)
  })
})

describe('路径二：另受理正式处置', () => {
  it('下一版只采用正式段；原临时凭据不能再办正式停看护，但旧临时件仍可下载', () => {
    const built = buildScenario()
    let dossier = createDispositionLink(built.dossier, {
      report: REPORT, operation: 'XC-20261211-03', supervisor: '主管周',
      tempSectionId: built.tempId, formalSectionId: built.formalId,
    })
    const result = resolveAndIssue(dossier, { mode: 'separate-formal', actor: '接办值班' })
    dossier = result.dossier

    expect(result.edition.sections).toHaveLength(1)
    expect(result.edition.sections[0].id).toBe(built.formalId)
    const html = publicEditionDocument(REPORT, result.edition)
    expect(html).toContain('范围更严')
    expect(html).not.toContain('即可停止看护')
    expect(html).not.toContain('连续 24 小时无异常且现场负责人签字')

    const temp = dossier.sectionList.find(s => s.id === built.tempId)!
    expect(temp.withheld).toBe(true)
    const formal = dossier.sectionList.find(s => s.id === built.formalId)!
    expect(formal.issuedInEdition).toBe(2)

    dossier = submitStopCareOutbound(dossier, { submittedBy: '接班人小林' })
    dossier = recordPickup(dossier, { pickupBy: '领取人老陈', report: REPORT })
    const check = supervisorCloseAndVerify(dossier, { credential: built.tempCredential })
    expect(check.verdict.formalStopCare).toBe(false)
    expect(check.verdict.sameProcessing).toBe(false)
    expect(check.verdict.editionNumber).toBe(2)
    expect(check.verdict.message).toContain('不能再办正式停看护')
    expect(check.verdict.message).toContain('新出处')

    // 归档原临时件仍在签发记录中且文字未被改写。
    const archived = dossier.editions.find(e => e.kind === 'temporary')!
    expect(archived.state).toBe('archived')
    const archivedHtml = publicEditionDocument(REPORT, archived)
    expect(archivedHtml).toContain('即可停止看护')
  })

  it('领取报告编号不一致时拒绝领取', () => {
    const built = buildScenario()
    let dossier = createDispositionLink(built.dossier, {
      report: REPORT, operation: 'OP', supervisor: '主管',
      tempSectionId: built.tempId, formalSectionId: built.formalId,
    })
    dossier = resolveAndIssue(dossier, { mode: 'separate-formal' }).dossier
    dossier = submitStopCareOutbound(dossier, { submittedBy: '接班人' })
    expect(() => recordPickup(dossier, { pickupBy: '领取人', report: 'REPO-9999' })).toThrow(/报告编号不一致/)
  })
})

describe('签发安全边界', () => {
  it('裁决后普通签发也只会带出未被扣下的段，不会把互斥两份一起交付', () => {
    const built = buildScenario()
    let dossier = createDispositionLink(built.dossier, {
      report: REPORT, operation: 'OP', supervisor: '主管',
      tempSectionId: built.tempId, formalSectionId: built.formalId,
    })
    dossier = resolveAndIssue(dossier, { mode: 'continue-temp' }).dossier
    const eligible = eligibleSections(dossier)
    const ids = eligible.map(s => s.id)
    expect(ids).toContain(built.tempId) // 采用段仍可被普通流程引用
    expect(ids).not.toContain(built.formalId) // 落败段被永久扣下
    expect(ids).not.toContain(built.sameNameId)
  })

  it('复核确认必须署名并登记适用范围', () => {
    const built = buildScenario()
    expect(() => confirmSectionReview(built.dossier, built.tempId, { reviewer: '', scope: 'x' })).toThrow(/复核人/)
    expect(() => confirmSectionReview(built.dossier, built.tempId, { reviewer: '甲', scope: '' })).toThrow(/适用范围/)
  })
})
