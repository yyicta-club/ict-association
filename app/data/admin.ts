/**
 * 后台共享类型（过渡层）。
 *
 * - 真实的 DTO 一律以 `~/types/api` 为准（与后端 `{code, message, data}` 一一对应）
 * - 本文件只做 re-export，**不再保留任何 mock 数据常量**
 * - 后台页面请直接 `import type {...} from '~/types/api'`
 */

import type {AdminCommentItem, ArticleListItem, PostStatus} from '~/types/api'

export type {
    AdminCommentDetail,
    AdminCommentItem,
    AdminIdentity,
    AdminLoginProfile,
    AdminLoginResult,
    AdminSettingsResult,
    ArticleDetail,
    ArticleListItem,
    CategoryItem,
    CreateAdminResult,
    MessageStatus,
    PostStatus
} from '~/types/api'

export {MESSAGE_STATUS_LABEL, POST_STATUS_LABEL} from '~/types/api'

/** 后台文章列表项（与后端文章列表结构一致） */
export type AdminPost = ArticleListItem

/** 后台留言列表项（与后端留言列表结构一致） */
export type AdminMessage = AdminCommentItem

/**
 * 通知条目。
 *
 * `GET /admin/notifications/list` 后端尚未实现，这里只保留结构占位，
 * 等待接口上线后再补充真实字段。
 */
export interface AdminNotification {
    id: number
    title: string
    time: string
    unread: boolean
}

/**
 * 站点设置。
 *
 * `GET/POST /admin/settings` 后端尚未实现，站点设置页目前只做只读占位。
 */
export interface SiteSettings {
    siteName: string
    tagline: string
    description: string
    icp: string
    email: string
    qqGroup: string
    dmSpace: string
    announcement: boolean
    messageReview: boolean
    defaultPostStatus: PostStatus
}
