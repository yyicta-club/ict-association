<script setup lang="ts">
import type {AdminCommentDetail, AdminCommentItem, MessageStatus, Paged} from '~/types/api'
import {T} from '~/data/texts'
import {ApiError, apiGet, apiPost} from '~/utils/api'
import {formatDateTime, formatNumber} from '~/utils/format'
import {renderMarkdown} from '~/utils/markdown'

definePageMeta({layout: 'admin', middleware: 'admin'})

useHead({title: T.admin.messages.seoTitle})

const {push} = useToast()

/** 头像底色（按 id 取模，保证同一条留言颜色稳定） */
const AVATAR_COLORS = ['#c5d7ad', '#a6c6e5', '#e4b397', '#c5b6e9', '#9ca2c2', '#b6a594'] as const

/** 模板占位符替换：把 `{name}` 换成实际值 */
function fmt(template: string, vars: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match))
}

/** 统一取后端返回的错误文案 */
function errorText(error: unknown): string {
    if (error instanceof ApiError) return error.message
    if (error instanceof Error && error.message) return error.message
    return T.errors.unknown
}

/* ============================ 筛选条件 ============================ */

/** 状态筛选；空串表示"全部" */
const statusValue = ref('')
const page = ref(1)
const pageSize = ref(20)

const statusFilter = computed(() => (statusValue.value === '' ? null : Number(statusValue.value) as MessageStatus))

const tabs: {value: string, label: string}[] = [
    {value: '', label: T.admin.messages.tabs.all},
    {value: '0', label: T.admin.messages.tabs.pending},
    {value: '1', label: T.admin.messages.tabs.approved},
    {value: '2', label: T.admin.messages.tabs.rejected}
]

/** 状态变化后回到第一页（同步 flush，保证只发一次请求） */
watch(statusValue, () => {
    if (page.value !== 1) page.value = 1
}, {flush: 'sync'})

/* ============================ 列表数据 ============================ */

const LIST_KEY = 'admin:messages-list'

/** 捕获后端错误文案（useAsyncData 会把异常包装成 NuxtError，这里自己留一份原文） */
const lastError = ref('')

const {data: list, pending, error: listError, refresh} = await useAsyncData(
    LIST_KEY,
    async () => {
        lastError.value = ''
        try {
            return await apiGet<Paged<AdminCommentItem>>('/admin/comment/list', {
                status: statusFilter.value,
                page: page.value,
                pageSize: pageSize.value
            })
        } catch (err) {
            lastError.value = errorText(err)
            throw err
        }
    },
    {watch: [statusValue, page]}
)

const items = computed(() => list.value?.items ?? [])
const total = computed(() => list.value?.total ?? 0)
const totalPages = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))
const pageNumbers = computed(() => {
    const start = Math.max(1, page.value - 2)
    const end = Math.min(totalPages.value, start + 4)
    const pages: number[] = []
    for (let i = start; i <= end; i += 1) pages.push(i)
    return pages
})
const hasFilters = computed(() => statusValue.value !== '')
const errorMessage = computed(() => {
    if (lastError.value) return lastError.value
    return listError.value ? errorText(listError.value) : ''
})

/** 重新拉取列表；当前页被清空时回退一页 */
async function reload(): Promise<void> {
    await refresh()
    if (!items.value.length && page.value > 1) page.value -= 1
}

/**
 * 页面再次进入时强制刷新一次。
 *
 * `useAsyncData` 会按 key 缓存结果，客户端二次进入本页时不会自动重新请求。
 */
const visited = useState<boolean>('admin:messages-visited', () => false)
onMounted(() => {
    if (visited.value) {
        void refresh()
    } else {
        visited.value = true
    }
})

function goPage(target: number): void {
    if (target < 1 || target > totalPages.value || target === page.value) return
    page.value = target
}

/* ============================ 展开 / 收起 ============================ */

const expanded = ref<number[]>([])

function toggleExpand(id: number): void {
    expanded.value = expanded.value.includes(id)
        ? expanded.value.filter(item => item !== id)
        : [...expanded.value, id]
}

/* ============================ 详情抽屉 ============================ */

const detailOpen = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const detail = ref<AdminCommentDetail | null>(null)

/** 邮箱与 IP 只在详情接口里可见，列表不展示 */
async function openDetail(id: number): Promise<void> {
    detail.value = null
    detailError.value = ''
    detailOpen.value = true
    detailLoading.value = true

    try {
        detail.value = await apiGet<AdminCommentDetail>('/admin/comment/detail', {id})
    } catch (err) {
        detailError.value = errorText(err)
        push({type: 'error', title: detailError.value})
    } finally {
        detailLoading.value = false
    }
}

/* ============================ 审核 / 删除 ============================ */

