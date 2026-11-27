<script setup lang="ts">
import type {ArticleListItem, Paged} from '~/types/api'
import {apiGet, assetUrl} from '~/utils/api'
import {formatDotDate, toIsoDate} from '~/utils/format'
import {T} from '~/data/texts'

useSeoMeta({
  title: T.home.seoTitle,
  description: T.home.seoDescription
})
// useReveal()

/** 首页新闻区：一次取回最新动态，置顶优先（与详情页的"相关文章"复用同一份数据） */
const {
    data: articles,
    pending,
    error,
    refresh
} = await useAsyncData(
  'site:articles',
  () => apiGet<Paged<ArticleListItem>>('/tourist/articles', {page: 1, pageSize: 100})
)

const items = computed(() => articles.value?.items ?? [])
/** 头条动态 */
const featured = computed(() => items.value[0] ?? null)
/** 其余动态（最多 4 条） */
const rest = computed(() => items.value.slice(1, 5))
</script>

<template>
  <div>
    <section class="hero container" aria-labelledby="hero-title">
      <div class="hero-copy">
        <h1 id="hero-title">{{ T.home.heroTitleLine1 }}<br/>{{ T.home.heroTitlePrefix }}<span
            class="text-lime">{{ T.home.heroTitleHighlight1 }}<span
            class="title-period"></span></span>{{ T.home.heroTitleMiddle }}<span
            class="text-lime">{{ T.home.heroTitleHighlight2 }}</span></h1>
        <p class="hero-description">{{ T.home.heroDescriptionLine1 }}<br/>{{ T.home.heroDescriptionLine2 }}<br
            class="desktop-only"/>{{ T.home.heroDescriptionLine3 }}</p>
      </div>
      <div class="hero-art">
        <ParticleSculpture/>
      </div>
      <div class="hero-bottom"><a href="#directions" class="scroll-cue"><span class="scroll-box"><AppIcon name="down"
                                                                                                           :size="14"/></span><span
          class="mono">{{ T.home.scrollCue }}</span></a>
        <span class="hero-manifesto">{{ T.home.modelCredit }}
