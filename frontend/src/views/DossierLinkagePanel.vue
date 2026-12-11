<template>
  <section class="panel linkage-panel" aria-labelledby="linkage-title">
    <header class="panel-head">
      <h3 id="linkage-title">处置衔接与下一版签发</h3>
      <p class="hint">
        首份现场说明与后补正式处置经主管核准属同一次现场操作；两位复核人各自确认获准段、不替现场选择。
        两段正文在同一项停看护处置上互斥，下一版只能包含明确选定的一段，实际确认范围与获准出处全程留痕。
      </p>
    </header>

    <div class="step">
      <h4>第一步 · 主管核对并核准同一现场操作</h4>
      <div class="pair-grid">
        <label class="field">
          <span>首份现场说明获准段（原临时件）</span>
          <select v-model="tempId">
            <option value="">选择首份现场说明</option>
            <option v-for="section in candidates.temp" :key="section.id" :value="section.id">{{ optionLabel(section) }}</option>
          </select>
        </label>
        <label class="field">
          <span>后补正式处置获准段</span>
          <select v-model="formalId">
            <option value="">选择后补正式处置</option>
            <option v-for="section in formalOptions" :key="section.id" :value="section.id">{{ optionLabel(section) }}</option>
          </select>
        </label>
      </div>
      <div v-if="sameNameList.length" class="same-name-box" role="note">
        <strong>同名待核对件（未经确认，不参与配对与签发）：</strong>
        <ul>
          <li v-for="section in sameNameList" :key="section.id">
            {{ section.title }} · 凭据 {{ section.credential || '—' }} · {{ decisions[section.decision] }}
          </li>
        </ul>
      </div>
      <div class="field-row">
        <label class="field"><span>主管姓名</span><input v-model="supervisor" maxlength="40" placeholder="到场核对的主管" /></label>
        <label class="field"><span>同次现场操作编号</span><input v-model="operation" maxlength="80" placeholder="如 XC-20261211-03" /></label>
      </div>
      <button class="btn primary" type="button" @click="submitPair">主管核准：两份材料确属同一次现场操作</button>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
    </div>

    <div v-if="tempSection && formalSection" class="step">
      <h4>第二步 · 分别确认获准段，核出适用范围冲突</h4>
      <div class="pair-cards">
        <article class="segment-card" :class="{ chosen: link?.chosenSectionId === tempSection.id, loser: link?.mode && link.chosenSectionId !== tempSection.id && link.status === 'issued' }">
          <h5>旧说明段 · {{ tempSection.title }}</h5>
          <p class="seg-meta">出处：{{ sourceText(tempSection) }}｜状态：{{ decisions[tempSection.decision] }}</p>
          <DossierContent :body="tempSection.body" audience="review" />
          <div v-if="tempSection.decision !== 'accepted'" class="quick-confirm">
            <input v-model="reviewerA" maxlength="40" placeholder="复核人甲姓名" aria-label="旧说明段复核人" />
            <input v-model="scopeA" maxlength="160" placeholder="该段获准的适用范围" aria-label="旧说明段适用范围" />
            <button class="btn" type="button" @click="quickConfirm('A')">复核人甲确认此段获准</button>
          </div>
          <p v-else class="ok-line">✓ 复核人 {{ tempSection.reviewer }} 已确认；获准范围「{{ tempSection.scope }}」（{{ formatDateTime(tempSection.confirmedAt) }}）</p>
        </article>
        <article class="segment-card" :class="{ chosen: link?.chosenSectionId === formalSection.id, loser: link?.mode && link.chosenSectionId !== formalSection.id && link.status === 'issued' }">
          <h5>后补正式处置段 · {{ formalSection.title }}</h5>
          <p class="seg-meta">出处：{{ sourceText(formalSection) }}｜状态：{{ decisions[formalSection.decision] }}</p>
          <DossierContent :body="formalSection.body" audience="review" />
          <div v-if="formalSection.decision !== 'accepted'" class="quick-confirm">
            <input v-model="reviewerB" maxlength="40" placeholder="复核人乙姓名" aria-label="正式处置段复核人" />
            <input v-model="scopeB" maxlength="160" placeholder="该段获准的适用范围" aria-label="正式处置段适用范围" />
            <button class="btn" type="button" @click="quickConfirm('B')">复核人乙确认此段获准</button>
          </div>
          <p v-else class="ok-line">✓ 复核人 {{ formalSection.reviewer }} 已确认；获准范围「{{ formalSection.scope }}」（{{ formatDateTime(formalSection.confirmedAt) }}）</p>
        </article>
      </div>
      <p class="conflict-banner" role="note">{{ scopeMessage }}</p>
    </div>

    <div v-if="link && link.status === 'supervisor-confirmed'" class="step">
      <h4>第三步 · 选择下一版采用路径（两位复核人未代选，由接办办理人明确选择）</h4>
      <fieldset class="mode-options">
        <label v-for="option in MODE_OPTIONS" :key="option.value" class="mode-option" :class="{ active: mode === option.value }">
          <input v-model="mode" type="radio" :value="option.value" />
          <span class="mode-body">
            <strong>{{ option.label }}</strong>
            <span class="mode-summary">{{ option.summary }}</span>
            <span class="mode-rule">公开范围：{{ option.publicRule }}</span>
            <span class="mode-rule credential-rule">凭据效力：{{ option.credentialRule }}</span>
          </span>
        </label>
      </fieldset>
      <button class="btn primary big" type="button" @click="issue">确认采用所选路径并签发下一版</button>
    </div>

    <div v-if="link && link.status === 'issued' && issuedEdition" class="step issued-box">
      <h4>下一版已签发 · 第 {{ issuedEdition.number }} 版 · {{ modeLabel(link.mode) }}</h4>
      <p class="issue-summary">
        本版对外只含实际采用段：<strong>{{ chosenSection?.title }}</strong>；
        获准出处：{{ chosenSource }}；复核人 {{ chosenSection?.reviewer }}；确认范围「{{ chosenSection?.scope }}」。
        互斥的另一段未进入本版，仍保留在上方内阅列表。
      </p>
      <div class="download-row">
        <button class="btn primary" type="button" @click="emit('download', issuedEdition)">下载下一版公开独立文件（第 {{ issuedEdition.number }} 版）</button>
        <button v-if="tempEdition" class="btn" type="button" @click="emit('download', tempEdition)">下载归档原临时件（第 {{ tempEdition.number }} 版）</button>
      </div>

      <div class="outbound-grid">
        <label class="field"><span>接班人（提交出件）</span>
          <input v-model="successor" maxlength="40" :disabled="Boolean(link.outbound.submittedBy)" placeholder="接班人姓名" />
        </label>
        <button class="btn" type="button" :disabled="Boolean(link.outbound.submittedBy)" @click="submitOutbound">
          {{ link.outbound.submittedBy ? `已提交一次（${link.outbound.submittedBy}）` : '提交停看护出件（仅一次）' }}
        </button>
        <label class="field"><span>领取人（实际领取）</span>
          <input v-model="recipient" maxlength="40" :disabled="Boolean(link.outbound.pickupBy)" placeholder="领取人姓名" />
        </label>
        <button class="btn" type="button" :disabled="!link.outbound.submittedBy || Boolean(link.outbound.pickupBy)" @click="pickup">
          {{ link.outbound.pickupBy ? `已凭报告编号领取（${link.outbound.pickupBy}）` : '凭报告编号领取' }}
        </button>
      </div>
      <p class="pickup-line">
        领取凭证：报告编号 <strong>{{ report }}</strong>
        <template v-if="link.outbound.pickupAt"> · 领取时间 {{ formatDateTime(link.outbound.pickupAt) }}</template>
        <template v-else> · 接班人提交后，领取人可凭该报告编号实际领取</template>
      </p>

      <div class="credential-box">
        <h5>主管关闭复核窗口后 · 到场核对原临时凭据能否继续办理</h5>
        <div class="field-row">
          <label class="field"><span>原临时凭据编号</span><input v-model="credential" maxlength="80" placeholder="LS-..." /></label>
          <label class="field"><span>核对主管</span><input v-model="supervisor" maxlength="40" placeholder="主管姓名" /></label>
        </div>
        <button class="btn primary" type="button" @click="verify">关闭复核窗口并核对原临时凭据</button>
        <div v-if="link.credentialCheck" class="verdict" :class="link.credentialCheck.formalStopCare ? 'verdict-ok' : 'verdict-blocked'" role="status">
          <p>{{ link.credentialCheck.message }}</p>
          <div class="download-row">
            <button v-if="link.credentialCheck.formalStopCare && issuedEdition" class="btn" type="button" @click="emit('download', issuedEdition)">
              凭原临时凭据下载同一办理的获准新件（第 {{ issuedEdition.number }} 版）
            </button>
            <button v-else-if="tempEdition" class="btn" type="button" @click="emit('download', tempEdition)">
              下载归档原临时件（第 {{ tempEdition.number }} 版）
            </button>
          </div>
        </div>
      </div>
    </div>

    <details v-if="link" class="events-box">
      <summary>衔接核对、签发与领取留痕（内阅，不进公开文件）</summary>
      <ol class="events-list">
        <li v-for="(event, index) in link.events" :key="index">
          <span class="event-time">{{ formatDateTime(event.at) }}</span>
          <span class="event-actor">{{ event.actor }}</span>
          <span class="event-action">{{ event.action }}</span>
          <span v-if="event.detail" class="event-detail">— {{ event.detail }}</span>
        </li>
      </ol>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import DossierContent from './DossierContent.vue'
