/**
 * 轮播图业务逻辑：列表（游客端 / 后台端）、创建、部分修改与物理删除。
 *
 * 安全约定：
 * - 所有 SQL 参数化；SET / WHERE 片段只由服务端固定枚举拼装
 * - 图片资源先查后写：必须是 static_assets 中存在且未软删除的记录，否则 404
 * - 只更新真正发生变化的字段，未变化的字段不进 SET 子句
 * - banners 表没有 updated_at 列，更新时直接 SET 业务字段
 * - 可见范围（游客端只看已上架且落在时间窗内的轮播图）由服务端固定，客户端无法覆盖
 * - 数据库句柄一律作为最后一个参数并默认直连连接池，便于在隔离环境下测试
 */
import { defaultDbStore } from '../db'
import type { DbStore, SqlValue } from '../db'
import type { BannerStatus } from '../utils/banner-validation'
import { AppError, ErrorCode } from '../utils/response'

/** 轮播图关联的图片资源（精简，只取展示需要的字段） */
export type BannerImage = {
  id: number
  /** 存储相对路径，如 article/2f1c....png */
  path: string
  /** 对外访问地址；未接 CDN 时为 null（不拼接未经配置的访问域名） */
  url: string | null
}

/** 对外暴露的轮播图元素（游客端与后台端结构一致） */
export type BannerItem = {
  id: number
  title: string
  /** 关联图片资源；资源缺失时为 null */
  image: BannerImage | null
  linkUrl: string | null
  sortOrder: number
  /** 1 上架 / 0 下架 */
  status: number
  /** 上架时间；null 表示不限 */
  startAt: string | null
  /** 下架时间；null 表示不限 */
  endAt: string | null
  createdAt: string
}

/** banners 表行（含图片资源的关联列） */
export type BannerRow = {
  id: number
  title: string
  image_asset_id: number
  link_url: string | null
  sort_order: number
  status: number
  start_at: string | null
  end_at: string | null
  created_at: string
  /** 图片资源 id；资源被物理删除时为 null */
  ref_image_id: number | null
  /** 图片资源存储相对路径 */
  ref_image_path: string | null
  /** 图片资源对外访问地址 */
  ref_image_url: string | null
}

