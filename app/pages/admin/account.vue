<script setup lang="ts">
import type {AdminIdentity, AdminSettingsResult, CreateAdminResult} from '~/types/api'
import {T} from '~/data/texts'
import {ApiError, apiPost} from '~/utils/api'

definePageMeta({layout: 'admin', middleware: 'admin'})

useHead({title: T.admin.account.seoTitle})

const {push} = useToast()
const {admin, loginProfile, ensureProfile, patchIdentity} = useAdminAuth()

/** 用户名规则与后端保持一致：字母、数字、下划线、中划线与点 */
const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/
/** 邮箱规则与后端保持一致：xxx@yyy.zzz */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** 用户名长度上限（与后端一致） */
const USERNAME_MAX_LENGTH = 50
/** 密码最短长度（与后端一致） */
const PASSWORD_MIN_LENGTH = 8

/** 模板占位符替换：把 `{name}` 换成实际值 */
function fmt(template: string, vars: Record<string, string | number>): string {
    return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match))
}

/** 统一取后端返回的错误文案（409 冲突等直接透传后端 message） */
function errorText(error: unknown): string {
    if (error instanceof ApiError) return error.message
    if (error instanceof Error && error.message) return error.message
    return T.admin.account.toast.failed
}

/* ============================ 当前管理员 ============================ */

/** `GET /admin/me` 的资料（不含邮箱）；中间件已经拉过一次，这里兜底确保拿到 */
await ensureProfile()

/**
 * 登录返回的管理员资料（含 email）。
 *
 * `GET /admin/me` 只返回 id / username / nickname / role，不含邮箱，
 * 所以邮箱取自登录时保存的 `loginProfile`；拿不到时按"未填写"展示，
 * 并允许直接在下方设置。
 */

/** 已知邮箱；拿不到时为 null，界面按"未填写"降级 */
const profileEmail = ref<string | null>(loginProfile.value?.email ?? null)

const currentUsername = computed(() => admin.value?.username ?? '')
const currentIdentity = computed<AdminIdentity | null>(() => admin.value ?? null)

/* ============================ 修改资料 ============================ */

const editForm = reactive({
    username: '',
    password: '',
    email: ''
})
/** 邮箱是否被手动编辑过：没动过就不提交该字段，避免误清空 */
const emailTouched = ref(false)
const showEditPassword = ref(false)
const savingProfile = ref(false)
/** 最近一次修改实际变更的字段 */
const changedFields = ref<string[]>([])

function resetEdit(): void {
    editForm.username = currentUsername.value
    editForm.password = ''
    editForm.email = profileEmail.value ?? ''
    emailTouched.value = false
}

/** 初始化表单（资料来自 `GET /admin/me`） */
resetEdit()

/** 用户名校验；required 为 false 时允许留空（表示不修改） */
function validateUsername(value: string, required: boolean): string {
    const trimmed = value.trim()
    if (!trimmed) return required ? T.admin.account.validation.usernameRequired : ''
    if (!USERNAME_PATTERN.test(trimmed)) return T.admin.account.validation.usernamePattern
    if (trimmed.length > USERNAME_MAX_LENGTH) return T.admin.account.validation.usernameLength
    return ''
}

/** 密码校验；required 为 false 时允许留空（表示不修改） */
function validatePassword(value: string, required: boolean): string {
    if (!value) return required ? T.admin.account.validation.passwordRequired : ''
    if (value.length < PASSWORD_MIN_LENGTH) return T.admin.account.validation.passwordLength
    return ''
}

/** 邮箱校验；允许留空 */
function validateEmail(value: string): string {
    const trimmed = value.trim()
    if (!trimmed) return ''
    if (!EMAIL_PATTERN.test(trimmed)) return T.admin.account.validation.emailPattern
    return ''
}

