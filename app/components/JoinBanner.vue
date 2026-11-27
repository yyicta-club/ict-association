<script setup lang="ts">
import {T} from '~/data/texts'
</script>

<template>
  <section class="join-banner reveal">
    <div><span class="eyebrow"><span class="status-dot"/> {{ T.joinBanner.eyebrow }}</span>
      <h2>{{ T.joinBanner.titleLine1 }}<br class="mobile-only"/>{{ T.joinBanner.titleLine2 }}</h2>
      <p>{{ T.joinBanner.description }}</p></div>
    <NuxtLink to="/join" class="button button-lime">{{ T.joinBanner.action }}
      <AppIcon name="diagonal" :size="19"/>
    </NuxtLink>
    <span class="join-banner-art" aria-hidden="true">✳</span></section>
</template>
