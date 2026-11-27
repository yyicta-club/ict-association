<script setup lang="ts">
/**
 * 后台概览。
 *
 * - 概览聚合接口 `GET /admin/stats/overview` 后端尚未实现 →
 *   统计卡与图表区一律使用占位（`--` / 占位说明），保持原有视觉结构
 * - 「最近发布」「最新留言」接真实接口：
 *   `GET /admin/article/list?pageSize=5`、`GET /admin/comment/list?pageSize=4`
 */
import type {AdminCommentItem, ArticleListItem, Paged} from '~/types/api'
import {apiGet} from '~/utils/api'
import {formatDate, formatDateTime, formatNumber} from '~/utils/format'
import {T} from '~/data/texts'

definePageMeta({layout: 'admin', middleware: 'admin'})

useHead({title: T.admin.overview.seoTitle})

const {push} = useToast()

/** 统计卡（概览接口未就绪，数值统一占位） */
const statCards = [
    {
        label: T.admin.overview.stats.posts.label,
        caption: T.admin.overview.stats.posts.caption,
        icon: 'file',
        tone: '#c2f970'
    },
    {
        label: T.admin.overview.stats.views.label,
        caption: T.admin.overview.stats.views.caption,
        icon: 'chart',
        tone: '#a6c6e5'
    },
    {
        label: T.admin.overview.stats.messages.label,
        caption: T.admin.overview.stats.messages.caption,
        icon: 'mail',
        tone: '#e4b397'
    },
    {
        label: T.admin.overview.stats.pending.label,
        caption: T.admin.overview.stats.pending.caption,
        icon: 'inbox',
        tone: '#c5b6e9'
    }
]

/* ---------- 最近发布（真实接口） ---------- */

const {
    data: recentPosts,
    pending: postsPending,
    error: postsError,
    refresh: refreshPosts
} = await useAsyncData(
    'admin:overview-recent-posts',
    () => apiGet<Paged<ArticleListItem>>('/admin/article/list', {page: 1, pageSize: 5})
)

/* ---------- 最新留言（真实接口） ---------- */

const {
    data: recentMessages,
    pending: messagesPending,
    error: messagesError,
    refresh: refreshMessages
} = await useAsyncData(
    'admin:overview-recent-messages',
    () => apiGet<Paged<AdminCommentItem>>('/admin/comment/list', {page: 1, pageSize: 4})
)

/** 列表项（空值安全，便于模板直接遍历） */
const recentPostItems = computed(() => recentPosts.value?.items ?? [])
const recentMessageItems = computed(() => recentMessages.value?.items ?? [])

const timestamp = ref('')
onMounted(() => {
    timestamp.value = new Date().toLocaleString('zh-CN', {hour12: false})
})

/** 后端暂无导出接口，先给出提示 */
function exportReport() {
    push({type: 'info', title: T.admin.overview.notReadyTitle, description: T.admin.overview.notReadyHint})
}
</script>