async function submitProfile(): Promise<void> {
    const usernameError = validateUsername(editForm.username, false)
    if (usernameError) {
        push({type: 'error', title: usernameError})
        return
    }
    const passwordError = validatePassword(editForm.password, false)
    if (passwordError) {
        push({type: 'error', title: passwordError})
        return
    }
    const emailError = validateEmail(editForm.email)
    if (emailError) {
        push({type: 'error', title: emailError})
        return
    }

    const payload: {username?: string, password?: string, email?: string} = {}
    const username = editForm.username.trim()
    if (username && username !== currentUsername.value) payload.username = username
    if (editForm.password) payload.password = editForm.password
    /** email 传空串表示清空邮箱 */
    if (emailTouched.value) payload.email = editForm.email.trim()

    if (!Object.keys(payload).length) {
        push({type: 'error', title: T.admin.account.validation.nothingToChange})
        return
    }

    savingProfile.value = true
    try {
        const result = await apiPost<AdminSettingsResult>('/admin/user/settings', payload)

        if (payload.username) {
            /** 同步侧边栏展示的用户名 */
            patchIdentity({username: result.username})
        }
        profileEmail.value = result.email
        changedFields.value = result.changedFields
        editForm.password = ''
        editForm.email = result.email ?? ''
        emailTouched.value = false

        push({type: 'success', title: T.admin.account.toast.updated})
    } catch (err) {
        push({type: 'error', title: errorText(err)})
    } finally {
        savingProfile.value = false
    }
}

/* ============================ 创建管理员 ============================ */

const createForm = reactive({
    username: '',
    password: '',
    email: ''
})
const showCreatePassword = ref(false)
const creating = ref(false)

async function submitCreate(): Promise<void> {
    const usernameError = validateUsername(createForm.username, true)
    if (usernameError) {
        push({type: 'error', title: usernameError})
        return
    }
    const passwordError = validatePassword(createForm.password, true)
    if (passwordError) {
        push({type: 'error', title: passwordError})
        return
    }
    const emailError = validateEmail(createForm.email)
    if (emailError) {
        push({type: 'error', title: emailError})
        return
    }

    const payload: {username: string, password: string, email?: string} = {
        username: createForm.username.trim(),
        password: createForm.password
    }
    const email = createForm.email.trim()
    if (email) payload.email = email

    creating.value = true
    try {
        const result = await apiPost<CreateAdminResult>('/admin/user/create', payload)
        push({
            type: 'success',
            title: fmt(T.admin.account.toast.created, {username: result.username}),
            description: result.email ?? undefined
        })

        createForm.username = ''
        createForm.password = ''
        createForm.email = ''
    } catch (err) {
        /** 409（用户名 / 邮箱已占用）直接透传后端 message */
        push({type: 'error', title: errorText(err)})
    } finally {
        creating.value = false
    }
}
</script>

