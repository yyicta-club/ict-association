/**
 * 标签模块（tags / article_tags）的接口层测试。
 *
 * 隔离约定：
 * - 通过 `app.request(path, init, { articleStore })` 注入**假数据库句柄**，
 *   本文件完全不连接任何真实数据库（开发库 / 业务库都不碰）
 * - 审计日志同样走注入的句柄，不会往 system_logs 写真实数据
 * - 只断言 SQL 形状、参数、事务生命周期、响应体与错误码
 */
import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { env } from '../src/config/env'
import type { SqlValue } from '../src/db'
import { signAdminToken } from '../src/utils/jwt'
import { ErrorCode } from '../src/utils/response'
import { createFakeStore } from './support/fake-store'
import type { FakeStore } from './support/fake-store'

const app = createApp()

// 标签路由组由后台路由组统一挂载到 /admin/tag，
// 这里不再重复挂载，保证用例跑的就是真实接线。

/** 统一响应体 */
type JsonBody = {
  code?: number
  message?: string
  data?: unknown
}

/** 假句柄的可配置项 */
type TagStoreOptions = {
  /** 标签列表返回的行 */
  tags?: { id: number; name: string; slug: string }[]
  /** 创建标签时，name 查重是否命中 */
  nameExists?: boolean
  /** 创建标签时，slug 查重是否命中 */
  slugExists?: boolean
  /** 删除标签时，标签是否存在 */
  tagExists?: boolean
  /** 设置文章标签时，文章是否存在（默认存在） */
  articleExists?: boolean
  /** 设置文章标签时，已存在的标签 id */
  existingTagIds?: number[]
  /** 写入返回的自增主键 */
  insertId?: number
  /** 写操作抛出的错误（用于验证回滚分支） */
  executeError?: Error
}

/** 构造一个能区分 SQL 的假句柄 */
function createStore(options: TagStoreOptions = {}): FakeStore {
  return createFakeStore({
    executeError: options.executeError,
    onExecute: () => ({ affectedRows: 1, insertId: options.insertId ?? 7 }),
    onQuery: (sql) => {
      // 创建标签：name 查重
      if (sql.includes('FROM tags WHERE name = ?')) {
        return options.nameExists ? [{ id: 1 }] : []
      }
      // 创建标签：slug 查重
      if (sql.includes('FROM tags WHERE slug = ?')) {
        return options.slugExists ? [{ id: 1 }] : []
      }
      // 删除标签：按 id 查标签
      if (sql.includes('FROM tags WHERE id = ? LIMIT 1')) {
        return options.tagExists ? [{ id: 5, name: '前端开发', slug: 'frontend' }] : []
      }
      // 设置文章标签：批量查标签
      if (sql.includes('FROM tags WHERE id IN')) {
        return (options.existingTagIds ?? []).map((id) => ({ id }))
      }
      // 标签列表
      if (sql.includes('FROM tags ORDER BY id ASC')) {
        return options.tags ?? []
      }
      // 设置文章标签：查文章（必须未被软删除）
      if (sql.includes('FROM articles WHERE id = ? AND deleted_at IS NULL')) {
        return options.articleExists === false ? [] : [{ id: 37 }]
      }
      // 其它文章查询（列表 / 详情）：返回空行
      if (sql.includes('FROM articles')) {
        return []
      }
      return []
    },
  })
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
  const response = await app.request(path, { ...init, headers }, { articleStore: store })
  let body: JsonBody | null = null
  try {
    body = (await response.json()) as JsonBody
  } catch {
    body = null
  }
  return { response, body, store }
}

