<template>
  <section id="field-intake" class="panel field-intake-panel" aria-labelledby="field-intake-title">
    <header class="panel-head">
      <h3 id="field-intake-title">现场说明接办 <span class="badge">暂无处置来源 · 也可接办</span></h3>
      <p class="hint">
        现场交来、已作为临时措施实际交出的说明，先凭临时凭据接进复核队列；
        补录正式处置并经主管衔接核准后，再决定下一版采用哪一段。
      </p>
    </header>
    <form class="field-form" @submit.prevent="submit">
      <label class="field">
        <span>说明名称 <em>*</em>（同名材料核对用）</span>
        <input v-model="name" maxlength="80" required placeholder="如：停止看护条件现场说明" />
      </label>
      <div class="field-row">
        <label class="field">
          <span>临时凭据编号</span>
          <input v-model="credential" maxlength="80" placeholder="留空自动生成，如 LS-REPO-0003-01" />
        </label>
        <label class="field">
          <span>同次现场操作编号</span>
          <input v-model="operation" maxlength="80" placeholder="如 XC-20261211-03" />
        </label>
      </div>
      <label class="field">
        <span>交件人 / 来件编号（仅内阅留痕）</span>
        <input v-model="carrier" maxlength="120" placeholder="如：现场值班 · IN-0912" />
      </label>
      <fieldset class="choice-fieldset">
        <legend>接办性质</legend>
        <label class="choice">
          <input v-model="intakeKind" type="radio" value="temp" />
          <span>首份现场说明：作为临时措施接办，并登记已交出的归档临时凭据件</span>
        </label>
        <label class="choice">
          <input v-model="intakeKind" type="radio" value="same-name" />
          <span>未经确认的同名现场说明：只登记为「同名待核对」，不进入签发</span>
        </label>
      </fieldset>
      <label class="field">
        <span>使用范围</span>
        <select v-model="audience">
          <option value="public">拟公开（复核获准后可进入下一版）</option>
          <option value="review">仅内部复核</option>
        </select>
      </label>
      <label class="field">
        <span>说明正文 <em>*</em>（应含停止看护的条件说明；支持段落与重点）</span>
        <textarea v-model="body" rows="6" required placeholder="&lt;p&gt;停止看护条件：……&lt;/p&gt;&lt;p&gt;条件达成后……&lt;/p&gt;"></textarea>
      </label>
      <label v-if="intakeKind === 'temp'" class="check-line">
        <input v-model="handedOver" type="checkbox" />
        <span>该说明已作为临时措施实际交出：同步生成原临时凭据件并归档，签发记录中可下载原实发文字</span>
      </label>
      <p v-if="error" class="error-text" role="alert">{{ error }}</p>
      <div class="actions">
        <button class="btn primary" type="submit">接办现场说明</button>
        <button class="btn" type="button" @click="fillExample">填入停止看护条件示例</button>
      </div>
    </form>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { acceptFieldStatement } from '@/dossier/field-intake'
import type { Dossier } from '@/dossier/records'

const props = defineProps<{ dossier: Dossier; report: string }>()
const emit = defineEmits<{
  (e: 'persist', next: Dossier, message: string): void
}>()

const name = ref('')
const credential = ref('')
const operation = ref('')
const carrier = ref('')
const body = ref('')
const audience = ref<'public' | 'review'>('public')
const intakeKind = ref<'temp' | 'same-name'>('temp')
const handedOver = ref(true)
const error = ref('')

function fillExample() {
  name.value = '停止看护条件现场说明'
  operation.value = props.report ? `${props.report}-XC` : 'XC-20261211-03'
  carrier.value = '现场值班 · 交件登记 IN-1211'
  audience.value = 'public'
  intakeKind.value = 'temp'
  handedOver.value = true
  body.value = '<p>现场已按临时措施执行看护。<strong>停止看护条件：</strong>看护对象连续 24 小时无异常，且现场负责人与值守复核人均签字确认。</p><p>条件全部满足后，方可停止看护并转入正式处置；条件未满足前继续看护。</p>'
  error.value = ''
}

function submit() {
  error.value = ''
  try {
    const result = acceptFieldStatement(props.dossier, {
      report: props.report,
      name: name.value,
      body: body.value,
      credential: credential.value,
      operation: operation.value,
      carrier: carrier.value,
      audience: audience.value,
      unconfirmed: intakeKind.value === 'same-name',
      handedOver: handedOver.value,
    })
    const credentialCode = result.section.credential ?? ''
    const editionText = result.temporaryEdition ? `原临时件已登记为第 ${result.temporaryEdition.number} 版（已归档）。` : '未生成临时出件。'
    emit('persist', result.dossier, `现场说明「${result.section.title}」已接办，临时凭据 ${credentialCode}。${editionText}请两位复核人分别确认获准段。`)
    name.value = ''
    credential.value = ''
    body.value = ''
    carrier.value = ''
    handedOver.value = true
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '现场说明接办失败，请核对后重试。'
  }
}
</script>

<style scoped>
.panel { border: 1px solid #c3c8d2; border-radius: 10px; padding: 1rem 1.1rem; background: #fcfefd; }
.panel-head h3 { margin: 0 0 .25rem; display: flex; flex-wrap: wrap; gap: .5rem; align-items: center; }
.badge { font-size: 12px; font-weight: 400; color: var(--brand, #175849); background: #e7f1ec; border: 1px solid #b9d2c6; border-radius: 999px; padding: 2px 10px; }
.hint { color: #64748b; font-size: 13px; margin: 0 0 .8rem; line-height: 1.6; }
.field-form { display: grid; gap: .7rem; }
.field { display: grid; gap: .3rem; font-size: 13px; }
.field > span { color: #475569; }
.field em { color: #b42318; font-style: normal; }
.field input, .field select, .field textarea { width: 100%; box-sizing: border-box; border: 1px solid #c3c8d2; border-radius: 6px; padding: 7px 9px; font: inherit; }
.field textarea { resize: vertical; }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: .7rem; }
.choice-fieldset { border: 1px dashed #c3c8d2; border-radius: 8px; padding: .5rem .7rem; margin: 0; display: grid; gap: .35rem; font-size: 13px; }
.choice-fieldset legend { padding: 0 .4rem; color: #475569; }
.choice { display: flex; gap: .5rem; align-items: flex-start; }
.choice input, .check-line input { accent-color: var(--brand, #175849); margin-top: 2px; }
.check-line { display: flex; gap: .5rem; align-items: flex-start; font-size: 13px; color: #334155; }
.actions { display: flex; gap: .6rem; flex-wrap: wrap; }
.error-text { color: #b42318; font-size: 13px; margin: 0; }
@media (max-width: 720px) { .field-row { grid-template-columns: 1fr; } }
</style>
