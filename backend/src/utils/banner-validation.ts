/**
 * 轮播图入参校验（纯函数，无副作用，便于单测）。
 *
 * 约定：
 * - 返回值统一为 Result 形式：成功带 value，失败带可直接展示给用户的中文文案
 * - 长度上限与 banners 表结构对齐：title ≤ 100、link_url ≤ 500
 * - 校验失败一律发生在任何数据库读写之前（路由层先跑本模块，再进服务层）
 * - 时间只接受 `YYYY-MM-DD HH:mm:ss` 与 `YYYY-MM-DDTHH:mm:ss`（两者等价），
 *   归一化输出统一为 `YYYY-MM-DD HH:mm:ss`；带 `Z` / 时区偏移的 ISO 一律拒绝
 * - 跳转链接必须是安全链接：http/https 绝对链接或站内相对路径
 * - 报错文案不回显用户输入，避免把标题 / 链接等原始内容写进日志
 */
import { hasUnsafeUrlScheme } from './article-validation'
import type { ValidationResult } from './validation'
import { isJsonObject, rejectUnknownFields } from './validation'

/** 标题最大长度，对齐 banners.title VARCHAR(100) */
export const BANNER_TITLE_MAX_LENGTH = 100

/** 跳转链接最大长度，对齐 banners.link_url VARCHAR(500) */
export const BANNER_LINK_URL_MAX_LENGTH = 500

/** 排序值范围，对齐 banners.sort_order INT（有符号 32 位） */
export const BANNER_SORT_ORDER_MIN = -2147483648
export const BANNER_SORT_ORDER_MAX = 2147483647

/** 状态枚举：1 上架 / 0 下架（对齐 banners.status TINYINT） */
export const BANNER_STATUSES = [0, 1] as const

export type BannerStatus = (typeof BANNER_STATUSES)[number]

/** 创建接口允许的字段 */
export const CREATE_BANNER_FIELDS = [
  'title',
  'image_asset_id',
  'link_url',
  'sort_order',
  'status',
  'start_at',
  'end_at',
] as const

/** 修改接口允许的字段（id 为定位字段，不算可修改字段） */
export const UPDATE_BANNER_FIELDS = [
  'id',
  'title',
  'image_asset_id',
  'link_url',
  'sort_order',
  'status',
  'start_at',
  'end_at',
] as const

/** 删除接口允许的字段 */
export const DELETE_BANNER_FIELDS = ['id'] as const

/* ============================ 时间格式 ============================ */

/**
 * 时间格式：只接受 `YYYY-MM-DD HH:mm:ss` 与 `YYYY-MM-DDTHH:mm:ss`。
 *
 * 两种写法等价（中间的分隔符可以是空格或 `T`），归一化后都按前者入库。
 * 其余写法一律拒绝：
 * - `2026/11/27 10:00:00`（斜杠分隔）
 * - `2026-11-27T10:00:00Z` / `2026-11-27T10:00:00+08:00`（带时区，避免时区歧义）
 * - `2026-11-27 10:00`（缺秒）、`2026-11-27`（只有日期）
 */
const DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/

/** 某年某月的天数（含闰年判断） */
function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
    return leap ? 29 : 28
  }
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0
}

/**
 * 校验并归一化时间。
 *
 * 归一化后的格式固定为 `YYYY-MM-DD HH:mm:ss`（零填充、定长），
 * 因此可以直接按字符串比较大小，等价于按时间先后比较。
 */
export function parseBannerDateTime(
  raw: unknown,
  label: string,
): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, message: `${label} 必须是字符串，格式为 YYYY-MM-DD HH:mm:ss` }
  }

  const value = raw.trim()
  const matched = DATE_TIME_PATTERN.exec(value)
  if (!matched) {
    return {
      ok: false,
      message: `${label} 格式不正确，只接受 YYYY-MM-DD HH:mm:ss 或 YYYY-MM-DDTHH:mm:ss`,
    }
  }

  const [, year, month, day, hour, minute, second] = matched
  const y = Number(year)
  const mo = Number(month)
  const d = Number(day)
  const h = Number(hour)
  const mi = Number(minute)
  const s = Number(second)

  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo) || h > 23 || mi > 59 || s > 59) {
    return {
      ok: false,
      message: `${label} 不是合法的时间，格式为 YYYY-MM-DD HH:mm:ss`,
    }
  }

  return { ok: true, value: `${year}-${month}-${day} ${hour}:${minute}:${second}` }
}

/**
 * 比较两个归一化后的时间字符串。
 *
 * 归一化格式定长且零填充（`YYYY-MM-DD HH:mm:ss`），字典序即时间序，
 * 不依赖运行时时区，跨时区部署也不会出现偏差。
 */
export function compareBannerDateTime(left: string, right: string): number {
  if (left === right) return 0
  return left < right ? -1 : 1
}

/* ============================ 字段校验 ============================ */

/**
 * 校验并归一化标题：必填，去首尾空白，长度上限 100。
 */
