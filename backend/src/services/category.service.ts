/**
 * 分类业务逻辑：列表、创建、部分修改与删除（删除时转移引用）。
 *
 * 安全约定：
 * - 所有 SQL 参数化；SET / WHERE 片段只由服务端固定枚举拼装
 * - slug 唯一性双重防御：先查重给出友好提示，再用 ER_DUP_ENTRY 兜底并发冲突
 * - 改父级前沿 parent_id 父链防环：父级不能是自己，也不能是自己的任一后代
 * - 删除分类是**物理删除**：文章与子分类的引用要么先转移，要么直接拒绝删除
 * - 文章引用统计**含软删除文章**：物理删除分类会把 articles.category_id 置空，改变既有数据
 * - categories 表没有 updated_at 列，更新时只 SET 业务字段
 * - 服务函数可以注入数据库句柄（默认直连连接池），便于在隔离环境下测试
 */
import { defaultDbStore, isDuplicateEntryError } from '../db'
import type { DbConnection, DbStore, SqlValue } from '../db'
import { AppError, ErrorCode } from '../utils/response'

/** categories 表的查询列（顺序固定，回读时统一使用） */
const CATEGORY_COLUMNS = 'id, name, slug, parent_id, sort_order, created_at'

/** categories 表行 */
export type CategoryRow = {
  id: number
  name: string
  slug: string
  parent_id: number | null
  sort_order: number
  created_at: string
}

/** 只取父链用的精简行 */
export type CategoryParentRow = {
  id: number
  parent_id: number | null
}

/** 对外暴露的分类信息（前后台共用同一份结构） */
export type CategoryItem = {
  id: number
  name: string
  slug: string
  /** null 表示顶级分类 */
  parentId: number | null
  sortOrder: number
  createdAt: string
}

/** 创建分类的输入（已完成格式校验） */
export type CreateCategoryInput = {
  name: string
  slug: string
  /** null 表示顶级分类 */
  parentId: number | null
  sortOrder: number
}

/** 修改分类的输入：字段为 undefined 表示"不修改该字段" */
export type UpdateCategoryInput = {
  name?: string
  slug?: string
  /** null 表示清空父级；undefined 表示不修改 */
  parentId?: number | null
  sortOrder?: number
}

/** 修改结果 */
export type UpdateCategoryResult = {
  category: CategoryItem
  /** 本次实际发生变更的字段名 */
  changedFields: string[]
}

/** 删除结果 */
export type DeleteCategoryResult = {
  /** 被删除的分类 id */
  id: number
  /** 被删除的分类名 */
  name: string
  /** 引用转移到的目标分类 id；未转移时为 null */
  transferredToCategoryId: number | null
  /** 转移到目标分类的文章数 */
  transferredArticles: number
  /** 转移到目标分类的子分类数 */
  transferredCategories: number
}

/** 删除分类的输入 */
export type DeleteCategoryInput = {
  id: number
  /** null / undefined 表示不转移引用 */
  transferToCategoryId?: number | null
}

/**
 * 把驱动层的唯一索引冲突翻译成友好业务错误。
 * 非冲突错误原样抛出，交给全局 onError 兜底 500。
 */
function translateDuplicateError(error: unknown): never {
  if (!isDuplicateEntryError(error)) {
    throw error
  }
  throw new AppError(ErrorCode.CATEGORY_SLUG_CONFLICT, 'slug 已被占用')
}

/** 数据库行 -> 对外分类信息 */
export function toCategoryItem(row: CategoryRow): CategoryItem {
  return {
    id: Number(row.id),
    name: String(row.name),
    slug: String(row.slug),
    parentId: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: String(row.created_at ?? ''),
  }
}

/**
 * 查询全部分类。
 *
 * 后台列表与前台筛选栏**共用这一个函数**，避免出现第二份查询逻辑。
 * 排序固定为 `sort_order ASC, id ASC`（排序值小的在前，同值按 id 升序）。
 * 不分页：分类数量有限，一次返回全部。
 */
export async function listCategories(store: DbStore = defaultDbStore): Promise<CategoryItem[]> {
  const rows = await store.query<CategoryRow[]>(
    `SELECT ${CATEGORY_COLUMNS}
       FROM categories
      ORDER BY sort_order ASC, id ASC`,
  )
  return rows.map(toCategoryItem)
}

/** 按 id 查询分类行 */
async function findCategoryRow(id: number, store: DbStore): Promise<CategoryRow | null> {
  const rows = await store.query<CategoryRow[]>(
    `SELECT ${CATEGORY_COLUMNS}
       FROM categories
      WHERE id = ?
      LIMIT 1`,
    [id],
  )
  return rows[0] ?? null
}

/**
 * 校验 slug 是否可用。
 * excludeId 用于修改场景排除自身。
 */
