<script lang="ts" setup>
import type {ArticleListItem, CategoryItem, Paged} from '~/types/api'
import {apiGet, assetUrl} from '~/utils/api'
import {formatDotDate, toIsoDate} from '~/utils/format'
import {T} from '~/data/texts'

useSeoMeta({
  title: T.news.seoTitle,
  description: T.news.seoDescription
})
useReveal()

/** 每页条数（后端 pageSize 上限 100） */
const PAGE_SIZE = 20

/** 分类 slug：协会公告（用于选择封面占位样式，比匹配中文名更稳） */
const ANNOUNCEMENT_SLUG = 'announcement'

/** 选中的分类 id；null 表示全部 */
const categoryId = ref<number | null>(null)

/** 第一页（随分类筛选重新请求） */
const {
  data: firstPage,
  pending,
  error,
  refresh
} = await useAsyncData(
  'news:list',
  () => apiGet<Paged<ArticleListItem>>('/tourist/articles', {
    category_id: categoryId.value ?? undefined,
    page: 1,
    pageSize: PAGE_SIZE
  }),
  {watch: [categoryId]}
)

/** 后续页（"加载更多"追加） */
const extra = ref<ArticleListItem[]>([])
const page = ref(1)
const loadingMore = ref(false)
const loadMoreError = ref('')

/** 分类或首页数据变化时，重置追加的分页 */
watch([firstPage, categoryId], () => {
  extra.value = []
  page.value = 1
  loadMoreError.value = ''
})

const items = computed(() => [...(firstPage.value?.items ?? []), ...extra.value])
const total = computed(() => firstPage.value?.total ?? 0)
const hasMore = computed(() => items.value.length < total.value)

async function loadMore() {
  if (loadingMore.value || !hasMore.value) return
  loadingMore.value = true
  loadMoreError.value = ''

  try {
    const next = await apiGet<Paged<ArticleListItem>>('/tourist/articles', {
      category_id: categoryId.value ?? undefined,
      page: page.value + 1,
      pageSize: PAGE_SIZE
    })
    extra.value = [...extra.value, ...next.items]
    page.value = next.page
  } catch {
    loadMoreError.value = T.common.errorHint
  } finally {
    loadingMore.value = false
  }
}

/** 前台筛选栏分类（后端返回裸数组） */
const {data: categories} = await useAsyncData(
  'news:categories',
  () => apiGet<CategoryItem[]>('/tourist/categories')
)

/** 分类筛选项（首个是"全部动态"） */
const filters = computed(() => [
  {id: null, name: T.news.filterAll},
  ...(categories.value ?? []).map(item => ({id: item.id, name: item.name}))
])

/** 封面占位文案（按分类 slug 区分，保留既有视觉） */
function isAnnouncement(slug: string | null | undefined): boolean {
  return slug === ANNOUNCEMENT_SLUG
}
</script>

<template>
  <div class="container news-page">
    <section class="page-intro"><span class="eyebrow">{{ T.news.introEyebrow }}</span>
      <h1>{{ T.news.introTitleLine1 }}<br/><span class="text-lime">{{ T.news.introTitleLine2 }}</span></h1>
      <p>{{ T.news.introDescription }}</p></section>
    <div :aria-label="T.news.filterLabel" class="news-filter" role="group">
      <button v-for="item in filters" :key="String(item.id)" :aria-pressed="categoryId === item.id"
              :class="{ active: categoryId === item.id }" @click="categoryId = item.id">{{ item.name }}
      </button>
      <span aria-live="polite" class="mono">{{ String(total).padStart(2, '0') }} {{ T.news.storiesUnit }}</span></div>

    <!-- 加载中 -->
    <div v-if="pending" class="news-state">
      <span class="news-spinner"/>
      <p>{{ T.common.loading }}</p>
    </div>

    <!-- 加载失败 -->
    <div v-else-if="error" class="news-state">
      <AppIcon name="alert" :size="30"/>
      <strong>{{ T.news.errorTitle }}</strong>
      <p>{{ T.news.errorHint }}</p>
      <button class="button button-outline" type="button" @click="refresh()">{{ T.common.retry }}</button>
    </div>

    <!-- 空数据 -->
    <div v-else-if="!items.length" class="news-state">
      <AppIcon name="inbox" :size="30"/>
      <strong>{{ T.news.emptyTitle }}</strong>
      <p>{{ T.news.emptyHint }}</p>
    </div>

    <template v-else>
      <div class="article-grid">
        <NuxtLink v-for="item in items" :key="item.slug" :to="`/news/${item.slug}`" class="article-card">
          <div class="article-cover">
            <img v-if="assetUrl(item.cover)" :src="assetUrl(item.cover)" :alt="item.title" height="520" width="990"
                 loading="lazy"/>
            <template v-else>
              <span class="mono">{{ isAnnouncement(item.category?.slug) ? 'FIND YOUR PEOPLE' : 'HELLO, WORLD.' }}</span>
              <AppIcon :name="isAnnouncement(item.category?.slug) ? 'users' : 'code'" :size="85"/>
              <span>{{ isAnnouncement(item.category?.slug) ? T.news.coverPlaceholderAnnouncement : T.news.coverPlaceholderExplore }}</span>
            </template>
            <span class="article-cover-arrow"><AppIcon :size="22" name="diagonal"/></span></div>
          <div class="news-meta"><span class="tag">{{ item.category?.name ?? T.news.filterAll }}</span>
            <time :datetime="toIsoDate(item.publishedAt || item.createdAt)" class="mono">{{ formatDotDate(item.publishedAt || item.createdAt) }}</time>
          </div>
          <h2>{{ item.title }}</h2>
          <p>{{ item.summary || T.common.emptyHint }}</p></NuxtLink>
      </div>

      <div v-if="hasMore" class="news-more">
        <button class="button button-outline" type="button" :disabled="loadingMore" @click="loadMore">
          {{ loadingMore ? T.news.loadingMore : T.news.loadMore }}
        </button>
      </div>
      <p v-if="loadMoreError" class="news-inline-error">
        <AppIcon name="alert" :size="13"/>
        {{ loadMoreError }}
      </p>
    </template>

    <div class="news-end mono">{{ T.news.endText }} <span>✳</span> {{ T.news.endHint }}</div>
    <div class="banner-wrapper">
      <JoinBanner/>
    </div>
  </div>
</template>

<style scoped>
.news-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 64px 20px;
    border: 1px solid var(--line);
    text-align: center;
    color: var(--muted);
    font-size: 12px
}

.news-state strong {
    color: var(--ink);
    font-size: 15px;
    font-weight: 550
}

.news-spinner {
    width: 20px;
    height: 20px;
    border: 2px solid var(--line);
    border-top-color: var(--lime);
    border-radius: 50%;
    animation: news-spin .8s linear infinite
}

@keyframes news-spin {
    to {
        transform: rotate(360deg)
    }
}

.news-more {
    display: flex;
    justify-content: center;
    margin-top: 36px
}

.news-inline-error {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 11.5px;
    color: #e58f80;
    margin-top: 12px
}
</style>
