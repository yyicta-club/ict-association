/**
 * /tourist 路由组（游客端公开接口）。
 * 后续的评论、分类、轮播图等接口都在这里扩展。
 */
import { Hono } from 'hono'
import type { HonoEnv } from '../../types'
import { success } from '../../utils/response'
import { touristArticleRoutes } from './article'
import { touristBannerRoutes } from './banner'
import { touristCategoryRoutes } from './category'
import { touristCommentRoutes } from './comment'
import { touristStaticFileRoutes } from './static-file'

export const touristRoutes = new Hono<HonoEnv>()

touristRoutes.get('/', (c) => c.json(success({ module: 'tourist', status: 'ready' }, '游客端接口占位')))

touristRoutes.get('/ping', (c) => c.json(success({ pong: true }, 'pong')))

// 静态资源上传（公开入口，只允许评论配图）
touristRoutes.route('/static-files', touristStaticFileRoutes)

// 文章列表与详情（公开入口，只返回已发布且未删除的文章）
touristRoutes.route('/articles', touristArticleRoutes)

// 前台分类筛选栏数据（公开入口）
touristRoutes.route('/categories', touristCategoryRoutes)

// 游客评论（发表 / 按楼层查询 / 点赞，公开入口）
touristRoutes.route('/comments', touristCommentRoutes)

// 首页轮播图（公开入口，按上架状态与时间窗过滤）
touristRoutes.route('/banners', touristBannerRoutes)
