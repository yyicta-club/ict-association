/**
 * 轮播图模块的接口层与纯函数层测试。
 *
 * 隔离约定：
 * - 通过 `app.request(path, init, { articleStore })` 注入**假数据库句柄**，
 *   本文件完全不连接任何真实数据库（开发库 / 业务库都不碰）
 * - 审计日志同样走注入的句柄，不会往 system_logs 写真实数据
 * - 只断言 SQL 形状、参数、响应体与错误码，不做真实的数据往返
 */
import { describe, expect, test } from 'bun:test'
import { createApp } from '../src/app'
import { env } from '../src/config/env'
import type { BannerRow } from '../src/services/banner.service'
import {
  parseBannerDateTime,
  parseCreateBannerRequest,
  parseUpdateBannerRequest,
} from '../src/utils/banner-validation'
import { signAdminToken } from '../src/utils/jwt'
import { ErrorCode } from '../src/utils/response'
import { createFakeStore } from './support/fake-store'
import type { FakeStore } from './support/fake-store'

const app = createApp()

// 轮播图路由组由统一路由组挂载（routes/admin/index.ts、routes/tourist/index.ts），
// 这里不再重复挂载，保证用例跑的就是真实接线。

/** 统一响应体 */
type JsonBody = {
  code?: number
  message?: string
  data?: unknown
}

/** 构造一行轮播图数据 */
function bannerRow(overrides: Partial<BannerRow> = {}): BannerRow {
  return {
    id: 3,
    title: '协会活动预告',
    image_asset_id: 12,
    link_url: null,
    sort_order: 1,
    status: 1,
    start_at: null,
    end_at: null,
    created_at: '2026-11-27 09:00:00',
    ref_image_id: 12,
    ref_image_path: 'article/banner.png',
    ref_image_url: null,
    ...overrides,
  }
}

/**
 * 构造一个假数据库句柄。
 *
 * 查询按 SQL 里的表名分流：
 * - 命中 `FROM static_assets` -> 图片资源行
 * - 命中 `FROM banners` -> 轮播图行
 */
