<template>
  <section class="page dossier">
    <header class="page-head">
      <div>
        <h2>报告证据包</h2>
        <p class="page-desc">从报告相关记录或现场接办说明摘录证据，两位复核人确认获准段，主管衔接后签发公开副本。</p>
      </div>
        <div class="head-actions">
          <button class="btn" type="button" @click="focusFieldIntake">现场说明接办</button>
          <RouterLink class="btn" to="/dossier/intake">报告来件登记</RouterLink>
        </div>
    </header>
    <label class="filter-item">报告编号
      <select v-model="report">
        <option v-for="row in reports" :key="row.id" :value="String(row['报告编号'])">{{ row['报告编号'] }} · {{ row['报告标题'] }}</option>
      </select>
    </label>

    <DossierFieldPanel :key="`field-${report}`" :dossier="dossier" :report="report" @persist="persist" />

    <form v-if="report" class="evidence-form" @submit.prevent="addSection">
      <h3>选取业务记录</h3>
      <label>证据类型 <select v-model="kind"><option v-for="(item, name) in evidenceKinds" :key="name" :value="name">{{ item.label }}</option></select></label>
      <label>来源条目 <select v-model="source" required>
        <option value="">选择同报告条目</option>
        <option v-for="row in availableRows" :key="row.id" :value="String(row.id)">{{ row[evidenceKinds[kind].title] }} · {{ row[evidenceKinds[kind].detail] }}</option>
      </select></label>
      <p v-if="!availableRows.length" class="source-empty">
        本报告没有同报告的「{{ evidenceKinds[kind].label }}」记录，来源下拉只显示选择提示。
        <button class="link" type="button" @click="focusFieldIntake">暂时没有处置来源？打开现场说明接办入口 →</button>
      </p>
      <label>使用范围 <select v-model="audience"><option value="review">内部复核</option><option value="public">公开副本</option></select></label>
      <label>证据说明 <textarea v-model="body" placeholder="支持段落和重点标记" required></textarea></label>
      <button class="btn primary" type="submit">加入复核材料</button>

      <details v-if="kind === 'measure'" class="supplement-box">
        <summary>本报告缺少处置记录？补录正式处置来源（可一并登记核准段）</summary>
        <div class="supplement-grid">
          <label>措施内容（正式来源标题）
            <input v-model="formalTitle" placeholder="如：停止看护条件正式处置（补录）" />
          </label>
          <label>执行期限
            <input v-model="formalDeadline" placeholder="如：2026-12-31" />
          </label>
          <label class="wide">后补处置中措辞不同的核准段正文
            <textarea v-model="formalBody" rows="3" placeholder="&lt;p&gt;正式处置核准段：……&lt;/p&gt;"></textarea>
          </label>
          <button class="btn primary" type="button" @click="supplementFormal">补录正式处置并加入复核</button>
          <p v-if="formalError" class="error-text" role="alert">{{ formalError }}</p>
        </div>
      </details>
    </form>
    <p role="status" class="status-line">{{ message }}</p>

    <DossierLinkagePanel :key="`link-${report}`" :dossier="dossier" :report="report" @persist="persist" @download="download" />

    <section aria-label="复核材料">
      <h3>复核材料（内阅保留全部列表与重点）</h3>
      <p v-if="!dossier.sectionList.length">本报告还没有复核材料；没有处置来源的现场说明请用上方接办入口。</p>
      <DossierEvidenceCard
        v-for="item in dossier.sectionList"
        :key="item.id"
        :item="item"
        :temp-edition="tempEditionFor(item)"
        @confirm="onConfirmCard"
        @return="decide(item.id, 'returned')"
        @note="onNoteCard"
        @download="download"
      />
    </section>

    <section aria-label="公开预览">
      <h3>公开预览（仅实际获准、未被裁决扣下的段）</h3>
      <p v-if="!publicSections.length">暂无可签发的公开证据；存在互斥衔接段时，请先在处置衔接中选定采用路径。</p>
      <article v-for="item in publicSections" :key="item.id" class="evidence-card">
        <h4>{{ item.title }}</h4>
        <DossierContent :body="item.body" audience="public" />
      </article>
      <button class="btn primary" type="button" :disabled="!publicSections.length" @click="issue">签发公开副本</button>
    </section>

    <section aria-label="签发记录">
      <h3>签发记录（旧版保留原实发文字，均可下载）</h3>
      <p v-if="!dossier.editions.length">本报告尚未签发。</p>
      <article v-for="edition in dossier.editions" :key="edition.number" class="evidence-card">
        <h4>
          第 {{ edition.number }} 版 · {{ edition.state === 'issued' ? '已签发' : '已归档' }}
          <span v-if="edition.kind === 'temporary'" class="tag edition-tag">现场临时凭据件</span>
          <span v-else-if="edition.kind === 'linked'" class="tag edition-tag linked">衔接签发 · {{ modeLabel(edition.mode) }}</span>
          <span v-else class="tag edition-tag">公开副本</span>
        </h4>
        <p>含 {{ edition.sections.length }} 条证据<span v-if="edition.credential"> · 凭据/出处 {{ edition.credential }}</span><span v-if="edition.label"> · {{ edition.label }}</span></p>
        <button class="btn" type="button" @click="download(edition)">下载独立 HTML</button>
        <button v-if="edition.state === 'issued'" class="btn" type="button" @click="archive(edition.number)">归档此版本</button>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { listRows, saveRows } from '@/data/local-store'
