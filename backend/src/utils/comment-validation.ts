/**
 * 评论入参校验（纯函数，无副作用，便于单测）。
 *
 * 约定：
 * - 返回值统一为 Result 形式：成功带 value，失败带可直接展示给用户的中文文案
 * - 长度上限与 comments 表结构对齐（content TEXT / username VARCHAR(50) / email VARCHAR(255)）
 * - 校验失败一律发生在任何数据库读写之前（路由层先跑本模块，再进服务层）
 * - 报错文案不回显用户输入，避免把正文 / 昵称 / 邮箱写进日志
 * - 复用 utils/validation.ts 与 utils/article-validation.ts 的公共实现，不出现第二份规则
 */
import {
  hasRawHtml,
  hasUnsafeUrlScheme,
  utf8ByteLength,
  validateArticleId,
  validateArticleSlug,
} from './article-validation'
import {
  PAGE_DEFAULT,
  PAGE_MAX,
  PAGE_SIZE_DEFAULT,
  PAGE_SIZE_MAX,
  isJsonObject,
  parseBoundedIntParam,
  parsePagingParams,
  parseQueryEntries,
  rejectUnknownFields,
  validateEmail,
  validateQueryShape,
} from './validation'
import type { QueryEntries, ValidationResult } from './validation'

/** 评论内容最大字符数（对齐 comments.content TEXT 的业务上限） */
export const COMMENT_CONTENT_MAX_LENGTH = 2000

/** 评论内容最大字节数（UTF-8 编码后 8 KB） */
export const COMMENT_CONTENT_MAX_BYTES = 8 * 1024

/** 评论昵称最大长度，对齐 comments.username VARCHAR(50) */
export const COMMENT_USERNAME_MAX_LENGTH = 50

/** 评论状态枚举：0 待审核 / 1 已通过 / 2 已删除 */
export const COMMENT_STATUSES = [0, 1, 2] as const

export type CommentStatus = (typeof COMMENT_STATUSES)[number]

/** 审核接口允许的目标状态：只接受 1（通过）或 2（驳回） */
export const COMMENT_AUDIT_STATUSES = [1, 2] as const

export type CommentAuditStatus = (typeof COMMENT_AUDIT_STATUSES)[number]

/** 发表评论接口允许的字段 */
export const CREATE_COMMENT_FIELDS = [
  'article_id',
  'article_slug',
  'content',
  'username',
  'email',
  'parent_id',
] as const

/** 审核评论接口允许的字段 */
export const AUDIT_COMMENT_FIELDS = ['id', 'status'] as const

/** 删除评论接口允许的字段 */
export const DELETE_COMMENT_FIELDS = ['id'] as const

/** 游客端楼层评论列表允许的查询参数 */
export const TOURIST_COMMENT_LIST_FIELDS = ['page', 'pageSize'] as const

/** 后台评论列表允许的查询参数 */
export const ADMIN_COMMENT_LIST_FIELDS = [
  'status',
  'article_id',
  'article_slug',
  'page',
  'pageSize',
] as const

/** 后台评论详情允许的查询参数 */
export const ADMIN_COMMENT_DETAIL_FIELDS = ['id'] as const

/**
 * 校验并归一化评论内容（纯 Markdown）。
 *
 * 拒绝：空值、非字符串、超过 2000 个字符、UTF-8 超过 8 KB、原始 HTML、不安全的 URL scheme。
 * 允许：Markdown 图片语法 `![alt](https://example.com/a.png)`（配图先经 /tourist/static-files/upload 上传取 URL）。
 */
export function validateCommentContent(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: '评论内容不能为空' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '评论内容必须是字符串' }
  }
  const value = raw.replace(/\r\n/g, '\n').trim()
  if (value === '') {
    return { ok: false, message: '评论内容不能为空' }
  }
  if (value.length > COMMENT_CONTENT_MAX_LENGTH) {
    return { ok: false, message: `评论内容长度不能超过 ${COMMENT_CONTENT_MAX_LENGTH} 个字符` }
  }
  if (utf8ByteLength(value) > COMMENT_CONTENT_MAX_BYTES) {
    return { ok: false, message: `评论内容长度不能超过 ${COMMENT_CONTENT_MAX_BYTES} 字节` }
  }
  if (hasRawHtml(value)) {
    return { ok: false, message: '评论内容只允许 Markdown，不允许原始 HTML' }
  }
  if (hasUnsafeUrlScheme(value)) {
    return { ok: false, message: '评论内容包含不安全的链接地址，只允许 http/https 等安全协议' }
  }
  return { ok: true, value }
}

/**
 * 校验并归一化评论昵称。
 * 必填；去除首尾空白；长度上限对齐 comments.username。
 */
export function validateCommentUsername(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: '昵称不能为空' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '昵称必须是字符串' }
  }
  const value = raw.trim()
  if (value === '') {
    return { ok: false, message: '昵称不能为空' }
  }
  if (value.length > COMMENT_USERNAME_MAX_LENGTH) {
    return { ok: false, message: `昵称长度不能超过 ${COMMENT_USERNAME_MAX_LENGTH} 位` }
  }
  return { ok: true, value }
}

