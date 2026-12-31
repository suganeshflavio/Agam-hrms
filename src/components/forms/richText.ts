// Announcement messages are a small subset of HTML (the API sanitises them on
// save). Display code runs them through this allow-list as well, so nothing
// but formatting and safe links ever reaches the page.
const TAGS = new Set(['P', 'BR', 'DIV', 'B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'A'])
const SAFE_LINK = /^(https?:\/\/|mailto:)/i

const escapeText = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const isRichText = (value: string) => /<[a-z][^>]*>/i.test(value)

export function sanitizeRichText(value: string | null | undefined): string {
  const input = value || ''
  if (!isRichText(input)) return escapeText(input).replace(/\r?\n/g, '<br>')
  const doc = new DOMParser().parseFromString(`<div>${input}</div>`, 'text/html')
  const clean = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeText(node.textContent || '')
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const el = node as Element
    const inner = Array.from(el.childNodes).map(clean).join('')
    if (!TAGS.has(el.tagName)) return ['SCRIPT', 'STYLE'].includes(el.tagName) ? '' : inner
    const tag = el.tagName.toLowerCase()
    if (tag === 'br') return '<br>'
    if (tag === 'a') {
      const href = (el.getAttribute('href') || '').trim()
      if (!SAFE_LINK.test(href)) return inner
      return `<a href="${href.replace(/"/g, '&quot;')}" target="_blank" rel="noopener noreferrer">${inner}</a>`
    }
    return `<${tag}>${inner}</${tag}>`
  }
  return Array.from(doc.body.firstChild?.childNodes || []).map(clean).join('')
}

export const richTextIsEmpty = (value: string) =>
  !new DOMParser().parseFromString(value || '', 'text/html').body.textContent?.trim()
