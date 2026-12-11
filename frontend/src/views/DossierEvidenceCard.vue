<template>
  <article class="evidence-card" :class="{ 'is-withheld': item.withheld, 'is-same-name': item.origin === 'same-name' }">
    <h4>{{ evidenceKinds[item.kind].label }} · {{ item.title }}</h4>
    <p class="meta-line">
      <span class="tag" :class="audienceClass">{{ item.audience === 'public' ? '公开副本' : '内部复核' }}</span>
      <span class="tag" :class="decisionClass">{{ decisions[item.decision] }}</span>
      <span v-if="originLabel" class="tag origin">{{ originLabel }}</span>
      <span v-if="item.withheld" class="tag withheld">衔接未采用 · 仅内阅保留</span>
      <span v-if="item.issuedInEdition" class="tag issued">已采用 · 第 {{ item.issuedInEdition }} 版</span>
    </p>
    <p v-if="provenance" class="provenance">{{ provenance }}</p>
    <p v-if="item.origin === 'same-name'" class="same-name-warn" role="note">
      同名现场说明，未经确认，正在等待核对；不会进入任何签发版本。
    </p>
    <DossierContent :body="item.body" audience="review" />

    <div class="confirm-box">
      <label class="inline-field">
        <span>复核人</span>
        <input v-model="reviewer" maxlength="40" placeholder="两位复核人分别署名" />
      </label>
      <label class="inline-field scope-field">
        <span>本段获准的适用范围</span>
        <input v-model="scope" maxlength="160" placeholder="如：连续 24 小时无异常且双方签字" />
      </label>
      <button class="btn primary" type="button" @click="confirm">复核确认本段获准</button>
      <button class="btn" type="button" @click="emit('return', item.id)">退回材料</button>
    </div>
    <p v-if="item.decision === 'accepted' && item.reviewer" class="confirmed-line">
      获准出处可核：复核人 {{ item.reviewer }} · 适用范围「{{ item.scope }}」· {{ formatDateTime(item.confirmedAt) }}
    </p>

    <details class="internal-note">
      <summary>内部备注（不进入公开文件）</summary>
      <label class="inline-field">
        <span>待办 / 内部说明</span>
        <textarea v-model="note" rows="2" maxlength="1000" placeholder="仅内阅保留，公开独立文件不会包含"></textarea>
      </label>
      <button class="btn" type="button" @click="saveNote">保存内部备注</button>
      <span v-if="noteSaved" class="saved-hint">已保存</span>
    </details>
    <p v-if="item.internalNote" class="note-display">内部备注（仅内阅，不进公开文件）：{{ item.internalNote }}</p>

    <button v-if="tempEdition" class="btn" type="button" @click="emit('download', tempEdition)">
      下载原临时件（第 {{ tempEdition.number }} 版 · 已归档）
    </button>
  </article>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import DossierContent from './DossierContent.vue'
import { evidenceKinds, formatDateTime, type Edition, type Section } from '@/dossier/records'

const props = defineProps<{ item: Section; tempEdition?: Edition | null }>()
const emit = defineEmits<{
  (e: 'confirm', id: string, reviewer: string, scope: string): void
  (e: 'return', id: string): void
  (e: 'note', id: string, note: string): void
  (e: 'download', edition: Edition): void
}>()

const decisions = { pending: '待复核', accepted: '已确认获准', returned: '已退回' } as const
const reviewer = ref(props.item.reviewer ?? '')
const scope = ref(props.item.scope ?? '')
const note = ref(props.item.internalNote ?? '')
const noteSaved = ref(false)

watch(() => props.item, (item) => {
  reviewer.value = item.reviewer ?? ''
  scope.value = item.scope ?? ''
  note.value = item.internalNote ?? ''
})