/** 构造一次 JSON POST 的请求参数 */
function post(body: unknown, token?: string): RequestInit & { token?: string } {
  return {
    method: 'POST',
    token,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}

/** 取出一条审计日志写入记录 */
function auditOf(store: FakeStore): { sql: string; params: SqlValue[] } | undefined {
  const call = store.executes.find((item) => item.sql.includes('system_logs'))
  return call ? { sql: call.sql, params: call.params } : undefined
}

describe('标签列表', () => {
  test('未携带 token 一律 401 且不触碰数据库', async () => {
    const store = createStore()
    const { response, body } = await call('/admin/tag/list', store)
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })

  test('data 直接是数组，按 id 升序', async () => {
    const store = createStore({
      tags: [
        { id: 1, name: '前端开发', slug: 'frontend' },
        { id: 2, name: '后端开发', slug: 'backend' },
      ],
    })
    const token = await adminToken()
    const { response, body } = await call('/admin/tag/list', store, { token })
    expect(response.status).toBe(200)
    expect(body?.code).toBe(ErrorCode.SUCCESS)
    expect(Array.isArray(body?.data)).toBe(true)
    expect(body?.data).toEqual([
      { id: 1, name: '前端开发', slug: 'frontend' },
      { id: 2, name: '后端开发', slug: 'backend' },
    ])
    // 排序固定为 id 升序，且不查分页参数
    expect(store.queries[0].sql).toContain('ORDER BY id ASC')
    expect(store.queries[0].sql).not.toContain('LIMIT')
  })

  test('列表项只含 id / name / slug', async () => {
    const store = createStore({ tags: [{ id: 3, name: '协会公告', slug: 'notice' }] })
    const token = await adminToken()
    const { body } = await call('/admin/tag/list', store, { token })
    const data = body?.data as Record<string, unknown>[]
    expect(Object.keys(data[0]).sort()).toEqual(['id', 'name', 'slug'])
  })
})

describe('创建标签', () => {
  test('未携带 token 一律 401 且不触碰数据库', async () => {
    const store = createStore()
    const { response, body } = await call('/admin/tag/create', store, post({ name: '前端开发' }))
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })

  test('slug 缺省时由 name 派生', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/tag/create',
      store,
      post({ name: 'Web 前端开发' }, token),
    )
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ id: 7, name: 'Web 前端开发', slug: 'web' })

    const insert = store.executes.find((item) => item.sql.includes('INSERT INTO tags'))
    expect(insert?.sql).toBe('INSERT INTO tags (name, slug) VALUES (?, ?)')
    expect(insert?.params).toEqual(['Web 前端开发', 'web'])
  })

  test('派生规则：连续非字母数字折叠成单个连字符并去掉首尾连字符', async () => {
    const store = createStore()
    const token = await adminToken()
    await call('/admin/tag/create', store, post({ name: 'C++ / AI 教程' }, token))
    const insert = store.executes.find((item) => item.sql.includes('INSERT INTO tags'))
    expect(insert?.params?.[1]).toBe('c-ai')
  })

  test('纯中文名派生结果为空，必须显式提供 slug', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/tag/create',
      store,
      post({ name: '协会公告' }, token),
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(body?.message).toContain('必须显式提供 slug')
    // 校验失败在触碰数据库之前返回
    expect(store.calls).toHaveLength(0)
  })

  test('纯中文名 + 显式 slug 可以创建', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/tag/create',
      store,
      post({ name: '协会公告', slug: 'notice' }, token),
    )
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ id: 7, name: '协会公告', slug: 'notice' })
  })

  test('显式 slug 非法返回 400 且不触碰数据库', async () => {
    const store = createStore()
    const token = await adminToken()
    for (const slug of ['Bad Slug', 'bad_slug', '-bad', 'bad--slug']) {
      const { response, body } = await call(
        '/admin/tag/create',
        store,
        post({ name: '前端开发', slug }, token),
      )
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('name 超长、缺失、类型错误都返回 400', async () => {
    const store = createStore()
    const token = await adminToken()
    const cases = [
      { name: 'x'.repeat(51) },
      { name: '' },
      { name: '   ' },
      {},
      { name: 123 },
    ]
    for (const payload of cases) {
      const { response, body } = await call('/admin/tag/create', store, post(payload, token))
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('未知字段一律 400', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/tag/create',
      store,
      post({ name: '前端开发', id: 1 }, token),
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(body?.message).toContain('不支持的字段')
    expect(store.calls).toHaveLength(0)
  })

  test('name 冲突返回 409 / 40905', async () => {
    const store = createStore({ nameExists: true })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/tag/create',
      store,
      post({ name: '前端开发', slug: 'frontend' }, token),
    )
    expect(response.status).toBe(409)
    expect(body?.code).toBe(ErrorCode.TAG_CONFLICT)
    expect(body?.message).toBe('标签名已存在')
    // 冲突时不会执行 INSERT
    expect(store.executes.filter((item) => item.sql.includes('INSERT INTO tags'))).toHaveLength(0)
  })

  test('slug 冲突返回 409 / 40905', async () => {
    const store = createStore({ slugExists: true })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/tag/create',
      store,
      post({ name: '前端开发', slug: 'frontend' }, token),
    )
    expect(response.status).toBe(409)
    expect(body?.code).toBe(ErrorCode.TAG_CONFLICT)
    expect(body?.message).toBe('slug 已被占用')
    expect(store.executes.filter((item) => item.sql.includes('INSERT INTO tags'))).toHaveLength(0)
  })

  test('唯一索引冲突（ER_DUP_ENTRY）兜底成 409 / 40905', async () => {
    const duplicate = Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' })
    const store = createStore({ executeError: duplicate })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/tag/create',
      store,
      post({ name: '前端开发', slug: 'frontend' }, token),
    )
    expect(response.status).toBe(409)
    expect(body?.code).toBe(ErrorCode.TAG_CONFLICT)
  })

  test('写审计日志只记 id，不记标签名与 slug', async () => {
    const store = createStore()
    const token = await adminToken()
    await call('/admin/tag/create', store, post({ name: '前端开发', slug: 'frontend' }, token))
    const audit = auditOf(store)
    expect(audit).toBeDefined()
    expect(audit?.params[2]).toBe('tag')
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('id=7')
    expect(detail).not.toContain('前端开发')
    expect(detail).not.toContain('frontend')
  })
})

