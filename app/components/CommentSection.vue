<script setup lang="ts">
/**
 * 文章评论区。
 *
 * - 楼层列表：`GET /tourist/articles/:slug/comments`（后端按楼层整层返回，前端按 root 分组渲染）
 * - 发表评论：`POST /tourist/comments`（固定待审核，提交后不出现在列表）
 * - 点赞：`POST /tourist/comments/:id/like`
 * - 内容支持 Markdown（与文章正文同一套渲染规则）
 */
import type {CommentFloorItem, Paged} from '~/types/api'
import {ApiError, apiGet, apiPost} from '~/utils/api'
import {renderMarkdown} from '~/utils/markdown'
import {formatDateTime} from '~/utils/format'
import {T} from '~/data/texts'

const props = defineProps<{ slug: string }>()

/** 每页楼层数（后端上限 100） */
const PAGE_SIZE = 20

const {
    data: comments,
    pending,
    error,
    refresh
} = await useAsyncData(
    `article-comments:${props.slug}`,
    () => apiGet<Paged<CommentFloorItem>>(`/tourist/articles/${props.slug}/comments`, {page: 1, pageSize: PAGE_SIZE}),
    {watch: [() => props.slug]}
)

/** 已加载的楼层（支持"加载更多"） */
const floors = ref<CommentFloorItem[]>([])
const total = ref(0)
const page = ref(1)
const loadingMore = ref(false)

function syncFloors(result: Paged<CommentFloorItem> | null | undefined) {
    if (!result) return
    floors.value = result.items
    total.value = result.total
    page.value = result.page
}

/** 首次数据到达时同步楼层 */
watch(comments, value => syncFloors(value), {immediate: true})

/** 是否还有更多楼层 */
const hasMore = computed(() => floors.value.length < total.value)

async function loadMore() {
    if (!hasMore.value || loadingMore.value) return
    loadingMore.value = true
    try {
        const next = await apiGet<Paged<CommentFloorItem>>(
            `/tourist/articles/${props.slug}/comments`,
            {page: page.value + 1, pageSize: PAGE_SIZE}
        )
        floors.value = [...floors.value, ...next.items]
        total.value = next.total
        page.value = next.page
    } catch {
        /* 加载更多失败时保持当前列表不变 */
    } finally {
        loadingMore.value = false
    }
}

/* ============================ 发表评论 ============================ */

const form = reactive({
    username: '',
    email: '',
    content: ''
})

/** 正在回复的评论（null 表示一级评论） */
const replyTo = ref<CommentFloorItem | null>(null)
const submitting = ref(false)
/** 表单错误提示 */
const formError = ref('')
/** 提交成功提示 */
const formSuccess = ref('')

function cancelReply() {
    replyTo.value = null
}

async function submit() {
    formError.value = ''
    formSuccess.value = ''

    const username = form.username.trim()
    const content = form.content.trim()

    if (!username) {
        formError.value = T.comments.loginRequired
        return
    }
    if (!content) {
        formError.value = T.comments.emptyReply
        return
    }

    submitting.value = true
    try {
        const payload: {
            article_slug: string
            content: string
            username: string
            email?: string
            parent_id?: number
        } = {
            article_slug: props.slug,
            content,
            username
        }
        const email = form.email.trim()
        if (email) payload.email = email
        if (replyTo.value) payload.parent_id = replyTo.value.id

        await apiPost('/tourist/comments', payload)

        form.content = ''
        replyTo.value = null
        formSuccess.value = T.comments.submitted
    } catch (err) {
        if (err instanceof ApiError && err.isRateLimited) {
            formError.value = T.comments.rateLimited.replace('{seconds}', String(err.retryAfter ?? 60))
        } else {
            formError.value = err instanceof ApiError ? err.message : T.errors.unknown
        }
    } finally {
        submitting.value = false
    }
}

/* ============================ 点赞 ============================ */

const liking = ref<number[]>([])
/** 点赞失败提示 */
const likeError = ref('')

async function like(item: CommentFloorItem) {
    if (liking.value.includes(item.id)) return
    liking.value = [...liking.value, item.id]
    likeError.value = ''

    try {
        const result = await apiPost<{id: number, likeCount: number}>(`/tourist/comments/${item.id}/like`)
        applyLikeCount(floors.value, item.id, result.likeCount)
    } catch (err) {
        if (err instanceof ApiError && err.isRateLimited) {
            likeError.value = T.comments.rateLimited.replace('{seconds}', String(err.retryAfter ?? 60))
        } else {
            likeError.value = err instanceof ApiError ? err.message : T.errors.unknown
        }
    } finally {
        liking.value = liking.value.filter(id => id !== item.id)
    }
}

/** 就地更新点赞数（含嵌套回复） */
function applyLikeCount(list: CommentFloorItem[], id: number, count: number) {
    for (const item of list) {
        if (item.id === id) {
            item.likeCount = count
            return
        }
        if (item.replies.length) applyLikeCount(item.replies, id, count)
    }
}

