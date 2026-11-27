/**
 * 统一 API 客户端。
 *
 * 职责：
 * - 封装 `$fetch`，解包后端统一响应体 `{code, message, data}`
 * - 归一化错误：业务码非 0 / HTTP 非 2xx 一律转成 `ApiError`
 * - 自动注入 `Authorization: Bearer <token>`
 * - 401 清 token 并跳转登录页；429 读取 `Retry-After` 给出限流提示
 * - 提供 `assetUrl()` 统一处理图片资源地址
 *
 * 约定：baseURL 取 `runtimeConfig.public.apiBase`（默认 `http://127.0.0.1:8787`）。
 */

import type {ApiResponse} from '~/types/api'

/** 后端默认监听端口（backend/ 的 PORT 默认值） */
const DEFAULT_API_BASE = 'http://127.0.0.1:8787'

/** 业务错误码（与 backend/src/utils/response.ts 保持一致） */
export const API_ERROR_CODE = {
    /** 成功 */
    SUCCESS: 0,
    /** 参数错误 / 接口不存在 */
    BAD_REQUEST: 40000,
    /** 未登录或登录已过期 */
    UNAUTHORIZED: 40100,
    /** 用户名或密码错误 */
    INVALID_CREDENTIALS: 40101,
    /** 无权限 */
    FORBIDDEN: 40300,
    /** 账号已被禁用 */
    ACCOUNT_DISABLED: 40301,
    /** 尝试次数过多 */
    TOO_MANY_ATTEMPTS: 42900,
    /** 服务器内部错误 */
    INTERNAL_ERROR: 50000
} as const

/** 业务异常：携带后端业务码、HTTP 状态码与限流等待秒数 */
export class ApiError extends Error {
    readonly code: number
    readonly status: number
    /** 429 时的 `Retry-After` 秒数 */
    readonly retryAfter: number | null

    constructor(message: string, code: number, status: number, retryAfter: number | null = null) {
        super(message)
        this.name = 'ApiError'
        this.code = code
        this.status = status
        this.retryAfter = retryAfter
    }

    /** 是否为未登录 / 登录已过期 */
    get isUnauthorized(): boolean {
        return this.status === 401 || this.code === API_ERROR_CODE.UNAUTHORIZED
    }

    /** 是否为限流 */
    get isRateLimited(): boolean {
        return this.status === 429 || this.code === API_ERROR_CODE.TOO_MANY_ATTEMPTS
    }
}

/* ============================ token 管理 ============================ */

/**
 * 模块级 token 副本。
 *
 * `useAdminAuth` 负责把 cookie 里的 token 同步到这里，
 * 这样 API 客户端在任意调用时机（事件回调、异步回调）都能拿到 token，
 * 不依赖 Nuxt 上下文是否仍然可用。
 */
let apiToken: string | null = null

/** 同步当前登录 token */
export function setApiToken(token: string | null): void {
    apiToken = token
}

/** 读取当前登录 token */
export function getApiToken(): string | null {
    if (apiToken) return apiToken
    if (import.meta.client) return readDocumentCookie('admin_token')
    return null
}

/** 从 document.cookie 读取指定 cookie（浏览器端兜底） */
function readDocumentCookie(name: string): string | null {
    if (typeof document === 'undefined') return null
    const prefix = `${encodeURIComponent(name)}=`
    for (const part of document.cookie.split(';')) {
        const item = part.trim()
        if (!item.startsWith(prefix)) continue
        try {
            return decodeURIComponent(item.slice(prefix.length))
        } catch {
            return item.slice(prefix.length)
        }
    }
    return null
}

/* ============================ 配置 ============================ */

/** 读取 public runtimeConfig；非 Nuxt 上下文时回退到构建期环境变量 */
function publicConfig(): {apiBase: string, staticBase: string} {
    try {
        const config = useRuntimeConfig()
        const pub = config?.public
        if (pub?.apiBase) {
            return {
                apiBase: String(pub.apiBase),
                staticBase: pub.staticBase ? String(pub.staticBase) : ''
            }
        }
    } catch {
        // 非 Nuxt 上下文（例如纯 Node 环境调用）：回退到环境变量
    }
    const env = (import.meta.env ?? {}) as Record<string, string | undefined>
    return {
        apiBase: env.NUXT_PUBLIC_API_BASE || DEFAULT_API_BASE,
        staticBase: env.NUXT_PUBLIC_STATIC_BASE || ''
    }
}

/* ============================ 错误归一化 ============================ */

