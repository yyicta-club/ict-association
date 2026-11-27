/**
 * 评论模块的接口层测试。
 *
 * 隔离约定：
 * - 通过 `app.request(path, init, { articleStore })` 注入**假数据库句柄**，
 *   本文件完全不连接任何真实数据库（开发库 / 业务库都不碰）
 * - 审计日志同样走注入的句柄，不会往 system_logs 写真实数据
 * - 只断言 SQL 形状、参数、事务生命周期、响应体与错误码
 */
import { beforeEach, describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { env } from '../src/config/env'
import { resetCommentRateLimiters } from '../src/routes/tourist/comment'
import type { SqlValue } from '../src/db'
import { signAdminToken } from '../src/utils/jwt'
import { ErrorCode } from '../src/utils/response'
import { createFakeStore } from './support/fake-store'
import type { FakeStore } from './support/fake-store'

const app = createApp()

// 评论路由组由统一路由组挂载（routes/admin/index.ts、routes/tourist/index.ts），
// 这里不再重复挂载，保证用例跑的就是真实接线。

/** 统一响应体 */
type JsonBody = {
  code?: number
  message?: string
  data?: unknown
}

/** 构造一行评论数据（前台视图：不含 email / ip） */
function commentRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 10,
    article_id: 3,
    parent_id: null,
    root_id: null,
    content: '写得不错',
    username: '游客甲',
    status: 1,
    like_count: 2,
    created_at: '2026-11-27 10:00:00',
    ...overrides,
  }
}

/** 构造一行后台详情数据（含 email / ip） */
function commentDetailRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    ...commentRow(),
    email: 'guest@example.com',
    ip: '203.0.113.7',
    ...overrides,
  }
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

/** 发起一次 JSON POST */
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

/**
 * 发表评论用的假句柄。
 *
 * - 文章解析固定返回 id = 3
 * - 父评论行由 parentRow 决定（null 表示"没有父评论"）
 * - 插入后回读固定返回 id = 42，并把刚写入的值原样回显（模拟真实数据库）
 */
function createCommentStore(
  parentRow: Record<string, unknown> | null = null,
  overrides: { affectedRows?: number } = {},
) {
  let inserted: SqlValue[] | null = null
  return createFakeStore({
    onQuery: (sql: string) => {
      if (sql.includes('FROM articles')) return [{ id: 3 }]
      if (sql.includes('FOR UPDATE')) return parentRow ? [parentRow] : []
      if (sql.includes('FROM comments WHERE id = ? LIMIT 1')) {
        return [
          commentRow({
            id: 42,
            article_id: inserted?.[0],
            parent_id: inserted?.[1] ?? null,
            root_id: inserted?.[2] ?? null,
            content: inserted?.[3],
            username: inserted?.[4],
            status: 0,
            like_count: 0,
          }),
        ]
      }
      return []
    },
    onExecute: (sql: string, params: SqlValue[]) => {
      if (sql.includes('INSERT INTO comments')) {
        inserted = params
        return { affectedRows: 1, insertId: 42 }
      }
      return { affectedRows: overrides.affectedRows ?? 1, insertId: 0 }
    },
  })
}

/** 取出写入评论表的 INSERT 语句 */
function commentInsert(store: FakeStore) {
  return store.executes.find((item) => item.sql.includes('INSERT INTO comments'))
}

/** 取出审计日志（system_logs）的写入记录 */
function auditInsert(store: FakeStore) {
  return store.executes.find((item) => item.sql.includes('INSERT INTO system_logs'))
}

beforeEach(() => {
  // 两个限流器都是模块级单例，用例之间必须清空计数
  resetCommentRateLimiters()
})

/* ============================ 发表评论 ============================ */

