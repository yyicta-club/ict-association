/**
 * 分类入参校验（纯函数，无副作用，便于单测）。
 *
 * 约定：
 * - 返回值统一为 Result 形式：成功带 value，失败带可直接展示给用户的中文文案
 * - 长度上限与 categories 表结构对齐（name / slug 均为 VARCHAR(50)）
 * - slug 规则复用 utils/validation.ts 的 validateSlug：分类 / 文章 / 标签共用同一份实现
 * - 校验失败一律发生在任何业务数据库读写之前（路由层先跑本模块，再进服务层）
 * - 报错文案不回显用户输入，避免把分类名等原始内容写进日志
 */
import type { ValidationResult } from './validation'
import { isJsonObject, rejectUnknownFields, validateSlug } from './validation'

/** 分类名最大长度，对齐 categories.name VARCHAR(50) */
export const CATEGORY_NAME_MAX_LENGTH = 50

/** slug 最大长度，对齐 categories.slug VARCHAR(50) */
export const CATEGORY_SLUG_MAX_LENGTH = 50

/** 排序值下限，对齐 categories.sort_order INT 的有符号范围 */
export const CATEGORY_SORT_ORDER_MIN = -2147483648

/** 排序值上限，对齐 categories.sort_order INT 的有符号范围 */
export const CATEGORY_SORT_ORDER_MAX = 2147483647

/** 创建接口允许的字段 */
export const CREATE_CATEGORY_FIELDS = ['name', 'slug', 'parent_id', 'sort_order'] as const

/** 修改接口允许的字段（id 为定位字段，不算可修改字段） */
export const UPDATE_CATEGORY_FIELDS = ['id', 'name', 'slug', 'parent_id', 'sort_order'] as const

/** 删除接口允许的字段 */
export const DELETE_CATEGORY_FIELDS = ['id', 'transfer_to_category_id'] as const

/**
 * 校验并归一化分类名。
 * 去除首尾空白；长度上限对齐 categories.name。
 */
export function validateCategoryName(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: '分类名不能为空' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '分类名必须是字符串' }
  }
  const value = raw.trim()
  if (value === '') {
    return { ok: false, message: '分类名不能为空' }
  }
  if (value.length > CATEGORY_NAME_MAX_LENGTH) {
    return { ok: false, message: `分类名长度不能超过 ${CATEGORY_NAME_MAX_LENGTH} 位` }
  }
  return { ok: true, value }
}

/**
 * 校验并归一化 slug（URL 标识）。
 * 规则来自 utils/validation.ts 的通用实现，与文章、标签共用同一份。
 */
export function validateCategorySlug(raw: unknown): ValidationResult<string> {
  return validateSlug(raw, CATEGORY_SLUG_MAX_LENGTH, 'slug')
}

/**
 * 校验分类 id：必须是正安全整数（数字类型）。
 */
export function validateCategoryId(raw: unknown): ValidationResult<number> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  return { ok: true, value: raw }
}

/**
 * 校验可选的父分类 id。
 *
 * - undefined / null -> null（顶级分类 / 清空父级）
 * - 正安全整数 -> 该 id
 * - 其它类型（字符串、小数、负数、布尔）-> 失败
 *
 * 调用方自行区分 undefined（不修改）与 null（清空）。
 */
export function validateCategoryParentId(
  raw: unknown,
  label = 'parent_id',
): ValidationResult<number | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null }
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    return { ok: false, message: `${label} 必须是正整数` }
  }
  return { ok: true, value: raw }
}

/**
 * 校验排序值。
 * 只接受整数（允许负数，负数排在正数之前）；缺省为 0。
 */
export function validateCategorySortOrder(raw: unknown): ValidationResult<number> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: 0 }
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    return { ok: false, message: 'sort_order 必须是整数' }
  }
  if (raw < CATEGORY_SORT_ORDER_MIN || raw > CATEGORY_SORT_ORDER_MAX) {
    return {
      ok: false,
      message: `sort_order 必须在 ${CATEGORY_SORT_ORDER_MIN} 到 ${CATEGORY_SORT_ORDER_MAX} 之间`,
    }
  }
  return { ok: true, value: raw }
}

