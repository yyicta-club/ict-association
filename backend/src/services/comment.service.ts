/**
 * 评论业务逻辑：发表评论、按楼层取评论、点赞、后台列表 / 审核 / 软删除 / 详情。
 *
 * 安全约定：
 * - 所有 SQL 参数化；表名、列名与排序片段只由服务端固定枚举拼装
 * - 前台视图（CommentDto / CommentFloorItem）**绝不含 email 与 ip**
 * - email 与 ip 只在后台详情（CommentDetail）里返回
 * - status 由服务端固定：新建评论一律 0（待审核），客户端无法指定
 * - ip 由服务端从请求上下文取得后传入，客户端无法伪造
 * - root_id 由服务端根据父评论推导（两级楼模型），客户端无法指定
 * - 服务函数可以注入数据库句柄（默认直连连接池），便于在隔离环境下测试
 */
import { defaultDbStore } from '../db'
import type { DbConnection, DbStore, SqlValue } from '../db'
import { AppError, ErrorCode } from '../utils/response'

/** 文章"已发布"状态值（articles.status = 1） */
export const ARTICLE_STATUS_PUBLISHED = 1

/** 审核通过的状态值（前台可见） */
export const COMMENT_STATUS_APPROVED = 1

/** 待审核的状态值（新建评论的初始状态） */
export const COMMENT_STATUS_PENDING = 0

/** 已删除的状态值（软删除） */
export const COMMENT_STATUS_DELETED = 2

/** like_count 是 INT UNSIGNED，自增前先压到上限 - 1，避免无符号整数溢出 */
export const LIKE_COUNT_MAX = 4294967295

/** comments 表的前台可见列（**不含 email / ip**） */
const COMMENT_PUBLIC_COLUMNS =
  'id, article_id, parent_id, root_id, content, username, status, like_count, created_at'

/** comments 表行（前台视图，绝不含 email / ip） */
export type CommentRow = {
  id: number
  article_id: number
  parent_id: number | null
  root_id: number | null
  content: string
  username: string
  status: number
  like_count: number
  created_at: string
}

/** comments 表行（含父评论校验所需字段） */
export type CommentParentRow = {
  id: number
  article_id: number
  root_id: number | null
  status: number
}

/** comments 表行（含 email / ip，仅后台可见） */
export type CommentDetailRow = CommentRow & {
  email: string | null
  ip: string
}

/** 发表评论后返回给前台的数据（**不含 email / ip**） */
export type CommentDto = {
  id: number
  articleId: number
  parentId: number | null
  rootId: number | null
  username: string
  content: string
  status: number
  likeCount: number
  createdAt: string
}

/** 楼层里的评论项（**不含 email / ip**） */
export type CommentFloorItem = {
  id: number
  articleId: number
  parentId: number | null
  rootId: number | null
  username: string
  content: string
  likeCount: number
  createdAt: string
  /** 该楼层的回复（回复的回复也平铺在同一楼层下） */
  replies: CommentFloorItem[]
}

/** 楼层列表结果 */
export type CommentFloorListResult = {
  items: CommentFloorItem[]
  /** 一级评论总数（不含回复） */
  total: number
  page: number
  pageSize: number
}

/** 后台列表项（含正文供审阅，**不含 email**） */
export type AdminCommentListItem = {
  id: number
  articleId: number
  /** 文章标题；文章被删时为 null */
  articleTitle: string | null
  parentId: number | null
  rootId: number | null
  username: string
  content: string
  status: number
  likeCount: number
  createdAt: string
}

/** 后台列表行 */
export type AdminCommentListRow = {
  id: number
  article_id: number
  article_title: string | null
  parent_id: number | null
  root_id: number | null
  username: string
  content: string
  status: number
  like_count: number
  created_at: string
}

/** 后台列表结果 */
export type AdminCommentListResult = {
  items: AdminCommentListItem[]
  total: number
  page: number
  pageSize: number
}