/** 把 ofetch / 未知异常统一转成 `ApiError` */
function normalizeError(error: unknown): ApiError {
    if (error instanceof ApiError) return error

    const candidate = error as {
        data?: {code?: number, message?: string} | null
        response?: {status?: number, headers?: Headers}
        status?: number
        statusCode?: number
        message?: string
    }

    const body = candidate?.data
    const response = candidate?.response
    const status = response?.status ?? candidate?.status ?? candidate?.statusCode ?? 500
    const code = typeof body?.code === 'number' ? body.code : status * 100
    const message = body?.message || candidate?.message || '请求失败，请稍后重试'

    let retryAfter: number | null = null
    const header = response?.headers?.get?.('Retry-After')
    if (header) {
        const parsed = Number(header)
        if (Number.isFinite(parsed)) retryAfter = parsed
    }

    return new ApiError(message, code, status, retryAfter)
}

/* ============================ 请求 ============================ */

export interface ApiRequestOptions {
    /** 查询参数；值为 null / undefined 的键会被剔除 */
    query?: Record<string, unknown>
    /** JSON 请求体 */
    body?: unknown
    /** 额外的请求头 */
    headers?: Record<string, string>
}

/** 过滤掉空值查询参数，避免把 `?keyword=undefined` 发给后端 */
function cleanQuery(query?: Record<string, unknown>): Record<string, unknown> | undefined {
    if (!query) return undefined
    const result: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === '') continue
        result[key] = value
    }
    return Object.keys(result).length > 0 ? result : undefined
}

/**
 * 发起一次 API 请求并解包 `data`。
 *
 * - 后端业务码非 0 时抛 `ApiError`（携带业务 code 与 message）
 * - HTTP 非 2xx 时同样归一化成 `ApiError`
 */
async function request<T>(
    method: 'GET' | 'POST',
    path: string,
    options: ApiRequestOptions = {}
): Promise<T> {
    const {apiBase} = publicConfig()
    const headers: Record<string, string> = {...options.headers}

    const token = getApiToken()
    if (token) headers.Authorization = `Bearer ${token}`

    try {
        const raw = await $fetch<ApiResponse<T>>(path, {
            baseURL: apiBase,
            method,
            query: cleanQuery(options.query),
            body: options.body as Record<string, unknown> | undefined,
            headers
        })

        // 后端统一包裹 `{code, message, data}`；code 非 0 即业务失败
        if (raw && typeof raw === 'object' && 'code' in raw) {
            if (raw.code !== API_ERROR_CODE.SUCCESS) {
                throw new ApiError(raw.message || '请求失败，请稍后重试', raw.code, 200)
            }
            return raw.data
        }
        return raw as unknown as T
    } catch (error) {
        const apiError = normalizeError(error)
        // 用户名或密码错误同样是 401，但属于登录表单的业务反馈，不触发跳登录页
        if (apiError.isUnauthorized && apiError.code !== API_ERROR_CODE.INVALID_CREDENTIALS) {
            handleUnauthorized()
        }
        throw apiError
    }
}

/** GET 请求 */
export function apiGet<T>(path: string, query?: Record<string, unknown>): Promise<T> {
    return request<T>('GET', path, {query})
}

/** POST 请求 */
export function apiPost<T>(path: string, body?: unknown): Promise<T> {
    return request<T>('POST', path, {body})
}

/**
 * 401 处理：清掉本地 token，并跳转到登录页。
 *
 * 放在 `utils/api.ts` 而不是路由中间件里，保证任何一次接口调用
 * 触发 401 时都能统一收敛到登录页，而不是每个页面各写一遍。
 */
let unauthorizedHandler: (() => void) | null = null

/** 注册 401 处理器（由 `useAdminAuth` 注入，避免 utils 反向依赖 composable） */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
    unauthorizedHandler = handler
}

function handleUnauthorized(): void {
    setApiToken(null)
    unauthorizedHandler?.()
}

/** 读取当前路由路径；非 Nuxt 上下文时返回空串 */
function currentPath(): string {
    try {
        return useRoute().path
    } catch {
        return ''
    }
}

/** 供鉴权模块判断"是否已经在登录页" */
export function isOnLoginPage(): boolean {
    return currentPath() === '/admin/login'
}

/* ============================ 资源地址 ============================ */

/**
 * 拼接图片资源可访问地址。
 *
 * 优先级：
 * 1. 后端直接给了对外地址（`url`）→ 直接用
 * 2. 用 `NUXT_PUBLIC_STATIC_BASE` + 存储相对路径（`path`）拼出来
 * 3. 都没有 → 返回空串，由调用方回退到既有无图占位样式
 */
export function assetUrl(asset: {url: string | null, path: string} | null | undefined): string {
    if (!asset) return ''
    if (asset.url) return asset.url
    if (!asset.path) return ''

    const {staticBase} = publicConfig()
    if (!staticBase) return ''

    const base = staticBase.replace(/\/+$/, '')
    const path = asset.path.replace(/^\/+/, '')
    return path ? `${base}/${path}` : ''
}
