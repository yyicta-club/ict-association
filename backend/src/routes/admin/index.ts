/**
 * /admin 路由组。
 * 后续新增的后台接口都挂在这里，写操作记得挂 adminAuth 中间件。
 */
import { Hono } from 'hono'
import { adminAuth } from '../../middlewares/auth'
import type { HonoEnv } from '../../types'
import { success } from '../../utils/response'
import { adminArticleRoutes } from './article'
import { adminAuthRoutes } from './auth'
import { adminBannerRoutes } from './banner'
import { adminCategoryRoutes } from './category'
import { adminCommentRoutes } from './comment'
import { adminStaticFileRoutes } from './static-file'
import { adminTagRoutes } from './tag'
import { adminUserRoutes } from './user'

export const adminRoutes = new Hono<HonoEnv>()

// POST /admin/login
adminRoutes.route('/', adminAuthRoutes)

// 管理员账户管理
adminRoutes.route('/user', adminUserRoutes)

// 静态资源管理（上传 / 列表 / 软删除 / 恢复）
adminRoutes.route('/static-files', adminStaticFileRoutes)

// 文章管理（创建 / 部分修改 / 软删除）
adminRoutes.route('/article', adminArticleRoutes)

// 文章分类管理（列表 / 新建 / 修改 / 删除）
adminRoutes.route('/category', adminCategoryRoutes)

// 标签管理（列表 / 新建 / 删除；文章标签关联见 /admin/article/tags）
adminRoutes.route('/tag', adminTagRoutes)

// 评论管理（列表 / 详情 / 审核 / 软删除）
adminRoutes.route('/comment', adminCommentRoutes)

// 首页轮播图管理（列表 / 新建 / 修改 / 删除）
adminRoutes.route('/banner', adminBannerRoutes)

// 受保护接口示例：校验 token 是否有效
adminRoutes.get('/me', adminAuth, (c) => {
  const admin = c.get('admin')
  return c.json(
    success(
      {
        id: Number(admin.sub),
        username: admin.username,
        nickname: admin.nickname,
        role: admin.role,
      },
      '当前登录管理员',
    ),
  )
})