describe('游客发表评论', () => {
  test('无父评论时 parent_id 与 root_id 都为 null', async () => {
    const store = createCommentStore()
    const { response, body } = await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '写得不错',
      username: '游客甲',
    })

    expect(response.status).toBe(200)
    expect(body?.code).toBe(0)
    const data = body?.data as { parentId?: number | null; rootId?: number | null; status?: number }
    expect(data?.parentId).toBeNull()
    expect(data?.rootId).toBeNull()
    expect(data?.status).toBe(0)

    const insert = commentInsert(store)
    expect(insert).toBeDefined()
    expect(insert?.params[0]).toBe(3)
    expect(insert?.params[1]).toBeNull()
    expect(insert?.params[2]).toBeNull()
  })

  test('父评论是一级评论时 root_id = 父评论 id', async () => {
    const store = createCommentStore({ id: 10, article_id: 3, root_id: null, status: 1 })
    const { response, body } = await postJson('/tourist/comments', store, {
      article_id: 3,
      content: '同意',
      username: '游客乙',
      parent_id: 10,
    })

    expect(response.status).toBe(200)
    const data = body?.data as { parentId?: number | null; rootId?: number | null }
    expect(data?.parentId).toBe(10)
    expect(data?.rootId).toBe(10)

    const insert = commentInsert(store)
    expect(insert?.params[1]).toBe(10)
    expect(insert?.params[2]).toBe(10)
  })

  test('回复的回复时 root_id = 父评论的 root_id（两级楼）', async () => {
    const store = createCommentStore({ id: 11, article_id: 3, root_id: 10, status: 1 })
    const { response, body } = await postJson('/tourist/comments', store, {
      article_id: 3,
      content: '我也这么觉得',
      username: '游客丙',
      parent_id: 11,
    })

    expect(response.status).toBe(200)
    const data = body?.data as { parentId?: number | null; rootId?: number | null }
    expect(data?.parentId).toBe(11)
    // 父评论已经挂在 10 号根评论下，回复的回复仍挂在同一个根评论
    expect(data?.rootId).toBe(10)

    const insert = commentInsert(store)
    expect(insert?.params[1]).toBe(11)
    expect(insert?.params[2]).toBe(10)
  })

  test('状态固定为 0（待审核），客户端无法指定', async () => {
    const store = createCommentStore()
    await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '内容',
      username: '游客甲',
    })
    const insert = commentInsert(store)
    expect(insert?.sql).toContain('VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0)')
  })

  test('ip 由服务端写入，客户端无法伪造', async () => {
    const store = createCommentStore()
    const { response } = await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '内容',
      username: '游客甲',
      ip: '1.2.3.4',
    })
    // 未知字段直接 400，客户端根本无法提交 ip
    expect(response.status).toBe(400)
    expect(store.calls).toHaveLength(0)

    const clean = createCommentStore()
    await postJson('/tourist/comments', clean, {
      article_slug: 'news-1',
      content: '内容',
      username: '游客甲',
    })
    const ip = commentInsert(clean)?.params[6]
    expect(typeof ip).toBe('string')
    expect(String(ip ?? '').length).toBeGreaterThan(0)
  })

  test('前台响应绝不出现 email 与 ip', async () => {
    const store = createCommentStore()
    const { body } = await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '内容',
      username: '游客甲',
      email: 'guest@example.com',
    })
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('email')
    expect(raw).not.toContain('"ip"')
    expect(raw).not.toContain('guest@example.com')

    // 评论 DTO 字段固定
    const data = body?.data as Record<string, unknown>
    expect(Object.keys(data).sort()).toEqual(
      [
        'articleId',
        'content',
        'createdAt',
        'id',
        'likeCount',
        'parentId',
        'rootId',
        'status',
        'username',
      ].sort(),
    )
  })

  test('父评论不存在返回 404 / 40404', async () => {
    const store = createCommentStore(null)
    const { response, body } = await postJson('/tourist/comments', store, {
      article_id: 3,
      content: '内容',
      username: '游客甲',
      parent_id: 99,
    })
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.COMMENT_NOT_FOUND)
    expect(commentInsert(store)).toBeUndefined()
  })

  test('父评论不属于该文章返回 400', async () => {
    const store = createCommentStore({ id: 10, article_id: 8, root_id: null, status: 1 })
    const { response, body } = await postJson('/tourist/comments', store, {
      article_id: 3,
      content: '内容',
      username: '游客甲',
      parent_id: 10,
    })
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(commentInsert(store)).toBeUndefined()
  })

  test('父评论未通过审核返回 400', async () => {
    const store = createCommentStore({ id: 10, article_id: 3, root_id: null, status: 0 })
    const { response, body } = await postJson('/tourist/comments', store, {
      article_id: 3,
      content: '内容',
      username: '游客甲',
      parent_id: 10,
    })
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(commentInsert(store)).toBeUndefined()
  })

  test('文章不存在返回 404 / 40403', async () => {
    const store = createFakeStore({ onQuery: () => [] })
    const { response, body } = await postJson('/tourist/comments', store, {
      article_slug: 'missing',
      content: '内容',
      username: '游客甲',
    })
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.ARTICLE_NOT_FOUND)
  })

  test('article_id 与 article_slug 只能二选一', async () => {
    const both = createCommentStore()
    const bothRes = await postJson('/tourist/comments', both, {
      article_id: 3,
      article_slug: 'news-1',
      content: '内容',
      username: '游客甲',
    })
    expect(bothRes.response.status).toBe(400)
    expect(bothRes.body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(both.calls).toHaveLength(0)

    const none = createCommentStore()
    const noneRes = await postJson('/tourist/comments', none, {
      content: '内容',
      username: '游客甲',
    })
    expect(noneRes.response.status).toBe(400)
    expect(none.calls).toHaveLength(0)
  })

  test('内容安全扫描：原始 HTML / 不安全 scheme / 超长一律 400 且不触碰数据库', async () => {
    const cases: unknown[] = [
      '<div>你好</div>',
      '<!-- 注释 -->',
      '[点我](javascript:alert(1))',
      '[点我](data:text/html;base64,PHNjcmlwdD4=)',
      '[点我](file:///etc/passwd)',
      'x'.repeat(2001),
    ]
    for (const content of cases) {
      // 每个用例单独计一次限流额度（同一 IP 5 分钟只有 5 次）
      resetCommentRateLimiters()
      const store = createCommentStore()
      const { response, body } = await postJson('/tourist/comments', store, {
        article_slug: 'news-1',
        content,
        username: '游客甲',
      })
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('Markdown 图片语法允许通过（配图走既有上传接口）', async () => {
    const store = createCommentStore()
    const content = '看图 ![配图](https://cdn.example.com/comment/1.png)'
    const { response, body } = await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content,
      username: '游客甲',
    })
    expect(response.status).toBe(200)
    expect(body?.code).toBe(0)
    expect(commentInsert(store)?.params[3]).toBe(content)
  })

  test('昵称必填、邮箱非法、parent_id 非法一律 400', async () => {
    const cases: unknown[] = [
      { article_slug: 'news-1', content: '内容', username: '   ' },
      { article_slug: 'news-1', content: '内容', username: '游客甲', email: 'not-an-email' },
      { article_slug: 'news-1', content: '内容', username: '游客甲', parent_id: '10' },
      { article_slug: 'news-1', content: '内容', username: '游客甲', parent_id: 0 },
    ]
    for (const payload of cases) {
      resetCommentRateLimiters()
      const store = createCommentStore()
      const { response, body } = await postJson('/tourist/comments', store, payload)
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('审计日志只记 id / status，不记正文、昵称与邮箱', async () => {
    const store = createCommentStore()
    await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '这段正文绝不能进日志',
      username: '这个昵称绝不能进日志',
      email: 'this@example.com',
    })
    const audit = auditInsert(store)
    expect(audit).toBeDefined()
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('id=42')
    expect(detail).toContain('status=0')
    expect(detail).not.toContain('这段正文绝不能进日志')
    expect(detail).not.toContain('这个昵称绝不能进日志')
    expect(detail).not.toContain('this@example.com')
    // 游客操作：operator_id 为 null
    expect(audit?.params[3]).toBeNull()
    expect(audit?.params[2]).toBe('comment')
  })
})

/* ============================ 楼层评论 ============================ */

describe('游客楼层评论', () => {
  /** 楼层列表用的假句柄 */
  function createFloorStore() {
    return createFakeStore({
      onQuery: (sql: string) => {
        if (sql.includes('COUNT(*)')) return [{ total: 2 }]
        if (sql.includes('FROM articles')) return [{ id: 3 }]
        if (sql.includes('root_id IN')) {
          return [
            commentRow({ id: 11, parent_id: 10, root_id: 10 }),
            commentRow({ id: 12, parent_id: 10, root_id: 10 }),
            commentRow({ id: 21, parent_id: 20, root_id: 20 }),
          ]
        }
        if (sql.includes('parent_id IS NULL')) {
          return [
            commentRow({ id: 10, parent_id: null, root_id: null }),
            commentRow({ id: 20, parent_id: null, root_id: null, content: '第二条评论' }),
          ]
        }
        return []
      },
    })
  }

  test('GET /tourist/articles/:slug/comments 正确注册并返回楼层结构', async () => {
    const store = createFloorStore()
    const { response, body } = await call('/tourist/articles/news-1/comments', store)
    expect(response.status).toBe(200)
    expect(body?.code).toBe(0)

    const data = body?.data as {
      items?: { id?: number; replies?: { id?: number }[] }[]
      total?: number
      page?: number
      pageSize?: number
    }
    expect(data?.total).toBe(2)
    expect(data?.page).toBe(1)
    expect(data?.pageSize).toBe(20)
    expect(data?.items?.[0]?.id).toBe(10)
    // 回复挂在正确的根评论下
    expect(data?.items?.[0]?.replies?.map((item) => item.id)).toEqual([11, 12])
    expect(data?.items?.[1]?.replies?.map((item) => item.id)).toEqual([21])

    // 楼层项字段固定：不含 status / email / ip
    expect(Object.keys(data?.items?.[0] ?? {}).sort()).toEqual(
      [
        'articleId',
        'content',
        'createdAt',
        'id',
        'likeCount',
        'parentId',
        'replies',
        'rootId',
        'username',
      ].sort(),
    )
    expect(Object.keys(data?.items?.[0]?.replies?.[0] ?? {}).sort()).toEqual(
      [
        'articleId',
        'content',
        'createdAt',
        'id',
        'likeCount',
        'parentId',
        'replies',
        'rootId',
        'username',
      ].sort(),
    )
  })

  test('两步查询防 N+1：先查一级评论，再按 root_id IN 批量查回复', async () => {
    const store = createFloorStore()
    await call('/tourist/articles/news-1/comments', store)

    const rootQuery = store.queries.find((item) => item.sql.includes('parent_id IS NULL') && item.sql.includes('LIMIT ? OFFSET ?'))
    expect(rootQuery).toBeDefined()
    expect(rootQuery?.sql).toContain('article_id = ?')
    expect(rootQuery?.sql).toContain('status = ?')
    expect(rootQuery?.sql).toContain('ORDER BY created_at ASC, id ASC')
    expect(rootQuery?.params).toEqual([3, 1, 20, 0])

    const replyQuery = store.queries.find((item) => item.sql.includes('root_id IN'))
    expect(replyQuery).toBeDefined()
    expect(replyQuery?.sql).toContain('root_id IN (?, ?)')
    expect(replyQuery?.params).toEqual([3, 10, 20, 1])

    // 一级评论查询必须发生在回复查询之前
    const rootIndex = store.queries.indexOf(rootQuery as (typeof store.queries)[number])
    const replyIndex = store.queries.indexOf(replyQuery as (typeof store.queries)[number])
    expect(rootIndex).toBeLessThan(replyIndex)
  })

  test('楼层响应绝不出现 email 与 ip', async () => {
    const store = createFloorStore()
    const { body } = await call('/tourist/articles/news-1/comments', store)
    const raw = JSON.stringify(body)
    expect(raw).not.toContain('email')
    expect(raw).not.toContain('"ip"')
  })

  test('文章不存在返回 404 / 40403', async () => {
    const store = createFakeStore({ onQuery: () => [] })
    const { response, body } = await call('/tourist/articles/missing/comments', store)
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.ARTICLE_NOT_FOUND)
  })

  test('slug 非法或查询参数非法返回 400 且不触碰数据库', async () => {
    const paths = [
      '/tourist/articles/Invalid-Slug/comments',
      '/tourist/articles/news-1/comments?status=1',
      '/tourist/articles/news-1/comments?page=abc',
      '/tourist/articles/news-1/comments?page=1&page=2',
      '/tourist/articles/news-1/comments?pageSize=101',
    ]
    for (const path of paths) {
      const store = createFloorStore()
      const { response, body } = await call(path, store)
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })
})

/* ============================ 点赞 ============================ */

describe('游客点赞', () => {
  test('点赞使用封顶自增 SQL 并带 status = 1 条件', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => (sql.includes('like_count') ? [{ like_count: 12 }] : []),
    })
    const { response, body } = await postJson('/tourist/comments/10/like', store, {})

    expect(response.status).toBe(200)
    const data = body?.data as { id?: number; likeCount?: number }
    expect(data?.id).toBe(10)
    expect(data?.likeCount).toBe(12)

    const update = store.executes.find((item) => item.sql.includes('UPDATE comments'))
    expect(update?.sql).toContain('LEAST(like_count, 4294967294) + 1')
    expect(update?.sql).toContain('WHERE id = ? AND status = 1')
    expect(update?.params).toEqual([10])
  })

  test('评论不存在或未通过审核返回 404 / 40404', async () => {
    const store = createFakeStore({
      onExecute: () => ({ affectedRows: 0, insertId: 0 }),
      onQuery: () => [],
    })
    const { response, body } = await postJson('/tourist/comments/10/like', store, {})
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.COMMENT_NOT_FOUND)
  })

  test('id 非法返回 400 且不触碰数据库', async () => {
    for (const id of ['abc', '0', '-1', '1.5']) {
      const store = createFakeStore()
      const { response, body } = await postJson(`/tourist/comments/${id}/like`, store, {})
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('点赞不写审计日志（防日志膨胀）', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => (sql.includes('like_count') ? [{ like_count: 1 }] : []),
    })
    await postJson('/tourist/comments/10/like', store, {})
    expect(auditInsert(store)).toBeUndefined()
  })
})

