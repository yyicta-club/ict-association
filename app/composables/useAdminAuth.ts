/**
 * 管理员鉴权与当前登录态。
 *
 * - token 存 `useCookie('admin_token')`（SSR 可读）
 * - `login` / `logout` / `ensureProfile` 统一封装后台鉴权流程
 * - 任何接口返回 401 都会清 token 并跳回登录页（由 API 客户端回调本模块）
 */

import type {AdminIdentity, AdminLoginProfile, AdminLoginResult} from '~/types/api'
import {ApiError, apiGet, apiPost, isOnLoginPage, setApiToken, setUnauthorizedHandler} from '~/utils/api'

/** token 的 cookie 名 */
const ADMIN_TOKEN_COOKIE = 'admin_token'

/** 登录时返回的邮箱（`GET /admin/me` 不返回邮箱，这里单独存一份） */
const ADMIN_EMAIL_COOKIE = 'admin_email'

/** cookie 有效期上限（秒）；与后端 JWT_EXPIRES_IN 默认值 7d 对齐 */
const TOKEN_MAX_AGE = 60 * 60 * 24 * 7

export function useAdminAuth() {
    /** token：cookie 是唯一持久化来源，ref 只是它的内存视图 */
    const token = useCookie<string | null>(ADMIN_TOKEN_COOKIE, {
        path: '/',
        sameSite: 'lax',
        maxAge: TOKEN_MAX_AGE
    })

    /** 登录时返回的邮箱（用于后台展示，`/admin/me` 不返回该字段） */
    const emailCookie = useCookie<string | null>(ADMIN_EMAIL_COOKIE, {
        path: '/',
        sameSite: 'lax',
        maxAge: TOKEN_MAX_AGE
    })

    /** 当前登录管理员资料（跨组件共享，避免重复请求） */
    const admin = useState<AdminIdentity | null>('admin:identity', () => null)

    /** 是否已经尝试过拉取资料（避免重复请求） */
    const profileLoaded = useState<boolean>('admin:profile-loaded', () => false)

    /**
     * 登录接口返回的完整资料（含 email）。
     *
     * `GET /admin/me` 只返回 id / username / nickname / role，不含邮箱，
     * 所以这里保留登录时的资料；刷新页面后从邮箱 cookie 兜底恢复。
     */
    const loginProfileState = useState<AdminLoginProfile | null>('admin:login-profile', () => null)

    const loginProfile = computed<AdminLoginProfile | null>(() => {
        if (loginProfileState.value) return loginProfileState.value
        const email = emailCookie.value
        if (!email || !admin.value) return null
        return {
            id: admin.value.id,
            username: admin.value.username,
            nickname: admin.value.nickname,
            email
        }
    })

    /** 登录 / 退出等动作的进行中标记 */
    const pending = ref(false)

    /** 最近一次登录失败的错误文案 */
    const error = ref('')

    /** 是否已登录（只看 token 是否存在） */
    const isAuthenticated = computed(() => Boolean(token.value))

    // 把 cookie 里的 token 同步给 API 客户端
    setApiToken(token.value)

    // 401 统一收敛到登录页
    setUnauthorizedHandler(() => {
        clearSession()
        if (!isOnLoginPage()) {
            void navigateTo('/admin/login')
        }
    })

    /** 清空本地会话（token + 资料） */
    function clearSession(): void {
        token.value = null
        setApiToken(null)
        admin.value = null
        loginProfileState.value = null
        emailCookie.value = null
        profileLoaded.value = true
    }

    /**
     * 让 cookie 的有效期与后端 token 有效期对齐。
     *
     * 只在浏览器端直接改写 cookie（服务端无法在响应外修改 Set-Cookie），
     * 且不超过 7 天上限。
     */
    function syncCookieLifetime(expiresIn: number): void {
        if (!import.meta.client) return
        if (!token.value) return
        const maxAge = Math.max(60, Math.min(expiresIn, TOKEN_MAX_AGE))
        document.cookie = `${encodeURIComponent(ADMIN_TOKEN_COOKIE)}=${encodeURIComponent(token.value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax`
    }

    /**
     * 管理员登录。
     *
     * @returns 是否登录成功（失败时错误文案见 `error`）
     */
    async function login(username: string, password: string): Promise<boolean> {
        pending.value = true
        error.value = ''

        try {
            const result = await apiPost<AdminLoginResult>('/admin/login', {username, password})

            token.value = result.token
            setApiToken(result.token)
            syncCookieLifetime(result.expiresIn)

            admin.value = {
                id: result.admin.id,
                username: result.admin.username,
                nickname: result.admin.nickname,
                role: 'admin'
            }
            loginProfileState.value = result.admin
            emailCookie.value = result.admin.email
            profileLoaded.value = true
            return true
        } catch (err) {
            error.value = err instanceof ApiError ? err.message : '登录失败，请稍后重试'
            return false
        } finally {
            pending.value = false
        }
    }

    /** 退出登录（后端 JWT 无状态，前端清 token 即可） */
    async function logout(): Promise<void> {
        clearSession()
        await navigateTo('/admin/login')
    }

    /**
     * 拉取当前登录管理员资料（`GET /admin/me`）。
     *
     * 已拉取过或没有 token 时直接返回，不发请求。
     */
    async function ensureProfile(): Promise<AdminIdentity | null> {
        if (admin.value) return admin.value
        if (!token.value) {
            profileLoaded.value = true
            return null
        }
        if (profileLoaded.value) return null

        try {
            const me = await apiGet<AdminIdentity>('/admin/me')
            admin.value = me
        } catch (err) {
            if (err instanceof ApiError && err.isUnauthorized) clearSession()
            admin.value = null
        } finally {
            profileLoaded.value = true
        }
        return admin.value
    }

    /** 修改资料后同步本地展示（例如改了用户名） */
    function patchIdentity(patch: Partial<AdminIdentity>): void {
        if (!admin.value) return
        admin.value = {...admin.value, ...patch}
    }

    return {
        token,
        admin,
        loginProfile,
        pending,
        error,
        isAuthenticated,
        login,
        logout,
        clearSession,
        ensureProfile,
        patchIdentity
    }
}