describe('删除标签', () => {
  test('未携带 token 一律 401 且不触碰数据库', async () => {
    const store = createStore({ tagExists: true })
    const { response, body } = await call('/admin/tag/delete', store, post({ id: 5 }))
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })

  test('标签不存在返回 404 / 40407', async () => {
    const store = createStore({ tagExists: false })
    const token = await adminToken()
    const { response, body } = await call('/admin/tag/delete', store, post({ id: 5 }, token))
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.TAG_NOT_FOUND)
    expect(store.executes.filter((item) => item.sql.includes('DELETE FROM tags'))).toHaveLength(0)
  })

  test('id 非法返回 400 且不触碰数据库', async () => {
    const store = createStore({ tagExists: true })
    const token = await adminToken()
    for (const payload of [{}, { id: 0 }, { id: -1 }, { id: 1.5 }, { id: '5' }, { id: 5, force: true }]) {
      const { response, body } = await call('/admin/tag/delete', store, post(payload, token))
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('只发一条 DELETE，关联行交给外键级联清理', async () => {
    const store = createStore({ tagExists: true })
    const token = await adminToken()
    const { response, body } = await call('/admin/tag/delete', store, post({ id: 5 }, token))
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ id: 5, name: '前端开发' })

    const deletes = store.executes.filter((item) => item.sql.startsWith('DELETE'))
    expect(deletes).toHaveLength(1)
    expect(deletes[0].sql).toBe('DELETE FROM tags WHERE id = ?')
    expect(deletes[0].params).toEqual([5])

    // 不手写清理 article_tags
    expect(store.calls.some((item) => item.sql.includes('article_tags'))).toBe(false)
  })
})