export function validateBannerTitle(raw: unknown): ValidationResult<string> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: '标题不能为空' }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: '标题必须是字符串' }
  }
  const value = raw.trim()
  if (value === '') {
    return { ok: false, message: '标题不能为空' }
  }
  if (value.length > BANNER_TITLE_MAX_LENGTH) {
    return { ok: false, message: `标题长度不能超过 ${BANNER_TITLE_MAX_LENGTH} 位` }
  }
  return { ok: true, value }
}

/**
 * 校验图片资源 id：必填，必须是正安全整数（数字类型）。
 */
export function validateBannerImageAssetId(raw: unknown): ValidationResult<number> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: 'image_asset_id 必须是正整数' }
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    return { ok: false, message: 'image_asset_id 必须是正整数' }
  }
  return { ok: true, value: raw }
}

/**
 * 校验轮播图 id：必填，必须是正安全整数（数字类型）。
 */
export function validateBannerId(raw: unknown): ValidationResult<number> {
  if (raw === undefined || raw === null) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw) || raw <= 0) {
    return { ok: false, message: 'id 必须是正整数' }
  }
  return { ok: true, value: raw }
}

/**
 * 校验并归一化跳转链接。
 *
 * 规则：
 * - undefined / null / 空串 -> null（不跳转；修改时视为清空链接）
 * - 只允许 `http://` / `https://` 开头的绝对链接，或以 `/` 开头的站内相对路径
 * - 不安全 scheme 的判定复用共享的 hasUnsafeUrlScheme（javascript / vbscript / data / file）
 * - 长度上限 500，对齐 banners.link_url
 */
export function validateBannerLinkUrl(raw: unknown): ValidationResult<string | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null }
  }
  if (typeof raw !== 'string') {
    return { ok: false, message: 'link_url 必须是字符串' }
  }

  const value = raw.trim()
  if (value === '') {
    return { ok: true, value: null }
  }
  if (value.length > BANNER_LINK_URL_MAX_LENGTH) {
    return { ok: false, message: `link_url 长度不能超过 ${BANNER_LINK_URL_MAX_LENGTH} 位` }
  }

  // 共享的不安全 scheme 判定：整串扫描，命中 javascript / vbscript / data / file 等关键字即拒绝
  if (hasUnsafeUrlScheme(value)) {
    return {
      ok: false,
      message: 'link_url 包含不安全的链接协议，只允许 http/https 链接或站内相对路径',
    }
  }

  const isAbsolute = /^https?:\/\//i.test(value)
  const isRelative = value.startsWith('/')
  if (!isAbsolute && !isRelative) {
    return {
      ok: false,
      message: 'link_url 只允许 http/https 开头的绝对链接或以 / 开头的站内相对路径',
    }
  }

  return { ok: true, value }
}

/**
 * 校验排序值：必须是整数（允许负数），缺省 0。
 */
export function validateBannerSortOrder(raw: unknown): ValidationResult<number> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: 0 }
  }
  if (typeof raw !== 'number' || !Number.isSafeInteger(raw)) {
    return { ok: false, message: 'sort_order 必须是整数' }
  }
  if (raw < BANNER_SORT_ORDER_MIN || raw > BANNER_SORT_ORDER_MAX) {
    return {
      ok: false,
      message: `sort_order 必须在 ${BANNER_SORT_ORDER_MIN} 到 ${BANNER_SORT_ORDER_MAX} 之间`,
    }
  }
  return { ok: true, value: raw }
}

/**
 * 校验上下架状态：只接受数字 0 / 1，缺省 1（上架）。
 */
export function validateBannerStatus(raw: unknown): ValidationResult<BannerStatus> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: 1 }
  }
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    return { ok: false, message: 'status 必须是数字 0（下架）/ 1（上架）' }
  }
  if (!(BANNER_STATUSES as readonly number[]).includes(raw)) {
    return { ok: false, message: 'status 只能是 0（下架）或 1（上架）' }
  }
  return { ok: true, value: raw as BannerStatus }
}

/**
 * 校验可选的上架 / 下架时间。
 *
 * - undefined -> null（不设置；修改时视为清空该时间）
 * - 其它格式一律失败，文案写清只接受的两种写法
 */
export function validateBannerDateTimeField(
  raw: unknown,
  label: string,
): ValidationResult<string | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null }
  }
  const parsed = parseBannerDateTime(raw, label)
  if (!parsed.ok) return parsed
  return { ok: true, value: parsed.value }
}

/* ============================ 请求体解析 ============================ */

/** 创建轮播图的解析结果 */
export type CreateBannerRequest = {
  title: string
  imageAssetId: number
  /** null 表示不跳转 */
  linkUrl: string | null
  sortOrder: number
  status: BannerStatus
  /** null 表示不限上架时间 */
  startAt: string | null
  /** null 表示不限下架时间 */
  endAt: string | null
}

