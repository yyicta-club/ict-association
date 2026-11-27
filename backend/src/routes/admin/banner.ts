/**
 * 管理员轮播图路由：
 * - GET  /admin/banner/list    轮播图管理列表（不过滤上下架状态与时间窗）
 * - POST /admin/banner/create  创建轮播图
 * - POST /admin/banner/update  部分修改轮播图
 * - POST /admin/banner/delete  删除轮播图（物理删除）
 *
 * 约定：
 * - 整组路由统一挂 adminAuth，未登录一律 401
 * - 参数校验在路由层完成（复用 utils/banner-validation 的纯函数），
 *   任何校验失败都在触碰数据库之前就返回 400
 * - 业务异常（AppError）在此转成统一响应体，其余异常交给全局 onError 兜底
 * - 审计日志只记录操作名、轮播图 id、排序与上下架状态、变更字段名等元信息，
 *   绝不记录标题、跳转链接等用户输入内容
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { adminAuth } from '../../middlewares/auth'
import {
  createBanner,
  deleteBanner,
  listAdminBanners,
  updateBanner,
} from '../../services/banner.service'
import type { CreateBannerInput, UpdateBannerInput } from '../../services/banner.service'
import { recordSystemLog } from '../../services/system-log.service'
import type { HonoEnv } from '../../types'
import {
  parseCreateBannerRequest,
  parseDeleteBannerRequest,
  parseUpdateBannerRequest,
} from '../../utils/banner-validation'
import { getClientIp, getRequestPath } from '../../utils/request'
import { AppError, ErrorCode, failure, success } from '../../utils/response'

export const adminBannerRoutes = new Hono<HonoEnv>()

// 整组接口都要登录后才能操作
adminBannerRoutes.use('*', adminAuth)

/**
 * 解析 JSON 请求体。
 * 解析失败返回 null，由调用方转成 400。
 */
async function readJsonBody(c: Context<HonoEnv>): Promise<unknown> {
  try {
    return await c.req.json<unknown>()
  } catch {
    return null
  }
}

/**
 * 写审计日志。
 *
 * 详情只允许出现轮播图 id、排序值、上下架状态、变更字段名等元信息：
 * 绝不写入标题、跳转链接等用户内容，也不写入完整请求体。
 */
function writeAuditLog(
  c: Context<HonoEnv>,
  operation: string,
  level: 'INFO' | 'WARN',
  statusCode: number,
  detail: string,
): Promise<void> {
  return recordSystemLog(
    {
      level,
      operation,
      module: 'banner',
      operatorId: c.get('admin') ? Number(c.get('admin').sub) : null,
      ip: getClientIp(c),
      requestPath: getRequestPath(c),
      statusCode,
      detail,
    },
    c.env?.articleStore,
  )
}

// ---------- GET /admin/banner/list ----------
adminBannerRoutes.get('/list', async (c) => {
  // 1. 后台列表不过滤上下架状态与时间窗，返回全部轮播图
  try {
    const result = await listAdminBanners(c.env?.articleStore)
    return c.json(success(result, '查询成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/banner/create ----------
adminBannerRoutes.post('/create', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    await writeAuditLog(c, '创建轮播图', 'WARN', 400, '参数校验失败: 请求体不是合法 JSON')
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰数据库
  const parsed = parseCreateBannerRequest(body)
  if (!parsed.ok) {
    await writeAuditLog(c, '创建轮播图', 'WARN', 400, `参数校验失败: ${parsed.message}`)
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（图片资源校验 + 落库）
  const input: CreateBannerInput = parsed.value
  try {
    const banner = await createBanner(input, c.env?.articleStore)
    await writeAuditLog(
      c,
      '创建轮播图',
      'INFO',
      200,
      `创建成功: id=${banner.id}, sort_order=${banner.sortOrder}, status=${banner.status}`,
    )
    return c.json(success(banner, '创建成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '创建轮播图', 'WARN', error.status, `创建轮播图失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/banner/update ----------
adminBannerRoutes.post('/update', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    await writeAuditLog(c, '修改轮播图', 'WARN', 400, '参数校验失败: 请求体不是合法 JSON')
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰数据库
  const parsed = parseUpdateBannerRequest(body)
  if (!parsed.ok) {
    await writeAuditLog(c, '修改轮播图', 'WARN', 400, `参数校验失败: ${parsed.message}`)
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（只更新请求中提供且真正变化的字段）
  const { id, ...rest } = parsed.value
  const input: UpdateBannerInput = rest
  try {
    const result = await updateBanner(id, input, c.env?.articleStore)
    await writeAuditLog(
      c,
      '修改轮播图',
      'INFO',
      200,
      `修改成功: id=${id}, 变更字段: ${result.changedFields.join(', ') || '无'}`,
    )
    return c.json(success(result, '修改成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '修改轮播图', 'WARN', error.status, `修改轮播图失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/banner/delete ----------
adminBannerRoutes.post('/delete', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    await writeAuditLog(c, '删除轮播图', 'WARN', 400, '参数校验失败: 请求体不是合法 JSON')
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰数据库
  const parsed = parseDeleteBannerRequest(body)
  if (!parsed.ok) {
    await writeAuditLog(c, '删除轮播图', 'WARN', 400, `参数校验失败: ${parsed.message}`)
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（物理删除）
  const { id } = parsed.value
  try {
    const result = await deleteBanner(id, c.env?.articleStore)
    await writeAuditLog(c, '删除轮播图', 'INFO', 200, `删除成功: id=${id}`)
    return c.json(success(result, '删除成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '删除轮播图', 'WARN', error.status, `删除轮播图失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})
