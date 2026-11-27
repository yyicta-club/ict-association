/**
 * 通用入参校验函数（无副作用，便于单测）。
 *
 * 约定：
 * - 返回值统一为 Result 形式：成功带 value，失败带可直接展示给用户的中文文案
 * - 长度上限与数据库表结构对齐，避免写入时才发现超长
 * - 查询参数解析（未知参数 / 重复参数 / 整数范围）也放在这里，
 *   供文章、分类、标签、评论、轮播图各模块共用，避免出现第二份实现
 */

/** 用户名最大长度，对齐 admins.username VARCHAR(50) */
export const USERNAME_MAX_LENGTH = 50

/** 密码最小长度，与 scripts/seed-admin.ts 的 MIN_PASSWORD_LENGTH 保持一致 */
export const PASSWORD_MIN_LENGTH = 8

/** 密码最大长度，限制超长输入拖垮 argon2 哈希 */
export const PASSWORD_MAX_LENGTH = 128

/** 邮箱最大长度，对齐 admins.email VARCHAR(255) */
export const EMAIL_MAX_LENGTH = 255

/** 用户名字符集：字母、数字、下划线、中划线、点 */
const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/

/** 邮箱格式：本地部分@域名，域名至少包含一级点号后缀 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 校验结果 */
export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; message: string }

/**
 * slug 字符集：小写字母、数字，单个连字符分隔。
 * 不允许大写字母、空格、下划线、中文，也不允许首尾连字符与连续连字符。
 *
 * 这是 slug 规则的**唯一来源**：文章、分类、标签都复用它。
 */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * 校验并归一化 slug（URL 标识）。
 *
 * 通用实现：文章（≤200）、分类（≤50）、标签（≤50）共用同一份规则，
 * 只用 maxLength 与 label 区分长度上限与提示文案。
 */
export function validateSlug(
  raw: unknown,
  maxLength: number,
  label = 'slug',
): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: `${label} 不能为空` }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: `${label} 必须是字符串` }
  }
  const value = raw.trim()
  if (value === '') {
    return { ok: false, message: `${label} 不能为空` }
  }
  if (value.length > maxLength) {
    return { ok: false, message: `${label} 长度不能超过 ${maxLength} 位` }
  }
  if (!SLUG_PATTERN.test(value)) {
    return { ok: false, message: `${label} 只能包含小写字母、数字和连字符` }
  }
  return { ok: true, value }
}

/* ============================ 请求体通用校验（各模块共用） ============================ */

/**
 * 拒绝未知字段。
 * 请求体只允许出现白名单里的字段，多余字段一律 400。
 */
export function rejectUnknownFields(
  body: Record<string, unknown>,
  allowed: readonly string[],
): ValidationResult<true> {
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    return { ok: false, message: `不支持的字段: ${unknown.join(', ')}` }
  }
  return { ok: true, value: true }
}

/** 判断请求体是否为 JSON 对象（排除数组与 null） */
export function isJsonObject(body: unknown): body is Record<string, unknown> {
  return typeof body === 'object' && body !== null && !Array.isArray(body)
}

/* ============================ 查询参数解析（各模块共用） ============================ */

/** 查询参数条目（保留重复出现的参数） */
export type QueryEntries = Map<string, string[]>

/**
 * 解析查询字符串，**保留重复参数**。
 *
 * Hono 的 `c.req.query()` 对同名参数只返回第一个值，
 * 这里自己解析，才能识别"重复查询参数"这类非法输入。
 */
export function parseQueryEntries(search: string): QueryEntries {
  const entries: QueryEntries = new Map()
  const raw = search.startsWith('?') ? search.slice(1) : search
  if (raw === '') return entries

  for (const [key, value] of new URLSearchParams(raw).entries()) {
    const list = entries.get(key)
    if (list) {
      list.push(value)
    } else {
      entries.set(key, [value])
    }
  }
  return entries
}

/**
 * 校验查询参数的结构：未知参数与重复参数一律拒绝。
 */
export function validateQueryShape(
  entries: QueryEntries,
  allowed: readonly string[],
): ValidationResult<true> {
  const unknown = [...entries.keys()].filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    return { ok: false, message: `不支持的参数: ${unknown.join(', ')}` }
  }
  for (const [key, values] of entries) {
    if (values.length > 1) {
      return { ok: false, message: `参数 ${key} 不能重复` }
    }
  }
  return { ok: true, value: true }
}