/* ============================ 限流 ============================ */

describe('评论限流', () => {
  test('发表评论同一 IP 5 分钟内超过 5 次返回 429 并带 Retry-After', async () => {
    const store = createCommentStore()
    for (let index = 0; index < 5; index += 1) {
      const { response } = await postJson('/tourist/comments', store, {
        article_slug: 'news-1',
        content: `第 ${index} 条`,
        username: '游客甲',
      })
      expect(response.status).toBe(200)
    }

    const { response, body } = await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '第 6 条',
      username: '游客甲',
    })
    expect(response.status).toBe(429)
    expect(body?.code).toBe(ErrorCode.TOO_MANY_ATTEMPTS)
    expect(response.headers.get('retry-after')).toBeTruthy()
  })

  test('点赞同一 IP 1 分钟内超过 30 次返回 429 并带 Retry-After', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => (sql.includes('like_count') ? [{ like_count: 1 }] : []),
    })
    for (let index = 0; index < 30; index += 1) {
      const { response } = await postJson('/tourist/comments/10/like', store, {})
      expect(response.status).toBe(200)
    }

    const { response, body } = await postJson('/tourist/comments/10/like', store, {})
    expect(response.status).toBe(429)
    expect(body?.code).toBe(ErrorCode.TOO_MANY_ATTEMPTS)
    expect(response.headers.get('retry-after')).toBeTruthy()
  })
})