/**
 * 校验可选的父评论 id。
 * undefined / null -> null（表示一级评论）；其余必须是**数字类型**的正安全整数。
 */
export function validateCommentParentId(raw: unknown): ValidationResult<number | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null }
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    return { ok: false, message: 'parent_id 必须是正整数' }
  }
  return { ok: true, value: raw }
}

/**
 * 校验数字类型的评论 id（请求体里的 id）。
 * 只接受**数字类型**的正安全整数（字符串、小数、负数、布尔一律拒绝）。
 */
export function validateCommentIdNumber(raw: unknown): ValidationResult<number> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  return { ok: true, value: raw }
}

/**
 * 校验路径参数里的评论 id。
 * 只接受十进制整数字符串（正安全整数）。
 */
export function validateCommentId(raw: unknown): ValidationResult<number> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'id 必须是正整数' }
  }
  const value = raw.trim()
  if (!/^\d+$/.test(value)) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  const parsed = Number(value)
  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  return { ok: true, value: parsed }
}

/** 发表评论的解析结果 */
export type CreateCommentRequest = {
  /** 文章 id；与 articleSlug 二选一 */
  articleId: number | null
  /** 文章 slug；与 articleId 二选一 */
  articleSlug: string | null
  content: string
  username: string
  /** 邮箱：null 表示不填写（仅后台可见） */
  email: string | null
  /** 父评论 id：null 表示一级评论 */
  parentId: number | null
}

/**
 * 解析并校验发表评论的请求体。
 *
 * 规则：
 * - 请求体必须是 JSON 对象，且只允许白名单里的字段
 * - `article_id` 与 `article_slug` **二选一，必须提供其中一个**（两个都提供 / 都不提供都失败）
 * - `content` / `username` 必填；`email` / `parent_id` 可选
 *
 * 纯函数：任何失败都在这里返回，不会有任何数据库读写。
 */
export function parseCreateCommentRequest(body: unknown): ValidationResult<CreateCommentRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, CREATE_COMMENT_FIELDS)
  if (!unknown.ok) return unknown

  const hasArticleId = body.article_id !== undefined && body.article_id !== null
  const hasArticleSlug = body.article_slug !== undefined && body.article_slug !== null
  if (hasArticleId && hasArticleSlug) {
    return { ok: false, message: 'article_id 与 article_slug 只能提供一个' }
  }
  if (!hasArticleId && !hasArticleSlug) {
    return { ok: false, message: '必须提供 article_id 或 article_slug 其中之一' }
  }

  let articleId: number | null = null
  let articleSlug: string | null = null

  if (hasArticleId) {
    const parsedId = validateArticleId(body.article_id)
    if (!parsedId.ok) return parsedId
    articleId = parsedId.value
  } else {
    const parsedSlug = validateArticleSlug(body.article_slug)
    if (!parsedSlug.ok) return parsedSlug
    articleSlug = parsedSlug.value
  }

  const content = validateCommentContent(body.content)
  if (!content.ok) return content

  const username = validateCommentUsername(body.username)
  if (!username.ok) return username

  const email = validateEmail(body.email)
  if (!email.ok) return email

  const parentId = validateCommentParentId(body.parent_id)
  if (!parentId.ok) return parentId

  return {
    ok: true,
    value: {
      articleId,
      articleSlug,
      content: content.value,
      username: username.value,
      email: email.value,
      parentId: parentId.value,
    },
  }
}

/** 审核评论的解析结果 */
export type AuditCommentRequest = {
  id: number
  /** 1 通过 / 2 驳回 */
  status: CommentAuditStatus
}

/**
 * 解析并校验审核评论的请求体。
 *
 * `status` 只接受 1（通过）或 2（驳回），其它取值（含 0）一律 400。
 */
export function parseAuditCommentRequest(body: unknown): ValidationResult<AuditCommentRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, AUDIT_COMMENT_FIELDS)
  if (!unknown.ok) return unknown

  const id = validateCommentIdNumber(body.id)
  if (!id.ok) return { ok: false, message: 'id 必须是正整数' }

  const status = body.status
  if (typeof status !== 'number' || !Number.isInteger(status)) {
    return { ok: false, message: 'status 只能是 1（通过）或 2（驳回）' }
  }
  if (!(COMMENT_AUDIT_STATUSES as readonly number[]).includes(status)) {
    return { ok: false, message: 'status 只能是 1（通过）或 2（驳回）' }
  }

  return { ok: true, value: { id: id.value, status: status as CommentAuditStatus } }
}

/**
 * 解析并校验软删除评论的请求体（只允许 id）。
 */
export function parseDeleteCommentRequest(body: unknown): ValidationResult<{ id: number }> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, DELETE_COMMENT_FIELDS)
  if (!unknown.ok) return unknown

  const id = validateCommentIdNumber(body.id)
  if (!id.ok) return { ok: false, message: 'id 必须是正整数' }

  return { ok: true, value: { id: id.value } }
}