async function assertSlugAvailable(
  slug: string,
  store: DbStore,
  excludeId?: number,
): Promise<void> {
  const rows = await store.query<{ id: number }[]>(
    excludeId === undefined
      ? 'SELECT id FROM categories WHERE slug = ? LIMIT 1'
      : 'SELECT id FROM categories WHERE slug = ? AND id <> ? LIMIT 1',
    excludeId === undefined ? [slug] : [slug, excludeId],
  )
  if (rows.length > 0) {
    throw new AppError(ErrorCode.CATEGORY_SLUG_CONFLICT, 'slug 已被占用')
  }
}

/** 校验分类存在（父分类 / 转移目标都用它） */
async function assertCategoryExists(id: number, store: DbStore): Promise<void> {
  const rows = await store.query<{ id: number }[]>('SELECT id FROM categories WHERE id = ? LIMIT 1', [
    id,
  ])
  if (rows.length === 0) {
    throw new AppError(ErrorCode.CATEGORY_NOT_FOUND, '分类不存在')
  }
}

/**
 * 判断 candidateId 是否是 ancestorId 的后代。
 *
 * 沿 parent_id 逐级向上查：一旦走到 ancestorId，就说明 candidateId 在它的子树里，
 * 此时把 ancestorId 挂到 candidateId 下面会形成环。
 *
 * 另外用 visited 集合兜底：历史脏数据本身成环时不会死循环。
 */
async function isDescendantOf(
  candidateId: number,
  ancestorId: number,
  store: DbStore,
): Promise<boolean> {
  if (candidateId === ancestorId) return true

  const visited = new Set<number>()
  let currentId: number | null = candidateId

  while (currentId !== null) {
    if (visited.has(currentId)) return false
    visited.add(currentId)

    const rows: CategoryParentRow[] = await store.query<CategoryParentRow[]>(
      'SELECT id, parent_id FROM categories WHERE id = ? LIMIT 1',
      [currentId],
    )
    const parentId: number | null = rows[0]?.parent_id ?? null
    if (parentId === null || parentId === undefined) return false
    if (Number(parentId) === ancestorId) return true
    currentId = Number(parentId)
  }

  return false
}

/**
 * 创建分类。
 *
 * - 先校验 slug 唯一性与父分类存在性，再落库
 * - 父分类可以为空（顶级分类）
 */
export async function createCategory(
  input: CreateCategoryInput,
  store: DbStore = defaultDbStore,
): Promise<CategoryItem> {
  await assertSlugAvailable(input.slug, store)

  if (input.parentId !== null) {
    await assertCategoryExists(input.parentId, store)
  }

  let insertId = 0
  try {
    const result = await store.execute(
      'INSERT INTO categories (name, slug, parent_id, sort_order) VALUES (?, ?, ?, ?)',
      [input.name, input.slug, input.parentId, input.sortOrder],
    )
    insertId = result.insertId
  } catch (error) {
    // 并发写入时唯一索引会先于查重生效，这里兜底翻译
    translateDuplicateError(error)
  }

  const row = await findCategoryRow(insertId, store)
  if (row) return toCategoryItem(row)

  // 理论上读不到（刚插入就查不到）：返回兜底数据，避免前端拿不到 id
  return {
    id: insertId,
    name: input.name,
    slug: input.slug,
    parentId: input.parentId,
    sortOrder: input.sortOrder,
    createdAt: new Date().toISOString(),
  }
}

/**
 * 修改分类（部分更新）。
 *
 * - 只更新实际发生变化的字段，未变化的字段不进 SET 子句
 * - categories 表没有 updated_at 列，更新时只 SET 业务字段
 * - 改父级前先做防环校验（不能是自己，也不能是自己的后代）
 */