describe('设置文章标签', () => {
  test('未携带 token 一律 401 且不触碰数据库', async () => {
    const store = createStore({ articleExists: true })
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds: [1] }),
    )
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })

  test('tagIds 必须是数组且每一项都是正安全整数', async () => {
    const store = createStore({ articleExists: true })
    const token = await adminToken()
    const cases = [
      { articleId: 37, tagIds: '1' },
      { articleId: 37, tagIds: [1, '2'] },
      { articleId: 37, tagIds: [1.5] },
      { articleId: 37, tagIds: [-1] },
      { articleId: 37, tagIds: [true] },
      { articleId: 37 },
    ]
    for (const payload of cases) {
      const { response, body } = await call('/admin/article/tags', store, post(payload, token))
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      // 校验失败在触碰数据库之前返回
      expect(store.calls).toHaveLength(0)
    }
  })

  test('articleId 非法返回 400 且不触碰数据库', async () => {
    const store = createStore({ articleExists: true })
    const token = await adminToken()
    for (const payload of [{ tagIds: [1] }, { articleId: 0, tagIds: [] }, { articleId: '37', tagIds: [] }]) {
      const { response, body } = await call('/admin/article/tags', store, post(payload, token))
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('未知字段一律 400', async () => {
    const store = createStore({ articleExists: true })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds: [1], mode: 'replace' }, token),
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(body?.message).toContain('不支持的字段')
    expect(store.calls).toHaveLength(0)
  })

  test('去重后超过 20 个返回 400', async () => {
    const store = createStore({ articleExists: true })
    const token = await adminToken()
    const tagIds = Array.from({ length: 21 }, (_, index) => index + 1)
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds }, token),
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(body?.message).toContain('20')
    expect(store.calls).toHaveLength(0)
  })

  test('重复项去重后不超过 20 个时允许提交', async () => {
    const store = createStore({ articleExists: true, existingTagIds: [1, 2, 3] })
    const token = await adminToken()
    const tagIds = Array.from({ length: 30 }, (_, index) => (index % 3) + 1)
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds }, token),
    )
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ articleId: 37, tagIds: [1, 2, 3] })
  })

  test('文章不存在或已软删除返回 404 / 40403', async () => {
    const store = createStore({ articleExists: false })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds: [1] }, token),
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.ARTICLE_NOT_FOUND)
    // 事务内失败：回滚并归还连接
    expect(store.connection.begun).toBe(true)
    expect(store.connection.committed).toBe(false)
    expect(store.connection.rolledBack).toBe(true)
    expect(store.connection.released).toBe(true)
    // 不会执行删除与写入
    expect(store.executes.filter((item) => item.sql.includes('article_tags'))).toHaveLength(0)
  })

  test('标签不存在返回 400，并说明有几个标签不存在', async () => {
    const store = createStore({ articleExists: true, existingTagIds: [1] })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds: [1, 2, 3] }, token),
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(body?.message).toContain('2 个标签不存在')
    // 校验失败时不执行任何写操作
    expect(store.executes.filter((item) => item.sql.includes('article_tags'))).toHaveLength(0)
    expect(store.connection.rolledBack).toBe(true)
  })

  test('事务内先 DELETE 再批量 INSERT，参数全部走占位符', async () => {
    const store = createStore({ articleExists: true, existingTagIds: [1, 3] })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds: [1, 3, 1] }, token),
    )
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ articleId: 37, tagIds: [1, 3] })

    const remove = store.executes.find((item) => item.sql.startsWith('DELETE FROM article_tags'))
    expect(remove?.sql).toBe('DELETE FROM article_tags WHERE article_id = ?')
    expect(remove?.params).toEqual([37])
    expect(remove?.inTransaction).toBe(true)

    const insert = store.executes.find((item) => item.sql.startsWith('INSERT INTO article_tags'))
    expect(insert?.sql).toBe(
      'INSERT INTO article_tags (article_id, tag_id) VALUES (?, ?), (?, ?)',
    )
    expect(insert?.params).toEqual([37, 1, 37, 3])
    expect(insert?.inTransaction).toBe(true)

    // 事务生命周期：开启 -> 提交 -> 归还
    expect(store.connection.begun).toBe(true)
    expect(store.connection.committed).toBe(true)
    expect(store.connection.rolledBack).toBe(false)
    expect(store.connection.released).toBe(true)
  })

  test('tagIds 为空数组表示清空该文章的全部标签关联', async () => {
    const store = createStore({ articleExists: true })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds: [] }, token),
    )
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ articleId: 37, tagIds: [] })

    expect(store.executes.filter((item) => item.sql.startsWith('DELETE FROM article_tags'))).toHaveLength(1)
    expect(store.executes.filter((item) => item.sql.startsWith('INSERT INTO article_tags'))).toHaveLength(0)
    expect(store.connection.committed).toBe(true)
  })

  test('写入失败时回滚事务并归还连接', async () => {
    const store = createStore({
      articleExists: true,
      existingTagIds: [1],
      executeError: new Error('写入失败'),
    })
    const token = await adminToken()
    const { response, body } = await call(
      '/admin/article/tags',
      store,
      post({ articleId: 37, tagIds: [1] }, token),
    )
    expect(response.status).toBe(500)
    expect(body?.code).toBe(ErrorCode.INTERNAL_ERROR)
    expect(store.connection.begun).toBe(true)
    expect(store.connection.committed).toBe(false)
    expect(store.connection.rolledBack).toBe(true)
    expect(store.connection.released).toBe(true)
  })

  test('审计日志的 module 是 tag，只记 id 与数量', async () => {
    const store = createStore({ articleExists: true, existingTagIds: [1, 3] })
    const token = await adminToken()
    await call('/admin/article/tags', store, post({ articleId: 37, tagIds: [1, 3] }, token))
    const audit = auditOf(store)
    expect(audit).toBeDefined()
    expect(audit?.params[2]).toBe('tag')
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('articleId=37')
    expect(detail).toContain('标签数=2')
    expect(detail).not.toContain('tagIds":')
  })
})

describe('既有文章接口不受影响', () => {
  test('GET /admin/article/list 行为不变', async () => {
    const store = createStore()
    const token = await adminToken()
    const { response, body } = await call('/admin/article/list', store, { token })
    expect(response.status).toBe(200)
    expect(body?.code).toBe(ErrorCode.SUCCESS)
  })

  test('既有文章写接口的审计 module 仍是 article', async () => {
    const store = createStore()
    const token = await adminToken()
    // 用批量软删除验证：它走注入的数据库句柄，绝不触碰真实数据库
    const { response } = await call(
      '/admin/article/batch-delete',
      store,
      post({ ids: [1] }, token),
    )
    expect(response.status).toBe(200)
    const audit = auditOf(store)
    expect(audit?.params[2]).toBe('article')
  })

  test('未登录访问既有文章接口仍返回 401', async () => {
    const store = createStore()
    const { response, body } = await call('/admin/article/list', store)
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })
})
