<script setup lang="ts">
/**
 * 后台顶栏。
 *
 * - 标题映射取自 `T.admin.layout.menu.*`
 * - 通知面板：`GET /admin/notifications/list` 后端尚未实现，只展示占位说明
 * - 右上角管理员信息取自 `useAdminAuth()` 的真实登录态
 */
import {T} from '~/data/texts'

const emit = defineEmits<{ toggle: [] }>()

const route = useRoute()
const {admin} = useAdminAuth()

const titles: Record<string, {title: string, sub: string}> = {
    '/admin/overview': {title: T.admin.layout.menu.overview, sub: 'OVERVIEW'},
    '/admin/posts': {title: T.admin.layout.menu.posts, sub: 'POSTS'},
    '/admin/messages': {title: T.admin.layout.menu.messages, sub: 'MESSAGES'},
    '/admin/settings': {title: T.admin.layout.menu.settings, sub: 'SETTINGS'},
    '/admin/account': {title: T.admin.layout.menu.account, sub: 'ACCOUNT'}
}

const current = computed(() => titles[route.path] || {
    title: T.admin.layout.brandName,
    sub: T.admin.layout.brandSub
})

const now = ref('')
let timer: ReturnType<typeof setInterval> | undefined

function tick() {
    const date = new Date()
    now.value = date.toLocaleTimeString('zh-CN', {hour12: false})
}

onMounted(() => {
    tick()
    timer = setInterval(tick, 1000)
})
onUnmounted(() => clearInterval(timer))

const showNotify = ref(false)
const notifyRoot = ref<HTMLElement | null>(null)

function onDocClick(event: MouseEvent) {
    if (notifyRoot.value && !notifyRoot.value.contains(event.target as Node)) {
        showNotify.value = false
    }
}

onMounted(() => document.addEventListener('click', onDocClick))
onUnmounted(() => document.removeEventListener('click', onDocClick))

/** 管理员显示名：优先昵称，其次用户名 */
const displayName = computed(() => {
    return admin.value?.nickname || admin.value?.username || T.admin.layout.avatarFallback
})

/** 头像文字：显示名首字 */
const avatarText = computed(() => displayName.value.slice(0, 1) || T.admin.layout.avatarFallback)
</script>

<template>
  <header class="admin-topbar">
    <div class="admin-topbar-left">
      <button class="admin-burger" type="button" :aria-label="T.nav.openMenu" @click="emit('toggle')">
        <AdminIcon name="menu" :size="17"/>
      </button>
      <div class="admin-topbar-title" :key="route.path">
        <strong>{{ current.title }}</strong>
        <small>{{ current.sub }}</small>
      </div>
    </div>

    <div class="admin-topbar-right">
      <label class="admin-search">
        <AdminIcon name="search" :size="15"/>
        <input type="search" :placeholder="T.admin.layout.searchPlaceholder">
      </label>

      <span class="admin-clock"><b>{{ now || '--:--:--' }}</b></span>

      <div ref="notifyRoot" style="position: relative">
        <button class="admin-icon-btn" type="button" :aria-label="T.admin.layout.notificationsTitle"
                @click="showNotify = !showNotify">
          <AdminIcon name="bell" :size="16"/>
        </button>

        <Transition name="admin-drop">
          <div v-if="showNotify" class="admin-notify-panel">
            <div class="admin-notify-head">
              <span>{{ T.admin.layout.notificationsTitle }}</span>
            </div>
            <div class="admin-empty">
              <AdminIcon name="inbox" :size="34"/>
              <strong>{{ T.admin.layout.notificationsNotReady }}</strong>
              <p>{{ T.admin.layout.notificationsEmpty }}</p>
            </div>
          </div>
        </Transition>
      </div>

      <span class="admin-avatar is-square" :title="displayName">{{ avatarText }}</span>
    </div>
  </header>
</template>