/** 后台详情（**含 email 与 ip**，仅后台可见） */
export type CommentDetail = {
  id: number
  articleId: number
  parentId: number | null
  rootId: number | null
  username: string
  content: string
  email: string | null
  ip: string
  status: number
  likeCount: number
  createdAt: string
}

/** 发表评论的输入（已完成格式校验） */
export type CreateCommentInput = {
  /** 文章 id；与 articleSlug 二选一 */
  articleId: number | null
  /** 文章 slug；与 articleId 二选一 */
  articleSlug: string | null
  content: string
  username: string
  /** 邮箱：null 表示不填写 */
  email: string | null
  /** 父评论 id：null 表示一级评论 */
  parentId: number | null
  /** 评论者 IP（由服务端从请求上下文取得） */
  ip: string
}

/** 后台列表筛选条件 */
export type AdminCommentFilters = {
  /** null 表示不限 */
  status: number | null
  /** null 表示不限 */
  articleId: number | null
  /** null 表示不限 */
  articleSlug: string | null
  page: number
  pageSize: number
}

/** 回滚失败不影响原始错误 */
async function safeRollback(connection: DbConnection): Promise<void> {
  try {
    await connection.rollback()
  } catch {
    // 忽略：连接可能已断开
  }
}

/** 归还连接失败不影响原始错误 */
function safeRelease(connection: DbConnection): void {
  try {
    connection.release()
  } catch {
    // 忽略：连接可能已失效
  }
}

/** 数据库行 -> 前台可见的评论 */
function toCommentDto(row: CommentRow): CommentDto {
  return {
    id: Number(row.id),
    articleId: Number(row.article_id),
    parentId: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
    rootId: row.root_id === null || row.root_id === undefined ? null : Number(row.root_id),
    username: String(row.username ?? ''),
    content: String(row.content ?? ''),
    status: Number(row.status ?? COMMENT_STATUS_PENDING),
    likeCount: Number(row.like_count ?? 0),
    createdAt: String(row.created_at ?? ''),
  }
}

/** 数据库行 -> 楼层项（前台公开视图：不含 status / email / ip） */
function toFloorItem(row: CommentRow): CommentFloorItem {
  return {
    id: Number(row.id),
    articleId: Number(row.article_id),
    parentId: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
    rootId: row.root_id === null || row.root_id === undefined ? null : Number(row.root_id),
    username: String(row.username ?? ''),
    content: String(row.content ?? ''),
    likeCount: Number(row.like_count ?? 0),
    createdAt: String(row.created_at ?? ''),
    replies: [],
  }
}

/**
 * 解析评论所属文章。
 *
 * 只能对**已发布且未删除**的文章发表评论：
 * - 不存在 / 草稿 / 已下架 / 已软删 -> 404 `40403`（同时不泄露文章是否存在）
 */
async function resolveArticleId(
  input: Pick<CreateCommentInput, 'articleId' | 'articleSlug'>,
  store: DbStore,
  connection?: DbConnection,
): Promise<number> {
  if (input.articleId !== null) {
    const rows = await store.query<{ id: number }[]>(
      'SELECT id FROM articles WHERE id = ? AND status = ? AND deleted_at IS NULL LIMIT 1',
      [input.articleId, ARTICLE_STATUS_PUBLISHED],
      connection,
    )
    const id = rows[0]?.id
    if (id === undefined) {
      throw new AppError(ErrorCode.ARTICLE_NOT_FOUND, '文章不存在')
    }
    return Number(id)
  }

  const rows = await store.query<{ id: number }[]>(
    'SELECT id FROM articles WHERE slug = ? AND status = ? AND deleted_at IS NULL LIMIT 1',
    [input.articleSlug, ARTICLE_STATUS_PUBLISHED],
    connection,
  )
  const id = rows[0]?.id
  if (id === undefined) {
    throw new AppError(ErrorCode.ARTICLE_NOT_FOUND, '文章不存在')
  }
  return Number(id)
}

