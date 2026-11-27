<script setup lang="ts">
import {T} from '~/data/texts'
</script>

<template>
  <footer class="site-footer">
    <div class="container">
      <div class="footer-top">
        <NuxtLink to="/" class="footer-brand">
          <AppIcon name="code" :size="26"/>
          {{ T.nav.brandName }}
        </NuxtLink>
        <p>{{ T.footer.slogan }}</p><a href="#main-content" class="back-top">{{ T.footer.backTop }}
        <AppIcon name="arrow" :size="16"/>
      </a></div>
      <div class="footer-wordmark" aria-hidden="true">STAY CURIOUS<span>↗</span></div>
      <div class="footer-bottom"><span>{{ T.footer.copyright }}</span><span
          class="mono footer-built"><span class="status-dot"/> {{ T.footer.builtWith }}</span>
        <NuxtLink to="/join">{{ T.footer.createLink }}
          <AppIcon name="diagonal" :size="14"/>
        </NuxtLink>
      </div>
    </div>
  </footer>
</template>
