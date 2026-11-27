/**
 * 后端接口 DTO 类型定义。
 *
 * 约定（与 backend/ 的 `{code, message, data}` 响应体一一对应）：
 * - 字段名保持后端驼峰命名，不做二次转换，避免出现两套映射规则
 * - 列表接口统一返回 `{items, total, page, pageSize}`
 * - 枚举值与后端常量一致：文章状态 0/1/2、留言状态 0/1/2
 */

/** 统一响应包裹 */
export interface ApiResponse<T> {
    code: number
    message: string
    data: T
}

/** 统一分页结果 */
export interface Paged<T> {
    items: T[]
    total: number
    page: number
    pageSize: number
}

/* ============================ 枚举 ============================ */

/** 文章状态：0 草稿 / 1 已发布 / 2 已下架 */
export type PostStatus = 0 | 1 | 2

/** 留言状态：0 待审核 / 1 已通过 / 2 已驳回（删除即置 2） */
export type MessageStatus = 0 | 1 | 2

/** 文章状态 -> 中文文案 */
export const POST_STATUS_LABEL: Record<PostStatus, string> = {
    0: '草稿',
    1: '已发布',
    2: '已下架'
}

/** 留言状态 -> 中文文案 */
export const MESSAGE_STATUS_LABEL: Record<MessageStatus, string> = {
    0: '待审核',
    1: '已通过',
    2: '已驳回'
}

/* ============================ 基础资源 ============================ */

/** 分类（前后台共用同一结构） */
export interface CategoryItem {
    id: number
    name: string
    slug: string
    /** null 表示顶级分类 */
    parentId: number | null
    sortOrder: number
    createdAt: string
}

/** 图片资源精简信息（不暴露磁盘绝对路径） */
export interface AssetBrief {
    id: number
    /** 存储相对路径，如 article/2f1c....png */
    path: string
    /** 对外访问地址；未接 CDN 时为 null */
    url: string | null
}

/* ============================ 文章 ============================ */

/** 文章列表项（元数据 + 分类 / 封面，不含正文） */
export interface ArticleListItem {
    id: number
    title: string
    slug: string
    summary: string | null
    coverAssetId: number | null
    categoryId: number | null
    status: PostStatus
    isTop: boolean
    viewCount: number
    publishedAt: string | null
    createdAt: string
    updatedAt: string
    deletedAt: string | null
    category: {
        id: number
        name: string
        slug: string
    } | null
    cover: AssetBrief | null
}

/** 文章详情：列表项 + 原始 Markdown 正文 */
export interface ArticleDetail extends ArticleListItem {
    content: string
}

/** 创建文章的请求体 */
export interface CreateArticlePayload {
    title: string
    slug: string
    content: string
    summary?: string | null
    cover_asset_id?: number | null
    category_id?: number | null
    status?: PostStatus
    is_top?: boolean
}

/** 修改文章的请求体（字段缺省表示不修改） */
export interface UpdateArticlePayload {
    id: number
    title?: string
    slug?: string
    content?: string
    summary?: string | null
    cover_asset_id?: number | null
    category_id?: number | null
    status?: PostStatus
    is_top?: boolean
}

/* ============================ 评论 / 留言 ============================ */

/** 楼层评论项（前台公开视图，不含 email / ip） */
export interface CommentFloorItem {
    id: number
    articleId: number
    parentId: number | null
    rootId: number | null
    username: string
    content: string
    likeCount: number
    createdAt: string
    /** 该楼层的回复（回复的回复也平铺在同一楼层下） */
    replies: CommentFloorItem[]
}

/** 发表评论后的返回体（不含 email / ip） */
export interface CreatedComment {
    id: number
    articleId: number
    parentId: number | null
    rootId: number | null
    username: string
    content: string
    status: MessageStatus
    likeCount: number
    createdAt: string
}

/** 后台留言列表项（含正文供审阅，不含 email） */
export interface AdminCommentItem {
    id: number
    articleId: number
    /** 文章标题；文章被删时为 null */
    articleTitle: string | null
    parentId: number | null
    rootId: number | null
    username: string
    content: string
    status: MessageStatus
    likeCount: number
    createdAt: string
}

/** 后台留言详情（含 email 与 ip，仅后台可见） */
export interface AdminCommentDetail extends AdminCommentItem {
    email: string | null
    ip: string
}

/* ============================ 轮播图 ============================ */

/** 首页轮播图元素 */
export interface BannerItem {
    id: number
    title: string
    image: AssetBrief | null
    linkUrl: string | null
    sortOrder: number
    /** 1 上架 / 0 下架 */
    status: number
    startAt: string | null
    endAt: string | null
    createdAt: string
}

/* ============================ 管理员 ============================ */

/** 登录返回的管理员资料 */
export interface AdminLoginProfile {
    id: number
    username: string
    nickname: string | null
    email: string | null
}

/** `GET /admin/me` 返回的当前登录管理员 */
export interface AdminIdentity {
    id: number
    username: string
    nickname: string | null
    role: string | null
}

/** 登录接口的完整响应 */
export interface AdminLoginResult {
    token: string
    /** token 有效期（秒） */
    expiresIn: number
    admin: AdminLoginProfile
}

/** 修改管理员资料的结果 */
export interface AdminSettingsResult {
    id: number
    username: string
    email: string | null
    changedFields: string[]
}

/** 创建管理员的结果 */
export interface CreateAdminResult {
    id: number
    username: string
    email: string | null
}