/** 解析状态筛选参数（只接受 0 / 1 / 2） */
function parseStatusParam(entries: QueryEntries): ValidationResult<number | null> {
  const raw = entries.get('status')?.[0]
  if (raw === undefined) return { ok: true, value: null }
  const value = raw.trim()
  if (!/^[0-2]$/.test(value)) {
    return { ok: false, message: 'status 只能是 0（待审核）/ 1（已通过）/ 2（已删除）' }
  }
  return { ok: true, value: Number(value) }
}

/** 解析文章 id 筛选参数（精确匹配） */
function parseArticleIdParam(entries: QueryEntries): ValidationResult<number | null> {
  const raw = entries.get('article_id')?.[0]
  if (raw === undefined) return { ok: true, value: null }
  return parseBoundedIntParam(raw, 'article_id', 1, Number.MAX_SAFE_INTEGER)
}

/** 解析文章 slug 筛选参数 */
function parseArticleSlugParam(entries: QueryEntries): ValidationResult<string | null> {
  const raw = entries.get('article_slug')?.[0]
  if (raw === undefined) return { ok: true, value: null }
  const parsed = validateArticleSlug(raw)
  if (!parsed.ok) return parsed
  return { ok: true, value: parsed.value }
}

/** 游客端楼层评论列表的查询参数 */
export type TouristCommentListQuery = {
  page: number
  pageSize: number
}

/**
 * 解析游客端楼层评论列表的查询参数。
 * 只接受 `page` / `pageSize`；未知参数、重复参数一律 400。
 */
export function parseTouristCommentListQuery(
  search: string,
): ValidationResult<TouristCommentListQuery> {
  const entries = parseQueryEntries(search)

  const shape = validateQueryShape(entries, TOURIST_COMMENT_LIST_FIELDS)
  if (!shape.ok) return shape

  const paging = parsePagingParams(entries)
  if (!paging.ok) return paging

  return { ok: true, value: { page: paging.value.page, pageSize: paging.value.pageSize } }
}

/** 后台评论列表的查询参数 */
export type AdminCommentListQuery = {
  /** null 表示不限 */
  status: number | null
  /** null 表示不限 */
  articleId: number | null
  /** null 表示不限 */
  articleSlug: string | null
  page: number
  pageSize: number
}

/**
 * 解析后台评论列表的查询参数。
 *
 * 只接受 `status` / `article_id` / `article_slug` / `page` / `pageSize`；
 * 未知参数、重复参数一律 400。
 */
export function parseAdminCommentListQuery(search: string): ValidationResult<AdminCommentListQuery> {
  const entries = parseQueryEntries(search)

  const shape = validateQueryShape(entries, ADMIN_COMMENT_LIST_FIELDS)
  if (!shape.ok) return shape

  const paging = parsePagingParams(entries)
  if (!paging.ok) return paging

  const status = parseStatusParam(entries)
  if (!status.ok) return status

  const articleId = parseArticleIdParam(entries)
  if (!articleId.ok) return articleId

  const articleSlug = parseArticleSlugParam(entries)
  if (!articleSlug.ok) return articleSlug

  return {
    ok: true,
    value: {
      status: status.value,
      articleId: articleId.value,
      articleSlug: articleSlug.value,
      page: paging.value.page,
      pageSize: paging.value.pageSize,
    },
  }
}

/** 后台评论详情的查询参数 */
export type AdminCommentDetailQuery = {
  id: number
}

/**
 * 解析后台评论详情的查询参数（`id` 必填，必须是正安全整数）。
 */
export function parseAdminCommentDetailQuery(
  search: string,
): ValidationResult<AdminCommentDetailQuery> {
  const entries = parseQueryEntries(search)

  const shape = validateQueryShape(entries, ADMIN_COMMENT_DETAIL_FIELDS)
  if (!shape.ok) return shape

  const raw = entries.get('id')?.[0]
  if (raw === undefined) {
    return { ok: false, message: 'id 必须是正整数' }
  }

  const parsed = parseBoundedIntParam(raw, 'id', 1, Number.MAX_SAFE_INTEGER)
  if (!parsed.ok) {
    return { ok: false, message: 'id 必须是正整数' }
  }

  return { ok: true, value: { id: parsed.value } }
}

/** 列表默认页码（与通用分页默认值一致） */
export const COMMENT_PAGE_DEFAULT = PAGE_DEFAULT

/** 列表默认每页条数（与通用分页默认值一致） */
export const COMMENT_PAGE_SIZE_DEFAULT = PAGE_SIZE_DEFAULT

/** 列表页码上限（避免 OFFSET 溢出） */
export const COMMENT_PAGE_MAX = PAGE_MAX

/** 列表每页条数上限 */
export const COMMENT_PAGE_SIZE_MAX = PAGE_SIZE_MAX
