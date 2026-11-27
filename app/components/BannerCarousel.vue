<script setup lang="ts">
/**
 * 首页轮播图区块。
 *
 * - 数据源：`GET /tourist/banners`（后端已过滤：只返回上架且在时间窗内的轮播图）
 * - 视觉沿用文章卡片的封面 / 箭头 / 标签元素，不引入新的设计语言
 * - 三态：加载中 / 加载失败（可重试）/ 暂无内容
 */
import type {BannerItem} from '~/types/api'
import {apiGet, assetUrl} from '~/utils/api'
import {T} from '~/data/texts'

/** 自动轮播间隔（毫秒） */
const ROTATE_INTERVAL = 6000

const {
    data: banners,
    pending,
    error,
    refresh
} = await useAsyncData('home:banners', () => apiGet<BannerItem[]>('/tourist/banners'))

const items = computed(() => banners.value ?? [])
const current = ref(0)
const paused = ref(false)

/** 当前展示的轮播图 */
const active = computed(() => items.value[current.value] ?? null)

/** 轮播图跳转地址：站内路径用 NuxtLink 跳转，外链新窗口打开 */
const isInternal = (url: string | null) => Boolean(url && url.startsWith('/') && !url.startsWith('//'))

let timer: ReturnType<typeof setInterval> | undefined

function startTimer() {
    stopTimer()
    if (items.value.length < 2) return
    timer = setInterval(() => {
        if (paused.value) return
        current.value = (current.value + 1) % items.value.length
    }, ROTATE_INTERVAL)
}

function stopTimer() {
    if (timer) {
        clearInterval(timer)
        timer = undefined
    }
}

function goTo(index: number) {
    const total = items.value.length
    if (!total) return
    current.value = (index + total) % total
}

const prev = () => goTo(current.value - 1)
const next = () => goTo(current.value + 1)

/** 轮播图数量变化时重启定时器 */
watch(() => items.value.length, () => {
    current.value = 0
    startTimer()
})

onMounted(startTimer)
onUnmounted(stopTimer)
</script>

<template>
  <section class="banner-carousel section container">
    <div class="section-heading reveal">
      <div><span class="eyebrow"><span class="section-number">02 /</span> {{ T.banner.eyebrow }}</span>
        <h2>{{ T.banner.title }}<span class="text-lime">。</span></h2></div>
      <span class="mono muted">{{ String(items.length).padStart(2, '0') }} SLIDES</span>
    </div>

    <!-- 加载中 -->
    <div v-if="pending" class="banner-state">
      <span class="banner-spinner"/>
      <p>{{ T.common.loading }}</p>
    </div>

    <!-- 加载失败 -->
    <div v-else-if="error" class="banner-state">
      <AppIcon name="alert" :size="30"/>
      <strong>{{ T.banner.errorTitle }}</strong>
      <p>{{ T.banner.errorHint }}</p>
      <button class="button button-outline" type="button" @click="refresh()">{{ T.common.retry }}</button>
    </div>

    <!-- 暂无内容 -->
    <div v-else-if="!items.length" class="banner-state">
      <AppIcon name="inbox" :size="30"/>
      <strong>{{ T.banner.emptyTitle }}</strong>
      <p>{{ T.banner.emptyHint }}</p>
    </div>

    <!-- 轮播主体 -->
    <div v-else class="banner-viewport reveal"
         @mouseenter="paused = true"
         @mouseleave="paused = false"
         @focusin="paused = true"
         @focusout="paused = false">
      <div v-for="(item, index) in items" :key="item.id"
           class="banner-slide" :class="{'is-active': index === current}">
        <component :is="isInternal(item.linkUrl) ? 'NuxtLink' : 'a'"
                   :to="isInternal(item.linkUrl) ? item.linkUrl : undefined"
                   :href="isInternal(item.linkUrl) ? undefined : (item.linkUrl ?? undefined)"
                   :target="isInternal(item.linkUrl) ? undefined : '_blank'"
                   :rel="isInternal(item.linkUrl) ? undefined : 'noopener noreferrer'"
                   class="banner-link">
          <img v-if="assetUrl(item.image)" :src="assetUrl(item.image)" :alt="item.title" loading="lazy">
          <div v-else class="banner-fallback">
            <span class="mono">HIGHLIGHTS</span>
            <AppIcon name="spark" :size="72"/>
            <span>{{ item.title }}</span>
          </div>
          <span class="image-label mono"><span class="status-dot"/> {{ item.title }}</span>
          <span class="image-arrow"><AppIcon name="diagonal" :size="25"/></span>
        </component>
      </div>

      <div v-if="items.length > 1" class="banner-controls">
        <button class="banner-arrow" type="button" :aria-label="T.banner.prev" @click="prev">
          <AppIcon name="arrow" :size="16" style="transform: rotate(180deg)"/>
        </button>
        <button v-for="(item, index) in items" :key="item.id" class="banner-dot"
                type="button" :class="{'is-active': index === current}"
                :aria-label="T.banner.indicator.replace('{index}', String(index + 1))"
                @click="goTo(index)"/>
        <button class="banner-arrow" type="button" :aria-label="T.banner.next" @click="next">
          <AppIcon name="arrow" :size="16"/>
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.banner-carousel {
    padding-top: 76px
}