/**
 * 解析带范围的整数查询参数。
 *
 * 只接受十进制整数字符串（`"1"` 合法；`"1.5"` / `"abc"` / `"-1"` / `""` 一律拒绝）。
 */
export function parseBoundedIntParam(
  raw: string,
  name: string,
  min: number,
  max: number,
): ValidationResult<number> {
  const value = raw.trim()
  if (!/^\d+$/.test(value)) {
    return { ok: false, message: `${name} 必须是整数` }
  }
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
    return { ok: false, message: `${name} 必须在 ${min} 到 ${max} 之间` }
  }
  return { ok: true, value: parsed }
}

/** 列表默认页码 */
export const PAGE_DEFAULT = 1

/** 列表默认每页条数 */
export const PAGE_SIZE_DEFAULT = 20

/** 列表页码上限（避免 OFFSET 溢出） */
export const PAGE_MAX = 1_000_000

/** 列表每页条数上限 */
export const PAGE_SIZE_MAX = 100

/**
 * 解析分页参数（缺省 page=1 / pageSize=20，超界一律失败）。
 */
export function parsePagingParams(
  entries: QueryEntries,
): ValidationResult<{ page: number; pageSize: number }> {
  const pageRaw = entries.get('page')?.[0]
  const pageSizeRaw = entries.get('pageSize')?.[0]

  const page =
    pageRaw === undefined
      ? ({ ok: true, value: PAGE_DEFAULT } as const)
      : parseBoundedIntParam(pageRaw, 'page', 1, PAGE_MAX)
  if (!page.ok) return page

  const pageSize =
    pageSizeRaw === undefined
      ? ({ ok: true, value: PAGE_SIZE_DEFAULT } as const)
      : parseBoundedIntParam(pageSizeRaw, 'pageSize', 1, PAGE_SIZE_MAX)
  if (!pageSize.ok) return pageSize

  return { ok: true, value: { page: page.value, pageSize: pageSize.value } }
}

/**
 * 校验并归一化用户名。
 * 去除首尾空白；仅允许字母、数字、下划线、中划线与点。
 */
export function validateUsername(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: '用户名不能为空' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '用户名必须是字符串' }
  }
  const value = raw.trim()
  if (value === '') {
    return { ok: false, message: '用户名不能为空' }
  }
  if (value.length > USERNAME_MAX_LENGTH) {
    return { ok: false, message: `用户名长度不能超过 ${USERNAME_MAX_LENGTH} 位` }
  }
  if (!USERNAME_PATTERN.test(value)) {
    return { ok: false, message: '用户名只能包含字母、数字、下划线、中划线和点' }
  }
  return { ok: true, value }
}

/**
 * 校验密码。
 * 密码不做 trim（首尾空格也属于密码内容），只校验长度。
 */
export function validatePassword(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: '密码不能为空' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '密码必须是字符串' }
  }
  if (raw.length < PASSWORD_MIN_LENGTH) {
    return { ok: false, message: `密码至少 ${PASSWORD_MIN_LENGTH} 位` }
  }
  if (raw.length > PASSWORD_MAX_LENGTH) {
    return { ok: false, message: `密码长度不能超过 ${PASSWORD_MAX_LENGTH} 位` }
  }
  return { ok: true, value: raw }
}

/**
 * 校验并归一化邮箱。
 *
 * - undefined / null / 空串 -> null（创建时视为未填写；修改时视为清空邮箱）
 * - 非法格式 -> 失败
 */
export function validateEmail(raw: unknown): ValidationResult<string | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '邮箱必须是字符串' }
  }
  const value = raw.trim()
  if (value === '') {
    return { ok: true, value: null }
  }
  if (value.length > EMAIL_MAX_LENGTH) {
    return { ok: false, message: `邮箱长度不能超过 ${EMAIL_MAX_LENGTH} 位` }
  }
  if (!EMAIL_PATTERN.test(value)) {
    return { ok: false, message: '邮箱格式不正确' }
  }
  return { ok: true, value }
}