/* ============================ 后台评论 ============================ */

describe('后台评论接口', () => {
  test('未携带 token 一律 401', async () => {
    const cases: { path: string; init?: RequestInit }[] = [
      { path: '/admin/comment/list' },
      { path: '/admin/comment/detail?id=1' },
      {
        path: '/admin/comment/audit',
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 1, status: 1 }),
        },
      },
      {
        path: '/admin/comment/delete',
        init: {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: 1 }),
        },
      },
    ]
    for (const item of cases) {
      const store = createFakeStore()
      const { response, body } = await call(item.path, store, item.init)
      expect(response.status).toBe(401)
      expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('列表含正文但不含 email，并返回文章标题', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => {
        if (sql.includes('COUNT(*)')) return [{ total: 1 }]
        return [
          {
            id: 10,
            article_id: 3,
            article_title: '协会公告',
            parent_id: null,
            root_id: null,
            username: '游客甲',
            content: '待审阅的正文',
            status: 0,
            like_count: 0,
            created_at: '2026-11-27 10:00:00',
          },
        ]
      },
    })
    const token = await adminToken()
    const { response, body } = await call('/admin/comment/list', store, { token })
    expect(response.status).toBe(200)

    const data = body?.data as { items?: Record<string, unknown>[] }
    const item = data?.items?.[0] ?? {}
    expect(item.content).toBe('待审阅的正文')
    expect(item.articleTitle).toBe('协会公告')
    expect('email' in item).toBe(false)
    expect(JSON.stringify(body)).not.toContain('email')

    // 后台列表项字段固定：含正文与标题，不含 email / ip
    expect(Object.keys(item).sort()).toEqual(
      [
        'articleId',
        'articleTitle',
        'content',
        'createdAt',
        'id',
        'likeCount',
        'parentId',
        'rootId',
        'status',
        'username',
      ].sort(),
    )

    // 排序固定为创建时间倒序
    const listQuery = store.queries.find((item2) => item2.sql.includes('ORDER BY c.created_at DESC, c.id DESC'))
    expect(listQuery).toBeDefined()
    expect(listQuery?.sql).toContain('LEFT JOIN articles a ON a.id = c.article_id')
  })

  test('列表按状态 / 文章筛选，未知与重复参数一律 400', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => (sql.includes('COUNT(*)') ? [{ total: 0 }] : []),
    })
    const token = await adminToken()

    const filtered = await call('/admin/comment/list?status=0&article_id=3&article_slug=news-1', store, { token })
    expect(filtered.response.status).toBe(200)
    const listQuery = store.queries.find((item) => item.sql.includes('FROM comments c'))
    expect(listQuery?.sql).toContain('c.status = ?')
    expect(listQuery?.sql).toContain('c.article_id = ?')
    expect(listQuery?.sql).toContain('a.slug = ?')
    expect(listQuery?.params).toEqual([0, 3, 'news-1', 20, 0])

    for (const path of [
      '/admin/comment/list?sort=id',
      '/admin/comment/list?page=1&page=2',
      '/admin/comment/list?status=3',
      '/admin/comment/list?article_id=abc',
      '/admin/comment/list?article_slug=Bad_Slug',
    ]) {
      const bad = createFakeStore()
      const { response, body } = await call(path, bad, { token })
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(bad.calls).toHaveLength(0)
    }
  })

  test('详情含 email 与 ip', async () => {
    const store = createFakeStore({ onQuery: () => [commentDetailRow()] })
    const token = await adminToken()
    const { response, body } = await call('/admin/comment/detail?id=10', store, { token })
    expect(response.status).toBe(200)

    const data = body?.data as { email?: string | null; ip?: string }
    expect(data?.email).toBe('guest@example.com')
    expect(data?.ip).toBe('203.0.113.7')

    // 后台详情项字段固定：email 与 ip 只在这里出现
    expect(Object.keys(data ?? {}).sort()).toEqual(
      [
        'articleId',
        'content',
        'createdAt',
        'email',
        'id',
        'ip',
        'likeCount',
        'parentId',
        'rootId',
        'status',
        'username',
      ].sort(),
    )
  })

  test('详情 id 缺失或非法返回 400；评论不存在返回 404 / 40404', async () => {
    const token = await adminToken()
    for (const path of ['/admin/comment/detail', '/admin/comment/detail?id=abc', '/admin/comment/detail?id=0']) {
      const store = createFakeStore()
      const { response, body } = await call(path, store, { token })
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }

    const missing = createFakeStore({ onQuery: () => [] })
    const { response, body } = await call('/admin/comment/detail?id=10', missing, { token })
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.COMMENT_NOT_FOUND)
  })

  test('审核只接受 status 1 / 2', async () => {
    const token = await adminToken()
    for (const status of [0, 3, '1', 1.5, null]) {
      const store = createFakeStore()
      const { response, body } = await postJson(
        '/admin/comment/audit',
        store,
        { id: 10, status },
        token,
      )
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.calls).toHaveLength(0)
    }
  })

  test('审核通过写入 status 并返回 { id, status }', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => (sql.includes('SELECT id FROM comments') ? [{ id: 10 }] : []),
    })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/comment/audit',
      store,
      { id: 10, status: 1 },
      token,
    )
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ id: 10, status: 1 })

    const update = store.executes.find((item) => item.sql.includes('UPDATE comments'))
    expect(update?.sql).toBe('UPDATE comments SET status = ? WHERE id = ?')
    expect(update?.params).toEqual([1, 10])
  })

  test('审核评论不存在返回 404 / 40404', async () => {
    const store = createFakeStore({ onQuery: () => [] })
    const token = await adminToken()
    const { response, body } = await postJson(
      '/admin/comment/audit',
      store,
      { id: 10, status: 2 },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.COMMENT_NOT_FOUND)
  })

  test('软删除只把 status 置为 2，不物理删除', async () => {
    const store = createFakeStore()
    const token = await adminToken()
    const { response, body } = await postJson('/admin/comment/delete', store, { id: 10 }, token)
    expect(response.status).toBe(200)
    expect(body?.data).toEqual({ id: 10, status: 2 })

    const update = store.executes.find((item) => item.sql.includes('UPDATE comments'))
    expect(update?.sql).toBe('UPDATE comments SET status = 2 WHERE id = ?')
    expect(update?.params).toEqual([10])
    expect(store.executes.some((item) => item.sql.includes('DELETE FROM comments'))).toBe(false)
  })

  test('软删除评论不存在返回 404 / 40404', async () => {
    const store = createFakeStore({ onExecute: () => ({ affectedRows: 0, insertId: 0 }) })
    const token = await adminToken()
    const { response, body } = await postJson('/admin/comment/delete', store, { id: 10 }, token)
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.COMMENT_NOT_FOUND)
  })

  test('审计日志只记 id 与 status，不记正文', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => (sql.includes('SELECT id FROM comments') ? [{ id: 10 }] : []),
    })
    const token = await adminToken()
    await postJson('/admin/comment/audit', store, { id: 10, status: 1 }, token)
    const audit = auditInsert(store)
    expect(audit).toBeDefined()
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('id=10')
    expect(detail).toContain('status=1')
    expect(audit?.params[2]).toBe('comment')
    // 管理员操作：operator_id 记录登录管理员
    expect(audit?.params[3]).toBe(1)
  })
})

