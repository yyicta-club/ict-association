<script setup lang="ts">
import {T} from '~/data/texts'

definePageMeta({layout: 'admin', middleware: 'admin'})

useHead({title: `${T.admin.layout.brandName} · ${T.admin.layout.brandSub}`})

await navigateTo('/admin/overview', {replace: true})
</script>

<template>
  <div/>
</template>
