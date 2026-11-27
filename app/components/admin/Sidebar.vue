<script setup lang="ts">
/**
 * 后台侧边栏。
 *
 * - 主菜单：概览 / 文章 / 留言 / 设置 / 管理员配置系统
 * - 留言徽标来自真实接口：`GET /admin/comment/list?status=0&pageSize=1` 的 total
 *   （接口失败时静默隐藏徽标，不影响页面）
 * - 底部管理员信息与退出登录走 `useAdminAuth()` 的真实登录态
 */
import type {AdminCommentItem, Paged} from '~/types/api'
import {apiGet} from '~/utils/api'
import {T} from '~/data/texts'

const route = useRoute()
const {admin, logout} = useAdminAuth()

const primary = [
    {to: '/admin/overview', label: T.admin.layout.menu.overview, icon: 'dashboard'},
    {to: '/admin/posts', label: T.admin.layout.menu.posts, icon: 'file'},
    {to: '/admin/messages', label: T.admin.layout.menu.messages, icon: 'mail'},
    {to: '/admin/settings', label: T.admin.layout.menu.settings, icon: 'settings'},
    {to: '/admin/account', label: T.admin.layout.menu.account, icon: 'users'}
]

/** 待审核留言数量（失败静默，徽标不展示） */
const {data: pendingComments} = useAsyncData('admin:pending-comments', async () => {
    try {
        return await apiGet<Paged<AdminCommentItem>>('/admin/comment/list', {status: 0, pageSize: 1})
    } catch {
        return null
    }
})

const pendingCount = computed(() => pendingComments.value?.total ?? 0)

function isActive(to: string) {
    return route.path === to || route.path.startsWith(`${to}/`)
}

/** 显示名：优先昵称，其次用户名 */
const displayName = computed(() => {
    return admin.value?.nickname || admin.value?.username || T.admin.layout.avatarFallback
})

/** 头像文字：显示名首字 */
const avatarText = computed(() => displayName.value.slice(0, 1) || T.admin.layout.avatarFallback)

/** 角色（后端返回的原始值） */
const roleText = computed(() => admin.value?.role || '')

async function handleLogout() {
    await logout()
}
</script>

<template>
  <aside class="admin-sidebar">
    <NuxtLink to="/admin/overview" class="admin-brand">
      <span class="admin-brand-mark">
        <AdminIcon name="layers" :size="19"/>
      </span>
      <span class="admin-brand-copy">
        <strong>{{ T.admin.layout.brandName }}</strong>
        <small>{{ T.admin.layout.brandSub }}</small>
      </span>
    </NuxtLink>

    <nav class="admin-nav">
      <div class="admin-nav-group">
        <p class="admin-nav-label">{{ T.admin.layout.mainLabel }}</p>
        <NuxtLink v-for="(item, index) in primary" :key="item.to" :to="item.to"
                  class="admin-nav-item" :class="{'is-active': isActive(item.to)}"
                  :style="{animationDelay: `${index * 55}ms`}">
          <AdminIcon :name="item.icon" :size="17"/>
          <span>{{ item.label }}</span>
          <span v-if="item.to === '/admin/messages' && pendingCount > 0" class="admin-nav-badge">{{ pendingCount }}</span>
        </NuxtLink>
      </div>

      <div class="admin-nav-group">
        <p class="admin-nav-label">{{ T.admin.layout.otherLabel }}</p>
        <a href="/" class="admin-nav-item" style="animation-delay: 220ms">
          <AdminIcon name="external" :size="17"/>
          <span>{{ T.admin.layout.viewSite }}</span>
        </a>
        <button class="admin-nav-item" type="button"
                style="animation-delay: 275ms; background: none; border: 0; cursor: pointer; font-family: inherit"
                @click="handleLogout">
          <AdminIcon name="logout" :size="17"/>
          <span>{{ T.admin.layout.logout }}</span>
        </button>
      </div>
    </nav>

    <div class="admin-sidebar-foot">
      <div class="admin-user">
        <span class="admin-avatar">{{ avatarText }}</span>
        <span class="admin-user-copy">
          <strong>{{ displayName }}</strong>
          <small>
            <span class="status-dot"/>
            {{ T.admin.layout.online }}<template v-if="roleText"> · {{ roleText }}</template>
          </small>
        </span>
      </div>
    </div>
  </aside>
</template>