/** 创建轮播图的输入（已完成格式校验） */
export type CreateBannerInput = {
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

/** 修改轮播图的输入：字段为 undefined 表示"不修改该字段"，null 表示清空 */
export type UpdateBannerInput = {
  title?: string
  imageAssetId?: number
  linkUrl?: string | null
  sortOrder?: number
  status?: BannerStatus
  startAt?: string | null
  endAt?: string | null
}

/** 修改结果 */
export type UpdateBannerResult = {
  banner: BannerItem
  /** 本次实际发生变更的字段名（数据库列名） */
  changedFields: string[]
}

/** 删除结果 */
export type DeleteBannerResult = {
  id: number
  title: string
}

/** 更新计划：只包含真正发生变化的字段 */
export type BannerUpdatePlan = {
  /** UPDATE 的 SET 子句（banners 表没有 updated_at 列，不追加） */
  sets: string[]
  /** 与 sets 一一对应的参数值 */
  values: SqlValue[]
  /** 发生变化的字段名 */
  changedFields: string[]
}

/** 轮播图查询列（图片资源用 LEFT JOIN 带出） */
const BANNER_SELECT_COLUMNS = `
       banners.id,
       banners.title,
       banners.image_asset_id,
       banners.link_url,
       banners.sort_order,
       banners.status,
       banners.start_at,
       banners.end_at,
       banners.created_at,
       s.id   AS ref_image_id,
       s.path AS ref_image_path,
       s.url  AS ref_image_url`

/** 图片资源的关联条件（LEFT JOIN：资源被删掉时轮播图仍然可见，只是没有图片） */
const BANNER_JOIN = 'LEFT JOIN static_assets s ON s.id = banners.image_asset_id'

/**
 * 排序规则：sort_order ASC, id ASC。
 *
 * sort_order 小的排前面；id 升序作为第二排序键，保证同排序值下顺序稳定。
 */
const BANNER_ORDER = 'ORDER BY sort_order ASC, banners.id ASC'

/**
 * 游客端可见条件：已上架 + 落在时间窗内。
 *
 * - status = 1：只有上架的轮播图才对外可见
 * - start_at IS NULL OR start_at <= NOW()：未设置上架时间表示随时可上架
 * - end_at IS NULL OR end_at >= NOW()：未设置下架时间表示永不下架（闭区间）
 */
const BANNER_PUBLIC_WHERE = `WHERE status = 1
        AND (start_at IS NULL OR start_at <= NOW())
        AND (end_at IS NULL OR end_at >= NOW())`

/** 数据库行 -> 对外元素 */
export function toBannerItem(row: BannerRow): BannerItem {
  return {
    id: Number(row.id),
    title: String(row.title ?? ''),
    image:
      row.ref_image_id === null || row.ref_image_id === undefined
        ? null
        : {
            id: Number(row.ref_image_id),
            path: String(row.ref_image_path ?? ''),
            url: row.ref_image_url ?? null,
          },
    linkUrl: row.link_url ?? null,
    sortOrder: Number(row.sort_order ?? 0),
    status: Number(row.status ?? 0),
    startAt: row.start_at ?? null,
    endAt: row.end_at ?? null,
    createdAt: String(row.created_at ?? ''),
  }
}

/**
 * 校验图片资源可用。
 *
 * 必须是 static_assets 中存在且未软删除的记录；
 * 不存在或已软删除都返回 404（复用静态资源不存在的错误码 40402）。
 */
async function assertImageAssetUsable(assetId: number, store: DbStore): Promise<void> {
  const rows = await store.query<{ id: number }[]>(
    'SELECT id FROM static_assets WHERE id = ? AND deleted_at IS NULL LIMIT 1',
    [assetId],
  )
  if (rows.length === 0) {
    throw new AppError(ErrorCode.RESOURCE_NOT_FOUND, '图片资源不存在')
  }
}

/** 按 id 查询轮播图行（含图片资源） */
async function findBannerRow(id: number, store: DbStore): Promise<BannerRow | null> {
  const rows = await store.query<BannerRow[]>(
    `SELECT${BANNER_SELECT_COLUMNS}
       FROM banners
       ${BANNER_JOIN}
      WHERE banners.id = ?
      LIMIT 1`,
    [id],
  )
  return rows[0] ?? null
}

/**
 * 游客端轮播图列表：首页轮播位。
 *
 * 只返回已上架且落在时间窗内的轮播图；不分页，按 sort_order ASC, id ASC 排序。
 */
export async function listPublicBanners(store: DbStore = defaultDbStore): Promise<BannerItem[]> {
  const rows = await store.query<BannerRow[]>(
    `SELECT${BANNER_SELECT_COLUMNS}
       FROM banners
       ${BANNER_JOIN}
      ${BANNER_PUBLIC_WHERE}
      ${BANNER_ORDER}`,
    [],
  )
  return rows.map(toBannerItem)
}

/**
 * 后台端轮播图列表：轮播图管理列表。
 *
 * 不过滤上架状态与时间窗，返回全部轮播图（管理员能看到下架与待上架的记录）。
 */
export async function listAdminBanners(store: DbStore = defaultDbStore): Promise<BannerItem[]> {
  const rows = await store.query<BannerRow[]>(
    `SELECT${BANNER_SELECT_COLUMNS}
       FROM banners
       ${BANNER_JOIN}
      ${BANNER_ORDER}`,
    [],
  )
  return rows.map(toBannerItem)
}

/**
 * 创建轮播图。
 *
 * - 先校验图片资源（存在且未软删除），再落库
 * - sort_order / status / link_url / start_at / end_at 使用请求里的值（缺省已在校验层补齐）
 */
export async function createBanner(
  input: CreateBannerInput,
  store: DbStore = defaultDbStore,
): Promise<BannerItem> {
  await assertImageAssetUsable(input.imageAssetId, store)

  const result = await store.execute(
    `INSERT INTO banners (title, image_asset_id, link_url, sort_order, status, start_at, end_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.title,
      input.imageAssetId,
      input.linkUrl,
      input.sortOrder,
      input.status,
      input.startAt,
      input.endAt,
    ],
  )

  const row = await findBannerRow(result.insertId, store)
  if (row) return toBannerItem(row)

  // 理论上读不到（刚插入就查不到）：返回兜底元素，避免前端拿不到 id
  return {
    id: result.insertId,
    title: input.title,
    image: null,
    linkUrl: input.linkUrl,
    sortOrder: input.sortOrder,
    status: input.status,
    startAt: input.startAt,
    endAt: input.endAt,
    createdAt: new Date().toISOString(),
  }
}

/**
 * 纯函数：比对当前值与待更新值，生成只包含变化字段的更新计划。
 *
 * 规则：
 * - 字段值为 undefined -> 不修改该字段
 * - 字段值与当前值相同 -> 不修改该字段（避免无谓写库）
 * - link_url / start_at / end_at 传 null -> 清空该字段
 */
export function buildBannerUpdatePlan(
  current: BannerRow,
  input: UpdateBannerInput,
): BannerUpdatePlan {
  const sets: string[] = []
  const values: SqlValue[] = []
  const changedFields: string[] = []

  if (input.title !== undefined && input.title !== current.title) {
    sets.push('title = ?')
    values.push(input.title)
    changedFields.push('title')
  }

  if (input.imageAssetId !== undefined && input.imageAssetId !== Number(current.image_asset_id)) {
    sets.push('image_asset_id = ?')
    values.push(input.imageAssetId)
    changedFields.push('image_asset_id')
  }

  if (input.linkUrl !== undefined && input.linkUrl !== (current.link_url ?? null)) {
    sets.push('link_url = ?')
    values.push(input.linkUrl)
    changedFields.push('link_url')
  }

  if (input.sortOrder !== undefined && input.sortOrder !== Number(current.sort_order)) {
    sets.push('sort_order = ?')
    values.push(input.sortOrder)
    changedFields.push('sort_order')
  }

  if (input.status !== undefined && input.status !== Number(current.status)) {
    sets.push('status = ?')
    values.push(input.status)
    changedFields.push('status')
  }

  if (input.startAt !== undefined && input.startAt !== (current.start_at ?? null)) {
    sets.push('start_at = ?')
    values.push(input.startAt)
    changedFields.push('start_at')
  }

  if (input.endAt !== undefined && input.endAt !== (current.end_at ?? null)) {
    sets.push('end_at = ?')
    values.push(input.endAt)
    changedFields.push('end_at')
  }

  return { sets, values, changedFields }
}

/**
 * 修改轮播图（部分更新）。
 *
 * - 只更新实际发生变化的字段，未变化的字段不进 SET 子句
 * - 轮播图不存在 -> 404（40406）
 * - 更换图片资源时同样校验资源存在且未软删除 -> 404（40402）
 * - 时间窗合并旧值后再校验：end_at 必须晚于 start_at
 */
export async function updateBanner(
  id: number,
  input: UpdateBannerInput,
  store: DbStore = defaultDbStore,
): Promise<UpdateBannerResult> {
  const current = await findBannerRow(id, store)
  if (!current) {
    throw new AppError(ErrorCode.BANNER_NOT_FOUND, '轮播图不存在')
  }

  const plan = buildBannerUpdatePlan(current, input)

  // 时间窗：把"未修改的旧值"合并进来后再校验，避免只改一半时间造成非法区间
  const effectiveStart = input.startAt !== undefined ? input.startAt : (current.start_at ?? null)
  const effectiveEnd = input.endAt !== undefined ? input.endAt : (current.end_at ?? null)
  if (effectiveStart !== null && effectiveEnd !== null && effectiveEnd <= effectiveStart) {
    throw new AppError(ErrorCode.BAD_REQUEST, 'end_at 必须晚于 start_at')
  }

  // 图片资源变更时才校验资源
  if (plan.changedFields.includes('image_asset_id') && input.imageAssetId !== undefined) {
    await assertImageAssetUsable(input.imageAssetId, store)
  }

  // 没有任何变化：直接回显当前资料，不产生写操作
  if (plan.sets.length === 0) {
    return { banner: toBannerItem(current), changedFields: [] }
  }

  // banners 表没有 updated_at 列，这里直接 SET 业务字段
  await store.execute(`UPDATE banners SET ${plan.sets.join(', ')} WHERE id = ?`, [
    ...plan.values,
    id,
  ])

  const updated = (await findBannerRow(id, store)) ?? current

  return { banner: toBannerItem(updated), changedFields: plan.changedFields }
}

/**
 * 删除轮播图（物理删除）。
 *
 * banners 表没有软删除列，这里直接 DELETE；
 * 轮播图不存在时返回 404（40406）。
 */
export async function deleteBanner(
  id: number,
  store: DbStore = defaultDbStore,
): Promise<DeleteBannerResult> {
  const current = await findBannerRow(id, store)
  if (!current) {
    throw new AppError(ErrorCode.BANNER_NOT_FOUND, '轮播图不存在')
  }

  await store.execute('DELETE FROM banners WHERE id = ?', [id])

  return { id, title: String(current.title ?? '') }
}
