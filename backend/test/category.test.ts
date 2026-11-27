/**
 * 分类模块的接口层与业务层测试。
 *
 * 隔离约定：
 * - 通过 `app.request(path, init, { articleStore })` 注入**假数据库句柄**，
 *   本文件完全不连接任何真实数据库（开发库 / 业务库都不碰）
 * - 审计日志同样走注入的句柄，不会往 system_logs 写真实数据
 * - 只断言 SQL 形状、参数、事务生命周期、响应体与错误码，不做任何真实数据校验
 */
import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { env } from '../src/config/env'
import type { SqlValue } from '../src/db'
import type { CategoryRow } from '../src/services/category.service'
import { signAdminToken } from '../src/utils/jwt'
import { ErrorCode } from '../src/utils/response'
import { createFakeStore } from './support/fake-store'
import type { FakeStore } from './support/fake-store'

const app = createApp()

// 路由组由统一路由组挂载（src/routes/admin/index.ts、src/routes/tourist/index.ts），
// 这里不再重复挂载，保证用例跑的就是真实接线。

/** 统一响应体 */
type JsonBody = {
  code?: number
  message?: string
  data?: unknown
}

/** 构造一行分类数据 */
function categoryRow(overrides: Partial<CategoryRow> = {}): CategoryRow {
  return {
    id: 1,
    name: '协会公告',
    slug: 'announcement',
    parent_id: null,
    sort_order: 0,
    created_at: '2026-11-27 09:00:00',
    ...overrides,
  }
}

/** 假句柄的可配置项 */
type StoreOptions = {
  /** 分类行（列表与按 id 回读共用） */
  categories?: CategoryRow[]
  /** slug 查重命中（模拟 slug 已被占用） */
  slugTaken?: boolean
  /** 存在性检查通过的 id；缺省取 categories 里的全部 id */
  existingIds?: number[]
  /** 父链：id -> 父分类 id（null 表示顶级分类） */
  parentChain?: Record<number, number | null>
  /** 引用该分类的文章数 */
  articleCount?: number
  /** 以该分类为父级的子分类数 */
  childCount?: number
  /** 写操作结果回调 */
  onExecute?: (sql: string, params: SqlValue[]) => { affectedRows: number; insertId: number }
}

/**
 * 创建一个按 SQL 文本分支返回行数据的假句柄。
 */
function createStore(options: StoreOptions = {}): FakeStore {
  const categories = options.categories ?? [categoryRow()]
  const existingIds = options.existingIds ?? categories.map((row) => row.id)

  return createFakeStore({
    onQuery: (sql, params) => {
      // 引用统计
      if (sql.includes('COUNT(*)') && sql.includes('FROM articles')) {
        return [{ total: options.articleCount ?? 0 }]
      }
      if (sql.includes('COUNT(*)') && sql.includes('FROM categories')) {
        return [{ total: options.childCount ?? 0 }]
      }
      // slug 查重（唯一索引 uk_slug 的前置检查）
      if (sql.includes('WHERE slug = ?')) {
        return options.slugTaken ? [{ id: 99 }] : []
      }
      // 父链查询（防环用）
      if (sql.includes('SELECT id, parent_id')) {
        const id = Number(params[0])
        const parentId = options.parentChain?.[id]
        return parentId === undefined ? [] : [{ id, parent_id: parentId }]
      }
      // 存在性检查
      if (sql.includes('SELECT id FROM categories WHERE id = ?')) {
        const id = Number(params[0])
        return existingIds.includes(id) ? [{ id }] : []
      }
      // 列表（排序固定，参数为空）
      if (sql.includes('ORDER BY sort_order')) {
        return categories
      }
      // 按 id 回读分类行
      if (sql.includes('SELECT id, name, slug')) {
        const id = Number(params[0])
        const row = categories.find((item) => item.id === id)
        return row ? [row] : []
      }
      return []
    },
    onExecute: async (sql, params) => {
      // 让假数据跟上 UPDATE：回读时才能看到修改后的值
      if (sql.startsWith('UPDATE categories SET ') && sql.includes(' WHERE id = ?')) {
        const setPart = sql.slice('UPDATE categories SET '.length, sql.indexOf(' WHERE id = ?'))
        const columns = setPart.split(', ').map((part) => part.split(' = ')[0])
        const row = categories.find((item) => item.id === Number(params[columns.length]))
        if (row) {
          columns.forEach((column, index) => {
            const value = params[index]
            if (column === 'name') row.name = String(value)
            else if (column === 'slug') row.slug = String(value)
            else if (column === 'parent_id') row.parent_id = value === null ? null : Number(value)
            else if (column === 'sort_order') row.sort_order = Number(value)
          })
        }
      }
      return options.onExecute
        ? await options.onExecute(sql, params)
        : { affectedRows: 1, insertId: 0 }
    },
  })
}