/** 按 slug 解析已发布的文章 id（楼层列表用） */
async function resolvePublishedArticleId(slug: string, store: DbStore): Promise<number> {
  const rows = await store.query<{ id: number }[]>(
    'SELECT id FROM articles WHERE slug = ? AND status = ? AND deleted_at IS NULL LIMIT 1',
    [slug, ARTICLE_STATUS_PUBLISHED],
  )
  const id = rows[0]?.id
  if (id === undefined) {
    throw new AppError(ErrorCode.ARTICLE_NOT_FOUND, '文章不存在')
  }
  return Number(id)
}

/**
 * 发表评论。
 *
 * - 状态固定为 0（待审核），客户端无法指定
 * - 有父评论时服务端推导 root_id：`root_id = parent.root_id ?? parent.id`
 *   （回复的回复仍挂在同一个根评论下）
 * - 父评论必须存在（404 `40404`）、必须属于同一篇文章（400）、必须已通过审核（400）
 * - 父评论行在同一事务内加锁读取，避免"检查通过后父评论被删"的竞态
 * - 返回给前台的数据**不含 email 与 ip**
 */
export async function createComment(
  input: CreateCommentInput,
  store: DbStore = defaultDbStore,
): Promise<CommentDto> {
  const connection = await store.getConnection()
  let committed = false

  try {
    await connection.beginTransaction()

    // 1. 解析所属文章（只允许已发布且未删除的文章）
    const articleId = await resolveArticleId(input, store, connection)

    // 2. 校验父评论并推导 root_id（同一事务内加锁读取）
    let parentId: number | null = null
    let rootId: number | null = null
    if (input.parentId !== null) {
      const parentRows = await store.query<CommentParentRow[]>(
        'SELECT id, article_id, root_id, status FROM comments WHERE id = ? LIMIT 1 FOR UPDATE',
        [input.parentId],
        connection,
      )
      const parent = parentRows[0]
      if (!parent) {
        throw new AppError(ErrorCode.COMMENT_NOT_FOUND, '父评论不存在')
      }
      if (Number(parent.article_id) !== articleId) {
        throw new AppError(ErrorCode.BAD_REQUEST, '父评论不属于该文章')
      }
      if (Number(parent.status) !== COMMENT_STATUS_APPROVED) {
        throw new AppError(ErrorCode.BAD_REQUEST, '父评论未通过审核或已删除')
      }
      parentId = Number(parent.id)
      // 两级楼：回复的回复仍挂在同一个根评论下
      rootId =
        parent.root_id === null || parent.root_id === undefined ? parentId : Number(parent.root_id)
    }

    // 3. 落库：status 固定 0（待审核），like_count 固定 0
    const inserted = await store.execute(
      `INSERT INTO comments (article_id, parent_id, root_id, content, username, email, ip, status, like_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)`,
      [articleId, parentId, rootId, input.content, input.username, input.email, input.ip],
      connection,
    )

    // 4. 回读新评论（前台视图：不含 email / ip）
    const rows = await store.query<CommentRow[]>(
      `SELECT ${COMMENT_PUBLIC_COLUMNS} FROM comments WHERE id = ? LIMIT 1`,
      [inserted.insertId],
      connection,
    )
    const row = rows[0]

    await connection.commit()
    committed = true

    if (row) return toCommentDto(row)

    // 理论上读不到（刚插入就查不到）：返回兜底数据，避免前端拿不到 id
    return {
      id: Number(inserted.insertId),
      articleId,
      parentId,
      rootId,
      username: input.username,
      content: input.content,
      status: COMMENT_STATUS_PENDING,
      likeCount: 0,
      createdAt: new Date().toISOString(),
    }
  } catch (error) {
    if (!committed) {
      await safeRollback(connection)
    }
    throw error
  } finally {
    safeRelease(connection)
  }
}

/**
 * 按楼层取某篇文章的评论（游客端公开视图）。
 *
 * 防 N+1 的两步查询：
 * 1. 先查本页的一级评论（parent_id IS NULL 且 status = 1）
 * 2. 再用 `root_id IN (...)` 一次查出整层回复
 * 另外查一次 COUNT(*) 得到一级评论总数。
 *
 * 返回数据**不含 email 与 ip**。
 */
