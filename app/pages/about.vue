<script setup lang="ts">
import {T} from '~/data/texts'

useSeoMeta({
  title: T.about.seoTitle,
  description: T.about.seoDescription
})
useReveal()

/** 「我们的共识」三条卡片文案统一来自文案字典 */
const values = T.about.values
</script>

<template>
  <div class="container">
    <section class="page-intro about-intro"><span class="eyebrow">{{ T.about.introEyebrow }}</span>
      <h1>{{ T.about.introTitleLine1 }}<br/><span class="text-lime">{{ T.about.introTitleLine2 }}</span></h1>
      <div class="about-intro-bottom"><p>{{ T.about.introDescriptionLine1 }}<br/>{{ T.about.introDescriptionLine2 }}
      </p><span class="mono">{{ T.about.introSloganLine1 }}<br/>{{ T.about.introSloganLine2 }}</span></div>
    </section>
    <section class="mission-panel reveal">
      <div class="mission-symbol" aria-hidden="true">✳</div>
      <div><span class="eyebrow">{{ T.about.missionEyebrow }}</span>
        <h2>{{ T.about.missionTitleLine1 }}<br/>{{ T.about.missionTitleLine2 }}</h2>
        <p>{{ T.about.missionDescription }}</p></div>
    </section>
    <section class="section">
      <div class="section-heading reveal">
        <div><span class="eyebrow">{{ T.about.valuesEyebrow }}</span>
          <h2>{{ T.about.valuesTitle }}<span class="text-lime">。</span></h2></div>
        <span class="mono muted">{{ T.about.valuesSlogan }}</span></div>
      <div class="values-grid">
        <article v-for="value in values" :key="value.number" class="value-item reveal">
          <div class="value-top">
            <AppIcon :name="value.icon" :size="30"/>
            <span class="mono">{{ value.number }}</span></div>
          <h3>{{ value.title }}</h3>
          <p>{{ value.body }}</p></article>
      </div>
    </section>
    <section class="about-details section reveal"><span class="eyebrow">{{ T.about.detailsEyebrow }}</span>
      <div><h2>{{ T.about.detailsTitleLine1 }}<br/>{{ T.about.detailsTitleLine2 }}</h2>
        <p>{{ T.about.detailsDescriptionLine1 }}</p>
        <p>{{ T.about.detailsDescriptionLine2 }}</p>
        <NuxtLink to="/explore" class="text-link">{{ T.about.detailsLink }}
          <AppIcon name="diagonal" :size="18"/>
        </NuxtLink>
      </div>
    </section>
    <div class="banner-wrapper">
      <JoinBanner/>
    </div>
  </div>
</template>
