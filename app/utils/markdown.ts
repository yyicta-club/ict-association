/**
 * Markdown 渲染。
 *
 * 统一使用 `markdown-it`（`html: false` 禁止原始 HTML，`linkify` 自动识别链接），
 * 服务端与客户端渲染结果一致，文章正文与评论内容共用同一套规则。
 *
 * 安全说明：`markdown-it` 默认的 `validateLink` 会拦截 `javascript:` 等危险协议；
 * 后端入库前也会拒绝原始 HTML 与不安全 scheme，两端双重校验。
 */
import MarkdownIt from 'markdown-it'

const markdown = new MarkdownIt({
    /** 禁止原始 HTML，只允许 Markdown 语法 */
    html: false,
    /** 自动把裸链接转成可点击链接 */
    linkify: true,
    /** 单个换行即换行（更适合社区评论） */
    breaks: true,
    /** 不做智能标点替换，保持原文语气 */
    typographer: false
})

// 外链统一新窗口打开，并补上安全属性
const defaultLinkOpen = markdown.renderer.rules.link_open
    ?? ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options))

markdown.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const href = tokens[idx]?.attrGet('href') ?? ''
    if (/^https?:\/\//i.test(href)) {
        tokens[idx]?.attrSet('target', '_blank')
        tokens[idx]?.attrSet('rel', 'noopener noreferrer')
    }
    return defaultLinkOpen(tokens, idx, options, env, self)
}

/**
 * 渲染 Markdown 为 HTML 字符串。
 *
 * @param source 原始 Markdown
 * @returns HTML 片段；内容为空时返回空串
 */
export function renderMarkdown(source: string | null | undefined): string {
    if (!source) return ''
    return markdown.render(source)
}
