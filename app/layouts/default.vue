<script setup lang="ts">
import {T} from '~/data/texts'
</script>

<template>
  <div class="site-shell">
    <a class="skip-link" href="#main-content">{{ T.common.skipToContent }}</a>
    <AppHeader/>
    <main id="main-content">
      <slot/>
    </main>
    <AppFooter/>
  </div>
</template>