function createBannerStore(
  options: {
    rows?: BannerRow[]
    assets?: { id: number }[]
    insertId?: number
    affectedRows?: number
  } = {},
): FakeStore {
  const rows = options.rows ?? [bannerRow()]
  const assets = options.assets ?? [{ id: 12 }]
  return createFakeStore({
    onQuery: (sql) => {
      if (sql.includes('FROM static_assets')) return assets
      if (sql.includes('FROM banners')) return rows
      return []
    },
    onExecute: () => ({
      affectedRows: options.affectedRows ?? 1,
      insertId: options.insertId ?? rows[0]?.id ?? 1,
    }),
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

/** 发起一次 POST（JSON 请求体） */
async function post(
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

/** 取出写操作里某一条 SQL 的调用记录 */
function findExecute(store: FakeStore, fragment: string) {
  return store.executes.find((item) => item.sql.includes(fragment))
}

/* ============================ 游客端列表 ============================ */

describe('游客端轮播图列表', () => {
  test('GET /tourist/banners 无需鉴权即可查询', async () => {
    const store = createBannerStore()
    const { response, body } = await call('/tourist/banners', store)
    expect(response.status).toBe(200)
    expect(body?.code).toBe(ErrorCode.SUCCESS)
    expect(Array.isArray(body?.data)).toBe(true)
  })

  test('列表 SQL 固定带上架状态与时间窗过滤', async () => {
    const store = createBannerStore()
    await call('/tourist/banners', store)
    const sql = store.queries[0].sql
    expect(sql).toContain('status = 1')
    expect(sql).toContain('start_at IS NULL OR start_at <= NOW()')
    expect(sql).toContain('end_at IS NULL OR end_at >= NOW()')
    expect(sql).toContain('ORDER BY sort_order ASC')
    // 过滤条件全部是服务端固定字面量，SQL 里没有任何用户输入
    expect(store.queries[0].params).toEqual([])
  })

  test('列表元素包含图片资源与上下架信息', async () => {
    const store = createBannerStore()
    const { body } = await call('/tourist/banners', store)
    const data = body?.data as Record<string, unknown>[]
    const item = data?.[0] ?? {}
    expect(item.id).toBe(3)
    expect(item.title).toBe('协会活动预告')
    expect(item.image).toEqual({ id: 12, path: 'article/banner.png', url: null })
    expect(item.linkUrl).toBeNull()
    expect(item.sortOrder).toBe(1)
    expect(item.status).toBe(1)
    expect(item.startAt).toBeNull()
    expect(item.endAt).toBeNull()
    expect(item.createdAt).toBe('2026-11-27 09:00:00')
  })

  test('图片资源未接 CDN 时 url 为 null', async () => {
    const store = createBannerStore({
      rows: [bannerRow({ ref_image_url: null })],
    })
    const { body } = await call('/tourist/banners', store)
    const data = body?.data as { image?: { url?: string | null } }[]
    expect(data?.[0]?.image?.url).toBeNull()
  })

  test('图片资源被删除时 image 为 null', async () => {
    const store = createBannerStore({
      rows: [bannerRow({ ref_image_id: null, ref_image_path: null, ref_image_url: null })],
    })
    const { body } = await call('/tourist/banners', store)
    const data = body?.data as { image?: unknown }[]
    expect(data?.[0]?.image).toBeNull()
  })
})

/* ============================ 后台列表 ============================ */

describe('后台轮播图列表', () => {
  test('未携带 token 一律 401', async () => {
    const store = createBannerStore()
    const { response, body } = await call('/admin/banner/list', store)
    expect(response.status).toBe(401)
    expect(body?.code).toBe(ErrorCode.UNAUTHORIZED)
    expect(store.calls).toHaveLength(0)
  })

  test('后台列表不过滤上下架状态与时间窗', async () => {
    const store = createBannerStore()
    const token = await adminToken()
    const { response, body } = await call('/admin/banner/list', store, { token })
    expect(response.status).toBe(200)
    expect(body?.code).toBe(ErrorCode.SUCCESS)
    const sql = store.queries[0].sql
    expect(sql).not.toContain('status = 1')
    expect(sql).not.toContain('NOW()')
    expect(sql).not.toContain('start_at IS NULL')
    expect(sql).not.toContain('end_at IS NULL')
  })

  test('后台列表与前台列表排序规则一致', async () => {
    const token = await adminToken()
    const publicStore = createBannerStore()
    await call('/tourist/banners', publicStore)
    const adminStore = createBannerStore()
    await call('/admin/banner/list', adminStore, { token })
    expect(adminStore.queries[0].sql).toContain('ORDER BY sort_order ASC, banners.id ASC')
    expect(publicStore.queries[0].sql).toContain('ORDER BY sort_order ASC, banners.id ASC')
  })
})

/* ============================ 时间格式 ============================ */

describe('轮播图时间格式', () => {
  test('两种合法写法归一化为同一字符串', () => {
    const spaced = parseBannerDateTime('2026-11-27 10:00:00', 'start_at')
    const isoLike = parseBannerDateTime('2026-11-27T10:00:00', 'start_at')
    expect(spaced.ok).toBe(true)
    expect(isoLike.ok).toBe(true)
    expect(spaced.ok && spaced.value).toBe('2026-11-27 10:00:00')
    expect(isoLike.ok && isoLike.value).toBe('2026-11-27 10:00:00')
  })

  test('非法时间格式被拒绝', () => {
    const invalid = [
      '2026/11/27 10:00:00',
      '2026-11-27T10:00:00Z',
      '2026-11-27T10:00:00+08:00',
      '2026-11-27 10:00',
      '2026-11-27',
      '2026-13-01 00:00:00',
      '2026-02-30 00:00:00',
      '2026-11-27 25:00:00',
      'not a date',
    ]
    for (const value of invalid) {
      const parsed = parseBannerDateTime(value, 'start_at')
      expect(parsed.ok).toBe(false)
      if (!parsed.ok) {
        expect(parsed.message).toContain('YYYY-MM-DD HH:mm:ss')
      }
    }
  })

  test('非法时间格式返回 400 且不触碰数据库', async () => {
    const token = await adminToken()
    const invalid = [
      '2026/11/27 10:00:00',
      '2026-11-27T10:00:00Z',
      '2026-11-27T10:00:00+08:00',
      '2026-11-27',
    ]
    for (const value of invalid) {
      const store = createBannerStore()
      const { response, body } = await post(
        '/admin/banner/create',
        store,
        { title: '活动预告', image_asset_id: 12, start_at: value },
        token,
      )
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.queries).toHaveLength(0)
      expect(store.executes.filter((item) => item.sql.includes('INSERT INTO banners'))).toHaveLength(0)
    }
  })

  test('两种合法写法入库参数一致', async () => {
    const token = await adminToken()
    const stores = [createBannerStore(), createBannerStore()]
    const values = ['2026-11-27 10:00:00', '2026-11-27T10:00:00']
    for (let index = 0; index < stores.length; index += 1) {
      const { response } = await post(
        '/admin/banner/create',
        stores[index],
        {
          title: '活动预告',
          image_asset_id: 12,
          start_at: values[index],
          end_at: '2026-11-30 10:00:00',
        },
        token,
      )
      expect(response.status).toBe(200)
    }
    const first = findExecute(stores[0], 'INSERT INTO banners')
    const second = findExecute(stores[1], 'INSERT INTO banners')
    expect(first?.params[5]).toBe('2026-11-27 10:00:00')
    expect(second?.params[5]).toBe('2026-11-27 10:00:00')
  })

  test('end_at 不晚于 start_at 返回 400', async () => {
    const token = await adminToken()
    const cases = [
      { start_at: '2026-11-27 10:00:00', end_at: '2026-11-27 10:00:00' },
      { start_at: '2026-11-27 10:00:00', end_at: '2026-11-27 09:00:00' },
    ]
    for (const payload of cases) {
      const store = createBannerStore()
      const { response, body } = await post(
        '/admin/banner/create',
        store,
        { title: '活动预告', image_asset_id: 12, ...payload },
        token,
      )
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.queries).toHaveLength(0)
    }
  })

  test('只改一半时间时与旧值合并后校验', async () => {
    const token = await adminToken()
    const store = createBannerStore({
      rows: [
        bannerRow({
          start_at: '2026-11-27 10:00:00',
          end_at: '2026-11-30 10:00:00',
        }),
      ],
    })
    const { response, body } = await post(
      '/admin/banner/update',
      store,
      { id: 3, end_at: '2026-11-27 09:00:00' },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.executes.filter((item) => item.sql.includes('UPDATE banners'))).toHaveLength(0)
  })
})

/* ============================ 图片资源引用 ============================ */

describe('轮播图图片资源引用', () => {
  test('image_asset_id 不存在返回 404 / 40402', async () => {
    const token = await adminToken()
    const store = createBannerStore({ assets: [] })
    const { response, body } = await post(
      '/admin/banner/create',
      store,
      { title: '活动预告', image_asset_id: 999 },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.RESOURCE_NOT_FOUND)
    expect(store.executes.filter((item) => item.sql.includes('INSERT INTO banners'))).toHaveLength(0)
  })

  test('资源校验带上未软删除条件', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    await post('/admin/banner/create', store, { title: '活动预告', image_asset_id: 12 }, token)
    const assetSql = store.queries.find((item) => item.sql.includes('FROM static_assets'))?.sql ?? ''
    expect(assetSql).toContain('deleted_at IS NULL')
    expect(assetSql).toContain('WHERE id = ?')
  })

  test('更新时更换为不存在的资源返回 404 / 40402', async () => {
    const token = await adminToken()
    const store = createBannerStore({ assets: [] })
    const { response, body } = await post(
      '/admin/banner/update',
      store,
      { id: 3, image_asset_id: 999 },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.RESOURCE_NOT_FOUND)
  })
})

/* ============================ link_url 安全校验 ============================ */

describe('轮播图跳转链接安全校验', () => {
  test('不安全的链接协议返回 400 且不触碰数据库', async () => {
    const token = await adminToken()
    const invalid = [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
    ]
    for (const link of invalid) {
      const store = createBannerStore()
      const { response, body } = await post(
        '/admin/banner/create',
        store,
        { title: '活动预告', image_asset_id: 12, link_url: link },
        token,
      )
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.queries).toHaveLength(0)
    }
  })

  test('其它协议的链接同样被拒绝', async () => {
    const token = await adminToken()
    for (const link of ['ftp://example.com/a', 'example.com/a']) {
      const store = createBannerStore()
      const { response } = await post(
        '/admin/banner/create',
        store,
        { title: '活动预告', image_asset_id: 12, link_url: link },
        token,
      )
      expect(response.status).toBe(400)
      expect(store.queries).toHaveLength(0)
    }
  })

  test('http / https / 站内相对路径都允许', async () => {
    const token = await adminToken()
    const allowed = [
      'https://ict.org.cn/news/1',
      'http://ict.org.cn/news/1',
      '/news/1',
    ]
    for (const link of allowed) {
      const store = createBannerStore()
      const { response } = await post(
        '/admin/banner/create',
        store,
        { title: '活动预告', image_asset_id: 12, link_url: link },
        token,
      )
      expect(response.status).toBe(200)
      const inserted = findExecute(store, 'INSERT INTO banners')
      expect(inserted?.params[2]).toBe(link)
    }
  })

  test('link_url 超长返回 400', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response } = await post(
      '/admin/banner/create',
      store,
      { title: '活动预告', image_asset_id: 12, link_url: `https://ict.org.cn/${'a'.repeat(500)}` },
      token,
    )
    expect(response.status).toBe(400)
    expect(store.queries).toHaveLength(0)
  })
})

