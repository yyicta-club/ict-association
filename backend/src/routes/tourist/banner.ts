/**
 * 游客端轮播图路由：
 * - GET /tourist/banners  首页轮播图列表
 *
 * 安全约定：
 * - 公开接口，只返回已上架（status = 1）且落在上架时间窗内的轮播图
 * - 可见范围与排序由服务端固定，客户端无法覆盖
 * - 不分页：首页轮播数量有限，直接返回数组
 */
import { Hono } from 'hono'
import { listPublicBanners } from '../../services/banner.service'
import type { HonoEnv } from '../../types'
import { AppError, failure, success } from '../../utils/response'

export const touristBannerRoutes = new Hono<HonoEnv>()

// ---------- GET /tourist/banners ----------
touristBannerRoutes.get('/', async (c) => {
  // 只返回已上架且在时间窗内的轮播图，按 sort_order ASC, id ASC 排序
  try {
    const result = await listPublicBanners(c.env?.articleStore)
    return c.json(success(result, '查询成功'), 200)
  } catch (error) {
    if (error instanceof AppError) {
      return c.json(failure(error.code, error.message), error.status)
    }
    throw error
  }
})
