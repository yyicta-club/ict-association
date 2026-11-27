<script setup lang="ts">
import type {ArticleDetail, ArticleListItem, Paged} from '~/types/api'
import {ApiError, apiGet, assetUrl} from '~/utils/api'
import {renderMarkdown} from '~/utils/markdown'
import {formatDate, toIsoDate} from '~/utils/format'
import {T} from '~/data/texts'

const route = useRoute()

/** 路由参数可能是数组，统一取第一个 */
const slug = computed(() => {
  const raw = route.params.slug
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '')
})

/**
 * 原始错误副本。
 *
 * `useAsyncData` 会用 `createError()` 包装异常，业务码（如 40403）不会保留，
 * 所以这里自己留一份原始 `ApiError`，用于判断"文章不存在"。
 */
const loadError = ref<ApiError | null>(null)

const {
  data: article,
  pending,
  error,
  refresh
} = await useAsyncData(
  `news:detail:${slug.value}`,
  async () => {
    loadError.value = null
    try {
      return await apiGet<ArticleDetail>(`/tourist/articles/${slug.value}`)
    } catch (err) {
      if (err instanceof ApiError) loadError.value = err
      throw err
    }
  }
)

/** 文章不存在（40403）时走 404 页面，其余错误展示可重试错误态 */
if (loadError.value?.code === 40403) {
  throw createError({statusCode: 404, message: T.news.notFoundTitle})
}

const seoTitle = computed(() => article.value ? `${article.value.title} · ${T.nav.brandName}` : T.news.seoTitle)
const seoDescription = computed(() => article.value?.summary ?? T.news.seoDescription)
useSeoMeta({title: seoTitle, description: seoDescription})

/** 相关文章：复用全站文章列表（同 key 复用已缓存的请求） */
const {data: relatedData} = await useAsyncData(
  'site:articles',
  () => apiGet<Paged<ArticleListItem>>('/tourist/articles', {page: 1, pageSize: 100})
)

const related = computed(() => (relatedData.value?.items ?? []).filter(item => item.slug !== slug.value).slice(0, 3))

/** 正文 Markdown 渲染结果（markdown-it 已禁用原始 HTML） */
const prose = computed(() => renderMarkdown(article.value?.content))

const copyState = ref<string>(T.news.copyLink)
let copyTimer: ReturnType<typeof setTimeout> | undefined

async function copyLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    copyState.value = T.news.copied
  } catch {
    copyState.value = T.news.copyFailed
  }
  clearTimeout(copyTimer)
  copyTimer = setTimeout(() => {
    copyState.value = T.news.copyLink
  }, 2500)
}

onUnmounted(() => clearTimeout(copyTimer))
useReveal()
</script>

<template>
  <div class="container">
    <!-- 加载中 -->
    <div v-if="pending" class="article-state">
      <span class="article-spinner"/>
      <p>{{ T.common.loading }}</p>
    </div>

    <!-- 加载失败 -->
    <div v-else-if="error" class="article-state">
      <AppIcon name="alert" :size="30"/>
      <strong>{{ T.news.errorTitle }}</strong>
      <p>{{ T.news.errorHint }}</p>
      <button class="button button-outline" type="button" @click="refresh()">{{ T.common.retry }}</button>
    </div>

    <template v-else-if="article">
      <article class="article-detail">
        <NuxtLink to="/news" class="text-link article-back">
          <AppIcon name="arrow" :size="16"/>
          {{ T.news.detailBack }}
        </NuxtLink>
        <div class="news-meta"><span class="tag">{{ article.category?.name ?? T.news.filterAll }}</span>
          <time class="mono" :datetime="toIsoDate(article.publishedAt || article.createdAt)">{{ formatDate(article.publishedAt || article.createdAt) }}</time>
        </div>
        <h1>{{ article.title }}</h1>
        <p v-if="article.summary" class="article-lead">{{ article.summary }}</p>
        <div class="article-byline"><span><AppIcon name="code" :size="18"/> {{ T.news.detailAuthor }}</span>
          <button class="text-link" @click="copyLink">
            <AppIcon name="copy" :size="15"/>
            <span aria-live="polite">{{ copyState }}</span></button>
        </div>
        <img v-if="assetUrl(article.cover)" :src="assetUrl(article.cover)" :alt="article.title" class="article-hero-image"
             width="990" height="520"/>
        <!-- eslint-disable-next-line vue/no-v-html -- markdown-it 已禁用原始 HTML -->
        <div class="article-prose" v-html="prose"/>
        <div class="article-callout">
          <AppIcon name="spark" :size="25"/>
          <div><strong>{{ T.news.calloutTitle }}</strong>
            <p>{{ T.news.calloutDescription }}</p></div>
          <NuxtLink to="/join" class="text-link">{{ T.news.calloutLink }}
            <AppIcon name="diagonal" :size="16"/>
          </NuxtLink>
        </div>
        <p class="article-source">{{ T.news.sourcePrefix }} · {{ formatDate(article.publishedAt || article.createdAt) }}</p></article>

      <CommentSection :slug="article.slug"/>

      <section v-if="related.length" class="related-section">
        <div class="section-heading"><h2>{{ T.news.relatedTitle }}</h2><span class="mono muted">{{ T.news.relatedEyebrow }}</span></div>
        <div class="related-grid">
          <NuxtLink v-for="item in related" :key="item.slug" :to="`/news/${item.slug}`"><span
              class="eyebrow">{{ item.category?.name ?? T.news.filterAll }}</span>
            <h3>{{ item.title }}</h3>
            <AppIcon name="diagonal" :size="22"/>
          </NuxtLink>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.article-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 72px 20px;
    border: 1px solid var(--line);
    text-align: center;
    color: var(--muted);
    font-size: 12px
}

.article-state strong {
    color: var(--ink);
    font-size: 15px;
    font-weight: 550
}

.article-spinner {
    width: 20px;
    height: 20px;
    border: 2px solid var(--line);
    border-top-color: var(--lime);
    border-radius: 50%;
    animation: article-spin .8s linear infinite
}

@keyframes article-spin {
    to {
        transform: rotate(360deg)
    }
}
</style>