/* ============================ 事务 ============================ */

describe('发表评论的事务生命周期', () => {
  test('成功时开启事务并提交，最后归还连接', async () => {
    const store = createCommentStore()
    const { response } = await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '内容',
      username: '游客甲',
    })
    expect(response.status).toBe(200)
    expect(store.connection.begun).toBe(true)
    expect(store.connection.committed).toBe(true)
    expect(store.connection.rolledBack).toBe(false)
    expect(store.connection.released).toBe(true)
  })

  test('失败时回滚并归还连接', async () => {
    const store = createFakeStore({
      onQuery: (sql: string) => {
        if (sql.includes('FROM articles')) return [{ id: 3 }]
        if (sql.includes('FOR UPDATE')) return []
        return []
      },
    })
    const { response, body } = await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content: '内容',
      username: '游客甲',
      parent_id: 99,
    })
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.COMMENT_NOT_FOUND)
    expect(store.connection.begun).toBe(true)
    expect(store.connection.committed).toBe(false)
    expect(store.connection.rolledBack).toBe(true)
    expect(store.connection.released).toBe(true)
  })

  test('写入评论的参数全部走占位符（不拼接用户输入）', async () => {
    const store = createCommentStore()
    const content = "'; DROP TABLE comments; --"
    await postJson('/tourist/comments', store, {
      article_slug: 'news-1',
      content,
      username: '游客甲',
    })
    const insert = commentInsert(store)
    expect(insert?.sql).not.toContain('DROP TABLE')
    expect(insert?.params[3]).toBe(content)
    const params: SqlValue[] = insert?.params ?? []
    expect(params).toHaveLength(7)
  })
})
