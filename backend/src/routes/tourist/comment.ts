/**
 * 游客端评论路由：
 * - POST /tourist/comments           发表评论（固定待审核，限流 5 次 / 5 分钟 / IP）
 * - POST /tourist/comments/:id/like  点赞（限流 30 次 / 1 分钟 / IP）
 *
 * 安全约定：
 * - 公开接口，**绝不返回 email 与 ip**；邮箱只写库、仅后台可见
 * - status 由服务端固定为 0（待审核），客户端无法指定
 * - ip 由服务端从请求上下文取得后传给服务层，客户端无法伪造
 * - 限流在参数校验与业务处理之前完成，超限返回 429 + Retry-After
 * - 审计日志只记 id / status 等元信息，绝不记录正文、昵称与邮箱
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { createComment, likeComment } from '../../services/comment.service'
import { recordSystemLog } from '../../services/system-log.service'
import type { HonoEnv } from '../../types'
import { parseCreateCommentRequest, validateCommentId } from '../../utils/comment-validation'
import { getClientIp, getRequestPath } from '../../utils/request'
import { FixedWindowRateLimiter } from '../../utils/rate-limit'
import { AppError, ErrorCode, failure, success } from '../../utils/response'

/**
 * 发表评论限流：同一 IP 5 分钟内最多 5 次。
 * 失败的请求同样消耗额度，避免用非法参数绕过配额。
 */
const commentCreateLimiter = new FixedWindowRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 5,
  keyPrefix: 'comment-create',
})

/**
 * 点赞限流：同一 IP 1 分钟内最多 30 次。
 */
const commentLikeLimiter = new FixedWindowRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyPrefix: 'comment-like',
})

/**
 * 清空评论模块的两个限流器（测试与运维使用）。
 *
 * 两个限流器都是模块级单例，测试用例之间会互相干扰，
 * 因此每个用例前调用一次本函数即可拿到干净的计数。
 */
export function resetCommentRateLimiters(): void {
  commentCreateLimiter.clear()
  commentLikeLimiter.clear()
}

export const touristCommentRoutes = new Hono<HonoEnv>()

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
      // 游客操作：没有登录账号
      operatorId: null,
      ip: getClientIp(c),
      requestPath: getRequestPath(c),
      statusCode,
      detail,
    },
    c.env?.articleStore,
  )
}

// ---------- POST /tourist/comments ----------
touristCommentRoutes.post('/', async (c) => {
  const ip = getClientIp(c)

  // 1. 限流：同一 IP 5 分钟内最多 5 次
  const decision = commentCreateLimiter.consume(ip)
  c.header('X-RateLimit-Limit', String(decision.limit))
  c.header('X-RateLimit-Remaining', String(decision.remaining))
  if (!decision.allowed) {
    const retryAfter = decision.retryAfterSeconds
    c.header('Retry-After', String(retryAfter))
    return c.json(
      failure(ErrorCode.TOO_MANY_ATTEMPTS, `发表评论过于频繁，请 ${retryAfter} 秒后再试`),
      429,
    )
  }

  // 2. 解析 JSON
  const body = await readJsonBody(c)
  if (body === null) {
    // 参数校验失败：在触碰数据库之前直接返回（不写审计日志）
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 3. 纯函数校验：失败时不触碰数据库
  const parsed = parseCreateCommentRequest(body)
  if (!parsed.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 4. 落库：status 固定 0（待审核），ip 由服务端提供
  try {
    const comment = await createComment(
      { ...parsed.value, ip },
      c.env?.articleStore,
    )
    await writeAuditLog(
      c,
      '发表评论',
      'INFO',
      200,
      `发表评论成功: id=${comment.id}, status=${comment.status}, 回复数=${comment.parentId === null ? 0 : 1}`,
    )
    return c.json(success(comment, '评论已提交，待审核'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '发表评论', 'WARN', error.status, `发表评论失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /tourist/comments/:id/like ----------
touristCommentRoutes.post('/:id/like', async (c) => {
  const ip = getClientIp(c)

  // 1. 限流：同一 IP 1 分钟内最多 30 次
  const decision = commentLikeLimiter.consume(ip)
  c.header('X-RateLimit-Limit', String(decision.limit))
  c.header('X-RateLimit-Remaining', String(decision.remaining))
  if (!decision.allowed) {
    const retryAfter = decision.retryAfterSeconds
    c.header('Retry-After', String(retryAfter))
    return c.json(failure(ErrorCode.TOO_MANY_ATTEMPTS, `点赞过于频繁，请 ${retryAfter} 秒后再试`), 429)
  }

  // 2. 纯函数校验：路径参数必须是正安全整数
  const id = validateCommentId(c.req.param('id'))
  if (!id.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, id.message), 400)
  }

  // 3. 原子自增点赞数
  // 点赞**不写审计日志**：高频操作写库会撑爆日志表，只靠限流兜底
  try {
    const result = await likeComment(id.value, c.env?.articleStore)
    return c.json(success(result, '点赞成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})