<template>
  <div>
    <header class="admin-page-head">
      <div>
        <p class="eyebrow">
          <span class="section-number">05</span>
          <span class="mono">ACCOUNT</span>
        </p>
        <h1>{{ T.admin.account.title }}</h1>
        <p>{{ T.admin.account.description }}</p>
      </div>
    </header>

    <div class="admin-stack">
      <!-- 区块一：当前管理员（只读） -->
      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.account.profileTitle }}</h2>
            <p>{{ T.admin.account.profileDescription }}</p>
          </div>
        </div>
        <div class="admin-panel-body">
          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.profileId }}</strong>
            </div>
            <div class="admin-readonly mono">{{ currentIdentity?.id ?? '—' }}</div>
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.profileUsername }}</strong>
            </div>
            <div class="admin-readonly mono">{{ currentIdentity?.username ?? '—' }}</div>
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.profileNickname }}</strong>
            </div>
            <div class="admin-readonly">{{ currentIdentity?.nickname || T.admin.account.profileEmpty }}</div>
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.profileRole }}</strong>
            </div>
            <div class="admin-readonly">{{ currentIdentity?.role || T.admin.account.roleUnknown }}</div>
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.profileEmail }}</strong>
              <small>{{ T.admin.account.profileHint }}</small>
            </div>
            <div class="admin-readonly">{{ profileEmail || T.admin.account.profileEmpty }}</div>
          </div>
        </div>
      </article>

      <!-- 区块二：修改资料 -->
      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.account.editTitle }}</h2>
            <p>{{ T.admin.account.editDescription }}</p>
          </div>
        </div>
        <div class="admin-panel-body">
          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.usernameLabel }}</strong>
              <small>{{ T.admin.account.usernameHint }}</small>
            </div>
            <input v-model="editForm.username" class="admin-input" type="text" autocomplete="username"
                   :placeholder="T.admin.account.usernamePlaceholder">
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.passwordLabel }}</strong>
              <small>{{ T.admin.account.passwordHint }}</small>
            </div>
            <div class="admin-input-wrap">
              <input v-model="editForm.password" class="admin-input" autocomplete="new-password"
                     :type="showEditPassword ? 'text' : 'password'"
                     :placeholder="T.admin.account.passwordPlaceholder">
              <button class="admin-input-action" type="button"
                      :aria-label="showEditPassword ? T.admin.account.hidePassword : T.admin.account.showPassword"
                      @click="showEditPassword = !showEditPassword">
                <AdminIcon :name="showEditPassword ? 'eye-off' : 'eye'" :size="16"/>
              </button>
            </div>
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.emailLabel }}</strong>
              <small>{{ T.admin.account.emailHint }}</small>
            </div>
            <input v-model="editForm.email" class="admin-input" type="email" autocomplete="email"
                   :placeholder="T.admin.account.emailPlaceholder" @input="emailTouched = true">
          </div>
        </div>
      </article>

      <!-- 区块三：创建管理员 -->
      <article class="admin-panel">
        <div class="admin-panel-head">
          <div>
            <h2>{{ T.admin.account.createTitle }}</h2>
            <p>{{ T.admin.account.createDescription }}</p>
          </div>
        </div>
        <div class="admin-panel-body">
          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.createUsernameLabel }}</strong>
              <small>{{ T.admin.account.usernameHint }}</small>
            </div>
            <input v-model="createForm.username" class="admin-input" type="text" autocomplete="off"
                   :placeholder="T.admin.account.createUsernamePlaceholder">
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.createPasswordLabel }}</strong>
              <small>{{ T.admin.account.passwordHint }}</small>
            </div>
            <div class="admin-input-wrap">
              <input v-model="createForm.password" class="admin-input" autocomplete="new-password"
                     :type="showCreatePassword ? 'text' : 'password'"
                     :placeholder="T.admin.account.createPasswordPlaceholder">
              <button class="admin-input-action" type="button"
                      :aria-label="showCreatePassword ? T.admin.account.hidePassword : T.admin.account.showPassword"
                      @click="showCreatePassword = !showCreatePassword">
                <AdminIcon :name="showCreatePassword ? 'eye-off' : 'eye'" :size="16"/>
              </button>
            </div>
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.createEmailLabel }}</strong>
              <small>{{ T.admin.account.emailHint }}</small>
            </div>
            <input v-model="createForm.email" class="admin-input" type="email" autocomplete="off"
                   :placeholder="T.admin.account.createEmailPlaceholder">
          </div>

          <div class="admin-form-row">
            <div class="admin-form-label">
              <strong>{{ T.admin.account.createSubmit }}</strong>
              <small>{{ T.admin.account.createDescription }}</small>
            </div>
            <button class="admin-btn is-primary" type="button" :disabled="creating" @click="submitCreate">
              <span v-if="creating" class="admin-spinner"/>
              <AdminIcon v-else name="plus" :size="15"/>
              {{ creating ? T.admin.account.creating : T.admin.account.createSubmit }}
            </button>
          </div>
        </div>
      </article>

      <!-- 底部操作栏 -->
      <div class="admin-savebar">
        <p>
          <template v-if="changedFields.length">
            {{ T.admin.account.changedFields }}：{{ changedFields.join('、') }}
          </template>
          <template v-else>{{ T.admin.account.editDescription }}</template>
        </p>
        <div class="admin-page-actions">
          <button class="admin-btn" type="button" :disabled="savingProfile" @click="resetEdit">
            {{ T.admin.account.discard }}
          </button>
          <button class="admin-btn is-primary" type="button" :disabled="savingProfile" @click="submitProfile">
            <span v-if="savingProfile" class="admin-spinner"/>
            <AdminIcon v-else name="check" :size="15"/>
            {{ savingProfile ? T.admin.account.submitting : T.admin.account.submit }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-readonly {
    font-size: 12.5px;
    color: var(--ink);
    word-break: break-all
}
</style>
