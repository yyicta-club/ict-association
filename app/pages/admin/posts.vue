<script setup lang="ts">
import type {ArticleDetail, ArticleListItem, CategoryItem, Paged, PostStatus} from '~/types/api'
import {T} from '~/data/texts'
import {ApiError, apiGet, apiPost, assetUrl} from '~/utils/api'
import {formatDate, formatNumber} from '~/utils/format'

definePageMeta({layout: 'admin', middleware: 'admin'})

useHead({title: T.admin.posts.seoTitle})

const {push} = useToast()

/** slug 规则与后端保持一致：小写字母、数字，单个连字符分隔 */
const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** 批量删除上限（后端限制 1~100） */
const BATCH_LIMIT = 100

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

/** 关键词输入框（300ms 防抖后才会真正参与请求） */
const keywordInput = ref('')
/** 实际参与请求的关键词 */
const keyword = ref('')
/** 分类筛选；空串表示"全部分类" */
const categoryValue = ref('')
/** 状态筛选；空串表示"全部状态" */
const statusValue = ref('')
const page = ref(1)
const pageSize = ref(20)

const statusOptions: {value: PostStatus, label: string}[] = [
    {value: 0, label: T.admin.posts.status.draft},
    {value: 1, label: T.admin.posts.status.published},
    {value: 2, label: T.admin.posts.status.offline}
]

/** 工具栏里的状态筛选（chip 形式，空串表示"全部状态"） */
const statusChips: {value: string, label: string}[] = [
    {value: '', label: T.admin.posts.statusAll},
    {value: '0', label: T.admin.posts.status.draft},
    {value: '1', label: T.admin.posts.status.published},
    {value: '2', label: T.admin.posts.status.offline}
]

const categoryId = computed(() => (categoryValue.value === '' ? null : Number(categoryValue.value)))
const statusFilter = computed(() => (statusValue.value === '' ? null : Number(statusValue.value) as PostStatus))

/** 关键词防抖：300ms 内的输入只发最后一次 */
let keywordTimer: ReturnType<typeof setTimeout> | undefined
watch(keywordInput, (value) => {
    if (keywordTimer) clearTimeout(keywordTimer)
    keywordTimer = setTimeout(() => {
        keyword.value = value.trim()
    }, 300)
})
onUnmounted(() => {
    if (keywordTimer) clearTimeout(keywordTimer)
})

/**
 * 筛选条件变化后回到第一页。
 *
 * 用同步 flush，保证在列表请求的 watch 之前就把页码复位，
 * 避免"改关键词 + 复位页码"触发两次请求。
 */
watch([keyword, categoryValue, statusValue], () => {
    if (page.value !== 1) page.value = 1
}, {flush: 'sync'})

/* ============================ 列表数据 ============================ */

/** 分类下拉：后端返回裸数组 */
const {data: categories} = await useAsyncData(
    'admin:post-categories',
    () => apiGet<CategoryItem[]>('/admin/category/list')
)

/** 列表请求 key：固定 key + watch，筛选变化时只发一次请求 */
const LIST_KEY = 'admin:posts-list'

/** 捕获后端错误文案（useAsyncData 会把异常包装成 NuxtError，这里自己留一份原文） */
const lastError = ref('')