import { findSameNameSections } from '@/dossier/field-intake'
import {
  compareScope,
  createDispositionLink,
  findEdition,
  findSection,
  linkageCandidates,
  modeLabel,
  MODE_OPTIONS,
  recordPickup,
  resolveAndIssue,
  submitStopCareOutbound,
  supervisorCloseAndVerify,
} from '@/dossier/linkage'
import { confirmSectionReview, formatDateTime, type Dossier, type Edition, type LinkMode, type Section } from '@/dossier/records'

const props = defineProps<{ dossier: Dossier; report: string }>()
const emit = defineEmits<{
  (e: 'persist', next: Dossier, message: string): void
  (e: 'download', edition: Edition): void
}>()

const decisions = { pending: '待复核', accepted: '已确认获准', returned: '已退回' } as const
const candidates = computed(() => linkageCandidates(props.dossier))
const formalOptions = computed<Section[]>(() => {
  const listed = new Set(candidates.value.formal.map(section => section.id))
  const extra = props.dossier.sectionList.filter(section =>
    section.kind === 'measure'
    && section.source != null
    && section.origin !== 'field-temp'
    && section.origin !== 'same-name'
    && !listed.has(section.id),
  )
  return [...candidates.value.formal, ...extra]
})

const tempId = ref(props.dossier.link?.tempSectionId ?? candidates.value.temp[0]?.id ?? '')
const formalId = ref(props.dossier.link?.formalSectionId ?? formalOptions.value[formalOptions.value.length - 1]?.id ?? '')
const supervisor = ref(props.dossier.link?.supervisor ?? '')
const operation = ref(props.dossier.link?.operation ?? `${props.report}-XC`)
const mode = ref<LinkMode>(props.dossier.link?.mode ?? 'continue-temp')
const credential = ref('')
const successor = ref('')
const recipient = ref('')
const reviewerA = ref('')
const scopeA = ref('')
const reviewerB = ref('')
const scopeB = ref('')
const error = ref('')

