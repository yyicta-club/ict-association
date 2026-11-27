<script setup lang="ts">
/**
 * 管理员登录。
 *
 * - 真实鉴权：`POST /admin/login`，由 `useAdminAuth().login()` 统一处理
 * - 失败时展示后端返回的中文文案（`useAdminAuth().error`）
 * - 成功后跳转到 `route.query.redirect`（仅接受站内 `/admin/...` 路径）
 */
import {T} from '~/data/texts'

definePageMeta({layout: 'admin-auth'})

useHead({title: T.admin.login.seoTitle})

const route = useRoute()
const {token, pending, error, login} = useAdminAuth()

const account = ref('')
const password = ref('')
const showPassword = ref(false)
const localError = ref('')

/** 本地校验错误优先，其次是后端返回的错误文案 */
const displayError = computed(() => localError.value || error.value)

/** 重新输入时清掉上一次的错误提示 */
watch([account, password], () => {
    localError.value = ''
    error.value = ''
})

/** 已登录时不再停留在登录页 */
if (token.value) {
    await navigateTo('/admin/overview', {replace: true})
}

/** 只接受站内后台路径，避免开放重定向 */
function resolveRedirect(): string {
    const raw = route.query.redirect
    const target = Array.isArray(raw) ? raw[0] : raw
    if (typeof target === 'string'
        && !target.startsWith('//')
        && !target.includes('://')
        && (target === '/admin' || target.startsWith('/admin/'))) {
        return target
    }
    return '/admin/overview'
}

async function submit() {
    localError.value = ''

    const username = account.value.trim()
    if (!username || !password.value) {
        localError.value = T.admin.login.emptyCredential
        return
    }

    const ok = await login(username, password.value)
    if (!ok) return

    await navigateTo(resolveRedirect(), {replace: true})
}
</script>

<template>
  <div class="admin-auth-brand">
    <div class="admin-auth-orbit"/>
    <div class="admin-auth-orbit is-two"/>

    <div class="admin-auth-brand-head">
      <span class="admin-brand-mark">
        <AdminIcon name="layers" :size="19"/>
      </span>
      <span>
        <strong>{{ T.admin.layout.brandName }}</strong>
        <small>{{ T.admin.login.brandSub }}</small>
      </span>
    </div>

    <div class="admin-auth-copy">
      <p class="eyebrow">
        <span class="status-dot"/>
        <span class="mono">{{ T.admin.login.eyebrow }}</span>
      </p>
      <h1>{{ T.admin.login.titleLine1 }}<br>{{ T.admin.login.titleLine2 }}</h1>
      <p>{{ T.admin.login.description }}</p>
    </div>

    <div class="admin-auth-terminal">
      <div class="admin-auth-terminal-bar">
        <i/><i/><i/>
        <span>{{ T.admin.login.terminalHost }}</span>
      </div>
      <div class="admin-auth-terminal-body">
        <div><span class="dim">$</span> npm run dev</div>
        <div><span class="dim">$</span> nuxt dev --host 127.0.0.1</div>
        <div><span class="ok">✓</span> Vite client warmed up</div>
        <div><span class="ok">✓</span> Listening on <span class="ok">http://127.0.0.1:3000</span></div>
        <div><span class="dim">$</span> <span class="caret"/></div>
      </div>
    </div>
  </div>

  <div class="admin-auth-panel">
    <div class="admin-auth-card">
      <header>
        <p class="eyebrow">
          <span class="section-number">01</span>
          <span class="mono">{{ T.admin.login.signInEyebrow }}</span>
        </p>
        <h2>{{ T.admin.login.cardTitle }}</h2>
        <p>{{ T.admin.login.cardDescription }}</p>
      </header>

      <form novalidate @submit.prevent="submit">
        <div class="admin-field-group">
          <label class="admin-input-label" for="admin-account">{{ T.admin.login.accountLabel }}</label>
          <div class="admin-input-wrap">
            <input id="admin-account" v-model="account" class="admin-input" type="text" autocomplete="username"
                   :placeholder="T.admin.login.accountPlaceholder">
          </div>
        </div>

        <div class="admin-field-group">
          <label class="admin-input-label" for="admin-password">{{ T.admin.login.passwordLabel }}</label>
          <div class="admin-input-wrap">
            <input id="admin-password" v-model="password" class="admin-input"
                   :type="showPassword ? 'text' : 'password'" autocomplete="current-password"
                   :placeholder="T.admin.login.passwordPlaceholder">
            <button class="admin-input-action" type="button"
                    :aria-label="showPassword ? T.admin.login.hidePassword : T.admin.login.showPassword"
                    @click="showPassword = !showPassword">
              <AdminIcon :name="showPassword ? 'eye-off' : 'eye'" :size="16"/>
            </button>
          </div>
        </div>

        <p v-if="displayError" class="admin-error-text">
          <AdminIcon name="alert" :size="13"/>
          {{ displayError }}
        </p>

        <button class="admin-btn is-primary admin-auth-submit" type="submit" :disabled="pending">
          <span v-if="pending" class="admin-spinner"/>
          <AdminIcon v-else name="logout" :size="15"/>
          {{ pending ? T.admin.login.submitting : T.admin.login.submit }}
        </button>
      </form>

      <div class="admin-auth-hint">
        <AdminIcon name="info" :size="15"/>
        <span>{{ T.admin.login.hint }}</span>
      </div>

      <p class="admin-auth-foot">
        <NuxtLink to="/">
          {{ T.admin.login.backToSite }}
          <AdminIcon name="chevron" :size="12"/>
        </NuxtLink>
      </p>
    </div>
  </div>
</template>