import { hasReportContent } from '@/dossier/content'
import DossierContent from './DossierContent.vue'
import DossierFieldPanel from './DossierFieldPanel.vue'
import DossierLinkagePanel from './DossierLinkagePanel.vue'
import DossierEvidenceCard from './DossierEvidenceCard.vue'
import { downloadEdition } from '@/dossier/edition'
import { modeLabel } from '@/dossier/linkage'
import {
  addEvidence,
  archiveEdition,
  confirmSectionReview,
  eligibleSections,
  evidenceKinds,
  issueEdition,
  readDossier,
  saveDossier,
  saveSectionInternalNote,
  type Dossier,
  type Edition,
  type EvidenceKind,
  type Section,
} from '@/dossier/records'

const route = useRoute()
const reports = listRows('report')
const report = ref(String(reports[0]?.['报告编号'] ?? ''))
const kind = ref<EvidenceKind>('indicator')
const source = ref('')
const body = ref('')
const audience = ref<Section['audience']>('review')
const dossier = ref<Dossier>(readDossier(report.value))
const message = ref('')
const storeTick = ref(0)
const decisions = { pending: '待复核', accepted: '已确认', returned: '已退回' }
const formalTitle = ref('')
const formalDeadline = ref('')
const formalBody = ref('')
const formalError = ref('')

const availableRows = computed(() => {
  void storeTick.value
  return listRows(kind.value).filter(row => String(row['报告编号'] ?? '') === report.value)
})
const publicSections = computed(() => eligibleSections(dossier.value))

watch(kind, () => { source.value = '' })
watch(report, value => {
  dossier.value = readDossier(value)
  source.value = ''
  body.value = ''
  message.value = ''
  formalTitle.value = ''
  formalDeadline.value = ''
  formalBody.value = ''
  formalError.value = ''
})

async function focusFieldIntake() {
  await nextTick()
  document.getElementById('field-intake')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const firstInput = document.querySelector<HTMLInputElement>('#field-intake input')
  firstInput?.focus()
}

if (route.hash === '#field-intake') {
  void nextTick(focusFieldIntake)
}

function persist(next: Dossier, status: string) {
  saveDossier(report.value, next)
  dossier.value = next
  storeTick.value += 1
  message.value = status
}

function addSection() {
  const row = availableRows.value.find(item => String(item.id) === source.value)
  if (!row) {
    message.value = '请选择同报告来源条目；若现场说明暂时没有处置来源，请使用「现场说明接办」入口。'
    return
  }
  try {
    persist(addEvidence(dossier.value, kind.value, row, body.value, audience.value, { origin: 'business-record' }), '材料已加入复核。')
    body.value = ''
  } catch (error) {
    message.value = error instanceof Error ? error.message : '材料未保存。'
  }
}

/** 补录一条本报告的正式处置业务记录，并把措辞不同的核准段直接登记为正式来源证据。 */
function supplementFormal() {
  formalError.value = ''
  const title = formalTitle.value.trim()
  const text = formalBody.value
  if (!title) {
    formalError.value = '请填写正式处置的措施内容（来源标题）。'
    return
  }
  if (!hasReportContent(text, 'review')) {
    formalError.value = '请填写后补正式处置中措辞不同的核准段正文。'
    return
  }
  try {
    const rows = listRows('measure')
    const id = Math.max(0, ...rows.map(row => Number(row.id) || 0)) + 1
    const today = new Date().toISOString().slice(0, 10)
    const row = {
      id,
      status: '已核准',
      pending: false,
      abnormal: false,
      对应预警: '停止看护条件',
      措施内容: title,
      执行期限: formalDeadline.value.trim() || '按停止看护条件执行',
      措施编号: `CS-${report.value}-${id}`,
      经手分析师: '接办值班',
      登记日期: today,
      备注: '报告证据包内补录的正式处置来源',
      报告编号: report.value,
    }
    saveRows('measure', [...rows, row])
    const next = addEvidence(dossier.value, 'measure', row, text, 'public', {
      origin: 'formal-supplement',
      sourceRef: String(id),
      operation: dossier.value.link?.operation,
    })
    persist(next, `正式处置条目 #${id} 已补录，其核准段已加入复核材料（待复核人乙确认）。`)
    formalTitle.value = ''
    formalDeadline.value = ''
    formalBody.value = ''
    source.value = String(id)
    kind.value = 'measure'
  } catch (error) {
    formalError.value = error instanceof Error ? error.message : '正式处置补录失败。'
  }
}