/** 回复某人 */
function startReply(item: CommentFloorItem) {
    replyTo.value = item
    formError.value = ''
}
</script>

<template>
  <section class="comments" aria-label="评论区">
    <div class="comments-head">
      <h2>{{ T.comments.title }}</h2>
      <p class="mono">{{ total }} {{ T.comments.countUnit }}</p>
    </div>
    <p class="comments-subtitle">{{ T.comments.subtitle }}</p>

    <!-- 加载中 -->
    <div v-if="pending" class="comments-state">
      <span class="comments-spinner"/>
      <p>{{ T.common.loading }}</p>
    </div>

    <!-- 加载失败 -->
    <div v-else-if="error" class="comments-state">
      <AppIcon name="alert" :size="28"/>
      <strong>{{ T.comments.errorTitle }}</strong>
      <p>{{ T.comments.errorHint }}</p>
      <button class="button button-outline" type="button" @click="refresh()">{{ T.common.retry }}</button>
    </div>

    <!-- 楼层列表 -->
    <template v-else>
      <div v-if="!floors.length" class="comments-state">
        <AppIcon name="comment" :size="28"/>
        <strong>{{ T.comments.emptyTitle }}</strong>
        <p>{{ T.comments.emptyHint }}</p>
      </div>

      <ol v-else class="comment-floors">
        <li v-for="(floor, index) in floors" :key="floor.id" class="comment-floor">
          <div class="comment-main">
            <span class="comment-avatar">{{ floor.username.slice(0, 1) || '?' }}</span>
            <div class="comment-body">
              <div class="comment-top">
                <strong>{{ floor.username }}</strong>
                <time class="mono">{{ formatDateTime(floor.createdAt) }}</time>
              </div>
              <!-- eslint-disable-next-line vue/no-v-html -- markdown-it 已禁用原始 HTML -->
              <div class="comment-content article-prose" v-html="renderMarkdown(floor.content)"/>
              <div class="comment-actions">
                <button class="comment-action" type="button" @click="startReply(floor)">
                  <AppIcon name="comment" :size="13"/>
                  {{ T.comments.replyTo }}
                </button>
                <button class="comment-action" type="button" :disabled="liking.includes(floor.id)"
                        @click="like(floor)">
                  <AppIcon name="spark" :size="13"/>
                  {{ T.comments.like }} · {{ floor.likeCount }}
                </button>
              </div>
            </div>
          </div>

          <ul v-if="floor.replies.length" class="comment-replies">
            <li v-for="reply in floor.replies" :key="reply.id" class="comment-reply">
              <span class="comment-avatar is-small">{{ reply.username.slice(0, 1) || '?' }}</span>
              <div class="comment-body">
                <div class="comment-top">
                  <strong>{{ reply.username }}</strong>
                  <time class="mono">{{ formatDateTime(reply.createdAt) }}</time>
                </div>
                <!-- eslint-disable-next-line vue/no-v-html -- markdown-it 已禁用原始 HTML -->
                <div class="comment-content article-prose" v-html="renderMarkdown(reply.content)"/>
                <div class="comment-actions">
                  <button class="comment-action" type="button" @click="startReply(reply)">
                    <AppIcon name="comment" :size="13"/>
                    {{ T.comments.replyTo }}
                  </button>
                  <button class="comment-action" type="button" :disabled="liking.includes(reply.id)"
                          @click="like(reply)">
                    <AppIcon name="spark" :size="13"/>
                    {{ T.comments.like }} · {{ reply.likeCount }}
                  </button>
                </div>
              </div>
            </li>
          </ul>
        </li>
      </ol>

      <p v-if="likeError" class="comments-inline-error">
        <AppIcon name="alert" :size="13"/>
        {{ likeError }}
      </p>

      <div v-if="hasMore" class="comments-more">
        <button class="button button-outline" type="button" :disabled="loadingMore" @click="loadMore">
          {{ loadingMore ? T.common.loading : T.common.viewAll }}
        </button>
      </div>
    </template>

    <!-- 发表评论 -->
    <form class="comment-form" novalidate @submit.prevent="submit">
      <h3>{{ T.comments.contentLabel }}</h3>

      <div class="comment-form-grid">
        <label class="comment-field">
          <span>{{ T.comments.nicknameLabel }}</span>
          <input v-model="form.username" type="text" maxlength="50" autocomplete="nickname"
                 :placeholder="T.comments.nicknamePlaceholder">
        </label>
        <label class="comment-field">
          <span>{{ T.comments.emailLabel }}</span>
          <input v-model="form.email" type="email" autocomplete="email"
                 :placeholder="T.comments.emailPlaceholder">
        </label>
      </div>

      <label class="comment-field">
        <span>{{ T.comments.contentLabel }}</span>
        <textarea v-model="form.content" rows="4" maxlength="2000"
                  :placeholder="T.comments.contentPlaceholder"/>
      </label>

      <p v-if="replyTo" class="comment-reply-hint">
        <AppIcon name="comment" :size="13"/>
        {{ T.comments.replyHint.replace('{name}', replyTo.username) }}
        <button class="text-link" type="button" @click="cancelReply">{{ T.comments.cancelReply }}</button>
      </p>

      <p v-if="formError" class="comments-inline-error">
        <AppIcon name="alert" :size="13"/>
        {{ formError }}
      </p>
      <p v-if="formSuccess" class="comments-inline-success">
        <AppIcon name="check" :size="13"/>
        {{ formSuccess }}
      </p>

      <div class="comment-form-foot">
        <span class="mono">{{ T.comments.markdownHint }}</span>
        <button class="button button-lime" type="submit" :disabled="submitting">
          {{ submitting ? T.comments.submitting : T.comments.submit }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.comments {
    max-width: 820px;
    margin: 56px auto 0;
    padding-top: 44px;
    border-top: 1px solid var(--line)
}

.comments-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px
}