<template>
  <div>
    <header class="admin-page-head">
      <div>
        <p class="eyebrow">
          <span class="section-number">01</span>
          <span class="mono">OVERVIEW</span>
          <span class="eyebrow-divider"/>
          <span class="mono">{{ timestamp }}</span>
        </p>
        <h1>{{ T.admin.overview.title }}</h1>
        <p>{{ T.admin.overview.description }}</p>
        <p>{{ T.admin.overview.notReadyHint }}</p>
      </div>
      <div class="admin-page-actions">
        <button class="admin-btn" type="button" @click="exportReport">
          <AdminIcon name="download" :size="15"/>
          {{ T.admin.overview.export }}
        </button>
        <NuxtLink to="/admin/posts" class="admin-btn is-primary">
          <AdminIcon name="plus" :size="15"/>
          {{ T.admin.overview.createPost }}
        </NuxtLink>
      </div>
    </header>

    <section class="admin-grid admin-grid-4">
      <article v-for="(stat, index) in statCards" :key="stat.label" class="admin-panel admin-stat"
               :style="{'--tone': stat.tone, animationDelay: `${index * 70}ms`, animation: 'admin-rise .55s ease both'}">
        <div class="admin-stat-top">
          <span class="admin-stat-label">{{ stat.label }}</span>
          <span class="admin-stat-icon">
            <AdminIcon :name="stat.icon" :size="15"/>
          </span>
        </div>

        <div>
          <div class="admin-stat-value">
            <span>{{ T.common.placeholder }}</span>
          </div>
          <p class="admin-stat-caption">{{ stat.caption }}</p>
        </div>

        <div class="admin-stat-foot">
          <span/>
        </div>
      </article>
    </section>

    <section class="admin-grid admin-grid-21" style="margin-top: 20px">
      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.overview.trendTitle }}</h2>
            <p>{{ T.admin.overview.trendHint }}</p>
          </div>
          <span class="mono muted">LAST 7 DAYS</span>
        </div>
        <div class="admin-panel-body">
          <div class="admin-empty">
            <AdminIcon name="chart" :size="34"/>
            <strong>{{ T.admin.overview.notReadyTitle }}</strong>
            <p>{{ T.admin.overview.notReadyHint }}</p>
          </div>
        </div>
      </article>

      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.overview.categoryTitle }}</h2>
            <p>{{ T.admin.overview.categoryHint }}</p>
          </div>
        </div>
        <div class="admin-panel-body">
          <div class="admin-empty">
            <AdminIcon name="layers" :size="34"/>
            <strong>{{ T.admin.overview.notReadyTitle }}</strong>
            <p>{{ T.admin.overview.notReadyHint }}</p>
          </div>
        </div>
      </article>
    </section>

    <section class="admin-grid admin-grid-2" style="margin-top: 20px">
      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.overview.recentPostsTitle }}</h2>
            <p>{{ T.admin.overview.recentPostsHint }}</p>
          </div>
          <NuxtLink to="/admin/posts" class="admin-btn is-sm is-ghost">
            {{ T.common.viewAll }}
            <AdminIcon name="chevron" :size="13"/>
          </NuxtLink>
        </div>
        <div class="admin-panel-body">
          <div v-if="postsPending" class="admin-empty">
            <span class="admin-spinner"/>
            <strong>{{ T.common.loading }}</strong>
          </div>
          <div v-else-if="postsError" class="admin-empty">
            <AdminIcon name="alert" :size="34"/>
            <strong>{{ T.common.errorTitle }}</strong>
            <p>{{ T.common.errorHint }}</p>
            <button class="admin-btn is-sm" type="button" style="margin-top: 16px" @click="refreshPosts()">
              {{ T.common.retry }}
            </button>
          </div>
          <div v-else-if="!recentPostItems.length" class="admin-empty">
            <AdminIcon name="inbox" :size="34"/>
            <strong>{{ T.common.emptyTitle }}</strong>
            <p>{{ T.common.emptyHint }}</p>
          </div>
          <div v-else class="admin-feed">
            <div v-for="(post, index) in recentPostItems" :key="post.id" class="admin-feed-item"
                 :style="{animationDelay: `${index * 60}ms`}">
              <span class="admin-feed-dot"/>
              <div class="admin-feed-copy">
                <p><b>{{ post.title }}</b></p>
                <small>
                  {{ formatDate(post.publishedAt || post.createdAt) }}
                  · {{ post.category ? post.category.name : '—' }}
                  · {{ formatNumber(post.viewCount) }}
                </small>
              </div>
              <AdminStatusBadge :status="post.status" kind="post"/>
            </div>
          </div>
        </div>
      </article>

      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.overview.recentMessagesTitle }}</h2>
            <p>{{ T.admin.overview.recentMessagesHint }}</p>
          </div>
          <NuxtLink to="/admin/messages" class="admin-btn is-sm is-ghost">
            {{ T.common.viewAll }}
            <AdminIcon name="chevron" :size="13"/>
          </NuxtLink>
        </div>
        <div class="admin-panel-body">
          <div v-if="messagesPending" class="admin-empty">
            <span class="admin-spinner"/>
            <strong>{{ T.common.loading }}</strong>
          </div>
          <div v-else-if="messagesError" class="admin-empty">
            <AdminIcon name="alert" :size="34"/>
            <strong>{{ T.common.errorTitle }}</strong>
            <p>{{ T.common.errorHint }}</p>
            <button class="admin-btn is-sm" type="button" style="margin-top: 16px" @click="refreshMessages()">
              {{ T.common.retry }}
            </button>
          </div>
          <div v-else-if="!recentMessageItems.length" class="admin-empty">
            <AdminIcon name="inbox" :size="34"/>
            <strong>{{ T.common.emptyTitle }}</strong>
            <p>{{ T.common.emptyHint }}</p>
          </div>
          <div v-else class="admin-feed">
            <div v-for="(message, index) in recentMessageItems" :key="message.id" class="admin-feed-item"
                 :style="{animationDelay: `${index * 60}ms`}">
              <span class="admin-feed-dot" style="--tone: #e4b397"/>
              <div class="admin-feed-copy">
                <p><b>{{ message.username }}</b> {{ message.content }}</p>
                <small>{{ formatDateTime(message.createdAt) }}</small>
              </div>
              <AdminStatusBadge :status="message.status" kind="message"/>
            </div>
          </div>
        </div>
      </article>
    </section>

    <section class="admin-grid admin-grid-21" style="margin-top: 20px">
      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.overview.hotPostsTitle }}</h2>
            <p>{{ T.admin.overview.hotPostsHint }}</p>
          </div>
          <span class="mono muted">TOP 5</span>
        </div>
        <div class="admin-panel-body">
          <div class="admin-empty">
            <AdminIcon name="trend" :size="34"/>
            <strong>{{ T.admin.overview.notReadyTitle }}</strong>
            <p>{{ T.admin.overview.notReadyHint }}</p>
          </div>
        </div>
      </article>

      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.overview.quickTitle }}</h2>
            <p>{{ T.admin.overview.quickHint }}</p>
          </div>
        </div>
        <div class="admin-panel-body">
          <div class="admin-quick-grid">
            <NuxtLink to="/admin/posts" class="admin-quick">
              <span class="admin-quick-icon"><AdminIcon name="plus" :size="15"/></span>
              <span>{{ T.admin.overview.quick.create }}<small>CREATE</small></span>
            </NuxtLink>
            <NuxtLink to="/admin/messages" class="admin-quick">
              <span class="admin-quick-icon"><AdminIcon name="mail" :size="15"/></span>
              <span>{{ T.admin.overview.quick.messages }}<small>INBOX</small></span>
            </NuxtLink>
            <NuxtLink to="/admin/account" class="admin-quick">
              <span class="admin-quick-icon"><AdminIcon name="users" :size="15"/></span>
              <span>{{ T.admin.overview.quick.account }}<small>ACCOUNT</small></span>
            </NuxtLink>
            <a href="/" class="admin-quick">
              <span class="admin-quick-icon"><AdminIcon name="globe" :size="15"/></span>
              <span>{{ T.admin.overview.quick.site }}<small>SITE</small></span>
            </a>
          </div>
        </div>
      </article>
    </section>
  </div>
</template>
