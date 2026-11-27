/**
 * 管理员分类路由：
 * - GET  /admin/category/list     全部分类（不分页）
 * - POST /admin/category/create   创建分类
 * - POST /admin/category/update   部分修改分类
 * - POST /admin/category/delete   删除分类（可把引用转移到其它分类）
 *
 * 约定：
 * - 整组路由统一挂 adminAuth，未登录一律 401
 * - 参数校验在路由层完成（复用 utils/category-validation 的纯函数），
 *   任何校验失败都在触碰业务数据之前就返回 400
 * - 业务异常（AppError）在此转成统一响应体，其余异常交给全局 onError 兜底
 * - 审计日志只记录操作名、分类 id 与变更字段名等元信息，
 *   绝不记录分类名、slug 等用户输入内容
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { adminAuth } from '../../middlewares/auth'
import {
  createCategory,
  deleteCategory,
  listCategories,
  updateCategory,
} from '../../services/category.service'
import type { CreateCategoryInput, UpdateCategoryInput } from '../../services/category.service'
import { recordSystemLog } from '../../services/system-log.service'
import type { HonoEnv } from '../../types'
import {
  parseCreateCategoryRequest,
  parseDeleteCategoryRequest,
  parseUpdateCategoryRequest,
} from '../../utils/category-validation'
import { getClientIp, getRequestPath } from '../../utils/request'
import { AppError, ErrorCode, failure, success } from '../../utils/response'
import { parseQueryEntries, validateQueryShape } from '../../utils/validation'

export const adminCategoryRoutes = new Hono<HonoEnv>()

// 整组接口都要登录后才能操作
adminCategoryRoutes.use('*', adminAuth)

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
 * 详情只允许出现分类 id、排序值、变更字段名等元信息：
 * 绝不写入分类名、slug 等用户输入内容，也不写入完整请求体。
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
      module: 'category',
      operatorId: c.get('admin') ? Number(c.get('admin').sub) : null,
      ip: getClientIp(c),
      requestPath: getRequestPath(c),
      statusCode,
      detail,
    },
    c.env?.articleStore,
  )
}

// ---------- GET /admin/category/list ----------
adminCategoryRoutes.get('/list', async (c) => {
  // 1. 纯函数校验：列表不接受任何查询参数
  const shape = validateQueryShape(parseQueryEntries(searchOf(c)), [])
  if (!shape.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, shape.message), 400)
  }

  // 2. 全部分类，不分页；排序固定为 sort_order ASC, id ASC
  try {
    const categories = await listCategories(c.env?.articleStore)
    return c.json(success(categories, '查询成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/category/create ----------
adminCategoryRoutes.post('/create', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    await writeAuditLog(c, '创建分类', 'WARN', 400, '参数校验失败: 请求体不是合法 JSON')
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰业务数据
  const parsed = parseCreateCategoryRequest(body)
  if (!parsed.ok) {
    await writeAuditLog(c, '创建分类', 'WARN', 400, `参数校验失败: ${parsed.message}`)
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（slug 查重 + 父分类存在性校验 + 落库）
  const input: CreateCategoryInput = parsed.value
  try {
    const category = await createCategory(input, c.env?.articleStore)
    await writeAuditLog(
      c,
      '创建分类',
      'INFO',
      200,
      `创建成功: id=${category.id}, parent_id=${category.parentId ?? '无'}, sort_order=${category.sortOrder}`,
    )
    return c.json(success(category, '创建成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '创建分类', 'WARN', error.status, `创建分类失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/category/update ----------
adminCategoryRoutes.post('/update', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    await writeAuditLog(c, '修改分类', 'WARN', 400, '参数校验失败: 请求体不是合法 JSON')
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰业务数据
  const parsed = parseUpdateCategoryRequest(body)
  if (!parsed.ok) {
    await writeAuditLog(c, '修改分类', 'WARN', 400, `参数校验失败: ${parsed.message}`)
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（只更新请求中提供且真正变化的字段）
  const { id, ...rest } = parsed.value
  const input: UpdateCategoryInput = rest
  try {
    const result = await updateCategory(id, input, c.env?.articleStore)
    await writeAuditLog(
      c,
      '修改分类',
      'INFO',
      200,
      `修改成功: id=${id}, 变更字段: ${result.changedFields.join(', ') || '无'}`,
    )
    return c.json(success(result, '修改成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '修改分类', 'WARN', error.status, `修改分类失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})

// ---------- POST /admin/category/delete ----------
adminCategoryRoutes.post('/delete', async (c) => {
  const body = await readJsonBody(c)
  if (body === null) {
    await writeAuditLog(c, '删除分类', 'WARN', 400, '参数校验失败: 请求体不是合法 JSON')
    return c.json(failure(ErrorCode.BAD_REQUEST, '请求体必须是合法的 JSON'), 400)
  }

  // 1. 纯函数校验：失败时不触碰业务数据
  const parsed = parseDeleteCategoryRequest(body)
  if (!parsed.ok) {
    await writeAuditLog(c, '删除分类', 'WARN', 400, `参数校验失败: ${parsed.message}`)
    return c.json(failure(ErrorCode.BAD_REQUEST, parsed.message), 400)
  }

  // 2. 业务处理（引用统计 / 转移 / 删除）
  const { id, transferToCategoryId } = parsed.value
  try {
    const result = await deleteCategory(
      { id, transferToCategoryId },
      c.env?.articleStore,
    )
    await writeAuditLog(
      c,
      '删除分类',
      'INFO',
      200,
      `删除成功: id=${id}, 转移目标 id=${result.transferredToCategoryId ?? '无'}, 转移文章数=${result.transferredArticles}, 转移子分类数=${result.transferredCategories}`,
    )
    return c.json(success(result, '删除成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      await writeAuditLog(c, '删除分类', 'WARN', error.status, `删除分类失败: ${error.message}`)
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})
