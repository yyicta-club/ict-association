<script setup lang="ts">
/**
 * 后台主布局：侧边栏 + 顶栏 + 内容区 + 移动端底部导航。
 *
 * 底部导航与侧边栏主菜单保持一致（5 项），文案取自 `T.admin.layout.menu.*`。
 */
import {T} from '~/data/texts'

const open = ref(false)
const route = useRoute()

watch(() => route.path, () => {
    open.value = false
})

const bottomNav = [
    {to: '/admin/overview', label: T.admin.layout.menu.overview, icon: 'dashboard'},
    {to: '/admin/posts', label: T.admin.layout.menu.posts, icon: 'file'},
    {to: '/admin/messages', label: T.admin.layout.menu.messages, icon: 'mail'},
    {to: '/admin/settings', label: T.admin.layout.menu.settings, icon: 'settings'},
    {to: '/admin/account', label: T.admin.layout.menu.accountShort, icon: 'users'}
]
</script>

<template>
  <div class="admin-shell">
    <AdminSidebar :class="{'is-open': open}"/>

    <Transition name="admin-fade">
      <div v-if="open" class="admin-sidebar-mask" @click="open = false"/>
    </Transition>

    <div class="admin-main">
      <AdminTopbar @toggle="open = !open"/>
      <main class="admin-content">
        <slot/>
      </main>
    </div>

    <nav class="admin-bottom-nav">
      <NuxtLink v-for="item in bottomNav" :key="item.to" :to="item.to"
                :class="{'is-active': route.path.startsWith(item.to)}">
        <AdminIcon :name="item.icon" :size="17"/>
        <span>{{ item.label }}</span>
      </NuxtLink>
    </nav>

    <AdminToastHost/>
  </div>
</template>
