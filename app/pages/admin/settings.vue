<script setup lang="ts">
/**
 * 站点设置（占位）。
 *
 * - `GET/POST /admin/settings` 后端尚未实现 → 所有表单控件只读 / 禁用，
 *   页面保留分区块结构与底部操作栏，等待接口上线后直接接入
 * - 「安全与账号」相关能力已迁移到 `/admin/account`，本页不再重复
 */
import type {PostStatus} from '~/types/api'
import {T} from '~/data/texts'

definePageMeta({layout: 'admin', middleware: 'admin'})

useHead({title: T.admin.settings.seoTitle})

const sections = [
    {id: 'basic', label: T.admin.settings.sections.basic, icon: 'globe'},
    {id: 'contact', label: T.admin.settings.sections.contact, icon: 'mail'},
    {id: 'content', label: T.admin.settings.sections.content, icon: 'layers'},
    {id: 'danger', label: T.admin.settings.sections.danger, icon: 'alert'}
]

const activeSection = ref('basic')

/** 后端暂无站点设置接口，这里只保留只读占位值 */
const settings = reactive({
    siteName: '',
    tagline: '',
    description: '',
    icp: '',
    email: '',
    qqGroup: '',
    dmSpace: '',
    announcement: false,
    messageReview: false,
    defaultPostStatus: 0 as PostStatus
})

const postStatusOptions: {label: string, value: PostStatus}[] = [
    {label: T.admin.posts.status.draft, value: 0},
    {label: T.admin.posts.status.published, value: 1},
    {label: T.admin.posts.status.offline, value: 2}
]
</script>

<template>
  <div>
    <header class="admin-page-head">
      <div>
        <p class="eyebrow">
          <span class="section-number">04</span>
          <span class="mono">SETTINGS</span>
        </p>
        <h1>{{ T.admin.settings.title }}</h1>
        <p>{{ T.admin.settings.description }}</p>
      </div>
    </header>

    <div class="admin-empty" style="margin-bottom: 20px">
      <AdminIcon name="alert" :size="34"/>
      <strong>{{ T.admin.settings.notReadyTitle }}</strong>
      <p>{{ T.admin.settings.notReadyHint }}</p>
    </div>

    <div class="admin-settings">
      <nav class="admin-settings-nav">
        <a v-for="section in sections" :key="section.id" :href="`#${section.id}`"
           :class="{'is-active': activeSection === section.id}" @click="activeSection = section.id">
          <AdminIcon :name="section.icon" :size="14"/>
          {{ section.label }}
        </a>
      </nav>

      <div class="admin-stack">
        <article id="basic" class="admin-panel">
          <div class="admin-panel-head">
            <div>
              <h2>{{ T.admin.settings.sections.basic }}</h2>
              <p>{{ T.admin.settings.basicDescription }}</p>
            </div>
          </div>
          <div class="admin-panel-body">
            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.siteName }}</strong>
                <small>{{ T.admin.settings.fields.siteNameHint }}</small>
              </div>
              <input v-model="settings.siteName" class="admin-input" type="text" disabled>
            </div>

            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.tagline }}</strong>
                <small>{{ T.admin.settings.fields.taglineHint }}</small>
              </div>
              <input v-model="settings.tagline" class="admin-input" type="text" disabled>
            </div>

            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.description }}</strong>
                <small>{{ T.admin.settings.fields.descriptionHint }}</small>
              </div>
              <textarea v-model="settings.description" class="admin-input" rows="3" disabled/>
            </div>

            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.icp }}</strong>
                <small>{{ T.admin.settings.fields.icpHint }}</small>
              </div>
              <input v-model="settings.icp" class="admin-input" type="text" disabled>
            </div>
          </div>
        </article>

        <article id="contact" class="admin-panel">
          <div class="admin-panel-head">
            <div>
              <h2>{{ T.admin.settings.sections.contact }}</h2>
              <p>{{ T.admin.settings.contactDescription }}</p>
            </div>
          </div>
          <div class="admin-panel-body">
            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.email }}</strong>
                <small>{{ T.admin.settings.fields.emailHint }}</small>
              </div>
              <input v-model="settings.email" class="admin-input" type="email" disabled>
            </div>

            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.qqGroup }}</strong>
                <small>{{ T.admin.settings.fields.qqGroupHint }}</small>
              </div>
              <input v-model="settings.qqGroup" class="admin-input" type="text" disabled>
            </div>

            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.dmSpace }}</strong>
                <small>{{ T.admin.settings.fields.dmSpaceHint }}</small>
              </div>
              <input v-model="settings.dmSpace" class="admin-input" type="text" disabled>
            </div>
          </div>
        </article>

        <article id="content" class="admin-panel">
          <div class="admin-panel-head">
            <div>
              <h2>{{ T.admin.settings.sections.content }}</h2>
              <p>{{ T.admin.settings.contentDescription }}</p>
            </div>
          </div>
          <div class="admin-panel-body">
            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.announcement }}</strong>
                <small>{{ T.admin.settings.fields.announcementHint }}</small>
              </div>
              <AdminToggleSwitch v-model="settings.announcement" disabled
                                 :label="T.admin.settings.fields.announcement"/>
            </div>

            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.messageReview }}</strong>
                <small>{{ T.admin.settings.fields.messageReviewHint }}</small>
              </div>
              <AdminToggleSwitch v-model="settings.messageReview" disabled
                                 :label="T.admin.settings.fields.messageReview"/>
            </div>

            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.defaultPostStatus }}</strong>
                <small>{{ T.admin.settings.fields.defaultPostStatusHint }}</small>
              </div>
              <div class="admin-segmented">
                <button v-for="item in postStatusOptions" :key="item.value" type="button" disabled
                        :class="{'is-active': settings.defaultPostStatus === item.value}">
                  {{ item.label }}
                </button>
              </div>
            </div>
          </div>
        </article>

        <article id="danger" class="admin-panel admin-danger-zone">
          <div class="admin-panel-head">
            <div>
              <h2>{{ T.admin.settings.sections.danger }}</h2>
              <p>{{ T.admin.settings.dangerDescription }}</p>
            </div>
          </div>
          <div class="admin-panel-body">
            <div class="admin-form-row">
              <div class="admin-form-label">
                <strong>{{ T.admin.settings.fields.clearCache }}</strong>
                <small>{{ T.admin.settings.fields.clearCacheHint }}</small>
              </div>
              <button class="admin-btn is-danger" type="button" disabled>
                <AdminIcon name="refresh" :size="15"/>
                {{ T.admin.settings.fields.clearCache }}
              </button>
            </div>
          </div>
        </article>

        <div class="admin-savebar">
          <p>{{ T.admin.settings.savebar }}</p>
          <div class="admin-page-actions">
            <button class="admin-btn" type="button" disabled>
              {{ T.admin.settings.discard }}
            </button>
            <button class="admin-btn is-primary" type="button" disabled>
              <AdminIcon name="check" :size="15"/>
              {{ T.common.save }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
