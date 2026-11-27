/**
 * 日期 / 数字格式化工具。
 *
 * 后端时间字段是 MySQL `DATETIME` 字符串（`YYYY-MM-DD HH:mm:ss`），
 * 这里统一做解析与展示，避免各页面各写一份。
 */

/** 把后端 DATETIME 字符串解析成 Date（兼容 `T` 分隔与空值） */
export function parseBackendDate(value: string | null | undefined): Date | null {
    if (!value) return null
    const normalized = value.includes('T') ? value : value.replace(' ', 'T')
    const date = new Date(normalized)
    return Number.isNaN(date.getTime()) ? null : date
}

function pad(value: number): string {
    return String(value).padStart(2, '0')
}

/** `2026-11-11` */
export function formatDate(value: string | null | undefined): string {
    const date = parseBackendDate(value)
    if (!date) return '--'
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** `2026-11-11 21:14` */
export function formatDateTime(value: string | null | undefined): string {
    const date = parseBackendDate(value)
    if (!date) return '--'
    return `${formatDate(value)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** `11.11` —— 前台卡片使用的短日期 */
export function formatDotDate(value: string | null | undefined): string {
    const date = parseBackendDate(value)
    if (!date) return '--'
    return `${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
}

/** ISO 8601 字符串（用于 `<time datetime>` 属性） */
export function toIsoDate(value: string | null | undefined): string {
    const date = parseBackendDate(value)
    if (!date) return ''
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 千分位数字 */
export function formatNumber(value: number | null | undefined): string {
    if (value === null || value === undefined || Number.isNaN(value)) return '0'
    return value.toLocaleString('zh-CN')
}