watch(candidates, (list) => {
  if (!tempId.value || !list.temp.some(section => section.id === tempId.value)) {
    tempId.value = list.temp[0]?.id ?? ''
  }
  if (!formalId.value || !formalOptions.value.some(section => section.id === formalId.value)) {
    formalId.value = formalOptions.value[formalOptions.value.length - 1]?.id ?? ''
  }
}, { immediate: true })

const link = computed(() => props.dossier.link ?? null)
const tempSection = computed(() => findSection(props.dossier, tempId.value))
const formalSection = computed(() => findSection(props.dossier, formalId.value))

watch(tempSection, (section) => {
  reviewerA.value = section?.reviewer ?? reviewerA.value
  scopeA.value = section?.scope ?? scopeA.value
  if (!credential.value) credential.value = section?.credential ?? ''
}, { immediate: true })
watch(formalSection, (section) => {
  reviewerB.value = section?.reviewer ?? reviewerB.value
  scopeB.value = section?.scope ?? scopeB.value
}, { immediate: true })

const sameNameList = computed<Section[]>(() => {
  const ids = link.value?.sameNameSectionIds
  if (ids && ids.length) {
    return ids.map(id => findSection(props.dossier, id)).filter((section): section is Section => Boolean(section))
  }
  return findSameNameSections(props.dossier, tempSection.value?.docName ?? tempSection.value?.title ?? '')
})

const scopeCompare = computed(() => compareScope(tempSection.value?.scope, formalSection.value?.scope))
const scopeMessage = computed(() => {
  const a = scopeCompare.value.a
  const b = scopeCompare.value.b
  if (a && b) {
    return scopeCompare.value.same
      ? `两段登记的适用范围文字一致（「${a}」），但仍属两份不同出处的正文，签发只能采用其中一段。`
      : `适用范围冲突：旧说明段为「${a}」，正式处置段为「${b}」；两份正文不能同时作为同一项正式处置进入下一版。`
  }
  return '两段是同一项停止看护处置的两种措辞，适用范围须由复核人分别登记；下一版只能采用明确选定的一段。'
})