/* ============================ 创建 ============================ */

describe('创建轮播图', () => {
  test('创建成功返回轮播图元素', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response, body } = await post(
      '/admin/banner/create',
      store,
      { title: '  协会活动预告  ', image_asset_id: 12 },
      token,
    )
    expect(response.status).toBe(200)
    expect(body?.code).toBe(ErrorCode.SUCCESS)
    const data = body?.data as Record<string, unknown>
    expect(data?.id).toBe(3)
    expect(data?.image).toEqual({ id: 12, path: 'article/banner.png', url: null })
    expect(data?.sortOrder).toBe(1)
    expect(data?.status).toBe(1)
  })

  test('缺省值补齐：排序 0、上架、无链接、无时间窗', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    await post('/admin/banner/create', store, { title: '活动预告', image_asset_id: 12 }, token)
    const inserted = findExecute(store, 'INSERT INTO banners')
    expect(inserted?.sql).toContain(
      'INSERT INTO banners (title, image_asset_id, link_url, sort_order, status, start_at, end_at)',
    )
    expect(inserted?.params).toEqual(['活动预告', 12, null, 0, 1, null, null])
  })

  test('未知字段返回 400 且不触碰数据库', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response, body } = await post(
      '/admin/banner/create',
      store,
      { title: '活动预告', image_asset_id: 12, image_url: 'https://ict.org.cn/a.png' },
      token,
    )
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.queries).toHaveLength(0)
  })

  test('必填字段缺失或非法返回 400', async () => {
    const token = await adminToken()
    const cases = [
      { image_asset_id: 12 },
      { title: '活动预告' },
      { title: '活动预告', image_asset_id: 0 },
      { title: '活动预告', image_asset_id: '12' },
      { title: '', image_asset_id: 12 },
      { title: 'a'.repeat(101), image_asset_id: 12 },
      { title: '活动预告', image_asset_id: 12, status: 2 },
      { title: '活动预告', image_asset_id: 12, sort_order: 'first' },
    ]
    for (const payload of cases) {
      const store = createBannerStore()
      const { response, body } = await post('/admin/banner/create', store, payload, token)
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.queries).toHaveLength(0)
    }
  })

  test('请求体不是合法 JSON 时返回 400', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response, body } = await call('/admin/banner/create', store, {
      method: 'POST',
      token,
      headers: { 'Content-Type': 'application/json' },
      body: 'not json',
    })
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.queries).toHaveLength(0)
  })
})

