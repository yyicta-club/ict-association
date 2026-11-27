<script setup lang="ts">
import type {NuxtError} from '#app'
import {T} from '~/data/texts'

defineProps<{ error: NuxtError }>()
</script>
<template>
  <main class="error-page"><span class="mono text-lime">{{ error.statusCode }} / {{ T.errorPage.code }}</span>
    <h1>{{ T.errorPage.title }}</h1>
    <p>{{ T.errorPage.description }}</p>
    <button class="button button-lime" @click="clearError({ redirect: '/' })">{{ T.errorPage.backHome }}
      <AppIcon name="arrow" :size="18"/>
    </button>
  </main>
</template>