const chosenSection = computed(() => findSection(props.dossier, link.value?.chosenSectionId))
const issuedEdition = computed(() => findEdition(props.dossier, link.value?.editionNumber))
const tempEdition = computed<Edition | undefined>(() =>
  props.dossier.editions.find(edition =>
    edition.kind === 'temporary' && edition.sections.some(section => section.id === link.value?.tempSectionId),
  ),
)
const chosenSource = computed(() => {
  const section = chosenSection.value
  if (!section) return ''
  if (section.origin === 'field-temp' || (!section.source && section.credential)) return `现场临时凭据 ${section.credential ?? ''}`
  return `正式处置来源 #${section.source ?? section.sourceRef ?? ''}（${section.origin === 'formal-supplement' ? '后补条目' : '业务记录'}）`
})

function optionLabel(section: Section): string {
  const review = section.reviewer ? `复核人 ${section.reviewer}` : decisions[section.decision]
  const scope = section.scope ? `｜范围：${section.scope}` : ''
  return `${section.title}｜${review}${scope}`
}

function sourceText(section: Section): string {
  if (section.origin === 'field-temp' || (!section.source && section.credential)) return `临时凭据 ${section.credential ?? section.sourceRef ?? '—'}`
  if (section.origin === 'same-name') return `同名件 ${section.credential ?? '—'}（待核对）`
  return `业务记录 #${section.source ?? section.sourceRef ?? '—'}`
}

function reportError(cause: unknown) {
  error.value = cause instanceof Error ? cause.message : '操作未完成，请核对后重试。'
}

function submitPair() {
  error.value = ''
  try {
    const next = createDispositionLink(props.dossier, {
      report: props.report,
      operation: operation.value,
      supervisor: supervisor.value,
      tempSectionId: tempId.value,
      formalSectionId: formalId.value,
    })
    emit('persist', next, '主管已核准两份材料确属同一次现场操作。请两位复核人确认各自获准段，并选择下一版采用路径。')
  } catch (cause) {
    reportError(cause)
  }
}

function quickConfirm(slot: 'A' | 'B') {
  const section = slot === 'A' ? tempSection.value : formalSection.value
  const reviewer = slot === 'A' ? reviewerA.value : reviewerB.value
  const scope = slot === 'A' ? scopeA.value : scopeB.value
  if (!section) return
  error.value = ''
  try {
    const next = confirmSectionReview(props.dossier, section.id, { reviewer, scope })
    emit('persist', next, `复核人 ${reviewer.trim()} 已确认「${section.title}」的获准段与适用范围。`)
  } catch (cause) {
    reportError(cause)
  }
}

function issue() {
  error.value = ''
  try {
    const result = resolveAndIssue(props.dossier, { mode: mode.value, actor: supervisor.value })
    emit('persist', result.dossier, `第 ${result.edition.number} 版已按「${modeLabel(mode.value)}」签发：仅含唯一获准段，互斥正文未对外交付。`)
  } catch (cause) {
    reportError(cause)
  }
}

function submitOutbound() {
  error.value = ''
  try {
    const next = submitStopCareOutbound(props.dossier, { submittedBy: successor.value })
    emit('persist', next, '接班人已从原材料提交唯一一次停看护出件。')
  } catch (cause) {
    reportError(cause)
  }
}

function pickup() {
  error.value = ''
  try {
    const next = recordPickup(props.dossier, { pickupBy: recipient.value, report: props.report })
    emit('persist', next, `领取人 ${recipient.value.trim()} 已凭报告编号 ${props.report} 实际领取。`)
  } catch (cause) {
    reportError(cause)
  }
}

function verify() {
  error.value = ''
  try {
    const result = supervisorCloseAndVerify(props.dossier, { supervisor: supervisor.value, credential: credential.value })
    emit('persist', result.dossier, result.verdict.message)
  } catch (cause) {
    reportError(cause)
  }
}
</script>