/* ============================ 修改 ============================ */

describe('修改轮播图', () => {
  test('轮播图不存在返回 404 / 40406', async () => {
    const token = await adminToken()
    const store = createBannerStore({ rows: [] })
    const { response, body } = await post(
      '/admin/banner/update',
      store,
      { id: 3, title: '新的标题' },
      token,
    )
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.BANNER_NOT_FOUND)
    expect(store.executes.filter((item) => item.sql.includes('UPDATE banners'))).toHaveLength(0)
  })

  test('部分更新只 SET 真正变化的字段', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response, body } = await post(
      '/admin/banner/update',
      store,
      { id: 3, title: '新的标题' },
      token,
    )
    expect(response.status).toBe(200)
    const updated = findExecute(store, 'UPDATE banners')
    expect(updated?.sql).toContain('title = ?')
    expect(updated?.sql).not.toContain('sort_order = ?')
    expect(updated?.sql).not.toContain('status = ?')
    expect(updated?.sql).not.toContain('link_url = ?')
    expect(updated?.sql).toContain('WHERE id = ?')
    expect(updated?.params).toEqual(['新的标题', 3])
    const data = body?.data as { banner?: unknown; changedFields?: string[] }
    expect(data?.changedFields).toEqual(['title'])
    expect(data?.banner).toBeDefined()
  })

  test('值没有变化时不产生写操作', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response, body } = await post(
      '/admin/banner/update',
      store,
      { id: 3, title: '协会活动预告', sort_order: 1 },
      token,
    )
    expect(response.status).toBe(200)
    expect(store.executes.filter((item) => item.sql.includes('UPDATE banners'))).toHaveLength(0)
    const data = body?.data as { changedFields?: string[] }
    expect(data?.changedFields).toEqual([])
  })

  test('时间字段传 null 表示清空', async () => {
    const token = await adminToken()
    const store = createBannerStore({
      rows: [
        bannerRow({
          start_at: '2026-11-27 10:00:00',
          end_at: '2026-11-30 10:00:00',
        }),
      ],
    })
    const { response, body } = await post(
      '/admin/banner/update',
      store,
      { id: 3, start_at: null, end_at: null },
      token,
    )
    expect(response.status).toBe(200)
    const updated = findExecute(store, 'UPDATE banners')
    expect(updated?.sql).toContain('start_at = ?')
    expect(updated?.sql).toContain('end_at = ?')
    expect(updated?.params).toEqual([null, null, 3])
    const data = body?.data as { changedFields?: string[] }
    expect(data?.changedFields).toEqual(['start_at', 'end_at'])
  })

  test('至少要提供一个可修改字段', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response, body } = await post('/admin/banner/update', store, { id: 3 }, token)
    expect(response.status).toBe(400)
    expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
    expect(store.queries).toHaveLength(0)
  })

  test('id 缺失或非法返回 400', async () => {
    const token = await adminToken()
    for (const payload of [{ title: '新的标题' }, { id: 0, title: '新的标题' }, { id: '3' }]) {
      const store = createBannerStore()
      const { response, body } = await post('/admin/banner/update', store, payload, token)
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.queries).toHaveLength(0)
    }
  })
})