/** 过滤掉审计日志写入，只留下业务写操作 */
function businessExecutes(store: FakeStore) {
  return store.executes.filter((call) => !call.sql.includes('system_logs'))
}

/** 生成一个合法管理员 token */
async function adminToken(): Promise<string> {
  const { token } = await signAdminToken(
    { id: 1, username: 'admin', nickname: '系统管理员' },
    env.jwtSecret,
    '1h',
  )
  return token
}

/** 发起一次请求（注入假数据库句柄） */
async function call(
  path: string,
  store: FakeStore,
  init?: RequestInit & { token?: string },
): Promise<{ response: Response; body: JsonBody | null; store: FakeStore }> {
  const headers = new Headers(init?.headers)
  if (init?.token) headers.set('Authorization', `Bearer ${init.token}`)
  const response = await app.request(
    path,
    { ...init, headers },
    { articleStore: store },
  )
  let body: JsonBody | null = null
  try {
    body = (await response.json()) as JsonBody
  } catch {
    body = null
  }
  return { response, body, store }
}

/** 发起一次 POST JSON 请求 */
async function postJson(
  path: string,
  store: FakeStore,
  payload: unknown,
  token?: string,
): Promise<{ response: Response; body: JsonBody | null; store: FakeStore }> {
  return call(path, store, {
    method: 'POST',
    token,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

describe('后台分类接口的鉴权', () => {
  test('未携带 token 一律 401 且不触碰数据库', async () => {
    const store = createStore()
    const { response, body } = await call('/admin/category/list', store)
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })

  test('写接口未登录同样 401', async () => {
    const store = createStore()
    const { response, body } = await postJson('/admin/category/create', store, {
      name: '协会公告',
      slug: 'announcement',
    })
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })
})

describe('后台分类列表', () => {
  test('返回全部分类，data 直接是数组', async () => {
    const store = createStore({
      categories: [
        categoryRow({ id: 1, name: '协会公告', slug: 'announcement', sort_order: 1 }),
        categoryRow({ id: 2, name: '活动通知', slug: 'event', parent_id: 1, sort_order: 0 }),
      ],
    })
    const token = await adminToken()
    const { response, body } = await call('/admin/category/list', store, { token })
    expect(response.status).toBe(200)
    expect(body?.code).toBe(0)
    expect(Array.isArray(body?.data)).toBe(true)
    const data = body?.data as Record<string, unknown>[]
    expect(data).toHaveLength(2)
    expect(data[0]).toEqual({
      id: 1,
      name: '协会公告',
      slug: 'announcement',
      parentId: null,
      sortOrder: 1,
      createdAt: '2026-11-27 09:00:00',
    })
    expect(data[1].parentId).toBe(1)
  })

  test('排序 SQL 固定为 sort_order ASC, id ASC', async () => {
    const store = createStore()
    const token = await adminToken()
    await call('/admin/category/list', store, { token })
    const sql = store.queries[0].sql
    expect(sql).toContain('FROM categories')
    expect(sql).toContain('ORDER BY sort_order ASC, id ASC')
    // 不分页：没有 LIMIT / OFFSET
    expect(sql).not.toContain('LIMIT')
    expect(sql).not.toContain('OFFSET')
  })

  test('列表不接受任何查询参数', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await call('/admin/category/list?page=1', store, { token })
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.calls).toHaveLength(0)
  })
})

describe('后台创建分类', () => {
  test('slug 格式非法返回 400 且不查询业务数据', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/create',
      store,
      { name: '协会公告', slug: 'Announcement Slug' },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.queries).toHaveLength(0)
  })

  test('分类名为空或超长返回 400', async () => {
    const token = await adminToken()
    for (const payload of [
      { name: '   ', slug: 'announcement' },
      { name: 'x'.repeat(51), slug: 'announcement' },
      { name: 123, slug: 'announcement' },
    ]) {
      const store = createStore()
      const { response, body } = await postJson('/admin/category/create', store, payload, token)
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.queries).toHaveLength(0)
    }
  })

  test('未知字段一律 400', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/create',
      store,
      { name: '协会公告', slug: 'announcement', updated_at: '2026-01-01 00:00:00' },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.queries).toHaveLength(0)
  })

  test('slug 已被占用返回 40906', async () => {
    const store = createStore({ slugTaken: true })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/create',
      store,
      { name: '协会公告', slug: 'announcement' },
      token,
    )
    expect(response.status).toBe(409)
    expect(body?.code).toBe(ErrorCode.CATEGORY_SLUG_CONFLICT)
    expect(body?.message).toContain('slug')
  })

  test('父分类不存在返回 40405', async () => {
    const store = createStore({ existingIds: [1] })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/create',
      store,
      { name: '活动通知', slug: 'event', parent_id: 99 },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.CATEGORY_NOT_FOUND)
  })

  test('创建成功：写入分类行并回显分类信息', async () => {
    const store = createStore({
      categories: [
        categoryRow({ id: 42, name: '活动通知', slug: 'event', parent_id: 1, sort_order: -5 }),
      ],
      existingIds: [1, 42],
      onExecute: () => ({ affectedRows: 1, insertId: 42 }),
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/create',
      store,
      { name: '活动通知', slug: 'event', parent_id: 1, sort_order: -5 },
      token,
    )
    expect(response.status).toBe(200)
    const data = body?.data as Record<string, unknown>
    expect(data.id).toBe(42)
    expect(data.slug).toBe('event')
    expect(data.parentId).toBe(1)
    expect(data.sortOrder).toBe(-5)

    const insert = businessExecutes(store)[0]
    expect(insert.sql).toContain('INSERT INTO categories (name, slug, parent_id, sort_order)')
    expect(insert.params).toEqual(['活动通知', 'event', 1, -5])
  })

  test('sort_order 允许负数，缺省为 0', async () => {
    const store = createStore({
      categories: [categoryRow({ id: 42, sort_order: -3 })],
      onExecute: () => ({ affectedRows: 1, insertId: 42 }),
    })
    const token = await adminToken()
    await postJson(
      '/admin/category/create',
      store,
      { name: '活动通知', slug: 'event', sort_order: -3 },
      token,
    )
    expect(businessExecutes(store)[0].params[3]).toBe(-3)

    const store2 = createStore({
      categories: [categoryRow({ id: 43, sort_order: 0 })],
      onExecute: () => ({ affectedRows: 1, insertId: 43 }),
    })
    await postJson('/admin/category/create', store2, { name: '活动通知', slug: 'event' }, token)
    expect(businessExecutes(store2)[0].params[3]).toBe(0)
  })

  test('审计日志只记 id 与排序，不记分类名', async () => {
    const store = createStore({
      categories: [categoryRow({ id: 42, name: '活动通知' })],
      onExecute: () => ({ affectedRows: 1, insertId: 42 }),
    })
    const token = await adminToken()
    await postJson(
      '/admin/category/create',
      store,
      { name: '活动通知', slug: 'event' },
      token,
    )
    const audit = store.executes.find((call) => call.sql.includes('system_logs'))
    expect(audit).toBeDefined()
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('id=42')
    expect(detail).not.toContain('活动通知')
    expect(detail).not.toContain('event')
  })
})

