<script setup lang="ts">
import {directions} from '~/data/content'
import {T} from '~/data/texts'

useSeoMeta({
  title: T.explore.seoTitle,
  description: T.explore.seoDescription
})
useReveal()
const activeAccordion = ref<string | null>('web')
</script>

<template>
  <div class="container">
    <section class="page-intro"><span class="eyebrow">{{ T.explore.introEyebrow }}</span>
      <h1>{{ T.explore.introTitleLine1 }}<br/><span class="text-lime">{{ T.explore.introTitleLine2 }}</span></h1>
      <p>{{ T.explore.introDescriptionLine1 }}<br/>{{ T.explore.introDescriptionLine2 }}</p>
      <nav class="direction-tabs" :aria-label="T.explore.tabsLabel"><a v-for="item in directions" :key="item.id"
                                                                       :href="`#${item.id}`"><span class="mono">{{
          item.number
        }}</span>{{ item.title }}
        <AppIcon name="down" :size="14"/>
      </a></nav>
    </section>
    <section v-for="item in directions" :id="item.id" :key="item.id" class="explore-detail reveal"
             :class="`direction-${item.color}`">
      <div class="explore-visual"><span class="mono">FIELD / {{ item.number }}</span>
        <div class="explore-glyph">
          <AppIcon :name="item.icon" :size="110"/>
        </div>
        <span class="mono">{{ item.en }}</span></div>
      <div class="explore-body">
        <div class="explore-heading"><span class="eyebrow">{{ item.en }}</span><span
            class="mono muted">0{{ item.number.slice(1) }} / 04</span></div>
        <h2>{{ item.title }}</h2>
        <p>{{ item.description }}</p>
        <div class="tags"><span v-for="tag in item.tags" :key="tag" class="tag">{{ tag }}</span></div>
        <button class="accordion-trigger" :aria-expanded="activeAccordion === item.id"
                :aria-controls="`path-${item.id}`"
                @click="activeAccordion = activeAccordion === item.id ? null : item.id">{{ T.explore.learnMore }}
          <AppIcon :name="activeAccordion === item.id ? 'close' : 'plus'" :size="17"/>
        </button>
        <div v-if="activeAccordion === item.id" :id="`path-${item.id}`" class="learning-path"><p class="path-note">{{
            item.id === 'web' ? T.explore.pathNoteWeb : T.explore.pathNoteOther
          }}</p>
          <ol>
            <li v-for="(lesson, index) in item.lessons" :key="lesson"><span class="mono">0{{
                index + 1
              }}</span>{{ lesson }}
            </li>
          </ol>
        </div>
        <NuxtLink :to="item.id === 'community' ? '/news' : '/join'" class="text-link">
          {{ item.id === 'community' ? T.explore.communityLink : T.explore.partnersLink }}
          <AppIcon name="diagonal" :size="16"/>
        </NuxtLink>
      </div>
    </section>
    <div class="banner-wrapper">
      <JoinBanner/>
    </div>
  </div>
</template>