/* ============================ 删除 ============================ */

describe('删除轮播图', () => {
  test('删除成功返回 id 与标题并物理删除', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    const { response, body } = await post('/admin/banner/delete', store, { id: 3 }, token)
    expect(response.status).toBe(200)
    const data = body?.data as { id?: number; title?: string }
    expect(data?.id).toBe(3)
    expect(data?.title).toBe('协会活动预告')
    const deleted = findExecute(store, 'DELETE FROM banners')
    expect(deleted?.sql).toBe('DELETE FROM banners WHERE id = ?')
    expect(deleted?.params).toEqual([3])
  })

  test('删除不存在返回 404 / 40406', async () => {
    const token = await adminToken()
    const store = createBannerStore({ rows: [] })
    const { response, body } = await post('/admin/banner/delete', store, { id: 3 }, token)
    expect(response.status).toBe(404)
    expect(body?.code).toBe(ErrorCode.BANNER_NOT_FOUND)
    expect(store.executes.filter((item) => item.sql.includes('DELETE FROM banners'))).toHaveLength(0)
  })

  test('id 缺失或非法返回 400', async () => {
    const token = await adminToken()
    for (const payload of [{}, { id: 0 }, { id: '3' }]) {
      const store = createBannerStore()
      const { response, body } = await post('/admin/banner/delete', store, payload, token)
      expect(response.status).toBe(400)
      expect(body?.code).toBe(ErrorCode.BAD_REQUEST)
      expect(store.queries).toHaveLength(0)
    }
  })
})