<style scoped>
.panel { border: 1px solid #c3c8d2; border-radius: 10px; padding: 1rem 1.1rem; background: #fff; display: grid; gap: 1rem; }
.panel-head h3 { margin: 0 0 .25rem; }
.hint { color: #64748b; font-size: 13px; margin: 0; line-height: 1.7; }
.step { display: grid; gap: .7rem; border-top: 1px solid #eef2f7; padding-top: .9rem; }
.step h4, .step h5 { margin: 0; font-size: 14px; }
.pair-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .8rem; }
.field { display: grid; gap: .3rem; font-size: 13px; }
.field > span { color: #475569; }
.field input, .field select { width: 100%; box-sizing: border-box; border: 1px solid #c3c8d2; border-radius: 6px; padding: 7px 9px; font: inherit; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: .8rem; }
.same-name-box { border: 1px solid #fde68a; background: #fffdf5; border-radius: 8px; padding: .6rem .8rem; font-size: 13px; color: #92400e; }
.same-name-box ul { margin: .3rem 0 0; padding-left: 1.2rem; }
.pair-cards { display: grid; grid-template-columns: 1fr 1fr; gap: .8rem; }
.segment-card { border: 1px solid #c3c8d2; border-radius: 8px; padding: .7rem .8rem; background: #fbfdff; display: grid; gap: .4rem; }
.segment-card.chosen { border-color: #16a34a; box-shadow: 0 0 0 1px #16a34a inset; }
.segment-card.loser { border-style: dashed; opacity: .85; background: #f8fafc; }
.seg-meta { font-size: 12px; color: #64748b; margin: 0; }
.quick-confirm { display: grid; grid-template-columns: 1fr 1fr auto; gap: .4rem; align-items: center; }
.quick-confirm input { border: 1px solid #c3c8d2; border-radius: 6px; padding: 6px 8px; font: inherit; min-width: 0; }
.ok-line { color: #067647; font-size: 12px; margin: 0; }
.conflict-banner { margin: 0; border-radius: 8px; padding: .55rem .75rem; font-size: 13px; line-height: 1.6; background: #fff7ed; border: 1px solid #fed7aa; color: #9a3412; }
.mode-options { border: none; padding: 0; margin: 0; display: grid; gap: .6rem; }
.mode-option { display: flex; gap: .6rem; align-items: flex-start; border: 1px solid #c3c8d2; border-radius: 8px; padding: .7rem .8rem; cursor: pointer; }
.mode-option.active { border-color: var(--brand, #175849); background: #f2f8f5; box-shadow: 0 0 0 1px var(--brand, #175849) inset; }
.mode-body { display: grid; gap: .2rem; font-size: 13px; }
.mode-summary { color: #334155; }
.mode-rule { color: #64748b; font-size: 12px; line-height: 1.6; }
.credential-rule { color: var(--brand, #175849); }
.mode-option input[type="radio"] { accent-color: var(--brand, #175849); }
.big { padding: .65rem 1.2rem; font-size: 15px; justify-self: start; }
.issued-box { background: #f6fef9; border: 1px solid #abefc6; border-radius: 10px; padding: .9rem; }
.issue-summary { font-size: 13px; line-height: 1.7; margin: 0; }
.download-row { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .4rem; }
.outbound-grid { display: grid; grid-template-columns: 1fr auto 1fr auto; gap: .6rem; align-items: end; }
.pickup-line { font-size: 13px; color: #334155; margin: 0; }
.credential-box { border-top: 1px dashed #c3c8d2; padding-top: .8rem; display: grid; gap: .6rem; }
.credential-box h5 { margin: 0; font-size: 14px; }
.verdict { border-radius: 8px; padding: .7rem .8rem; font-size: 13px; line-height: 1.7; }
.verdict p { margin: 0 0 .4rem; }
.verdict-ok { background: #ecfdf3; border: 1px solid #abefc6; color: #067647; }
.verdict-blocked { background: #fef3f2; border: 1px solid #fecdca; color: #b42318; }
.events-box { font-size: 13px; }
.events-list { margin: .5rem 0 0; padding-left: 1.2rem; display: grid; gap: .3rem; }
.event-time { color: #94a3b8; margin-right: .5rem; font-variant-numeric: tabular-nums; }
.event-actor { color: var(--brand, #175849); margin-right: .5rem; }
.event-detail { color: #64748b; }
.error-text { color: #b42318; font-size: 13px; margin: 0; }
@media (max-width: 900px) {
  .pair-grid, .pair-cards, .field-row { grid-template-columns: 1fr; }
  .quick-confirm { grid-template-columns: 1fr; }
  .outbound-grid { grid-template-columns: 1fr; }
}
</style>