<!--          <span class="mono">/ MORE THAN A CLUB</span>-->
        </span>
        <span
          class="mono hero-index">01 — 02</span></div>
    </section>

    <div class="tech-strip" :aria-label="T.home.techStripLabel">
      <div class="container tech-strip-inner">
        <span v-for="(item, index) in T.home.techStrip" :key="item.label" :class="{'strip-last': index === T.home.techStrip.length - 1}">{{ item.label }} <i>{{ item.mark }}</i></span>
      </div>
    </div>

    <!--    注释-->
    <!--    <section id="directions" class="section container">-->
    <!--      <div class="section-heading reveal">-->
    <!--        <div><span class="eyebrow"><span class="section-number">01 /</span> FIND YOUR PASSION</span>-->
    <!--          <h2>热爱不设限，<br/>探索有方向<span class="text-lime">。</span></h2></div>-->
    <!--        <div class="section-heading-aside"><p>不必一开始就很厉害。<br/>在动手、交流和协作中，找到自己的主场。</p>-->
    <!--          <NuxtLink to="/explore" class="text-link">找到你的方向-->
    <!--            <AppIcon name="diagonal" :size="16"/>-->
    <!--          </NuxtLink>-->
    <!--        </div>-->
    <!--      </div>-->
    <!--      <div class="direction-grid reveal">-->
    <!--        <NuxtLink v-for="item in directions" :key="item.id" :to="`/explore#${item.id}`" class="direction-card"-->
    <!--                  :class="`direction-${item.color}`">-->
    <!--          <div class="direction-card-top"><span class="direction-icon"><AppIcon :name="item.icon"-->
    <!--                                                                                :size="27"/></span><span-->
    <!--              class="mono direction-number">{{ item.number }}</span></div>-->
    <!--          <span class="direction-en mono">{{ item.en }}</span>-->
    <!--          <h3>{{ item.title }}</h3>-->
    <!--          <p>{{ item.description }}</p>-->
    <!--          <div class="direction-card-bottom"><span>{{ item.tags[0] }} <i>·</i> {{ item.tags[1] }}</span><span-->
    <!--              class="card-arrow"><AppIcon name="diagonal" :size="19"/></span></div>-->
    <!--        </NuxtLink>-->
    <!--      </div>-->
    <!--    </section>-->

    <!--    注释-->
    <!--    <section class="about-teaser section container">-->
    <!--      <div class="terminal-art reveal">-->
    <!--        <div class="terminal-titlebar">-->
    <!--          <div class="window-dots"><i/><i/><i/></div>-->
    <!--          <span class="mono">~/ict-association/hello.ts</span>-->
    <!--          <AppIcon name="code" :size="16"/>-->
    <!--        </div>-->
    <!--        <div class="terminal-code mono">-->
    <!--          <div><span class="line-number">01</span><span class="code-comment">// 一个让热爱持续发生的地方</span></div>-->
    <!--          <div><span class="line-number">02</span><span><b>const</b> association = {</span></div>-->
    <!--          <div><span class="line-number">03</span><span>&nbsp; spirit: <em>'保持好奇'</em>,</span></div>-->
    <!--          <div><span class="line-number">04</span><span>&nbsp; mode: <em>'一起成长'</em>,</span></div>-->
    <!--          <div><span class="line-number">05</span><span>&nbsp; possibilities: <b>Infinity</b></span></div>-->
    <!--          <div><span class="line-number">06</span><span>};</span></div>-->
    <!--          <div><span class="line-number">07</span><span>&nbsp;</span></div>-->
    <!--          <div><span class="line-number">08</span><span>you.<strong>join</strong>(association);<i class="code-cursor"/></span>-->
    <!--          </div>-->
    <!--        </div>-->
    <!--        <div class="terminal-output mono"><span>➜</span> Hello, new possibilities.-->
    <!--          <AppIcon name="spark" :size="15"/>-->
    <!--        </div>-->
    <!--        <span class="terminal-sticker">BETTER<br/><strong>TOGETHER.</strong><AppIcon name="diagonal" :size="25"/></span>-->
    <!--      </div>-->
    <!--      <div class="about-teaser-copy reveal"><span class="eyebrow"><span class="section-number">02 /</span> A PLACE TO BELONG</span>-->
    <!--        <h2>一个协会。<br/>不止一种可能。</h2>-->
    <!--        <p>我们是信息工程学院直属的信息通信技术协会。比起独自摸索，我们更相信一起探索的力量。</p>-->
    <!--        <p>从 Web-->
    <!--          前端教学到电脑问题答疑，从竞赛交流到游戏世界共创。在这里，知识被分享，想法被回应，每一份热爱都能找到同伴。</p>-->
    <!--        <NuxtLink to="/about" class="text-link">了解我们的故事-->
    <!--          <AppIcon name="diagonal" :size="17"/>-->
    <!--        </NuxtLink>-->
    <!--      </div>-->
    <!--    </section>-->

    <BannerCarousel/>

    <section class="news-section section container">
      <div class="section-heading reveal">
        <div><span class="eyebrow"><span class="section-number">01 /</span> {{ T.home.newsEyebrow }}</span>
          <h2>{{ T.home.newsTitle }}<span class="text-lime">~</span></h2></div>
        <NuxtLink to="/news" class="text-link">{{ T.home.newsLink }}
          <AppIcon name="diagonal" :size="16"/>
        </NuxtLink>
      </div>

      <!-- 加载中 -->
      <div v-if="pending" class="home-news-state">
        <span class="home-news-spinner"/>
        <p>{{ T.common.loading }}</p>
      </div>

      <!-- 加载失败 -->
      <div v-else-if="error" class="home-news-state">
        <AppIcon name="alert" :size="30"/>
        <strong>{{ T.home.newsErrorTitle }}</strong>
        <p>{{ T.home.newsErrorHint }}</p>
        <button class="button button-outline" type="button" @click="refresh()">{{ T.common.retry }}</button>
      </div>

      <!-- 暂无动态 -->
      <div v-else-if="!items.length" class="home-news-state">
        <AppIcon name="inbox" :size="30"/>
        <strong>{{ T.home.newsEmptyTitle }}</strong>
        <p>{{ T.home.newsEmptyHint }}</p>
      </div>

      <div v-else class="home-news-grid reveal">
        <NuxtLink v-if="featured" :to="`/news/${featured.slug}`" class="featured-news">
          <div class="featured-news-image">
            <img v-if="assetUrl(featured.cover)" :src="assetUrl(featured.cover)" :alt="featured.title"
                 width="990" height="520" loading="lazy"/>
            <div v-else class="featured-news-fallback">
              <span class="mono">OUR LITTLE UNIVERSE</span>
              <AppIcon name="spark" :size="70"/>
              <span>{{ featured.title }}</span>
            </div>
            <span class="image-label mono"><span
              class="status-dot"/> {{ featured.category?.name ?? T.news.filterAll }}</span><span
              class="image-arrow"><AppIcon name="diagonal"
                                            :size="25"/></span>
          </div>
          <div class="news-meta"><span class="tag">{{ featured.category?.name ?? T.news.filterAll }}</span>
            <time class="mono" :datetime="toIsoDate(featured.publishedAt || featured.createdAt)">{{ formatDotDate(featured.publishedAt || featured.createdAt) }}</time>
          </div>
          <h3>{{ featured.title }}</h3>
          <p>{{ featured.summary || T.common.emptyHint }}</p></NuxtLink>
        <div class="news-list">
          <NuxtLink v-for="item in rest" :key="item.slug" :to="`/news/${item.slug}`" class="news-list-item">
            <div class="news-meta"><span class="tag">{{ item.category?.name ?? T.news.filterAll }}</span>
              <time class="mono" :datetime="toIsoDate(item.publishedAt || item.createdAt)">{{ formatDotDate(item.publishedAt || item.createdAt) }}</time>
            </div>
            <h3>{{ item.title }}</h3>
            <p>{{ item.summary || T.common.emptyHint }}</p><span class="news-read">{{ T.news.readMore }}
              <AppIcon name="diagonal" :size="16"/></span>
          </NuxtLink>
        </div>
      </div>
    </section>
    <div class="container banner-wrapper">
      <JoinBanner/>
    </div>
  </div>
</template>

<style scoped>
.home-news-state {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
    padding: 60px 20px;
    border: 1px solid var(--line);
    text-align: center;
    color: var(--muted);
    font-size: 12px
}

.home-news-state strong {
    color: var(--ink);
    font-size: 15px;
    font-weight: 550
}

.home-news-spinner {
    width: 20px;
    height: 20px;
    border: 2px solid var(--line);
    border-top-color: var(--lime);
    border-radius: 50%;
    animation: home-news-spin .8s linear infinite
}

@keyframes home-news-spin {
    to {
        transform: rotate(360deg)
    }
}

.featured-news-fallback {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 16px;
    color: #c7d6b4;
    background: #22301c
}

.featured-news-fallback .mono {
    position: absolute;
    top: 20px;
    left: 20px;
    font-size: 9px;
    letter-spacing: .12em
}

.featured-news-fallback span:last-child {
    position: absolute;
    bottom: 20px;
    left: 20px;
    font-size: 13px;
    font-weight: 650
}
</style>