/** 审核：status 只接受 1（通过）或 2（驳回） */
async function audit(id: number, status: 1 | 2): Promise<void> {
    try {
        await apiPost('/admin/comment/audit', {id, status})
        push({
            type: 'success',
            title: status === 1 ? T.admin.messages.toast.approved : T.admin.messages.toast.rejected
        })
        await reload()
    } catch (err) {
        push({type: 'error', title: errorText(err)})
    }
}

async function removeMessage(id: number): Promise<void> {
    if (!confirm(T.admin.messages.deleteConfirm)) return

    try {
        await apiPost('/admin/comment/delete', {id})
        push({type: 'success', title: T.admin.messages.toast.removed})
        expanded.value = expanded.value.filter(item => item !== id)
        await reload()
    } catch (err) {
        push({type: 'error', title: errorText(err)})
    }
}

/* ============================ 展示辅助 ============================ */

function avatarColor(message: AdminCommentItem): string {
    return AVATAR_COLORS[message.id % AVATAR_COLORS.length] ?? '#c5d7ad'
}

function articleTitle(message: AdminCommentItem): string {
    return message.articleTitle ?? T.admin.messages.articleUnknown
}
</script>

<template>
  <div>
    <header class="admin-page-head">
      <div>
        <p class="eyebrow">
          <span class="section-number">03</span>
          <span class="mono">MESSAGES</span>
        </p>
        <h1>{{ T.admin.messages.title }}</h1>
        <p>{{ T.admin.messages.description }}</p>
      </div>
    </header>

    <div class="admin-toolbar">
      <div class="admin-filter-chips">
        <button v-for="tab in tabs" :key="tab.value" class="admin-chip"
                :class="{'is-active': statusValue === tab.value}" type="button" @click="statusValue = tab.value">
          {{ tab.label }}
        </button>
      </div>
      <span class="admin-toolbar-spacer"/>
      <span class="mono muted">{{ total }} {{ T.common.unit }}</span>
    </div>

    <article class="admin-panel">
      <div v-if="pending" class="admin-empty">
        <span class="admin-spinner"/>
        <strong>{{ T.common.loading }}</strong>
      </div>

      <div v-else-if="listError" class="admin-empty">
        <AdminIcon name="alert" :size="34"/>
        <strong>{{ T.admin.messages.errorTitle }}</strong>
        <p>{{ errorMessage || T.admin.messages.errorHint }}</p>
        <button class="admin-btn is-sm" type="button" style="margin-top: 16px" @click="reload">
          {{ T.common.retry }}
        </button>
      </div>

      <div v-else-if="!items.length" class="admin-empty">
        <AdminIcon name="inbox" :size="34"/>
        <strong>{{ hasFilters ? T.admin.messages.emptyTitle : T.admin.messages.noDataTitle }}</strong>
        <p>{{ hasFilters ? T.admin.messages.emptyHint : T.admin.messages.noDataHint }}</p>
      </div>

      <div v-else>
        <div v-for="message in items" :key="message.id" class="admin-message"
             :class="{'is-expanded': expanded.includes(message.id)}">
          <span class="admin-avatar is-square" :style="{background: avatarColor(message)}">
            {{ message.username.slice(0, 1) }}
          </span>

          <div class="admin-message-body">
            <div class="admin-message-top">
              <strong>{{ message.username }}</strong>
              <span class="admin-message-time">{{ formatDateTime(message.createdAt) }}</span>
              <AdminStatusBadge :status="message.status" kind="message"/>
            </div>

            <p class="admin-message-meta">
              <span>{{ T.admin.messages.article }}：{{ articleTitle(message) }}</span>
              <span>{{ T.admin.messages.likes }}：{{ formatNumber(message.likeCount) }}</span>
            </p>

            <div class="admin-message-text">
              <div class="admin-message-md" v-html="renderMarkdown(message.content)"/>
            </div>

            <div class="admin-message-actions">
              <button class="admin-btn is-sm" type="button" @click="openDetail(message.id)">
                <AdminIcon name="info" :size="13"/>
                {{ T.admin.messages.detail }}
              </button>
              <button v-if="message.status !== 1" class="admin-btn is-sm is-primary" type="button"
                      @click="audit(message.id, 1)">
                <AdminIcon name="check" :size="13"/>
                {{ T.admin.messages.approve }}
              </button>
              <button v-if="message.status !== 2" class="admin-btn is-sm" type="button"
                      @click="audit(message.id, 2)">
                <AdminIcon name="close" :size="13"/>
                {{ T.admin.messages.reject }}
              </button>
              <button class="admin-btn is-sm is-danger" type="button" @click="removeMessage(message.id)">
                <AdminIcon name="trash" :size="13"/>
                {{ T.admin.messages.remove }}
              </button>
            </div>
          </div>

          <button class="admin-row-btn" type="button"
                  :aria-label="expanded.includes(message.id) ? T.admin.messages.collapseLabel : T.admin.messages.expandLabel"
                  @click="toggleExpand(message.id)">
            <AdminIcon name="chevron" :size="14" style="transform: rotate(90deg)"/>
          </button>
        </div>

        <footer class="admin-table-foot">
          <span class="mono muted">{{ fmt(T.common.listSummary, {count: total, page, pages: totalPages}) }}</span>
          <div class="admin-pagination">
            <button class="admin-page-btn" type="button" :disabled="page <= 1" @click="goPage(page - 1)">‹</button>
            <button v-for="item in pageNumbers" :key="item" class="admin-page-btn" type="button"
                    :class="{'is-active': item === page}" @click="goPage(item)">{{ item }}</button>
            <button class="admin-page-btn" type="button" :disabled="page >= totalPages" @click="goPage(page + 1)">›</button>
          </div>
        </footer>
      </div>
    </article>

    <AdminSlideOver v-model="detailOpen" :title="T.admin.messages.detailTitle"
                    :description="T.admin.messages.emailOnlyInDetail">
      <div v-if="detailLoading" class="admin-empty">
        <span class="admin-spinner"/>
        <strong>{{ T.common.loading }}</strong>
      </div>

      <div v-else-if="detailError" class="admin-empty">
        <AdminIcon name="alert" :size="34"/>
        <strong>{{ T.admin.messages.detailErrorTitle }}</strong>
        <p>{{ detailError }}</p>
      </div>

      <div v-else-if="detail" class="admin-detail">
        <div class="admin-form-row">
          <div class="admin-form-label">
            <strong>{{ T.admin.messages.userLabel }}</strong>
          </div>
          <div class="admin-readonly">{{ detail.username }}</div>
        </div>

        <div class="admin-form-row">
          <div class="admin-form-label">
            <strong>{{ T.admin.messages.article }}</strong>
          </div>
          <div class="admin-readonly">{{ detail.articleTitle ?? T.admin.messages.articleUnknown }}</div>
        </div>

        <div class="admin-form-row">
          <div class="admin-form-label">
            <strong>{{ T.admin.messages.emailLabel }}</strong>
            <small>{{ T.admin.messages.emailOnlyInDetail }}</small>
          </div>
          <div class="admin-readonly">{{ detail.email ?? '—' }}</div>
        </div>

        <div class="admin-form-row">
          <div class="admin-form-label">
            <strong>{{ T.admin.messages.ipLabel }}</strong>
          </div>
          <div class="admin-readonly mono">{{ detail.ip }}</div>
        </div>

        <div class="admin-form-row">
          <div class="admin-form-label">
            <strong>{{ T.admin.messages.time }}</strong>
          </div>
          <div class="admin-readonly mono">{{ formatDateTime(detail.createdAt) }}</div>
        </div>

        <div class="admin-form-row">
          <div class="admin-form-label">
            <strong>{{ T.admin.messages.likes }}</strong>
          </div>
          <div class="admin-readonly mono">{{ formatNumber(detail.likeCount) }}</div>
        </div>

        <div class="admin-form-row">
          <div class="admin-form-label">
            <strong>{{ T.admin.messages.contentLabel }}</strong>
          </div>
          <div class="admin-message-md is-full" v-html="renderMarkdown(detail.content)"/>
        </div>
      </div>

      <template #footer>
        <button class="admin-btn" type="button" @click="detailOpen = false">{{ T.common.close }}</button>
      </template>
    </AdminSlideOver>
  </div>