const originLabels: Record<string, string> = {
  'business-record': `业务记录来源 #${props.item.source ?? ''}`,
  'field-temp': `现场临时接办 · 凭据 ${props.item.credential ?? props.item.sourceRef ?? ''}`,
  'formal-supplement': `后补正式处置 · 来源 #${props.item.source ?? props.item.sourceRef ?? ''}`,
  'same-name': `同名待核对 · 凭据 ${props.item.credential ?? ''}`,
}
const originLabel = props.item.origin ? originLabels[props.item.origin] ?? '' : (props.item.source != null ? `业务记录来源 #${props.item.source}` : '')

const provenanceParts: string[] = []
if (props.item.operation) provenanceParts.push(`现场操作 ${props.item.operation}`)
if (props.item.docName && props.item.docName !== props.item.title) provenanceParts.push(`说明名称 ${props.item.docName}`)
if (props.item.withheldReason) provenanceParts.push(props.item.withheldReason)
const provenance = provenanceParts.join('；')

const audienceClass = props.item.audience === 'public' ? 'tag-public' : 'tag-review'
const decisionClass = props.item.decision === 'accepted' ? 'tag-accepted' : props.item.decision === 'returned' ? 'tag-returned' : 'tag-pending'

function confirm() {
  emit('confirm', props.item.id, reviewer.value, scope.value)
}

function saveNote() {
  emit('note', props.item.id, note.value)
  noteSaved.value = true
  setTimeout(() => { noteSaved.value = false }, 1500)
}
</script>

<style scoped>
.evidence-card { border: 1px solid #c3c8d2; padding: .8rem 1rem; margin: .5rem 0; border-radius: 8px; background: #fff; }
.evidence-card.is-withheld { border-style: dashed; background: #f8fafc; }
.evidence-card.is-same-name { border-color: #e0b341; background: #fffdf5; }
.meta-line { display: flex; flex-wrap: wrap;; gap: .4rem; margin: .3rem 0; font-size: 12px; }
.tag { display: inline-block; border-radius: 999px; padding: 1px 9px; border: 1px solid #cbd5e1; color: #475569; background: #f1f5f9; }
.tag-public { background: #e7f1ec; border-color: #b9d2c6; color: var(--brand, #175849); }
.tag-review { background: #f1f5f9; }
.tag-pending { background: #fff7ed; border-color: #fed7aa; color: #9a3412; }
.tag-accepted { background: #ecfdf3; border-color: #abefc6; color: #067647; }
.tag-returned { background: #fef3f2; border-color: #fecdca; color: #b42318; }
.tag.origin { background: #f5f3ff; border-color: #ddd6fe; color: #6d28d9; }
.tag.withheld { background: #fef3f2; border-color: #fecdca; color: #b42318; }
.tag.issued { background: #ecfdf3; border-color: #abefc6; color: #067647; }
.provenance { font-size: 12px; color: #64748b; margin: .2rem 0 .5rem; }
.same-name-warn { font-size: 13px; color: #92400e; background: #fef3c7; border: 1px solid #fde68a; border-radius: 6px; padding: .4rem .6rem; }
.confirm-box { display: flex; flex-wrap: wrap; gap: .5rem; align-items: end; margin-top: .6rem; }
.inline-field { display: grid; gap: .2rem; font-size: 12px; color: #475569; }
.inline-field input, .inline-field textarea { border: 1px solid #c3c8d2; border-radius: 6px; padding: 6px 8px; font: inherit; min-width: 10rem; }
.scope-field { flex: 1; min-width: 16rem; }
.confirmed-line { font-size: 12px; color: #067647; margin: .5rem 0 0; }
.internal-note { margin-top: .6rem; font-size: 13px; }
.internal-note summary { cursor: pointer; color: #64748b; }
.internal-note .inline-field { margin: .5rem 0; }
.saved-hint { color: #067647; font-size: 12px; margin-left: .5rem; }
.note-display { font-size: 12px; color: #92400e; background: #fffbeb; border: 1px solid #fde68a; border-radius: 6px; padding: .35rem .55rem; margin: .5rem 0 0; white-space: pre-wrap; }
.evidence-card .btn { margin-right: .4rem; margin-top: .4rem; }
</style>
