/**
 * 游客端分类路由：
 * - GET /tourist/categories  全部分类（前台筛选栏数据）
 *
 * 约定：
 * - 公开接口，只读，不需要鉴权，也不写审计日志
 * - 与后台列表**复用同一个服务函数**（listCategories），避免出现第二份查询逻辑
 * - 返回结构与后台完全一致：分类本身不含敏感字段，前台不需要额外裁剪
 * - 列表接口不接受任何查询参数，未知参数一律 400
 */
import { Hono } from 'hono'
import type { Context } from 'hono'
import { listCategories } from '../../services/category.service'
import type { HonoEnv } from '../../types'
import { AppError, ErrorCode, failure, success } from '../../utils/response'
import { parseQueryEntries, validateQueryShape } from '../../utils/validation'

export const touristCategoryRoutes = new Hono<HonoEnv>()

/** 取当前请求的查询字符串（含前导 `?`，没有则为空串） */
function searchOf(c: Context<HonoEnv>): string {
  return new URL(c.req.url).search
}

// ---------- GET /tourist/categories ----------
touristCategoryRoutes.get('/', async (c) => {
  // 1. 纯函数校验：列表不接受任何查询参数
  const shape = validateQueryShape(parseQueryEntries(searchOf(c)), [])
  if (!shape.ok) {
    return c.json(failure(ErrorCode.BAD_REQUEST, shape.message), 400)
  }

  // 2. 与后台列表复用同一个服务函数：排序固定为 sort_order ASC, id ASC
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
