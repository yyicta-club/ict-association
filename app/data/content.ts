/**
 * 站点静态长内容。
 *
 * - 这里只保留**不会随接口变化的长文案常量**（探索方向卡等）
 * - 协会动态、分类、轮播图等数据一律来自后端接口，不再在这里维护 mock
 * - 展示型短文案统一放在 `~/data/texts` 的文案字典里
 */

export interface DirectionItem {
    id: string
    number: string
    icon: string
    title: string
    en: string
    description: string
    tags: string[]
    color: string
    lessons: string[]
}

export const directions: DirectionItem[] = [
    {
        id: 'web',
        number: '01',
        icon: 'code',
        title: 'Web 开发',
        en: 'BUILD THE WEB',
        description: '从第一行 HTML，到可交互的完整作品。让每一个想法，都能在浏览器里发生。',
        tags: ['Vue / Nuxt', '创意交互', '前端工程'],
        color: 'green',
        lessons: ['HTML 与 CSS：搭建你的第一张网页', 'JavaScript：让页面回应你的操作', 'Vue 与 Nuxt：把想法组织成应用', '作品打磨：性能、可访问性与发布']
    },
    {
        id: 'hardware',
        number: '02',
        icon: 'cpu',
        title: '硬件与网络',
        en: 'UNDER THE HOOD',
        description: '拆解问题，也探索原理。一起了解计算机与网络，让技术真正解决身边的小事。',
        tags: ['电脑答疑', '设备维护', '网络基础'],
        color: 'blue',
        lessons: ['了解计算机硬件与系统组成', '梳理故障现象与排查思路', '学习设备维护与数据保护', '理解局域网、IP 地址与网络连接']
    },
    {
        id: 'competition',
        number: '03',
        icon: 'trophy',
        title: '竞赛与实践',
        en: 'CHALLENGE YOURSELF',
        description: '和有经验的伙伴一起，把知识带到真实挑战中。走出舒适区，做一点不一样的东西。',
        tags: ['经验分享', '组队交流', '项目实践'],
        color: 'peach',
        lessons: ['找到适合自己的竞赛与实践方向', '与学长学姐交流参赛经验', '寻找互补的队友，拆解项目任务', '打磨作品表达与展示能力']
    },
    {
        id: 'community',
        number: '04',
        icon: 'blocks',
        title: '玩家与共创',
        en: 'CREATE TOGETHER',
        description: '认真写代码，也认真玩。走进我们的 Minecraft 世界，把天马行空变成共同的作品。',
        tags: ['Minecraft', '协作建造', '灵感碰撞'],
        color: 'purple',
        lessons: ['在协会群获取服务器连接与客户端说明', '了解社区规则与基础指令', '探索、建造，分享你的创意', '和伙伴协作完成一片属于我们的世界']
    }
]