const {data: list, pending, error: listError, refresh} = await useAsyncData(
    LIST_KEY,
    async () => {
        lastError.value = ''
        try {
            return await apiGet<Paged<ArticleListItem>>('/admin/article/list', {
                keyword: keyword.value,
                category_id: categoryId.value,
                status: statusFilter.value,
                page: page.value,
                pageSize: pageSize.value
            })
        } catch (err) {
            lastError.value = errorText(err)
            throw err
        }
    },
    {watch: [keyword, categoryValue, statusValue, page]}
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
const hasFilters = computed(() => {
    return Boolean(keyword.value) || categoryValue.value !== '' || statusValue.value !== ''
})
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
 * `useAsyncData` 会按 key 缓存结果，客户端二次进入本页时不会自动重新请求，
 * 这里用一个共享标记记住"已经进过一次"，避免看到上一次的旧列表。
 */
const visited = useState<boolean>('admin:posts-visited', () => false)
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

function resetFilters(): void {
    keywordInput.value = ''
    keyword.value = ''
    categoryValue.value = ''
    statusValue.value = ''
    page.value = 1
}

/* ============================ 批量选择 ============================ */

const selected = ref<number[]>([])

const allChecked = computed({
    get: () => items.value.length > 0 && items.value.every(item => selected.value.includes(item.id)),
    set: (checked: boolean) => {
        const ids = items.value.map(item => item.id)
        selected.value = checked
            ? [...new Set([...selected.value, ...ids])]
            : selected.value.filter(id => !ids.includes(id))
    }
})

function toggleRow(id: number): void {
    selected.value = selected.value.includes(id)
        ? selected.value.filter(item => item !== id)
        : [...selected.value, id]
}

/* ============================ 抽屉表单 ============================ */

const drawerOpen = ref(false)
const mode = ref<'create' | 'edit'>('create')
const editingId = ref<number | null>(null)
const saving = ref(false)
const detailLoading = ref(false)

const form = reactive({
    title: '',
    slug: '',
    summary: '',
    content: '',
    /** 分类 id；空串表示"不归类" */
    category: '',
    status: 0 as PostStatus,
    isTop: false
})

function resetForm(): void {
    form.title = ''
    form.slug = ''
    form.summary = ''
    form.content = ''
    form.category = ''
    form.status = 0
    form.isTop = false
}

function openCreate(): void {
    mode.value = 'create'
    editingId.value = null
    resetForm()
    drawerOpen.value = true
}

/** 编辑：列表项不含正文，需要单独拉详情回填 */
async function openEdit(id: number): Promise<void> {
    mode.value = 'edit'
    editingId.value = id
    resetForm()
    drawerOpen.value = true
    detailLoading.value = true

    try {
        const detail = await apiGet<ArticleDetail>('/admin/article/detail', {id})
        form.title = detail.title
        form.slug = detail.slug
        form.summary = detail.summary ?? ''
        form.content = detail.content
        form.category = detail.categoryId === null ? '' : String(detail.categoryId)
        form.status = detail.status
        form.isTop = detail.isTop
    } catch (err) {
        push({type: 'error', title: errorText(err)})
        drawerOpen.value = false
    } finally {
        detailLoading.value = false
    }
}

/** 本地表单校验：返回第一条错误文案 */
function validateForm(): string {
    if (!form.title.trim()) return T.admin.posts.validation.titleRequired
    if (form.title.trim().length > 200) return T.admin.posts.validation.titleLength
    if (!form.slug.trim()) return T.admin.posts.drawer.slugHint
    if (!SLUG_PATTERN.test(form.slug.trim())) return T.admin.posts.validation.slugPattern
    if (form.slug.trim().length > 200) return T.admin.posts.validation.slugLength
    if (!form.content.trim()) return T.admin.posts.validation.contentRequired
    if (form.summary.trim().length > 500) return T.admin.posts.validation.summaryLength
    return ''
}

async function save(): Promise<void> {
    const invalid = validateForm()
    if (invalid) {
        push({type: 'error', title: invalid})
        return
    }

    const payload = {
        title: form.title.trim(),
        slug: form.slug.trim(),
        content: form.content.trim(),
        summary: form.summary.trim(),
        category_id: form.category === '' ? null : Number(form.category),
        /** status 必须是 JSON 数字，is_top 必须是 JSON 布尔 */
        status: form.status,
        is_top: form.isTop
    }

    saving.value = true
    try {
        if (mode.value === 'create') {
            await apiPost('/admin/article/create', payload)
            push({type: 'success', title: T.admin.posts.toast.created})
        } else {
            const id = editingId.value
            if (id === null) return
            await apiPost('/admin/article/setting', {id, ...payload})
            push({type: 'success', title: T.admin.posts.toast.updated})
        }
        drawerOpen.value = false
        await reload()
    } catch (err) {
        push({type: 'error', title: errorText(err)})
    } finally {
        saving.value = false
    }
}

/* ============================ 删除 ============================ */

async function removePost(id: number): Promise<void> {
    if (!confirm(fmt(T.admin.posts.deleteConfirm, {count: 1}))) return

    try {
        await apiPost('/admin/article/delete', {id})
        selected.value = selected.value.filter(item => item !== id)
        push({type: 'success', title: T.admin.posts.toast.deleted})
        await reload()
    } catch (err) {
        push({type: 'error', title: errorText(err)})
    }
}

interface BatchDeleteResult {
    deletedIds: number[]
    skippedIds: number[]
    deletedCount: number
}

async function bulkDelete(): Promise<void> {
    const ids = [...selected.value]
    if (!ids.length) return
    if (ids.length > BATCH_LIMIT) {
        push({type: 'error', title: T.admin.posts.batchLimit})
        return
    }
    if (!confirm(fmt(T.admin.posts.deleteConfirm, {count: ids.length}))) return

    try {
        const result = await apiPost<BatchDeleteResult>('/admin/article/batch-delete', {ids})
        push({type: 'success', title: fmt(T.admin.posts.toast.batchDeleted, {count: result.deletedCount})})
        selected.value = []
        await reload()
    } catch (err) {
        push({type: 'error', title: errorText(err)})
    }
}

/* ============================ 展示辅助 ============================ */

/** 封面地址；没有封面时回退到分类首字占位 */
function coverSrc(post: ArticleListItem): string {
    return assetUrl(post.cover)
}

function coverLabel(post: ArticleListItem): string {
    const name = post.category?.name ?? ''
    return name.slice(0, 2) || '—'
}
</script>

<template>
  <div>
    <header class="admin-page-head">
      <div>
        <p class="eyebrow">
          <span class="section-number">02</span>
          <span class="mono">POSTS</span>
        </p>
        <h1>{{ T.admin.posts.title }}</h1>
        <p>{{ T.admin.posts.description }}</p>
      </div>
      <div class="admin-page-actions">
        <button class="admin-btn is-primary" type="button" @click="openCreate">
          <AdminIcon name="plus" :size="15"/>
          {{ T.admin.posts.new }}
        </button>
      </div>
    </header>

    <div class="admin-toolbar">
      <label class="admin-field is-wide">
        <AdminIcon name="search" :size="14"/>
        <input v-model="keywordInput" class="is-wide" type="search" :placeholder="T.admin.posts.searchPlaceholder">
      </label>

      <label class="admin-field">
        <AdminIcon name="layers" :size="14"/>
        <select v-model="categoryValue">
          <option value="">{{ T.admin.posts.categoryAll }}</option>
          <option v-for="item in categories ?? []" :key="item.id" :value="String(item.id)">{{ item.name }}</option>
        </select>
      </label>

      <div class="admin-filter-chips">
        <button v-for="item in statusChips" :key="item.value" class="admin-chip"
                :class="{'is-active': statusValue === item.value}" type="button" @click="statusValue = item.value">
          {{ item.label }}
        </button>
      </div>

      <span class="admin-toolbar-spacer"/>
      <span class="mono muted">{{ total }} {{ T.admin.posts.summaryUnit }}</span>
    </div>

    <Transition name="admin-fade">
      <div v-if="selected.length" class="admin-bulkbar">
        <AdminIcon name="check" :size="15"/>
        {{ fmt(T.admin.posts.selectedSummary, {count: selected.length}) }}
        <span class="admin-toolbar-spacer"/>
        <button class="admin-btn is-sm is-danger" type="button" @click="bulkDelete">
          <AdminIcon name="trash" :size="13"/>
          {{ T.admin.posts.bulkDelete }}
        </button>
        <button class="admin-btn is-sm is-ghost" type="button" @click="selected = []">
          {{ T.admin.posts.clearSelection }}
        </button>
      </div>
    </Transition>

    <article class="admin-panel">
      <div v-if="pending" class="admin-empty">
        <span class="admin-spinner"/>
        <strong>{{ T.common.loading }}</strong>
      </div>

      <div v-else-if="listError" class="admin-empty">
        <AdminIcon name="alert" :size="34"/>
        <strong>{{ T.admin.posts.errorTitle }}</strong>
        <p>{{ errorMessage || T.admin.posts.errorHint }}</p>
        <button class="admin-btn is-sm" type="button" style="margin-top: 16px" @click="reload">
          {{ T.common.retry }}
        </button>
      </div>

      <div v-else-if="!items.length" class="admin-empty">
        <AdminIcon name="inbox" :size="34"/>
        <strong>{{ hasFilters ? T.admin.posts.emptyTitle : T.admin.posts.noDataTitle }}</strong>
        <p>{{ hasFilters ? T.admin.posts.emptyHint : T.admin.posts.noDataHint }}</p>
        <button v-if="hasFilters" class="admin-btn is-sm" type="button" style="margin-top: 16px" @click="resetFilters">
          {{ T.admin.posts.resetFilters }}
        </button>
      </div>

      <template v-else>
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
            <tr>
              <th class="col-narrow">
                <input v-model="allChecked" class="admin-check" type="checkbox" :aria-label="T.admin.posts.selectAll">
              </th>
              <th>{{ T.admin.posts.columns.title }}</th>
              <th>{{ T.admin.posts.columns.category }}</th>
              <th>{{ T.admin.posts.columns.status }}</th>
              <th>{{ T.admin.posts.columns.date }}</th>
              <th>{{ T.admin.posts.columns.views }}</th>
              <th class="col-actions">{{ T.admin.posts.columns.actions }}</th>
            </tr>
            </thead>
            <tbody>
            <tr v-for="post in items" :key="post.id">
              <td>
                <input class="admin-check" type="checkbox" :checked="selected.includes(post.id)"
                       :aria-label="fmt(T.admin.posts.rowSelect, {title: post.title})" @change="toggleRow(post.id)">
              </td>
              <td>
                <div class="admin-post-cell">
                  <span class="admin-post-thumb" style="background: #c5d7ad">
                    <img v-if="coverSrc(post)" :src="coverSrc(post)" :alt="post.title">
                    <template v-else>{{ coverLabel(post) }}</template>
                  </span>
                  <span class="admin-post-copy">
                    <strong>{{ post.title }}</strong>
                    <small>{{ post.summary || '—' }}</small>
                  </span>
                </div>
              </td>
              <td>
                <span v-if="post.category" class="admin-tag is-grey">{{ post.category.name }}</span>
                <span v-else class="admin-muted-num">—</span>
              </td>
              <td>
                <AdminStatusBadge :status="post.status" kind="post"/>
                <span v-if="post.isTop" class="admin-tag is-blue">{{ T.admin.posts.drawer.topLabel }}</span>
              </td>
              <td><span class="admin-muted-num">{{ formatDate(post.publishedAt) }}</span></td>
              <td><span class="admin-muted-num">{{ formatNumber(post.viewCount) }}</span></td>
              <td class="col-actions">
                <span class="admin-row-actions">
                  <button class="admin-row-btn" type="button" :title="T.admin.posts.editRow" :aria-label="T.admin.posts.editRow"
                          @click="openEdit(post.id)">
                    <AdminIcon name="edit" :size="13"/>
                  </button>
                  <button class="admin-row-btn is-danger" type="button" :title="T.admin.posts.removeRow" :aria-label="T.admin.posts.removeRow"
                          @click="removePost(post.id)">
                    <AdminIcon name="trash" :size="13"/>
                  </button>
                </span>
              </td>
            </tr>
            </tbody>
          </table>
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
      </template>
    </article>

    <AdminSlideOver
      v-model="drawerOpen"
      :title="mode === 'create' ? T.admin.posts.drawer.createTitle : T.admin.posts.drawer.editTitle"
      :description="mode === 'create' ? T.admin.posts.drawer.createDescription : T.admin.posts.drawer.editDescription">

      <div v-if="detailLoading" class="admin-empty">
        <span class="admin-spinner"/>
        <strong>{{ T.common.loading }}</strong>
      </div>

      <template v-else>
        <div class="admin-form-group">
          <label for="post-title">{{ T.admin.posts.drawer.titleLabel }}</label>
          <input id="post-title" v-model="form.title" class="admin-input" type="text"
                 :placeholder="T.admin.posts.drawer.titlePlaceholder">
        </div>

        <div class="admin-form-group">
          <label for="post-slug">{{ T.admin.posts.drawer.slugLabel }}</label>
          <input id="post-slug" v-model="form.slug" class="admin-input" type="text"
                 :placeholder="T.admin.posts.drawer.slugPlaceholder">
          <small class="admin-form-hint">{{ T.admin.posts.drawer.slugHint }}</small>
        </div>

        <div class="admin-form-group">
          <label for="post-category">{{ T.admin.posts.drawer.categoryLabel }}</label>
          <select id="post-category" v-model="form.category" class="admin-input">
            <option value="">{{ T.admin.posts.drawer.categoryEmpty }}</option>
            <option v-for="item in categories ?? []" :key="item.id" :value="String(item.id)">{{ item.name }}</option>
          </select>
        </div>

        <div class="admin-form-group">
          <label>{{ T.admin.posts.drawer.statusLabel }}</label>
          <div class="admin-segmented">
            <button v-for="item in statusOptions" :key="item.value" type="button"
                    :class="{'is-active': form.status === item.value}" @click="form.status = item.value">
              {{ item.label }}
            </button>
          </div>
        </div>

        <div class="admin-form-group">
          <label>{{ T.admin.posts.drawer.topLabel }}</label>
          <div class="admin-form-inline">
            <AdminToggleSwitch v-model="form.isTop" :label="T.admin.posts.drawer.topLabel"/>
            <small class="admin-form-hint">{{ T.admin.posts.drawer.topHint }}</small>
          </div>
        </div>

        <div class="admin-form-group">
          <label for="post-summary">{{ T.admin.posts.drawer.summaryLabel }}</label>
          <textarea id="post-summary" v-model="form.summary" class="admin-input"
                    :placeholder="T.admin.posts.drawer.summaryPlaceholder"/>
        </div>

        <div class="admin-form-group">
          <label for="post-content">{{ T.admin.posts.drawer.contentLabel }}</label>
          <textarea id="post-content" v-model="form.content" class="admin-input admin-textarea-lg"
                    :placeholder="T.admin.posts.drawer.contentPlaceholder"/>
          <small class="admin-form-hint">{{ T.admin.posts.drawer.contentHint }}</small>
        </div>

        <div class="admin-form-group">
          <label>{{ T.admin.posts.drawer.coverLabel }}</label>
          <div class="admin-cover-picker">
            <span class="admin-cover-thumb">IMG</span>
            <span>{{ T.admin.posts.drawer.coverHint }}</span>
          </div>
        </div>
      </template>

      <template #footer>
        <button class="admin-btn" type="button" @click="drawerOpen = false">{{ T.common.cancel }}</button>
        <button class="admin-btn is-primary" type="button" :disabled="saving || detailLoading" @click="save">
          <span v-if="saving" class="admin-spinner"/>
          <AdminIcon v-else name="check" :size="15"/>
          {{ saving ? T.admin.posts.drawer.saving : T.admin.posts.drawer.save }}
        </button>
      </template>
    </AdminSlideOver>
  </div>
</template>

<style scoped>
.admin-post-thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block
}

/* 封面占位：接口未接入，先用纯色块表示 */
.admin-cover-thumb {
    background: #c5d7ad
}

.admin-form-hint {
    display: block;
    font-size: 10.5px;
    color: var(--subtle);
    margin-top: 6px;
    line-height: 1.6
}

.admin-form-inline {
    display: flex;
    align-items: center;
    gap: 12px
}

.admin-textarea-lg {
    min-height: 180px
}
</style>