export async function updateCategory(
  id: number,
  input: UpdateCategoryInput,
  store: DbStore = defaultDbStore,
): Promise<UpdateCategoryResult> {
  const current = await findCategoryRow(id, store)
  if (!current) {
    throw new AppError(ErrorCode.CATEGORY_NOT_FOUND, '分类不存在')
  }

  const currentParentId =
    current.parent_id === null || current.parent_id === undefined ? null : Number(current.parent_id)

  // 只把真正发生变化的字段放进 SET 子句
  const sets: string[] = []
  const values: SqlValue[] = []
  const changedFields: string[] = []

  if (input.name !== undefined && input.name !== current.name) {
    sets.push('name = ?')
    values.push(input.name)
    changedFields.push('name')
  }

  if (input.slug !== undefined && input.slug !== current.slug) {
    sets.push('slug = ?')
    values.push(input.slug)
    changedFields.push('slug')
  }

  if (input.parentId !== undefined && input.parentId !== currentParentId) {
    sets.push('parent_id = ?')
    values.push(input.parentId)
    changedFields.push('parent_id')
  }

  if (input.sortOrder !== undefined && input.sortOrder !== Number(current.sort_order ?? 0)) {
    sets.push('sort_order = ?')
    values.push(input.sortOrder)
    changedFields.push('sort_order')
  }

  // 关联校验只针对真正要改的字段
  if (changedFields.includes('slug') && input.slug !== undefined) {
    await assertSlugAvailable(input.slug, store, id)
  }

  if (changedFields.includes('parent_id') && input.parentId !== undefined && input.parentId !== null) {
    if (input.parentId === id) {
      throw new AppError(ErrorCode.BAD_REQUEST, '父分类不能是分类自己')
    }
    await assertCategoryExists(input.parentId, store)
    if (await isDescendantOf(input.parentId, id, store)) {
      throw new AppError(ErrorCode.BAD_REQUEST, '父分类不能是该分类的子分类')
    }
  }

  // 没有任何变化：直接回显当前资料，不产生写操作
  if (sets.length === 0) {
    return { category: toCategoryItem(current), changedFields: [] }
  }

  try {
    await store.execute(`UPDATE categories SET ${sets.join(', ')} WHERE id = ?`, [...values, id])
  } catch (error) {
    translateDuplicateError(error)
  }

  const updated = (await findCategoryRow(id, store)) ?? current
  return { category: toCategoryItem(updated), changedFields }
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

/**
 * 删除分类（物理删除）。
 *
 * 语义：
 * - 分类不存在 -> 404 `40405`
 * - 统计引用：文章数（含软删除文章）+ 子分类数
 * - 没有 transfer_to_category_id 且存在任一引用 -> 409 `40907`
 * - 给了 transfer_to_category_id：目标必须存在、不能是自己、不能是自己的子分类
 * - 转移与删除在**同一事务**内完成，失败整批回滚
 *
 * 返回值里的 transferredArticles / transferredCategories 是实际转移的行数。
 */
export async function deleteCategory(
  input: DeleteCategoryInput,
  store: DbStore = defaultDbStore,
): Promise<DeleteCategoryResult> {
  const { id } = input
  const transferToCategoryId = input.transferToCategoryId ?? null

  const current = await findCategoryRow(id, store)
  if (!current) {
    throw new AppError(ErrorCode.CATEGORY_NOT_FOUND, '分类不存在')
  }

  // 引用统计：文章引用含软删除文章（物理删除会把 articles.category_id 置空）
  const articleRows = await store.query<{ total: number }[]>(
    'SELECT COUNT(*) AS total FROM articles WHERE category_id = ?',
    [id],
  )
  const childRows = await store.query<{ total: number }[]>(
    'SELECT COUNT(*) AS total FROM categories WHERE parent_id = ?',
    [id],
  )
  const articleCount = Number(articleRows[0]?.total ?? 0)
  const childCount = Number(childRows[0]?.total ?? 0)

  if (transferToCategoryId === null) {
    // 不转移引用：仍有引用就拒绝删除
    if (articleCount > 0 || childCount > 0) {
      throw new AppError(
        ErrorCode.CATEGORY_IN_USE,
        `该分类仍被 ${articleCount} 篇文章与 ${childCount} 个子分类引用，请先转移引用或删除相关内容`,
      )
    }
  } else {
    // 转移目标必须存在
    await assertCategoryExists(transferToCategoryId, store)
    // 目标不能是自己
    if (transferToCategoryId === id) {
      throw new AppError(ErrorCode.BAD_REQUEST, '转移目标不能是分类自己')
    }
    // 目标不能是自己的后代（否则删除后目标会挂在不存在的父级上）
    if (await isDescendantOf(transferToCategoryId, id, store)) {
      throw new AppError(ErrorCode.BAD_REQUEST, '转移目标不能是该分类的子分类')
    }
  }

  const connection = await store.getConnection()
  let committed = false

  try {
    await connection.beginTransaction()

    let transferredArticles = 0
    let transferredCategories = 0

    if (transferToCategoryId !== null) {
      // 1) 文章引用转移到目标分类
      const articleResult = await store.execute(
        'UPDATE articles SET category_id = ? WHERE category_id = ?',
        [transferToCategoryId, id],
        connection,
      )
      transferredArticles = articleResult.affectedRows

      // 2) 子分类的父级改挂到目标分类
      const categoryResult = await store.execute(
        'UPDATE categories SET parent_id = ? WHERE parent_id = ?',
        [transferToCategoryId, id],
        connection,
      )
      transferredCategories = categoryResult.affectedRows
    }

    // 3) 删除分类本身
    await store.execute('DELETE FROM categories WHERE id = ?', [id], connection)

    await connection.commit()
    committed = true

    return {
      id,
      name: String(current.name),
      transferredToCategoryId: transferToCategoryId,
      transferredArticles,
      transferredCategories,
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
