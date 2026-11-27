/**
 * 标签模块入参校验（纯函数，无副作用，便于单测）。
 *
 * 约定：
 * - 返回值统一为 Result 形式：成功带 value，失败带可直接展示给用户的中文文案
 * - 长度上限与 tags 表结构对齐（name / slug 均为 VARCHAR(50)），避免写入时才发现超长
 * - 校验失败一律发生在任何数据库读写之前（路由层先跑本模块，再进服务层）
 * - 报错文案不回显用户输入内容，避免把标签名等原始内容写进日志
 */
import { validateArticleId } from './article-validation'
import type { ValidationResult } from './validation'
import { isJsonObject, rejectUnknownFields, validateSlug } from './validation'

/** 标签名最大长度，对齐 tags.name VARCHAR(50) */
export const TAG_NAME_MAX_LENGTH = 50

/** slug 最大长度，对齐 tags.slug VARCHAR(50) */
export const TAG_SLUG_MAX_LENGTH = 50

/** 单篇文章最多关联的标签数量（去重后计数） */
export const ARTICLE_TAG_MAX_COUNT = 20

/** 创建标签接口允许的字段 */
export const CREATE_TAG_FIELDS = ['name', 'slug'] as const

/** 删除标签接口允许的字段 */
export const DELETE_TAG_FIELDS = ['id'] as const

/** 设置文章标签接口允许的字段 */
export const SET_ARTICLE_TAGS_FIELDS = ['articleId', 'tagIds'] as const

/**
 * 校验并归一化标签名。
 * 去除首尾空白；长度上限对齐 tags.name。
 */
export function validateTagName(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: '标签名不能为空' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '标签名必须是字符串' }
  }
  const value = raw.trim()
  if (value === '') {
    return { ok: false, message: '标签名不能为空' }
  }
  if (value.length > TAG_NAME_MAX_LENGTH) {
    return { ok: false, message: `标签名长度不能超过 ${TAG_NAME_MAX_LENGTH} 位` }
  }
  return { ok: true, value }
}

/**
 * 由标签名派生 slug。
 *
 * 规则：
 * - 先转小写
 * - 连续的**非** `[a-z0-9]` 字符折叠成单个 `-`
 * - 去掉首尾的 `-`
 *
 * 纯中文名等不含 ASCII 字母 / 数字的名称，派生结果为空串，
 * 此时必须显式提供 slug（由调用方转成 400）。
 */
export function deriveTagSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '')
}

/**
 * 解析 slug：显式传入时走共享规则，缺省时由标签名派生。
 *
 * 派生结果为空（例如纯中文名）→ 400，提示必须显式提供 slug。
 */
function resolveTagSlug(raw: unknown, name: string): ValidationResult<string> {
  if (raw === undefined) {
    const derived = deriveTagSlug(name)
    if (derived === '') {
      return { ok: false, message: '无法从标签名派生 slug，必须显式提供 slug' }
    }
    if (derived.length > TAG_SLUG_MAX_LENGTH) {
      return { ok: false, message: `slug 长度不能超过 ${TAG_SLUG_MAX_LENGTH} 位` }
    }
    return { ok: true, value: derived }
  }

  // 显式传入（含 null / 空串）一律走共享的 slug 规则
  return validateSlug(raw, TAG_SLUG_MAX_LENGTH, 'slug')
}

/** 创建标签的请求体（已完成格式校验） */
export type CreateTagRequest = {
  name: string
  slug: string
}

/** 删除标签的请求体（已完成格式校验） */
export type DeleteTagRequest = {
  id: number
}

/** 设置文章标签的请求体（已完成格式校验） */
export type SetArticleTagsRequest = {
  articleId: number
  /** 去重后的标签 id（按首次出现顺序） */
  tagIds: number[]
}

/**
 * 解析并校验创建标签的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何数据库读写。
 */
export function parseCreateTagRequest(body: unknown): ValidationResult<CreateTagRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, CREATE_TAG_FIELDS)
  if (!unknown.ok) return unknown

  const name = validateTagName(body.name)
  if (!name.ok) return name

  const slug = resolveTagSlug(body.slug, name.value)
  if (!slug.ok) return slug

  return { ok: true, value: { name: name.value, slug: slug.value } }
}

/**
 * 解析并校验删除标签的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何数据库读写。
 */
export function parseDeleteTagRequest(body: unknown): ValidationResult<DeleteTagRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, DELETE_TAG_FIELDS)
  if (!unknown.ok) return unknown

  const id = validateArticleId(body.id)
  if (!id.ok) return id

  return { ok: true, value: { id: id.value } }
}

/**
 * 解析并校验设置文章标签的请求体。
 *
 * 规则：
 * - 请求体必须是 JSON 对象，且只允许 `articleId` / `tagIds` 两个字段
 * - `articleId` 必须是正安全整数
 * - `tagIds` 必须是数组；允许空数组（语义 = 清空该文章的全部标签关联）
 * - 每一项都必须是**数字类型**的正安全整数（字符串、小数、负数、布尔一律拒绝）
 * - 先按首次出现顺序去重，去重后数量上限 20 个
 */
export function parseSetArticleTagsRequest(body: unknown): ValidationResult<SetArticleTagsRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, SET_ARTICLE_TAGS_FIELDS)
  if (!unknown.ok) return unknown

  const articleId = validateArticleId(body.articleId)
  if (!articleId.ok) {
    return { ok: false, message: 'articleId 必须是正整数' }
  }

  const raw = body.tagIds
  if (!Array.isArray(raw)) {
    return { ok: false, message: 'tagIds 必须是数组' }
  }

  const tagIds: number[] = []
  const seen = new Set<number>()
  for (const item of raw) {
    const id = validateArticleId(item)
    if (!id.ok) {
      return { ok: false, message: 'tagIds 中的每一项都必须是正整数' }
    }
    if (seen.has(id.value)) continue
    seen.add(id.value)
    tagIds.push(id.value)
  }

  if (tagIds.length > ARTICLE_TAG_MAX_COUNT) {
    return { ok: false, message: `tagIds 的数量不能超过 ${ARTICLE_TAG_MAX_COUNT} 个` }
  }

  return { ok: true, value: { articleId: articleId.value, tagIds } }
}