describe('后台修改分类', () => {
  test('至少要提供一个可修改字段', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await postJson('/admin/category/update', store, { id: 1 }, token)
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.queries).toHaveLength(0)
  })

  test('分类不存在返回 40405', async () => {
    const store = createStore({ categories: [], existingIds: [] })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/update',
      store,
      { id: 1, name: '新名字' },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.CATEGORY_NOT_FOUND)
  })

  test('只更新真正变化的字段，并回显 changedFields', async () => {
    const store = createStore({
      categories: [categoryRow({ id: 1, name: '协会公告', slug: 'announcement', sort_order: 0 })],
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/update',
      store,
      { id: 1, name: '协会公告', sort_order: 5 },
      token,
    )
    expect(response.status).toBe(200)
    const data = body?.data as { category?: Record<string, unknown>; changedFields?: string[] }
    expect(data.changedFields).toEqual(['sort_order'])
    expect(data.category?.sortOrder).toBe(5)

    const update = businessExecutes(store)[0]
    expect(update.sql).toBe('UPDATE categories SET sort_order = ? WHERE id = ?')
    expect(update.params).toEqual([5, 1])
  })

  test('slug 冲突（排除自身）返回 40906', async () => {
    const store = createStore({ slugTaken: true })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/update',
      store,
      { id: 1, slug: 'other-slug' },
      token,
    )
    expect(response.status).toBe(409)
    expect(body?.code).toBe(ErrorCode.CATEGORY_SLUG_CONFLICT)

    // 查重时排除自身
    const check = store.queries.find((call) => call.sql.includes('WHERE slug = ?'))
    expect(check?.sql).toContain('AND id <> ?')
    expect(check?.params).toEqual(['other-slug', 1])
  })

  test('父级不存在返回 40405', async () => {
    const store = createStore({ existingIds: [1] })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/update',
      store,
      { id: 1, parent_id: 99 },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.CATEGORY_NOT_FOUND)
  })

  test('父级是自己返回 400', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/update',
      store,
      { id: 1, parent_id: 1 },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(String(body?.message)).toContain('自己')
  })

  test('父级是自己的子分类（成环）返回 400', async () => {
    const store = createStore({
      categories: [
        categoryRow({ id: 1, name: '协会公告', slug: 'announcement', parent_id: null }),
        categoryRow({ id: 2, name: '活动通知', slug: 'event', parent_id: 1 }),
      ],
      parentChain: { 1: null, 2: 1 },
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/update',
      store,
      { id: 1, parent_id: 2 },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(String(body?.message)).toContain('子分类')
    // 成环时不会执行 UPDATE
    expect(businessExecutes(store)).toHaveLength(0)
  })

  test('parent_id 传 null 表示清空父级', async () => {
    const store = createStore({
      categories: [categoryRow({ id: 2, name: '活动通知', slug: 'event', parent_id: 1 })],
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/update',
      store,
      { id: 2, parent_id: null },
      token,
    )
    expect(response.status).toBe(200)
    const data = body?.data as { category?: Record<string, unknown>; changedFields?: string[] }
    expect(data.changedFields).toEqual(['parent_id'])
    expect(data.category?.parentId).toBeNull()

    const update = businessExecutes(store)[0]
    expect(update.sql).toBe('UPDATE categories SET parent_id = ? WHERE id = ?')
    expect(update.params).toEqual([null, 2])
  })
})

describe('后台删除分类', () => {
  test('分类不存在返回 40405', async () => {
    const store = createStore({ categories: [], existingIds: [] })
    const token = await adminToken()
    const { response, body } = await postJson('/admin/category/delete', store, { id: 1 }, token)
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.CATEGORY_NOT_FOUND)
  })

  test('存在引用且未给转移目标时返回 40907 并说明数量', async () => {
    const store = createStore({ articleCount: 3, childCount: 2 })
    const token = await adminToken()
    const { response, body } = await postJson('/admin/category/delete', store, { id: 1 }, token)
    expect(response.status).toBe(409)
    expect(body?.code).toBe(ErrorCode.CATEGORY_IN_USE)
    expect(String(body?.message)).toContain('3')
    expect(String(body?.message)).toContain('2')
    // 不会进入删除事务
    expect(store.connection.begun).toBe(false)
  })

  test('文章引用统计含软删除文章（统计全部行）', async () => {
    const store = createStore({ articleCount: 1 })
    const token = await adminToken()
    await postJson('/admin/category/delete', store, { id: 1 }, token)
    const countSql = store.queries.find((call) => call.sql.includes('FROM articles'))
    expect(countSql?.sql).toBe('SELECT COUNT(*) AS total FROM articles WHERE category_id = ?')
    expect(countSql?.sql).not.toContain('deleted_at')
    expect(countSql?.params).toEqual([1])
  })

  test('无引用时直接删除，返回零转移计数', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await postJson('/admin/category/delete', store, { id: 1 }, token)
    expect(response.status).toBe(200)
    const data = body?.data as Record<string, unknown>
    expect(data.id).toBe(1)
    expect(data.transferredToCategoryId).toBeNull()
    expect(data.transferredArticles).toBe(0)
    expect(data.transferredCategories).toBe(0)

    const executes = businessExecutes(store)
    expect(executes).toHaveLength(1)
    expect(executes[0].sql).toBe('DELETE FROM categories WHERE id = ?')
    expect(executes[0].params).toEqual([1])
    expect(store.connection.committed).toBe(true)
    expect(store.connection.released).toBe(true)
  })

  test('给了转移目标时：事务内按顺序执行三条 SQL', async () => {
    const store = createStore({
      categories: [categoryRow({ id: 5 }), categoryRow({ id: 9, name: '其他分类', slug: 'other' })],
      articleCount: 3,
      childCount: 2,
      onExecute: (sql) => {
        if (sql.includes('UPDATE articles')) return { affectedRows: 3, insertId: 0 }
        if (sql.includes('UPDATE categories')) return { affectedRows: 2, insertId: 0 }
        return { affectedRows: 1, insertId: 0 }
      },
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/delete',
      store,
      { id: 5, transfer_to_category_id: 9 },
      token,
    )
    expect(response.status).toBe(200)
    const data = body?.data as Record<string, unknown>
    expect(data.transferredToCategoryId).toBe(9)
    expect(data.transferredArticles).toBe(3)
    expect(data.transferredCategories).toBe(2)

    const executes = businessExecutes(store)
    expect(executes).toHaveLength(3)
    expect(executes[0].sql).toBe('UPDATE articles SET category_id = ? WHERE category_id = ?')
    expect(executes[0].params).toEqual([9, 5])
    expect(executes[1].sql).toBe('UPDATE categories SET parent_id = ? WHERE parent_id = ?')
    expect(executes[1].params).toEqual([9, 5])
    expect(executes[2].sql).toBe('DELETE FROM categories WHERE id = ?')
    expect(executes[2].params).toEqual([5])
    // 三条语句都在事务连接上执行
    expect(executes.every((call) => call.inTransaction)).toBe(true)
    expect(store.connection.begun).toBe(true)
    expect(store.connection.committed).toBe(true)
    expect(store.connection.rolledBack).toBe(false)
    expect(store.connection.released).toBe(true)
  })

  test('转移目标不存在返回 40405', async () => {
    const store = createStore({ categories: [categoryRow({ id: 5 })], existingIds: [5] })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/delete',
      store,
      { id: 5, transfer_to_category_id: 99 },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.CATEGORY_NOT_FOUND)
  })

  test('转移目标是自己返回 400', async () => {
    const store = createStore({ categories: [categoryRow({ id: 5 })] })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/delete',
      store,
      { id: 5, transfer_to_category_id: 5 },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.connection.begun).toBe(false)
  })

  test('转移目标是自己的子分类返回 400', async () => {
    const store = createStore({
      categories: [categoryRow({ id: 5 }), categoryRow({ id: 6, parent_id: 5 })],
      parentChain: { 5: null, 6: 5 },
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/delete',
      store,
      { id: 5, transfer_to_category_id: 6 },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(String(body?.message)).toContain('子分类')
    expect(store.connection.begun).toBe(false)
  })

  test('转移过程中出错：事务回滚并归还连接', async () => {
    const store = createStore({
      categories: [categoryRow({ id: 5 }), categoryRow({ id: 9, name: '其他分类', slug: 'other' })],
      onExecute: (sql) => {
        if (sql.includes('UPDATE articles')) throw new Error('模拟数据库故障')
        return { affectedRows: 0, insertId: 0 }
      },
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/category/delete',
      store,
      { id: 5, transfer_to_category_id: 9 },
      token,
    )
    expect(response.status).toBe(500)
    expect(body?.code).toBe(ErrorCode.INTERNAL_ERROR)
    expect(store.connection.begun).toBe(true)
    expect(store.connection.committed).toBe(false)
    expect(store.connection.rolledBack).toBe(true)
    expect(store.connection.released).toBe(true)
  })
})

describe('游客端分类列表', () => {
  test('无需鉴权即可查询，返回数组', async () => {
    const store = createStore({
      categories: [
        categoryRow({ id: 1, name: '协会公告', slug: 'announcement' }),
        categoryRow({ id: 2, name: '活动通知', slug: 'event', parent_id: 1 }),
      ],
    })
    const { response, body } = await call('/tourist/categories', store)
    expect(response.status).toBe(200)
    expect(body?.code).toBe(0)
    expect(Array.isArray(body?.data)).toBe(true)
    const data = body?.data as Record<string, unknown>[]
    expect(data).toHaveLength(2)
    expect(data[0].slug).toBe('announcement')
    expect(data[1].parentId).toBe(1)
  })

  test('与后台列表复用同一个服务函数：SQL 完全一致', async () => {
    const adminStore = createStore()
    const touristStore = createStore()
    const token = await adminToken()
    await call('/admin/category/list', adminStore, { token })
    await call('/tourist/categories', touristStore)
    expect(touristStore.queries[0].sql).toBe(adminStore.queries[0].sql)
  })

  test('游客端不接受未知查询参数', async () => {
    const store = createStore()
    const { response, body } = await call('/tourist/categories?sort=id', store)
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.calls).toHaveLength(0)
  })
})