export async function listArticleCommentFloors(
  slug: string,
  paging: { page: number; pageSize: number },
  store: DbStore = defaultDbStore,
): Promise<CommentFloorListResult> {
  const articleId = await resolvePublishedArticleId(slug, store)

  // 第一步：本页的一级评论
  const roots = await store.query<CommentRow[]>(
    `SELECT ${COMMENT_PUBLIC_COLUMNS} FROM comments
      WHERE article_id = ? AND parent_id IS NULL AND status = ?
      ORDER BY created_at ASC, id ASC
      LIMIT ? OFFSET ?`,
    [articleId, COMMENT_STATUS_APPROVED, paging.pageSize, (paging.page - 1) * paging.pageSize],
  )

  const items: CommentFloorItem[] = roots.map(toFloorItem)

  // 第二步：一次性查出这些楼层的全部回复
  if (roots.length > 0) {
    const rootIds = roots.map((row) => Number(row.id))
    const replies = await store.query<CommentRow[]>(
      `SELECT ${COMMENT_PUBLIC_COLUMNS} FROM comments
        WHERE article_id = ? AND root_id IN (${rootIds.map(() => '?').join(', ')}) AND status = ?
        ORDER BY created_at ASC, id ASC`,
      [articleId, ...rootIds, COMMENT_STATUS_APPROVED],
    )

    const grouped = new Map<number, CommentFloorItem[]>()
    for (const row of replies) {
      const key = Number(row.root_id)
      const bucket = grouped.get(key)
      if (bucket) {
        bucket.push(toFloorItem(row))
      } else {
        grouped.set(key, [toFloorItem(row)])
      }
    }
    for (const item of items) {
      item.replies = grouped.get(item.id) ?? []
    }
  }

  // 第三步：一级评论总数
  const totalRows = await store.query<{ total: number }[]>(
    'SELECT COUNT(*) AS total FROM comments WHERE article_id = ? AND parent_id IS NULL AND status = ?',
    [articleId, COMMENT_STATUS_APPROVED],
  )

  return {
    items,
    total: Number(totalRows[0]?.total ?? 0),
    page: paging.page,
    pageSize: paging.pageSize,
  }
}

/**
 * 点赞。
 *
 * 单条原子自增：先压到上限 - 1 再加 1，避免 unsigned 溢出报错。
 * 评论不存在或不是"已通过"状态时返回 404 `40404`。
 */
export async function likeComment(
  id: number,
  store: DbStore = defaultDbStore,
): Promise<{ id: number; likeCount: number }> {
  const result = await store.execute(
    `UPDATE comments SET like_count = LEAST(like_count, ${LIKE_COUNT_MAX - 1}) + 1 WHERE id = ? AND status = ${COMMENT_STATUS_APPROVED}`,
    [id],
  )

  if (result.affectedRows === 0) {
    throw new AppError(ErrorCode.COMMENT_NOT_FOUND, '评论不存在')
  }

  const rows = await store.query<{ like_count: number }[]>(
    'SELECT like_count FROM comments WHERE id = ? LIMIT 1',
    [id],
  )

  return { id, likeCount: Number(rows[0]?.like_count ?? 0) }
}

/**
 * 后台评论列表。
 *
 * - 文章标题用 LEFT JOIN 取（文章被删时为 null）
 * - 列表**含 content**（后台要审阅内容），但**不含 email**
 * - 排序固定为 created_at DESC, id DESC
 */
