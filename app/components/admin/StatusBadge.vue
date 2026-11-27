<script setup lang="ts">
/**
 * 后台状态徽标。
 *
 * 两套状态语义（与后端枚举一致）：
 * - 文章 `kind="post"`：0 草稿 / 1 已发布 / 2 已下架
 * - 留言 `kind="message"`：0 待审核 / 1 已通过 / 2 已驳回
 *
 * 文案统一取自 `T.admin.posts.status.*` 与 `T.admin.messages.tabs.*`。
 */
import {T} from '~/data/texts'

const props = withDefaults(defineProps<{
    /** 状态值（数字枚举） */
    status: number
    /** 状态语义，默认按文章处理 */
    kind?: 'post' | 'message'
}>(), {kind: 'post'})

/** 文章状态配色 */
const POST_TONES = ['is-grey', 'is-green', 'is-peach'] as const
/** 留言状态配色 */
const MESSAGE_TONES = ['is-peach', 'is-green', 'is-grey'] as const

const tone = computed(() => {
    const tones = props.kind === 'message' ? MESSAGE_TONES : POST_TONES
    return tones[props.status] ?? 'is-grey'
})

const label = computed(() => {
    if (props.kind === 'message') {
        if (props.status === 0) return T.admin.messages.tabs.pending
        if (props.status === 1) return T.admin.messages.tabs.approved
        if (props.status === 2) return T.admin.messages.tabs.rejected
        return ''
    }
    if (props.status === 0) return T.admin.posts.status.draft
    if (props.status === 1) return T.admin.posts.status.published
    if (props.status === 2) return T.admin.posts.status.offline
    return ''
})
</script>

<template>
  <span class="admin-tag" :class="tone">
    <span class="status-dot" :style="{width: '4px', height: '4px', background: 'currentColor', boxShadow: 'none'}"/>
    {{ label }}
  </span>
</template>
