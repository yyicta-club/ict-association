/**
 * 标签业务逻辑：标签列表、创建、删除，以及文章-标签关联的全量替换。
 *
 * 安全约定：
 * - 所有 SQL 参数化；IN 列表的占位符数量由服务端按数组长度拼装，值一律走占位符
 * - name / slug 唯一性双重防御：先查重给出友好提示，再用 ER_DUP_ENTRY 兜底并发冲突
 * - 删除标签是**物理删除**：article_tags 的关联行由外键 ON DELETE CASCADE 自动清理，
 *   本模块**不**手写清理 article_tags 的 SQL
 * - 文章-标签关联是**全量替换**：先 DELETE 再批量 INSERT，整个过程在同一个事务里完成
 * - 标签 id 不存在一律按参数错误（400）处理，不返回 404
 * - 数据库句柄一律作为最后一个参数，默认直连连接池，便于注入假实现做隔离测试
 */
import { defaultDbStore, isDuplicateEntryError } from '../db'
import type { DbConnection, DbStore, SqlValue } from '../db'
import { AppError, ErrorCode } from '../utils/response'

/** 对外暴露的标签信息 */
export type TagItem = {
  id: number
  name: string
  slug: string
}

/** 创建标签的输入（已完成格式校验） */
export type CreateTagInput = {
  name: string
  slug: string
}

/** 删除标签的结果 */
export type DeletedTag = {
  id: number
  name: string
}

/** 设置文章标签的输入（已完成格式校验，tagIds 已去重） */
export type SetArticleTagsInput = {
  articleId: number
  tagIds: number[]
}

/** 设置文章标签的结果 */
export type SetArticleTagsResult = {
  articleId: number
  /** 去重后的标签 id（按首次出现顺序） */
  tagIds: number[]
}

/** tags 表行 */
type TagRow = {
  id: number
  name: string
  slug: string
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
 * 查询全部标签（不分页）。
 *
 * 排序固定为 `id ASC`；标签数量有限（后台维护），一次全量返回。
 */
export async function listTags(store: DbStore = defaultDbStore): Promise<TagItem[]> {
  const rows = await store.query<TagRow[]>('SELECT id, name, slug FROM tags ORDER BY id ASC', [])

  return rows.map((row) => ({
    id: Number(row.id),
    name: String(row.name),
    slug: String(row.slug),
  }))
}

/**
 * 创建标签。
 *
 * - 先查重给出友好提示（name 与 slug 分别提示），再用唯一索引兜底并发
 * - 落库只写 name / slug 两列（tags 表没有 created_at 列）
 */
export async function createTag(
  input: CreateTagInput,
  store: DbStore = defaultDbStore,
): Promise<TagItem> {
  const nameRows = await store.query<{ id: number }[]>(
    'SELECT id FROM tags WHERE name = ? LIMIT 1',
    [input.name],
  )
  if (nameRows.length > 0) {
    throw new AppError(ErrorCode.TAG_CONFLICT, '标签名已存在')
  }

  const slugRows = await store.query<{ id: number }[]>(
    'SELECT id FROM tags WHERE slug = ? LIMIT 1',
    [input.slug],
  )
  if (slugRows.length > 0) {
    throw new AppError(ErrorCode.TAG_CONFLICT, 'slug 已被占用')
  }

  try {
    const result = await store.execute('INSERT INTO tags (name, slug) VALUES (?, ?)', [
      input.name,
      input.slug,
    ])

    return { id: Number(result.insertId), name: input.name, slug: input.slug }
  } catch (error) {
    // 并发写入时唯一索引会先于查重生效，这里兜底翻译
    if (!isDuplicateEntryError(error)) {
      throw error
    }
    throw new AppError(ErrorCode.TAG_CONFLICT, '标签名或 slug 已被占用')
  }
}

/**
 * 删除标签（物理删除）。
 *
 * - 标签不存在 → 404 `40407`
 * - `article_tags` 的关联行由外键 `ON DELETE CASCADE` 自动清理，本函数**不**手写清理 SQL
 */
export async function deleteTag(
  id: number,
  store: DbStore = defaultDbStore,
): Promise<DeletedTag> {
  const rows = await store.query<{ id: number; name: string }[]>(
    'SELECT id, name FROM tags WHERE id = ? LIMIT 1',
    [id],
  )
  const tag = rows[0]
  if (!tag) {
    throw new AppError(ErrorCode.TAG_NOT_FOUND, '标签不存在')
  }

  const result = await store.execute('DELETE FROM tags WHERE id = ?', [id])
  if (result.affectedRows === 0) {
    // 查完到删之间被并发删掉：同样按"标签不存在"处理
    throw new AppError(ErrorCode.TAG_NOT_FOUND, '标签不存在')
  }

  return { id: Number(tag.id), name: String(tag.name) }
}

/**
 * 设置文章标签（**全量替换**）。
 *
 * 事务内依次完成：
 * 1. 校验文章存在且未被软删除（不存在 → 404 `40403`）
 * 2. 校验全部标签 id 都存在（不存在 → 400，并说明有几个标签不存在）
 * 3. `DELETE FROM article_tags WHERE article_id = ?`
 * 4. `INSERT INTO article_tags (article_id, tag_id) VALUES (?, ?), (?, ?), ...`
 *    （一条多值 INSERT；tagIds 为空时跳过这一步）
 *
 * 任一步失败都回滚，连接一定归还。
 */
export async function setArticleTags(
  input: SetArticleTagsInput,
  store: DbStore = defaultDbStore,
): Promise<SetArticleTagsResult> {
  const connection = await store.getConnection()
  let committed = false

  try {
    await connection.beginTransaction()

    // 1) 文章必须存在且未被软删除
    const articleRows = await store.query<{ id: number }[]>(
      'SELECT id FROM articles WHERE id = ? AND deleted_at IS NULL LIMIT 1',
      [input.articleId],
      connection,
    )
    if (articleRows.length === 0) {
      throw new AppError(ErrorCode.ARTICLE_NOT_FOUND, '文章不存在')
    }

    // 2) 标签必须全部存在（不存在一律按参数错误处理）
    if (input.tagIds.length > 0) {
      const tagRows = await store.query<{ id: number }[]>(
        `SELECT id FROM tags WHERE id IN (${input.tagIds.map(() => '?').join(', ')})`,
        input.tagIds,
        connection,
      )
      const existing = new Set(tagRows.map((row) => Number(row.id)))
      const missing = input.tagIds.filter((tagId) => !existing.has(tagId))
      if (missing.length > 0) {
        throw new AppError(ErrorCode.BAD_REQUEST, `有 ${missing.length} 个标签不存在`)
      }
    }

    // 3) 全量替换：先清空该文章的旧关联
    await store.execute('DELETE FROM article_tags WHERE article_id = ?', [input.articleId], connection)

    // 4) 再写入新关联（一条多值 INSERT，参数全部走占位符）
    if (input.tagIds.length > 0) {
      const placeholders = input.tagIds.map(() => '(?, ?)').join(', ')
      const params: SqlValue[] = []
      for (const tagId of input.tagIds) {
        params.push(input.articleId, tagId)
      }
      await store.execute(
        `INSERT INTO article_tags (article_id, tag_id) VALUES ${placeholders}`,
        params,
        connection,
      )
    }

    await connection.commit()
    committed = true

    return { articleId: input.articleId, tagIds: [...input.tagIds] }
  } catch (error) {
    if (!committed) {
      await safeRollback(connection)
    }
    throw error
  } finally {
    safeRelease(connection)
  }
}