/** 创建分类的解析结果 */
export type CreateCategoryRequest = {
  name: string
  slug: string
  /** null 表示顶级分类 */
  parentId: number | null
  sortOrder: number
}

/**
 * 修改分类的解析结果：字段缺省表示"不修改该字段"。
 * parentId 显式传 null 表示"清空父级，变成顶级分类"。
 */
export type UpdateCategoryRequest = {
  id: number
  name?: string
  slug?: string
  parentId?: number | null
  sortOrder?: number
}

/** 删除分类的解析结果 */
export type DeleteCategoryRequest = {
  id: number
  /** null 表示不转移引用（有引用时直接拒绝删除） */
  transferToCategoryId: number | null
}

/**
 * 解析并校验创建分类的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何业务数据库读写。
 */
export function parseCreateCategoryRequest(body: unknown): ValidationResult<CreateCategoryRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, CREATE_CATEGORY_FIELDS)
  if (!unknown.ok) return unknown

  const name = validateCategoryName(body.name)
  if (!name.ok) return name

  const slug = validateCategorySlug(body.slug)
  if (!slug.ok) return slug

  const parentId = validateCategoryParentId(body.parent_id)
  if (!parentId.ok) return parentId

  const sortOrder = validateCategorySortOrder(body.sort_order)
  if (!sortOrder.ok) return sortOrder

  return {
    ok: true,
    value: {
      name: name.value,
      slug: slug.value,
      parentId: parentId.value,
      sortOrder: sortOrder.value,
    },
  }
}

/**
 * 解析并校验修改分类的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何业务数据库读写。
 */
export function parseUpdateCategoryRequest(body: unknown): ValidationResult<UpdateCategoryRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, UPDATE_CATEGORY_FIELDS)
  if (!unknown.ok) return unknown

  const id = validateCategoryId(body.id)
  if (!id.ok) return id

  const result: UpdateCategoryRequest = { id: id.value }

  if (body.name !== undefined) {
    const name = validateCategoryName(body.name)
    if (!name.ok) return name
    result.name = name.value
  }

  if (body.slug !== undefined) {
    const slug = validateCategorySlug(body.slug)
    if (!slug.ok) return slug
    result.slug = slug.value
  }

  // 传 null 表示清空父级（变成顶级分类），不传表示不修改
  if (body.parent_id !== undefined) {
    const parentId = validateCategoryParentId(body.parent_id)
    if (!parentId.ok) return parentId
    result.parentId = parentId.value
  }

  if (body.sort_order !== undefined) {
    const sortOrder = validateCategorySortOrder(body.sort_order)
    if (!sortOrder.ok) return sortOrder
    result.sortOrder = sortOrder.value
  }

  // 至少要有一个可修改字段
  const updatableKeys = Object.keys(result).filter((key) => key !== 'id')
  if (updatableKeys.length === 0) {
    return { ok: false, message: '至少需要提供一个要修改的字段' }
  }

  return { ok: true, value: result }
}

/**
 * 解析并校验删除分类的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何业务数据库读写。
 */
export function parseDeleteCategoryRequest(body: unknown): ValidationResult<DeleteCategoryRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, DELETE_CATEGORY_FIELDS)
  if (!unknown.ok) return unknown

  const id = validateCategoryId(body.id)
  if (!id.ok) return id

  // 不传或传 null 都表示"不转移引用"
  const transferToCategoryId = validateCategoryParentId(
    body.transfer_to_category_id,
    'transfer_to_category_id',
  )
  if (!transferToCategoryId.ok) return transferToCategoryId

  return { ok: true, value: { id: id.value, transferToCategoryId: transferToCategoryId.value } }
}
