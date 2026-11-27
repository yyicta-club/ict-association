/**
 * 后台路由鉴权守卫。
 *
 * 规则：
 * - 只作用于 `/admin/*`（登录页除外）
 * - 没有 token → 跳转登录页，并带上 `redirect` 便于登录后回跳
 * - 有 token 但拿不到当前管理员资料（token 失效 / 被禁用）→ 清会话并跳登录页
 *
 * 用法：`definePageMeta({layout: 'admin', middleware: 'admin'})`
 */
export default defineNuxtRouteMiddleware(async (to) => {
    if (!to.path.startsWith('/admin') || to.path === '/admin/login') return

    const {token, ensureProfile} = useAdminAuth()

    if (!token.value) {
        return navigateTo({path: '/admin/login', query: {redirect: to.fullPath}})
    }

    const profile = await ensureProfile()
    if (!profile) {
        return navigateTo({path: '/admin/login', query: {redirect: to.fullPath}})
    }
})