.banner-viewport {
    position: relative;
    aspect-ratio: 1.95;
    overflow: hidden;
    background: #293b25
}

.banner-slide {
    position: absolute;
    inset: 0;
    opacity: 0;
    visibility: hidden;
    transition: opacity .6s ease, visibility .6s
}

.banner-slide.is-active {
    opacity: 1;
    visibility: visible
}

.banner-link {
    display: block;
    width: 100%;
    height: 100%;
    position: relative;
    overflow: hidden
}

.banner-link img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition: transform .7s;
    filter: saturate(.7) brightness(.85)
}

.banner-link:hover img {
    transform: scale(1.04);
    filter: saturate(.9) brightness(.95)
}

.banner-link:after {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(0deg, #0710076b, transparent 40%);
    pointer-events: none
}

.banner-fallback {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    color: #c7d6b4;
    background: #22301c
}

.banner-fallback .mono {
    font-size: 9px;
    letter-spacing: .14em;
    align-self: flex-start;
    position: absolute;
    top: 22px;
    left: 22px
}

.banner-fallback span:last-child {
    font-size: 13px;
    font-weight: 650;
    align-self: flex-start;
    position: absolute;
    bottom: 22px;
    left: 22px
}

.banner-controls {
    position: absolute;
    z-index: 2;
    right: 16px;
    bottom: 14px;
    display: flex;
    align-items: center;
    gap: 10px
}

.banner-arrow {
    width: 30px;
    height: 30px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--ink);
    border: 1px solid rgba(233, 239, 226, .35);
    background: rgba(7, 16, 7, .35);
    transition: border-color .2s, color .2s
}

.banner-arrow:hover {
    color: var(--lime);
    border-color: var(--lime)
}

.banner-dot {
    width: 7px;
    height: 7px;
    padding: 0;
    border-radius: 50%;
    background: rgba(233, 239, 226, .35);
    transition: background .2s, transform .2s
}

.banner-dot.is-active {
    background: var(--lime);
    transform: scale(1.25)
}

.banner-state {
    border: 1px solid var(--line);
    padding: 56px 24px;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    text-align: center;
    color: var(--muted);
    font-size: 12px
}

.banner-state strong {
    color: var(--ink);
    font-size: 15px;
    font-weight: 550
}

.banner-spinner {
    width: 20px;
    height: 20px;
    border: 2px solid var(--line);
    border-top-color: var(--lime);
    border-radius: 50%;
    animation: banner-spin .8s linear infinite
}

@keyframes banner-spin {
    to {
        transform: rotate(360deg)
    }
}
</style>
