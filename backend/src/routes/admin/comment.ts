/**
 * 管理员评论路由：
 * - GET  /admin/comment/list    分页查询评论（含正文供审阅，不含 email）
 * - GET  /admin/comment/detail  按 id 查询评论详情（**含 email 与 ip**）
 * - POST /admin/comment/audit   审核通过（1）/ 驳回（2）
 * - POST /admin/comment/delete  软删除评论（status = 2，不物理删除）
 *
 * 约定：
 * - 整组路由统一挂 adminAuth，未登录一律 401
 * - 参数校验在路由层完成（复用 utils/comment-validation 的纯函数），
 *   任何校验失败都在触碰数据库之前就返回 400
 * - 业务异常（AppError）在此转成统一响应体，其余异常交给全局 onError 兜底
 * - 审计日志只记录操作名、评论 id、状态等元信息，绝不记录正文、昵称与邮箱
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { adminAuth } from '../../middlewares/auth'
import {
  auditComment,
  getCommentDetail,
  listAdminComments,
  softDeleteComment,
} from '../../services/comment.service'
import { recordSystemLog } from '../../services/system-log.service'
import type { HonoEnv } from '../../types'
import {
  parseAdminCommentDetailQuery,
  parseAdminCommentListQuery,
  parseAuditCommentRequest,
  parseDeleteCommentRequest,
} from '../../utils/comment-validation'
import { getClientIp, getRequestPath } from '../../utils/request'
import { AppError, ErrorCode, failure, success } from '../../utils/response'

export const adminCommentRoutes = new Hono<HonoEnv>()

// 整组接口都要登录后才能操作
adminCommentRoutes.use('*', adminAuth)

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

/** 取当前请求的查询字符串（含前导 `?`，没有则为空串） */
function searchOf(c: Context<HonoEnv>): string {
  return new URL(c.req.url).search
}

/**
 * 写审计日志。
 *
 * 详情只允许出现评论 id、状态等元信息：
 * 绝不写入正文、昵称、邮箱，也不写入完整请求体。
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
      module: 'comment',
      operatorId: c.get('admin') ? Number(c.get('admin').sub) : null,
      ip: getClientIp(c),
      requestPath: getRequestPath(c),
      statusCode,
      detail,
    },
    c.env?.articleStore,
  )
}

// ---------- GET /admin/comment/list ----------
adminCommentRoutes.get('/list', async (c) => {
  // 1. 纯函数校验：失败时不触碰数据库
  const parsed = parseAdminCommentListQuery(searchOf(c))
  if (!parsed.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 查询评论列表（含正文，不含 email）
  try {
    const result = await listAdminComments(parsed.value, c.env?.articleStore)
    return c.json(success(result, '查询成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- GET /admin/comment/detail ----------
adminCommentRoutes.get('/detail', async (c) => {
  // 1. 纯函数校验：失败时不触碰数据库
  const parsed = parseAdminCommentDetailQuery(searchOf(c))
  if (!parsed.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 返回完整评论（**含 email 与 ip**，仅后台可见）
  try {
    const detail = await getCommentDetail(parsed.value.id, c.env?.articleStore)
    return c.json(success(detail, '查询成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/comment/audit ----------
adminCommentRoutes.post('/audit', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    // 参数校验失败：在触碰数据库之前直接返回（不写审计日志）
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：status 只接受 1 / 2
  const parsed = parseAuditCommentRequest(body)
  if (!parsed.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 更新状态
  const { id, status } = parsed.value
  try {
    const result = await auditComment(id, status, c.env?.articleStore)
    await writeAuditLog(c, '审核评论', 'INFO', 200, `审核成功: id=${id}, status=${status}`)
    return c.json(success(result, '审核成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '审核评论', 'WARN', error.status, `审核失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/comment/delete ----------
adminCommentRoutes.post('/delete', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    // 参数校验失败：在触碰数据库之前直接返回（不写审计日志）
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：只允许 id
  const parsed = parseDeleteCommentRequest(body)
  if (!parsed.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 软删除：只写 status = 2，不物理删除
  const { id } = parsed.value
  try {
    const result = await softDeleteComment(id, c.env?.articleStore)
    await writeAuditLog(c, '删除评论', 'INFO', 200, `软删除成功: id=${id}, status=${result.status}`)
    return c.json(success(result, '删除成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '删除评论', 'WARN', error.status, `删除失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})