.comments-head h2 {
    font-size: 25px;
    letter-spacing: -.03em
}

.comments-head .mono {
    font-size: 9px;
    color: var(--subtle)
}

.comments-subtitle {
    font-size: 12px;
    color: var(--muted);
    margin-top: 9px
}

.comments-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 48px 20px;
    margin-top: 26px;
    border: 1px solid var(--line);
    text-align: center;
    color: var(--muted);
    font-size: 12px
}

.comments-state strong {
    color: var(--ink);
    font-size: 14px;
    font-weight: 550
}

.comments-spinner {
    width: 18px;
    height: 18px;
    border: 2px solid var(--line);
    border-top-color: var(--lime);
    border-radius: 50%;
    animation: comment-spin .8s linear infinite
}

@keyframes comment-spin {
    to {
        transform: rotate(360deg)
    }
}

.comment-floors {
    list-style: none;
    margin-top: 26px;
    display: flex;
    flex-direction: column;
    gap: 18px
}

.comment-floor {
    border: 1px solid var(--line);
    padding: 22px 24px
}

.comment-main,
.comment-reply {
    display: flex;
    gap: 14px
}

.comment-avatar {
    flex: none;
    width: 32px;
    height: 32px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: #2a3a22;
    color: var(--lime);
    font-size: 13px;
    font-weight: 600
}

.comment-avatar.is-small {
    width: 26px;
    height: 26px;
    font-size: 11px;
    background: #22301c
}

.comment-body {
    flex: 1;
    min-width: 0
}

.comment-top {
    display: flex;
    align-items: baseline;
    gap: 12px
}

.comment-top strong {
    font-size: 13px;
    font-weight: 600
}

.comment-top time {
    font-size: 9px;
    color: var(--subtle)
}

.comment-content {
    font-size: 13px;
    line-height: 1.95;
    margin-top: 8px
}

.comment-content :deep(p) {
    margin-block: 8px
}

.comment-actions {
    display: flex;
    align-items: center;
    gap: 18px;
    margin-top: 12px
}

.comment-action {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--muted);
    transition: color .2s
}

.comment-action:hover:not([disabled]) {
    color: var(--lime)
}

.comment-action[disabled] {
    opacity: .5;
    cursor: default
}

.comment-replies {
    list-style: none;
    margin: 18px 0 0 46px;
    padding-left: 18px;
    border-left: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 16px
}

.comments-inline-error,
.comments-inline-success {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    margin-top: 12px
}

.comments-inline-error {
    color: #e58f80
}

.comments-inline-success {
    color: var(--lime)
}

.comments-more {
    display: flex;
    justify-content: center;
    margin-top: 24px
}

.comment-form {
    margin-top: 40px;
    border: 1px solid var(--line);
    padding: 26px 24px
}

.comment-form h3 {
    font-size: 16px;
    font-weight: 550;
    margin-bottom: 18px
}

.comment-form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px
}

.comment-field {
    display: block;
    margin-bottom: 14px
}

.comment-field > span {
    display: block;
    font-size: 10px;
    color: var(--subtle);
    letter-spacing: .06em;
    margin-bottom: 7px
}

.comment-field input,
.comment-field textarea {
    width: 100%;
    background: #14190f;
    border: 1px solid var(--line);
    color: var(--ink);
    font-size: 13px;
    padding: 10px 12px;
    font-family: inherit;
    resize: vertical
}

.comment-field input:focus,
.comment-field textarea:focus {
    outline: none;
    border-color: #61784a
}

.comment-field input::placeholder,
.comment-field textarea::placeholder {
    color: #5d6650
}

.comment-reply-hint {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    color: var(--muted);
    margin-bottom: 12px
}

.comment-form-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-top: 6px
}

.comment-form-foot .mono {
    font-size: 9px;
    color: var(--subtle)
}

@media (max-width: 640px) {
    .comment-form-grid {
        grid-template-columns: 1fr
    }

    .comment-replies {
        margin-left: 18px
    }

    .comment-form-foot {
        flex-direction: column;
        align-items: flex-start
    }
}
</style>