export async function listAdminComments(
  filters: AdminCommentFilters,
  store: DbStore = defaultDbStore,
): Promise<AdminCommentListResult> {
  const conditions: string[] = []
  const params: SqlValue[] = []

  if (filters.status !== null) {
    conditions.push('c.status = ?')
    params.push(filters.status)
  }
  if (filters.articleId !== null) {
    conditions.push('c.article_id = ?')
    params.push(filters.articleId)
  }
  if (filters.articleSlug !== null) {
    conditions.push('a.slug = ?')
    params.push(filters.articleSlug)
  }

  const where = conditions.length > 0 ? ` WHERE ${conditions.join(' AND ')}` : ''

  const rows = await store.query<AdminCommentListRow[]>(
    `SELECT c.id, c.article_id, c.parent_id, c.root_id, c.username, c.content, c.status, c.like_count,
            c.created_at, a.title AS article_title
       FROM comments c
       LEFT JOIN articles a ON a.id = c.article_id${where}
      ORDER BY c.created_at DESC, c.id DESC
      LIMIT ? OFFSET ?`,
    [...params, filters.pageSize, (filters.page - 1) * filters.pageSize],
  )

  const totalRows = await store.query<{ total: number }[]>(
    `SELECT COUNT(*) AS total FROM comments c LEFT JOIN articles a ON a.id = c.article_id${where}`,
    params,
  )

  return {
    items: rows.map((row) => ({
      id: Number(row.id),
      articleId: Number(row.article_id),
      articleTitle: row.article_title === null || row.article_title === undefined ? null : String(row.article_title),
      parentId: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
      rootId: row.root_id === null || row.root_id === undefined ? null : Number(row.root_id),
      username: String(row.username ?? ''),
      content: String(row.content ?? ''),
      status: Number(row.status ?? COMMENT_STATUS_PENDING),
      likeCount: Number(row.like_count ?? 0),
      createdAt: String(row.created_at ?? ''),
    })),
    total: Number(totalRows[0]?.total ?? 0),
    page: filters.page,
    pageSize: filters.pageSize,
  }
}

/**
 * 审核评论：把状态改成 1（通过）或 2（驳回）。
 * 评论不存在返回 404 `40404`。
 */
export async function auditComment(
  id: number,
  status: number,
  store: DbStore = defaultDbStore,
): Promise<{ id: number; status: number }> {
  const rows = await store.query<{ id: number }[]>(
    'SELECT id FROM comments WHERE id = ? LIMIT 1',
    [id],
  )
  if (!rows[0]) {
    throw new AppError(ErrorCode.COMMENT_NOT_FOUND, '评论不存在')
  }

  await store.execute('UPDATE comments SET status = ? WHERE id = ?', [status, id])

  return { id, status }
}

/**
 * 软删除评论：只把状态改成 2（已删除），**不物理删除**。
 * 评论不存在返回 404 `40404`。
 */
export async function softDeleteComment(
  id: number,
  store: DbStore = defaultDbStore,
): Promise<{ id: number; status: number }> {
  const result = await store.execute('UPDATE comments SET status = 2 WHERE id = ?', [id])

  if (result.affectedRows === 0) {
    throw new AppError(ErrorCode.COMMENT_NOT_FOUND, '评论不存在')
  }

  return { id, status: COMMENT_STATUS_DELETED }
}

/**
 * 后台评论详情：**含 email 与 ip**（仅后台可见）。
 * 评论不存在返回 404 `40404`。
 */
export async function getCommentDetail(
  id: number,
  store: DbStore = defaultDbStore,
): Promise<CommentDetail> {
  const rows = await store.query<CommentDetailRow[]>(
    'SELECT id, article_id, parent_id, root_id, username, content, email, ip, status, like_count, created_at FROM comments WHERE id = ? LIMIT 1',
    [id],
  )
  const row = rows[0]
  if (!row) {
    throw new AppError(ErrorCode.COMMENT_NOT_FOUND, '评论不存在')
  }

  return {
    id: Number(row.id),
    articleId: Number(row.article_id),
    parentId: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
    rootId: row.root_id === null || row.root_id === undefined ? null : Number(row.root_id),
    username: String(row.username ?? ''),
    content: String(row.content ?? ''),
    email: row.email === null || row.email === undefined ? null : String(row.email),
    ip: String(row.ip ?? ''),
    status: Number(row.status ?? COMMENT_STATUS_PENDING),
    likeCount: Number(row.like_count ?? 0),
    createdAt: String(row.created_at ?? ''),
  }
}
