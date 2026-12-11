import { reportContent } from './content'
import { evidenceKinds, type Edition } from './records'

export function publicEditionDocument(report: string, edition: Edition): string {
  const output = document.implementation.createHTMLDocument(`公开报告 ${report} 第 ${edition.number} 版`)
  output.documentElement.lang = 'zh-CN'
  const encoding = output.createElement('meta')
  encoding.setAttribute('charset', 'utf-8')
  output.head.prepend(encoding)
  const heading = output.createElement('h1')
  heading.textContent = output.title
  output.body.append(heading)
  for (const item of edition.sections) {
    const section = output.createElement('section')
    const title = output.createElement('h2')
    title.textContent = `${evidenceKinds[item.kind].label} · ${item.title}`
    section.append(title, output.adoptNode(reportContent(item.body, 'public')))
    output.body.append(section)
  }
  return '<!doctype html>\n' + output.documentElement.outerHTML
}

/** 下载某一版的公开独立 HTML：只含该版快照中的实际获准正文。 */
export function downloadEdition(report: string, edition: Edition, filename?: string): void {
  const blob = new Blob([publicEditionDocument(report, edition)], { type: 'text/html;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename ?? `公开证据包-第${edition.number}版.html`
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