</template>

<style scoped>
/* 留言正文由 Markdown 渲染：外层改为普通块，行数截断交给 .admin-message-md */
.admin-message-text {
    display: block
}

/* 留言正文由 Markdown 渲染，块级元素需要自己收边距 */
.admin-message-md {
    font-size: 12.5px;
    line-height: 1.85;
    color: #b0b8a4;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden
}

.admin-message-md :deep(p) {
    margin: 0 0 6px
}

.admin-message-md :deep(p:last-child) {
    margin-bottom: 0
}

.admin-message-md :deep(a) {
    color: var(--admin-blue);
    text-decoration: underline
}

.admin-message-md :deep(code) {
    font-family: var(--mono);
    font-size: 11px
}

.admin-message-md :deep(pre) {
    font-family: var(--mono);
    font-size: 11.5px;
    background: #171a13;
    border: 1px solid var(--line);
    border-radius: 3px;
    padding: 10px 12px;
    overflow-x: auto
}

/* 展开后显示完整正文 */
.admin-message.is-expanded .admin-message-md {
    display: block;
    -webkit-line-clamp: unset;
    color: #c3cabb
}

/* 详情抽屉里的正文不截断 */
.admin-message-md.is-full {
    display: block;
    -webkit-line-clamp: unset;
    overflow: visible
}

/* 操作按钮常驻可见，便于直接审核 */
.admin-message-actions {
    max-height: none;
    opacity: 1
}

.admin-message-meta {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
    font-size: 10.5px;
    color: var(--subtle);
    margin-top: 6px
}

.admin-readonly {
    font-size: 12.5px;
    color: var(--ink);
    word-break: break-all
}
</style>