function decide(id: string, decision: Section['decision']) {
  const sectionList = dossier.value.sectionList.map(section => section.id === id ? { ...section, decision } : section)
  persist({ ...dossier.value, sectionList }, decisions[decision])
}

function onConfirmCard(id: string, reviewer: string, scope: string) {
  try {
    const next = confirmSectionReview(dossier.value, id, { reviewer, scope })
    persist(next, `复核人 ${reviewer.trim()} 已确认该获准段及适用范围，出处可核。`)
  } catch (error) {
    message.value = error instanceof Error ? error.message : '复核确认失败。'
  }
}

function onNoteCard(id: string, note: string) {
  persist(saveSectionInternalNote(dossier.value, id, note), '内部备注已保存；公开独立文件不会包含该备注。')
}

function issue() {
  const link = dossier.value.link
  if (link && link.status !== 'issued') {
    message.value = '两份互斥获准段尚未选定采用路径，请在「处置衔接与下一版签发」中选择一条路径后签发。'
    return
  }
  try {
    const next = issueEdition(dossier.value)
    persist(next, `第 ${next.sequence} 版已签发。`)
  } catch (error) {
    message.value = error instanceof Error ? error.message : '签发失败。'
  }
}

function archive(number: number) {
  persist(archiveEdition(dossier.value, number), `第 ${number} 版已归档。`)
}

function download(edition: Edition) {
  downloadEdition(report.value, edition)
}

function tempEditionFor(item: Section): Edition | null {
  return dossier.value.editions.find(edition =>
    edition.kind === 'temporary' && edition.sections.some(section => section.id === item.id),
  ) ?? null
}
</script>

<style scoped>
.dossier { display: grid; gap: 1rem; }
.head-actions { display: flex; gap: .5rem; flex-wrap: wrap; }
.evidence-form { display: grid; gap: .6rem; justify-items: start; border: 1px solid var(--border, #d8dee6); border-radius: 10px; padding: 1rem; background: #fff; }
.evidence-form h3 { margin: 0; }
.evidence-form label { display: flex; gap: .6rem; align-items: start; font-size: 13px; }
.evidence-form textarea { width: min(38rem, 65vw); min-height: 5rem; }
.source-empty { margin: 0; font-size: 13px; color: #9a3412; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 6px; padding: .45rem .6rem; }
.link { border: none; background: none; color: var(--brand, #175849); cursor: pointer; padding: 0; text-decoration: underline; font: inherit; }
.supplement-box { width: min(46rem, 90vw); border: 1px dashed #c3c8d2; border-radius: 8px; padding: .5rem .7rem; font-size: 13px; }
.supplement-box summary { cursor: pointer; color: var(--brand, #175849); }
.supplement-grid { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; margin-top: .6rem; }
.supplement-grid label { display: grid; gap: .25rem; }
.supplement-grid label.wide { grid-column: 1 / -1; }
.supplement-grid input, .supplement-grid textarea { width: 100%; box-sizing: border-box; border: 1px solid #c3c8d2; border-radius: 6px; padding: 7px 9px; font: inherit; }
.supplement-grid .btn { justify-self: start; }
.error-text { color: #b42318; font-size: 13px; margin: 0; grid-column: 1 / -1; }
.status-line { min-height: 1.2em; margin: 0; color: #067647; font-size: 13px; }
.evidence-card { border: 1px solid #c3c8d2; padding: .8rem; margin: .5rem 0; border-radius: 8px; background: #fff; }
.evidence-card .btn { margin-right: .4rem; }
.tag { display: inline-block; border-radius: 999px; padding: 1px 9px; border: 1px solid #cbd5e1; color: #475569; background: #f1f5f9; font-size: 12px; margin-left: .4rem; vertical-align: middle; }
.edition-tag.linked { background: #e7f1ec; border-color: #b9d2c6; color: var(--brand, #175849); }
@media (max-width: 720px) { .supplement-grid { grid-template-columns: 1fr; } }
</style>
