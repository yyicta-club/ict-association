<script setup lang="ts">
const props = withDefaults(defineProps<{
    modelValue: boolean
    label?: string
    disabled?: boolean
}>(), {label: '', disabled: false})

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

function toggle() {
    if (props.disabled) return
    emit('update:modelValue', !props.modelValue)
}
</script>

<template>
  <button type="button" class="admin-switch" :class="{'is-on': modelValue}" role="switch"
          :aria-checked="modelValue" :aria-label="label || 'Toggle'" :disabled="disabled" @click="toggle"/>
</template>
