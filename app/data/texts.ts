/**
 * 全站文案字典。
 *
 * 约定：
 * - 所有页面、组件、`useSeoMeta`、toast 文案都从这里取，不再散落硬编码
 * - 按命名空间分组：common / nav / home / news / about / explore / join / banner /
 *   comments / footer / admin.* / errors / seo
 * - 长内容（方向卡、FAQ 正文等）仍留在 `data/content.ts`，这里只放展示型文案
 * - 后续做多语言时，只需把本文件替换为按语言分组的字典（扩展点见下方 `TextDictionary`）
 */

export const texts = {
    /* ============================ 通用 ============================ */
    common: {
        loading: '加载中…',
        errorTitle: '加载失败',
        errorHint: '请检查网络连接后重试',
        emptyTitle: '暂无数据',
        emptyHint: '换个筛选条件再看看',
        retry: '重新加载',
        success: '操作成功',
        failed: '操作失败',
        cancel: '取消',
        confirm: '确认',
        close: '关闭',
        closeToast: '关闭提示',
        total: '总计',
        pauseAnimation: '暂停动画',
        playAnimation: '播放动画',
        save: '保存',
        saving: '保存中…',
        submit: '提交',
        submitting: '提交中…',
        delete: '删除',
        edit: '编辑',
        back: '返回',
        all: '全部',
        viewAll: '查看全部',
        search: '搜索',
        notReady: '接口尚未就绪',
        placeholder: '--',
        unit: '条',
        piece: '篇',
        /** 列表分页摘要：共 {count} 条 · 第 {page} / {pages} 页 */
        listSummary: '共 {count} 条 · 第 {page} / {pages} 页',
        /** 跳转到主要内容（无障碍） */
        skipToContent: '跳转到主要内容'
    },

    /* ============================ 全站搜索 ============================ */
    search: {
        /** 搜索结果条目（页头搜索面板的快捷链接） */
        items: [
            {title: '关于协会', description: '我们的理念与成长方向', to: '/about', type: '页面'},
            {title: '探索方向', description: 'Web 开发、硬件、竞赛与共创', to: '/explore', type: '页面'},
            {title: '协会动态', description: '公告与社区更新', to: '/news', type: '页面'},
            {title: '加入我们', description: '到梦空间部落与加入指引', to: '/join', type: '页面'}
        ]
    },

    /* ============================ 错误页 ============================ */
    errorPage: {
        code: 'LOST IN EXPLORATION',
        title: '这条路，暂时还没写好。',
        description: '试着回到起点，换一个方向继续探索。',
        backHome: '回到首页'
    },

    /* ============================ 导航 / 页头 ============================ */
    nav: {
        brandName: '信息通信技术协会',
        brandSub: 'INFORMATION & COMMUNICATION TECHNOLOGY',
        home: '首页',
        news: '协会动态',
        explore: '探索方向',
        about: '关于协会',
        join: '加入我们',
        searchLabel: '搜索网站（Ctrl K）',
        searchPlaceholder: '搜索方向、公告、加入方式…',
        searchHint: '探索协会 / QUICK LINKS',
        searchResultUnit: '条结果',
        searchEmpty: '暂时没有找到相关内容。',
        searchEmptyHint: '试试「Web」「Minecraft」或「加入」。',
        searchClose: '关闭搜索',
        searchFooter: 'ESC 关闭',
        searchFooterMotto: '保持好奇，总会有所发现。',
        mainNavLabel: '主导航',
        mobileNavLabel: '移动导航',
        searchDialogLabel: '搜索网站',
        searchInputLabel: '搜索关键词',
        openMenu: '打开菜单',
        closeMenu: '关闭菜单',
        homeAria: '信息通信技术协会首页'
    },

    /* ============================ 页脚 ============================ */
    footer: {
        slogan: '用技术连接彼此，让热爱持续发生。',
        backTop: '回到顶部',
        copyright: '© 2026 信息通信技术协会 · 信息工程学院',
        builtWith: 'BUILT WITH CURIOSITY & NUXT',
        createLink: '一起创造点什么'
    },

    /* ============================ 首页 ============================ */
    home: {
        seoTitle: '信息通信技术协会 · 保持好奇，创造可能',
        seoDescription: '信息工程学院直属协会。探索 Web 开发、硬件网络与创意实践，和有趣的人，一起创造有意思的事。',
        heroTitleLine1: '信息协会',
        heroTitlePrefix: '找到',
        heroTitleHighlight1: '同好',
        heroTitleMiddle: '，学习',
        heroTitleHighlight2: '进步',
        heroDescriptionLine1: '这里是信息通信技术协会。',
        heroDescriptionLine2: '一群热爱技术的人，一个让想法发生的地方。',
        heroDescriptionLine3: '本站仅由协会成员维护，欢迎加入我们。',
        scrollCue: 'SCROLL TO DISCOVER',
        techStripLabel: '探索、编程、连接、创造',
        logoAria: 'logo 模型粒子化雕塑，可通过鼠标交互',
        modelCredit: '模型由27hrs提供',
        techStrip: [
            {label: 'EXPLORE', mark: '↗'},
            {label: 'CODE', mark: '✳'},
            {label: 'CONNECT', mark: '↗'},
            {label: 'CREATE', mark: '✳'},
            {label: 'REPEAT', mark: '↗'}
        ],
        newsEyebrow: "WHAT'S HAPPENING",
        newsTitle: '协会新闻，相当新鲜了',
        newsLink: '全部动态',
        bannerTitle: '正在发生',
        bannerEyebrow: 'HIGHLIGHTS',
        newsEmptyTitle: '暂时还没有协会动态',
        newsEmptyHint: '发布第一篇动态后，它会出现在这里。',
        newsErrorTitle: '动态加载失败',
        newsErrorHint: '请稍后重试，或直接访问协会动态页面。'
    },

    /* ============================ 协会动态 ============================ */
    news: {
        seoTitle: '协会动态 · 信息通信技术协会',
        seoDescription: '查看协会公告、Minecraft 社区更新及到梦空间部落加入指引。',
        introEyebrow: 'THE LATEST / 协会动态',
        introTitleLine1: '每一次发生，',
        introTitleLine2: '都值得被看见。',
        introDescription: '记录我们的更新、相遇与共同创造。',
        filterAll: '全部动态',
        filterLabel: '筛选动态类别',
        storiesUnit: 'STORIES',
        endText: "YOU'RE ALL CAUGHT UP",
        endHint: '更多故事，正在路上。',
        emptyTitle: '这个分类下还没有动态',
        emptyHint: '换一个分类看看，或稍后再来。',
        loadMore: '加载更多',
        loadingMore: '正在加载…',
        errorTitle: '动态加载失败',
        errorHint: '请检查网络后重试。',
        detailBack: '返回全部动态',
        readMore: '阅读详情',
        detailAuthor: '信息通信技术协会',
        copyLink: '复制链接',
        copied: '链接已复制',
        copyFailed: '请从地址栏复制链接',
        relatedTitle: '继续探索',
        relatedEyebrow: 'MORE STORIES',
        calloutTitle: '找到伙伴，让故事继续。',
        calloutDescription: '活动安排、服务地址与最新消息，请以协会群内正式通知为准。',
        calloutLink: '加入我们',
        sourcePrefix: '内容整理自协会公告',
        notFoundTitle: '这篇动态暂时不存在',
        coverPlaceholderAnnouncement: '在这里，连接彼此。',
        coverPlaceholderExplore: '从这里，一起出发。'
    },

    /* ============================ 关于协会 ============================ */
    about: {
        seoTitle: '关于协会 · 信息通信技术协会',
        seoDescription: '信息工程学院直属协会。构建计算机学习平台，提升实操能力，让每一份热爱都能找到同伴。',
        introEyebrow: 'ABOUT US / 认识我们',
        introTitleLine1: '技术让我们相遇。',
        introTitleLine2: '热爱，让我们同行。',
        introDescriptionLine1: '信息通信技术协会，是信息工程学院直属协会。',
        introDescriptionLine2: '我们为愿意探索的你，搭建一个共享知识、交流技术、动手实践的平台。',
        introSloganLine1: 'CURIOUS MINDS.',
        introSloganLine2: 'CONNECTED FUTURES.',
        missionEyebrow: 'OUR MISSION',
        missionTitleLine1: '构建计算机学习平台，',
        missionTitleLine2: '提升实操能力。',
        missionDescription: '以「打造精品协会，弘扬计算机应用技术」为目标，在学习、维护与实践中理解技术，也在彼此支持中收获成长。',
        valuesEyebrow: 'WHAT WE BELIEVE',
        valuesTitle: '我们的共识',
        valuesSlogan: 'LESS ALONE. MORE POSSIBLE.',
        values: [
            {
                number: '01',
                title: '好奇，是一切的起点。',
                body: '不急着给自己贴标签。多问一个为什么，多试一种可能，技术世界永远值得再往前走一步。',
                icon: 'spark'
            },
            {
                number: '02',
                title: '分享，让成长发生。',
                body: '一个问题、一次经验、一段代码，都可能成为别人前进的起点。我们鼓励提问，也珍视每一次认真回答。',
                icon: 'users'
            },
            {
                number: '03',
                title: '动手，把想法变成作品。',
                body: '学习使用和维护计算机、网络设备，在实践中理解知识；通过竞赛与活动，提升实操能力和计算机素养。',
                icon: 'code'
            }
        ],
        detailsEyebrow: 'EVERYDAY AT ICT',
        detailsTitleLine1: '有问题，来聊聊。',
        detailsTitleLine2: '有想法，来试试。',
        detailsDescriptionLine1: '协会日常授课主要围绕 Web 前端开发与设计。我们也在群内交流各种电脑问题，学习计算机与网络设备的使用、维护和排查思路。',
        detailsDescriptionLine2: '想参加比赛，可以联系有参赛经验的学长学姐；想在代码之外发挥创造力，也可以走进协会的 Minecraft 世界。你不必什么都会，只需要愿意迈出第一步。',
        detailsLink: '看看我们在探索什么'
    },

    /* ============================ 探索方向 ============================ */
    explore: {
        seoTitle: '探索方向 · 信息通信技术协会',
        seoDescription: '探索 Web 前端开发、硬件网络、竞赛实践与 Minecraft 社区共创，找到你的技术成长方向。',
        introEyebrow: 'THE PLAYGROUND / 探索方向',
        introTitleLine1: '让好奇心，',
        introTitleLine2: '有处可去。',
        introDescriptionLine1: '从一个小问题开始，到完成自己的作品。',
        introDescriptionLine2: '四个探索方向，无数种成长的可能。',
        tabsLabel: '探索方向目录',
        learnMore: '从这里开始探索',
        pathNoteWeb: '参考成长路径 · 具体授课安排以群内通知为准',
        pathNoteOther: '探索建议 · 与协会伙伴一起交流实践',
        communityLink: '看看我们的世界',
        partnersLink: '找到一起探索的伙伴',
        directionsTitle: '四个方向',
        directionsEyebrow: 'WHERE WE GO',
        lessonsTitle: '我们会一起做'
    },

    /* ============================ 加入我们 ============================ */
    join: {
        seoTitle: '加入我们 · 信息通信技术协会',
        seoDescription: '带上好奇心，加入信息通信技术协会。扫描到梦空间部落二维码，找到一起探索技术的伙伴。',
        introEyebrow: "THERE'S A PLACE FOR YOU",
        introTitleLine1: '下一行代码，',
        introTitleLine2: '和我们一起写。',
        introDescriptionLine1: '无论起点在哪，热爱总能让我们相遇。',
        introDescriptionLine2: '带上你的好奇心，来认识一些同频的人。',
        stepsEyebrow: 'HOW TO FIND US / 找到组织',
        step1Title: '打开「到梦空间」',
        step1Description: '使用你的学校账号登录到梦空间，进入部落页面。',
        step2Title: '找到信息通信技术协会',
        step2Description: '扫描右侧二维码，或在部落中搜索协会名称。',
        step3Title: '加入部落，开启探索',
        step3Description: '关注协会活动通知。具体入会和群聊安排，请按协会正式通知操作。',
        copyName: '复制协会名称',
        copied: '名称已复制',
        copyFailed: '请长按选择：信息通信技术协会',
        smallNote: '二维码来自协会 2026.11.08 公告。若扫码失效，可搜索协会名称。',
        qrSlogan: 'SCAN. CONNECT. CREATE.',
        qrTitleLine1: '你的下一站，',
        qrTitleLine2: '在这里。',
        qrName: '到梦空间 · 信息通信技术协会',
        qrCaption: '保存二维码，在到梦空间中识别',
        qrDownload: '保存加入二维码',
        qrAlt: '信息通信技术协会到梦空间部落加入二维码',
        qrDownloadName: '信息通信技术协会-到梦空间.png',
        faqEyebrow: 'A FEW THINGS TO KNOW',
        faqTitle: '你可能想知道',
        faqHint: '更多问题，欢迎加入后一起聊聊。',
        faq: [
            {
                q: '没有编程基础，也可以加入吗？',
                a: '欢迎带着好奇心来认识我们。你可以从 Web 基础和电脑使用等话题开始交流。具体招新条件与入会流程，请以协会发布的正式通知为准。'
            },
            {
                q: '协会平时主要做什么？',
                a: '日常授课主要围绕 Web 前端开发与设计，同时提供电脑问题交流、设备维护经验分享、竞赛交流，以及 Minecraft 社区共创。'
            },
            {
                q: '怎么获得活动通知和参与方式？',
                a: '可以先通过到梦空间加入协会部落，关注平台内通知。具体授课、活动报名、群聊加入等安排，请查看协会正式通知或联系协会负责人。'
            },
            {
                q: '怎么加入 Minecraft 服务器？',
                a: '请在协会群内获取当前连接地址、客户端文件及社区规则。网站展示的是 2026 年 11 月 11 日的更新公告，实时状态和版本以群内通知为准。'
            }
        ]
    },

    /* ============================ 加入横幅 ============================ */
    joinBanner: {
        eyebrow: 'YOUR NEXT CHAPTER',
        titleLine1: '下一次突破，',
        titleLine2: '从「一起」开始。',
        description: '带上你的好奇心。剩下的，我们一起探索。',
        action: '成为我们的一员'
    },

    /* ============================ 轮播图 ============================ */
    banner: {
        title: '正在发生',
        eyebrow: 'HIGHLIGHTS',
        emptyTitle: '暂时没有轮播内容',
        emptyHint: '管理员上架轮播图后，它会出现在首页顶部。',
        errorTitle: '轮播图加载失败',
        errorHint: '请稍后重试。',
        prev: '上一张',
        next: '下一张',
        indicator: '切换到第 {index} 张'
    },

    /* ============================ 评论区 ============================ */
    comments: {
        title: '评论区',
        subtitle: '每一次回应，都是一次连接。',
        countUnit: '条讨论',
        emptyTitle: '还没有人留言',
        emptyHint: '来做第一个分享的人吧。',
        errorTitle: '评论加载失败',
        errorHint: '请检查网络后重试。',
        nicknameLabel: '昵称',
        nicknamePlaceholder: '怎么称呼你？',
        emailLabel: '邮箱',
        emailPlaceholder: '选填，仅管理员可见',
        contentLabel: '评论内容',
        contentPlaceholder: '说点什么吧，支持 Markdown 语法…',
        replyTo: '回复',
        cancelReply: '取消回复',
        submit: '发表评论',
        submitting: '发表中…',
        submitted: '评论已提交，审核通过后显示',
        like: '点赞',
        likeSuccess: '已点赞',
        replyHint: '正在回复 {name}',
        markdownHint: '支持 Markdown 语法，可直接粘贴图片链接',
        rateLimited: '操作太频繁，请 {seconds} 秒后再试',
        loginRequired: '请先填写昵称再发表',
        emptyReply: '回复内容不能为空'
    },

    /* ============================ 后台 · 布局 ============================ */
    admin: {
        layout: {
            brandName: '信息通信技术协会',
            brandSub: 'ADMIN CONSOLE',
            mainLabel: '主菜单',
            otherLabel: '其他',
            viewSite: '查看站点',
            logout: '退出登录',
            online: '在线',
            avatarFallback: '管',
            searchPlaceholder: '搜索文章、留言…',
            notificationsTitle: '通知',
            notificationsEmpty: '暂无通知',
            notificationsNotReady: '通知接口尚未就绪',
            markAllRead: '全部已读',
            menu: {
                overview: '概览',
                posts: '文章',
                messages: '留言',
                account: '管理员配置系统',
                accountShort: '管理员配置',
                settings: '设置'
            }
        },

        /* ---------- 登录 ---------- */
        login: {
            seoTitle: '管理员登录 · 信息通信技术协会',
            brandSub: 'ADMIN CONSOLE',
            eyebrow: 'PRIVATE · STAFF ONLY',
            titleLine1: '协会内容',
            titleLine2: '管理工作台',
            description: '管理公告与动态、审阅访客留言、维护管理员账户。所有数据均来自后端接口。',
            signInEyebrow: 'SIGN IN',
            cardTitle: '管理员登录',
            cardDescription: '请使用协会分配的账号进入管理工作台。',
            accountLabel: '管理员账号',
            accountPlaceholder: '请输入账号',
            passwordLabel: '登录密码',
            passwordPlaceholder: '请输入密码',
            showPassword: '显示密码',
            hidePassword: '隐藏密码',
            remember: '记住这台设备',
            forgot: '忘记密码？',
            submit: '登录工作台',
            submitting: '正在进入…',
            emptyCredential: '请填写管理员账号与密码',
            hint: '登录状态保存在本设备；退出或 token 过期后需要重新登录。',
            backToSite: '返回协会站点',
            terminalHost: 'ict-admin@console'
        },

        /* ---------- 概览 ---------- */
        overview: {
            seoTitle: '概览 · 管理后台 · 信息通信技术协会',
            title: '概览',
            description: '协会内容与访客互动的整体表现。',
            notReadyTitle: '概览统计接口尚未就绪',
            notReadyHint: '后端暂未提供概览聚合接口，本页保留结构与占位，等待接口上线后直接接入。',
            export: '导出报表',
            createPost: '新建文章',
            stats: {
                posts: {label: 'POSTS', caption: '累计发布文章'},
                views: {label: 'VIEWS', caption: '近 30 日浏览量'},
                messages: {label: 'MESSAGES', caption: '累计收到留言'},
                pending: {label: 'PENDING', caption: '待审核留言'}
            },
            trendTitle: '近 7 日访问趋势',
            trendHint: '待接口上线后展示',
            trendChartLabel: '访问趋势图',
            categoryTitle: '文章分类分布',
            categoryHint: '待接口上线后展示',
            categoryChartLabel: '分类分布环形图',
            recentPostsTitle: '最近发布',
            recentPostsHint: '最新更新的协会文章',
            recentMessagesTitle: '最新留言',
            recentMessagesHint: '待处理的访客留言',
            hotPostsTitle: '热读文章',
            hotPostsHint: '按浏览量排序',
            quickTitle: '快捷操作',
            quickHint: '常用的后台动作',
            quick: {
                create: '新建文章',
                messages: '处理留言',
                account: '管理员配置',
                settings: '站点设置',
                site: '访问前台'
            }
        },

        /* ---------- 文章管理 ---------- */
        posts: {
            seoTitle: '文章管理 · 管理后台 · 信息通信技术协会',
            title: '文章管理',
            description: '管理协会公告、社区共创与技术分享文章。',
            new: '新建文章',
            searchPlaceholder: '搜索标题或摘要…',
            categoryAll: '全部分类',
            statusAll: '全部状态',
            status: {
                draft: '草稿',
                published: '已发布',
                offline: '已下架'
            },
            columns: {
                title: '标题',
                category: '分类',
                status: '状态',
                date: '发布日期',
                views: '浏览量',
                actions: '操作'
            },
            summaryUnit: '篇',
            selected: '已选择',
            bulkDelete: '批量删除',
            clearSelection: '取消选择',
            deleteConfirm: '确定删除这 {count} 篇文章吗？删除后不可恢复。',
            emptyTitle: '没有找到匹配的文章',
            emptyHint: '试试更换关键词或筛选条件。',
            noDataTitle: '还没有任何文章',
            noDataHint: '点击右上角「新建文章」发布第一篇文章。',
            selectedSummary: '已选择 {count} 篇文章',
            batchLimit: '一次最多删除 100 篇文章',
            rowSelect: '选择 {title}',
            selectAll: '全选',
            editRow: '编辑文章',
            removeRow: '删除文章',
            validation: {
                titleRequired: '请填写文章标题',
                titleLength: '标题长度不能超过 200 位',
                slugPattern: 'slug 只能包含小写字母、数字和连字符',
                slugLength: 'slug 长度不能超过 200 位',
                contentRequired: '请填写正文',
                summaryLength: '摘要长度不能超过 500 位'
            },
            resetFilters: '重置筛选',
            errorTitle: '文章列表加载失败',
            errorHint: '请检查网络后重试。',
            drawer: {
                createTitle: '新建文章',
                editTitle: '编辑文章',
                createDescription: '填写基本信息后保存到后端。',
                editDescription: '修改后保存，列表会同步刷新。',
                titleLabel: '文章标题',
                titlePlaceholder: '例如：不止代码，也一起创造世界。',
                slugLabel: '访问标识 (slug)',
                slugPlaceholder: '例如：minecraft-update-1-0',
                slugHint: '只允许小写字母、数字和连字符，创建后不建议修改。',
                categoryLabel: '所属分类',
                categoryEmpty: '不归类',
                summaryLabel: '文章摘要',
                summaryPlaceholder: '用一两句话概括这篇文章…',
                contentLabel: '正文',
                contentPlaceholder: '使用 Markdown 语法撰写正文…',
                contentHint: '仅支持 Markdown，不允许原始 HTML。',
                statusLabel: '发布状态',
                topLabel: '置顶展示',
                topHint: '置顶文章会优先出现在列表首位。',
                coverLabel: '封面',
                coverHint: '封面图上传接口暂未接入，可先保存正文与分类。',
                save: '保存文章',
                saving: '保存中…'
            },
            toast: {
                created: '文章已创建',
                updated: '文章已更新',
                deleted: '文章已删除',
                batchDeleted: '已删除 {count} 篇文章'
            }
        },

        /* ---------- 留言管理 ---------- */
        messages: {
            seoTitle: '留言管理 · 管理后台 · 信息通信技术协会',
            title: '留言管理',
            description: '审阅访客留言并跟进处理。',
            tabs: {
                all: '全部',
                pending: '待审核',
                approved: '已通过',
                rejected: '已驳回'
            },
            article: '所属文章',
            likes: '点赞',
            time: '时间',
            approve: '审核通过',
            reject: '驳回',
            remove: '删除',
            detail: '查看详情',
            detailTitle: '留言详情',
            emailLabel: '联系邮箱',
            emailOnlyInDetail: '邮箱仅在详情中可见',
            ipLabel: '来源 IP',
            emptyTitle: '这个分类下还没有留言',
            emptyHint: '切换其他状态查看更多内容。',
            noDataTitle: '还没有任何留言',
            noDataHint: '访客在前台留言后会出现在这里，等待审核。',
            deleteConfirm: '确定删除这条留言吗？删除后不可恢复。',
            detailErrorTitle: '留言详情加载失败',
            articleUnknown: '文章已删除',
            userLabel: '留言人',
            contentLabel: '留言内容',
            expandLabel: '展开留言',
            collapseLabel: '收起留言',
            errorTitle: '留言列表加载失败',
            errorHint: '请检查网络后重试。',
            toast: {
                approved: '留言已审核通过',
                rejected: '留言已驳回',
                removed: '留言已删除'
            }
        },

        /* ---------- 管理员配置系统 ---------- */
        account: {
            seoTitle: '管理员配置系统 · 管理后台 · 信息通信技术协会',
            title: '管理员配置系统',
            description: '查看当前管理员资料，修改用户名、密码与邮箱，或创建新的管理员账户。',
            profileTitle: '当前管理员',
            profileDescription: '这里展示的是你当前登录的账户信息。',
            profileId: '账户 ID',
            profileUsername: '用户名',
            profileNickname: '昵称',
            profileRole: '角色',
            profileEmail: '邮箱',
            profileEmpty: '未填写',
            editTitle: '修改资料',
            editDescription: '至少修改一项后提交；留空的字段不会变更。',
            usernameLabel: '用户名',
            usernamePlaceholder: '请输入新的用户名',
            usernameHint: '字母、数字、下划线、中划线与点，最长 50 位。',
            passwordLabel: '新密码',
            passwordPlaceholder: '请输入新密码',
            passwordHint: '至少 8 位；留空表示不修改密码。',
            emailLabel: '邮箱',
            emailPlaceholder: '请输入邮箱',
            emailHint: '留空表示清空邮箱。',
            showPassword: '显示密码',
            hidePassword: '隐藏密码',
            submit: '保存修改',
            submitting: '保存中…',
            createTitle: '创建管理员',
            createDescription: '新账户创建后即可使用该用户名与密码登录后台。',
            createUsernameLabel: '用户名',
            createUsernamePlaceholder: '例如：editor',
            createPasswordLabel: '初始密码',
            createPasswordPlaceholder: '至少 8 位',
            createEmailLabel: '邮箱',
            createEmailPlaceholder: '选填，仅用于找回账号',
            createSubmit: '创建管理员',
            creating: '创建中…',
            validation: {
                usernameRequired: '请输入用户名',
                usernamePattern: '用户名只能包含字母、数字、下划线、中划线和点',
                usernameLength: '用户名长度不能超过 50 位',
                passwordRequired: '请输入密码',
                passwordLength: '密码至少 8 位',
                emailPattern: '邮箱格式不正确',
                nothingToChange: '请至少修改一项内容'
            },
            toast: {
                updated: '管理员资料已更新',
                created: '管理员 {username} 已创建',
                failed: '操作失败，请稍后重试'
            },
            changedFields: '本次变更',
            discard: '放弃更改',
            roleUnknown: '未设置',
            profileHint: '邮箱仅在登录时返回，这里显示的是最近一次已知的邮箱。'
        },

        /* ---------- 站点设置（占位） ---------- */
        settings: {
            seoTitle: '站点设置 · 管理后台 · 信息通信技术协会',
            title: '站点设置',
            description: '维护站点基础信息、联系方式与内容审核策略。',
            notReadyTitle: '站点设置接口尚未就绪',
            notReadyHint: '后端暂未提供站点设置的读写接口，本页保留结构与占位，接口上线后即可直接接入。',
            sections: {
                basic: '基本设置',
                contact: '联系与社交',
                content: '内容与审核',
                danger: '危险区域'
            },
            basicDescription: '站点的名称、标语与简介',
            contactDescription: '协会的对外联络方式',
            contentDescription: '控制公告展示与留言审核策略',
            dangerDescription: '以下操作不可撤销，请谨慎执行',
            fields: {
                siteName: '站点名称',
                siteNameHint: '显示在浏览器标题与页头',
                tagline: '站点标语',
                taglineHint: '首页主标题下方的一句话',
                description: '站点简介',
                descriptionHint: '用于 SEO 描述与分享卡片',
                icp: '备案号',
                icpHint: '页脚展示的备案信息',
                email: '联系邮箱',
                emailHint: '对外公布的官方邮箱',
                qqGroup: 'QQ 群号',
                qqGroupHint: '新同学加入的群号',
                dmSpace: '到梦空间部落',
                dmSpaceHint: '可被搜索到的部落名称',
                announcement: '首页公告栏',
                announcementHint: '在首页顶部展示最新公告',
                messageReview: '留言需要审核',
                messageReviewHint: '开启后留言需管理员确认才显示',
                defaultPostStatus: '默认发布状态',
                defaultPostStatusHint: '新建文章的初始状态',
                clearCache: '清理站点缓存',
                clearCacheHint: '重新生成静态资源缓存，提升访问速度'
            },
            savebar: '设置接口就绪后，这里会展示保存操作栏。',
            discard: '放弃更改'
        }
    },

    /* ============================ 错误提示 ============================ */
    errors: {
        network: '网络连接失败，请检查后端服务是否已启动',
        unauthorized: '登录状态已失效，请重新登录',
        forbidden: '当前账户没有权限执行该操作',
        notFound: '请求的内容不存在或已被删除',
        server: '服务器开小差了，请稍后再试',
        rateLimited: '操作太频繁，请 {seconds} 秒后再试',
        unknown: '发生了一点意外，请稍后重试'
    },

    /* ============================ SEO ============================ */
    seo: {
        siteTitle: '信息通信技术协会 · 保持好奇，创造可能',
        siteDescription: '信息工程学院直属协会。一起探索 Web 开发、计算机技术与创意实践，在分享与协作中，把想法变成现实。'
    }
} as const

export type TextDictionary = typeof texts

/** 便捷别名：页面里统一用 `T.xxx.yyy` 引用文案 */
export const T = texts

export default texts