/** 修改轮播图的解析结果：字段缺省表示"不修改该字段"，null 表示清空 */
export type UpdateBannerRequest = {
  id: number
  title?: string
  imageAssetId?: number
  linkUrl?: string | null
  sortOrder?: number
  status?: BannerStatus
  startAt?: string | null
  endAt?: string | null
}

/**
 * 解析并校验创建轮播图的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何数据库读写。
 */
export function parseCreateBannerRequest(body: unknown): ValidationResult<CreateBannerRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, CREATE_BANNER_FIELDS)
  if (!unknown.ok) return unknown

  const title = validateBannerTitle(body.title)
  if (!title.ok) return title

  const imageAssetId = validateBannerImageAssetId(body.image_asset_id)
  if (!imageAssetId.ok) return imageAssetId

  const linkUrl = validateBannerLinkUrl(body.link_url)
  if (!linkUrl.ok) return linkUrl

  const sortOrder = validateBannerSortOrder(body.sort_order)
  if (!sortOrder.ok) return sortOrder

  const status = validateBannerStatus(body.status)
  if (!status.ok) return status

  const startAt = validateBannerDateTimeField(body.start_at, 'start_at')
  if (!startAt.ok) return startAt

  const endAt = validateBannerDateTimeField(body.end_at, 'end_at')
  if (!endAt.ok) return endAt

  // 两个时间都提供时，end_at 必须晚于 start_at
  if (startAt.value !== null && endAt.value !== null) {
    if (compareBannerDateTime(endAt.value, startAt.value) <= 0) {
      return { ok: false, message: 'end_at 必须晚于 start_at' }
    }
  }

  return {
    ok: true,
    value: {
      title: title.value,
      imageAssetId: imageAssetId.value,
      linkUrl: linkUrl.value,
      sortOrder: sortOrder.value,
      status: status.value,
      startAt: startAt.value,
      endAt: endAt.value,
    },
  }
}

/**
 * 解析并校验修改轮播图的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何数据库读写。
 */
export function parseUpdateBannerRequest(body: unknown): ValidationResult<UpdateBannerRequest> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, UPDATE_BANNER_FIELDS)
  if (!unknown.ok) return unknown

  const id = validateBannerId(body.id)
  if (!id.ok) return id

  const result: UpdateBannerRequest = { id: id.value }

  if (body.title !== undefined) {
    const title = validateBannerTitle(body.title)
    if (!title.ok) return title
    result.title = title.value
  }

  if (body.image_asset_id !== undefined) {
    const imageAssetId = validateBannerImageAssetId(body.image_asset_id)
    if (!imageAssetId.ok) return imageAssetId
    result.imageAssetId = imageAssetId.value
  }

  if (body.link_url !== undefined) {
    const linkUrl = validateBannerLinkUrl(body.link_url)
    if (!linkUrl.ok) return linkUrl
    result.linkUrl = linkUrl.value
  }

  if (body.sort_order !== undefined) {
    const sortOrder = validateBannerSortOrder(body.sort_order)
    if (!sortOrder.ok) return sortOrder
    result.sortOrder = sortOrder.value
  }

  if (body.status !== undefined) {
    const status = validateBannerStatus(body.status)
    if (!status.ok) return status
    result.status = status.value
  }

  if (body.start_at !== undefined) {
    const startAt = validateBannerDateTimeField(body.start_at, 'start_at')
    if (!startAt.ok) return startAt
    result.startAt = startAt.value
  }

  if (body.end_at !== undefined) {
    const endAt = validateBannerDateTimeField(body.end_at, 'end_at')
    if (!endAt.ok) return endAt
    result.endAt = endAt.value
  }

  // 至少要有一个可修改字段
  const updatableKeys = Object.keys(result).filter((key) => key !== 'id')
  if (updatableKeys.length === 0) {
    return { ok: false, message: '至少需要提供一个要修改的字段' }
  }

  // 两个时间都提供时，end_at 必须晚于 start_at
  // （只提供其中一个时，与库中旧值的关系由服务层合并后校验）
  if (result.startAt !== undefined && result.endAt !== undefined) {
    if (result.startAt !== null && result.endAt !== null) {
      if (compareBannerDateTime(result.endAt, result.startAt) <= 0) {
        return { ok: false, message: 'end_at 必须晚于 start_at' }
      }
    }
  }

  return { ok: true, value: result }
}

/**
 * 解析并校验删除轮播图的请求体。
 *
 * 纯函数：任何失败都在这里返回，不会有任何数据库读写。
 */
export function parseDeleteBannerRequest(body: unknown): ValidationResult<{ id: number }> {
  if (!isJsonObject(body)) {
    return { ok: false, message: '请求体必须是 JSON 对象' }
  }

  const unknown = rejectUnknownFields(body, DELETE_BANNER_FIELDS)
  if (!unknown.ok) return unknown

  const id = validateBannerId(body.id)
  if (!id.ok) return id

  return { ok: true, value: { id: id.value } }
}
