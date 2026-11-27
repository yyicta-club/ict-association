<script setup lang="ts">
import {T} from '~/data/texts'

useSeoMeta({
  title: T.join.seoTitle,
  description: T.join.seoDescription
})
useReveal()
const openFaq = ref<number | null>(0)
const copyState = ref<string>(T.join.copyName)
let timer: ReturnType<typeof setTimeout> | undefined

/** 二维码图片的替代文本与下载文件名，同样属于文案常量 */
const faqs = T.join.faq
const qrImageAlt = T.join.qrAlt
const qrDownloadName = T.join.qrDownloadName

async function copyName() {
  try {
    await navigator.clipboard.writeText(T.nav.brandName);
    copyState.value = T.join.copied
  } catch {
    copyState.value = T.join.copyFailed
  }
  clearTimeout(timer)
  timer = setTimeout(() => {
    copyState.value = T.join.copyName
  }, 3000)
}

onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <div class="container join-page">
    <section class="page-intro"><span class="eyebrow"><span class="status-dot"/> {{ T.join.introEyebrow }}</span>
      <h1>{{ T.join.introTitleLine1 }}<br/><span class="text-lime">{{ T.join.introTitleLine2 }}</span></h1>
      <p>{{ T.join.introDescriptionLine1 }}<br/>{{ T.join.introDescriptionLine2 }}</p></section>
    <section class="join-layout">
      <div class="join-steps"><span class="eyebrow">{{ T.join.stepsEyebrow }}</span>
        <article><span class="step-number mono">01</span>
          <div><h2>{{ T.join.step1Title }}</h2>
            <p>{{ T.join.step1Description }}</p></div>
        </article>
        <article><span class="step-number mono">02</span>
          <div><h2>{{ T.join.step2Title }}</h2>
            <p>{{ T.join.step2Description }}</p>
            <button class="text-link" @click="copyName">
              <AppIcon name="copy" :size="15"/>
              <span aria-live="polite">{{ copyState }}</span></button>
          </div>
        </article>
        <article><span class="step-number mono">03</span>
          <div><h2>{{ T.join.step3Title }}</h2>
            <p>{{ T.join.step3Description }}</p></div>
        </article>
        <p class="join-small-note">
          <AppIcon name="spark" :size="16"/>
          {{ T.join.smallNote }}
        </p>
      </div>
      <div class="qr-card">
        <div class="qr-card-top"><span class="brand-mark"><AppIcon name="code" :size="23"/></span><span class="mono">{{ T.join.qrSlogan }}</span>
        </div>
        <h2>{{ T.join.qrTitleLine1 }}<br/>{{ T.join.qrTitleLine2 }}</h2>
        <div class="qr-image-wrap"><img src="/images/join-qr.png" :alt="qrImageAlt"
                                        width="280" height="280"/></div>
        <strong>{{ T.join.qrName }}</strong><span class="qr-caption">{{ T.join.qrCaption }}</span><a
          href="/images/join-qr.png" :download="qrDownloadName" class="button button-outline">{{ T.join.qrDownload }}
        <AppIcon name="down" :size="17"/>
      </a></div>
    </section>
    <section class="faq-section section">
      <div><span class="eyebrow">{{ T.join.faqEyebrow }}</span>
        <h2>{{ T.join.faqTitle }}<span class="text-lime">。</span></h2>
        <p>{{ T.join.faqHint }}</p></div>
      <div class="faq-list">
        <article v-for="(faq, index) in faqs" :key="faq.q">
          <button :aria-expanded="openFaq === index" :aria-controls="`faq-${index}`"
                  @click="openFaq = openFaq === index ? null : index"><span>{{ faq.q }}</span>
            <AppIcon :name="openFaq === index ? 'close' : 'plus'" :size="18"/>
          </button>
          <p v-if="openFaq === index" :id="`faq-${index}`">{{ faq.a }}</p></article>
      </div>
    </section>
  </div>
</template>