/* ============================ 审计日志 ============================ */

describe('轮播图写操作的审计日志', () => {
  test('只记录 id、排序、状态与变更字段，不记录标题与链接', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    await post(
      '/admin/banner/create',
      store,
      { title: '内部活动标题', image_asset_id: 12, link_url: 'https://ict.org.cn/private' },
      token,
    )
    const audit = findExecute(store, 'INSERT INTO system_logs')
    expect(audit).toBeDefined()
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('创建成功')
    expect(detail).toContain('id=3')
    expect(detail).not.toContain('内部活动标题')
    expect(detail).not.toContain('ict.org.cn/private')
  })

  test('修改操作记录变更字段名', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    await post('/admin/banner/update', store, { id: 3, title: '新的标题' }, token)
    const audit = findExecute(store, 'INSERT INTO system_logs')
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('修改成功')
    expect(detail).toContain('title')
    expect(detail).not.toContain('新的标题')
  })

  test('删除操作只记录 id', async () => {
    const token = await adminToken()
    const store = createBannerStore()
    await post('/admin/banner/delete', store, { id: 3 }, token)
    const audit = findExecute(store, 'INSERT INTO system_logs')
    const detail = String(audit?.params[7] ?? '')
    expect(detail).toContain('删除成功')
    expect(detail).toContain('id=3')
    expect(detail).not.toContain('协会活动预告')
  })
})

/* ============================ 纯函数层 ============================ */

describe('轮播图请求体解析（纯函数）', () => {
  test('创建请求解析结果使用归一化后的值', () => {
    const parsed = parseCreateBannerRequest({
      title: '  活动预告  ',
      image_asset_id: 12,
      link_url: '  https://ict.org.cn/a  ',
      sort_order: -3,
      start_at: '2026-11-27T10:00:00',
    })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.title).toBe('活动预告')
    expect(parsed.value.linkUrl).toBe('https://ict.org.cn/a')
    expect(parsed.value.sortOrder).toBe(-3)
    expect(parsed.value.status).toBe(1)
    expect(parsed.value.startAt).toBe('2026-11-27 10:00:00')
    expect(parsed.value.endAt).toBeNull()
  })

  test('修改请求区分"缺省"与"显式清空"', () => {
    const parsed = parseUpdateBannerRequest({ id: 3, link_url: null, start_at: null })
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect('linkUrl' in parsed.value).toBe(true)
    expect(parsed.value.linkUrl).toBeNull()
    expect(parsed.value.startAt).toBeNull()
    expect('title' in parsed.value).toBe(false)
    expect('status' in parsed.value).toBe(false)
  })
})
