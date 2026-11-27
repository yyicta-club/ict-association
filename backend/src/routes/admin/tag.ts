/**
 * 管理员标签路由：
 * - GET  /admin/tag/list     全部标签（不分页，按 id 升序）
 * - POST /admin/tag/create   创建标签
 * - POST /admin/tag/delete   删除标签（物理删除，级联清理文章关联）
 *
 * 约定：
 * - 整组路由统一挂 adminAuth，未登录一律 401
 * - 参数校验在路由层完成（复用 utils/tag-validation 的纯函数），
 *   任何校验失败都在触碰数据库之前就返回 400
 * - 业务异常（AppError）在此转成统一响应体，其余异常交给全局 onError 兜底
 * - 审计日志只记录操作名、标签 id 与数量等元信息，绝不记录标签名 / slug 等用户内容
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { adminAuth } from '../../middlewares/auth'
import { createTag, deleteTag, listTags } from '../../services/tag.service'
import { recordSystemLog } from '../../services/system-log.service'
import type { HonoEnv } from '../../types'
import { getClientIp, getRequestPath } from '../../utils/request'
import { AppError, ErrorCode, failure, success } from '../../utils/response'
import { parseCreateTagRequest, parseDeleteTagRequest } from '../../utils/tag-validation'

export const adminTagRoutes = new Hono<HonoEnv>()

// 整组接口都要登录后才能操作
adminTagRoutes.use('*', adminAuth)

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
 * 详情只允许出现标签 id、数量等元信息：
 * 绝不写入标签名、slug 等用户内容，也不写入完整请求体。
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
      module: 'tag',
      operatorId: c.get('admin') ? Number(c.get('admin').sub) : null,
      ip: getClientIp(c),
      requestPath: getRequestPath(c),
      statusCode,
      detail,
    },
    c.env?.articleStore,
  )
}

// ---------- GET /admin/tag/list ----------
adminTagRoutes.get('/list', async (c) => {
  // 1. 读取全部标签（不分页）
  try {
    const result = await listTags(c.env?.articleStore)
    return c.json(success(result, '查询成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/tag/create ----------
adminTagRoutes.post('/create', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰数据库
  const parsed = parseCreateTagRequest(body)
  if (!parsed.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（查重 + 落库）
  try {
    const tag = await createTag(parsed.value, c.env?.articleStore)
    await writeAuditLog(c, '创建标签', 'INFO', 200, `创建成功: id=${tag.id}`)
    return c.json(success(tag, '创建成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '创建标签', 'WARN', error.status, `创建标签失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/tag/delete ----------
adminTagRoutes.post('/delete', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰数据库
  const parsed = parseDeleteTagRequest(body)
  if (!parsed.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（物理删除；文章关联由外键级联清理）
  try {
    const tag = await deleteTag(parsed.value.id, c.env?.articleStore)
    await writeAuditLog(c, '删除标签', 'INFO', 200, `删除成功: id=${tag.id}`)
    return c.json(success(tag, '删除成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '删除标签', 'WARN', error.status, `删除标签失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})
