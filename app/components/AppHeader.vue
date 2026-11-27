<script setup lang="ts">
import {T} from '~/data/texts'

const route = useRoute()
const mobileOpen = ref(false)
const searchDialog = ref<HTMLDialogElement>()
const searchInput = ref<HTMLInputElement>()
const query = ref('')
const navigation = [
  {label: T.nav.home, to: '/'},
  {label: T.nav.news, to: '/news'},
  {label: T.nav.explore, to: '/explore'},
  {label: T.nav.about, to: '/about'}
]
const results = computed(() => {
  const term = query.value.trim().toLowerCase()
  return T.search.items.filter(item => `${item.title} ${item.description}`.toLowerCase().includes(term))
})
const searchHint = computed(() => query.value ? `${results.value.length} ${T.nav.searchResultUnit}` : T.nav.searchHint)

/**
 * 无障碍标签文案统一来自 nav 命名空间。
 */

function openSearch() {
  mobileOpen.value = false
  searchDialog.value?.showModal()
  nextTick(() => searchInput.value?.focus())
}

function closeSearch() {
  searchDialog.value?.close();
  query.value = ''
}

function handleKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openSearch()
  }
  if (event.key === 'Escape') mobileOpen.value = false
}

watch(() => route.fullPath, () => {
  mobileOpen.value = false;
  closeSearch()
})
onMounted(() => window.addEventListener('keydown', handleKey))
onUnmounted(() => window.removeEventListener('keydown', handleKey))
</script>

<template>
  <header class="site-header">
    <div class="header-inner container">
      <NuxtLink to="/" class="brand" :aria-label="T.nav.homeAria">
        <span class="brand-mark"><AppIcon name="code" :size="24"/></span>
        <span class="brand-copy"><strong>{{ T.nav.brandName }}<span class="brand-period">.</span></strong><small>{{ T.nav.brandSub }}</small></span>
      </NuxtLink>
      <nav class="desktop-nav" :aria-label="T.nav.mainNavLabel">
        <NuxtLink v-for="item in navigation" :key="item.to" :to="item.to"
                  :class="{ active: item.to === '/' ? route.path === '/' : route.path.startsWith(item.to) }">
          {{ item.label }}
        </NuxtLink>
      </nav>
      <div class="header-actions">
        <button class="search-trigger" :aria-label="T.nav.searchLabel" @click="openSearch">
          <AppIcon name="search" :size="18"/>
          <kbd>⌘ K</kbd></button>
        <NuxtLink to="/join" class="button button-small button-outline header-join">{{ T.nav.join }}
          <AppIcon name="diagonal" :size="16"/>
        </NuxtLink>
        <button class="icon-button mobile-menu-button" :aria-expanded="mobileOpen" aria-controls="mobile-navigation"
                :aria-label="mobileOpen ? T.nav.closeMenu : T.nav.openMenu" @click="mobileOpen = !mobileOpen">
          <AppIcon :name="mobileOpen ? 'close' : 'menu'"/>
        </button>
      </div>
    </div>
    <nav v-if="mobileOpen" id="mobile-navigation" class="mobile-navigation" :aria-label="T.nav.mobileNavLabel">
      <NuxtLink v-for="(item, index) in [...navigation, { label: T.nav.join, to: '/join' }]" :key="item.to"
                :to="item.to"><span class="mono">0{{ index + 1 }}</span>{{ item.label }}
        <AppIcon name="diagonal"/>
      </NuxtLink>
    </nav>
    <dialog ref="searchDialog" class="search-dialog" :aria-label="T.nav.searchDialogLabel"
            @click="event => { if (event.target === searchDialog) closeSearch() }" @close="query = ''">
      <div class="search-dialog-inner">
        <div class="search-field">
          <AppIcon name="search"/>
          <input ref="searchInput" v-model="query" type="search" :placeholder="T.nav.searchPlaceholder"
                 :aria-label="T.nav.searchInputLabel"/>
          <button class="icon-button" :aria-label="T.nav.searchClose" @click="closeSearch">
            <AppIcon name="close"/>
          </button>
        </div>
        <p class="search-hint mono">{{ searchHint }}</p>
        <div class="search-results">
          <NuxtLink v-for="item in results" :key="item.to" :to="item.to" @click="closeSearch"><span><small>{{
              item.type
            }}</small><strong>{{ item.title }}</strong><p>{{ item.description }}</p></span>
            <AppIcon name="diagonal"/>
          </NuxtLink>
          <div v-if="!results.length" class="search-empty">
            {{ T.nav.searchEmpty }}<br/><span>{{ T.nav.searchEmptyHint }}</span></div>
        </div>
        <div class="search-bottom mono">{{ T.nav.searchFooter }} <span>{{ T.nav.searchFooterMotto }}</span></div>
      </div>
    </dialog>
  </header>
</template>
