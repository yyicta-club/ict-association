import {texts} from './app/data/texts'

export default defineNuxtConfig({
  compatibilityDate: '2026-11-17',
  devtools: { enabled: false },
  css: ['~/assets/css/main.css', '~/assets/css/admin.css'],
  runtimeConfig: {
    public: {
      /** 后端接口地址（Bun + Hono，默认监听 8787）；可用 NUXT_PUBLIC_API_BASE 覆盖 */
      apiBase: 'http://127.0.0.1:8787',
      /** 静态资源（图片）对外访问前缀；留空则只使用后端返回的 url */
      staticBase: ''
    }
  },
  app: {
    head: {
      htmlAttrs: { lang: 'zh-CN' },
      title: texts.seo.siteTitle,
      meta: [
        { name: 'description', content: texts.seo.siteDescription },
        { name: 'theme-color', content: '#111310' }
      ],
      link: [{ rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }]
    },
    pageTransition: { name: 'page', mode: 'out-in' }
  },
  typescript: { strict: true }
})
