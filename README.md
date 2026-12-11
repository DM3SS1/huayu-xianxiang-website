# 华羽先翔官网

官网前端使用 Astro、TypeScript、GSAP ScrollTrigger 和原生 CSS。开发环境要求 Node.js 22.23.4 或更新版本。

## 本地开发

在 `D:\design\projects\OfficialWebsite\Code` 中打开终端。Windows PowerShell 可直接使用以下命令。

```powershell
npm.cmd ci
npm.cmd run dev
```

默认开发地址为 `http://localhost:4321/`。依赖已安装时可直接启动开发服务。提交变更前可运行类型检查和生产构建。

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd run preview
```

`build` 生成可部署的静态文件，输出到 `dist/`。`preview` 启动本地服务预览该构建。

## 页面路由

| 页面 | 地址 | 全屏区块数 |
| --- | --- | --- |
| 主页 | `/` | 5 |
| 鸿鹄系列eVTOL | `/honghu-evtol/` | 5 |
| 新闻动态 | `/news/` | 2 |
| 投资者中心 | `/investors/` | 2 |
| 关于我们 | `/aboutus/` | 2 |
| 联系我们 | `/contactus/` | 2 |

默认进入主页。主页首屏由 `HomeHero.astro` 渲染，视频在首屏滚动期间持续播放，标题、简介和三张亮点卡片跟随滚动显现。其余全屏区块通过 `ViewportSection.astro` 共用尺寸和测试背景色，副页标题放在首屏。全站通过 `BaseLayout.astro` 共用页头、页脚和返回顶部按钮。向下滚动时页头收起，向上滚动时重新显示。返回顶部按钮跟随页头背景显隐，回到顶部时隐藏。通过页头的「菜单」从右侧打开抽屉并切换页面。抽屉的链接顺序与标题维护在 `src/config/site-pages.ts`。

页脚位于正文下层，最后一个区块随滚动向上移开时逐步露出页脚。视窗宽度达到 768 px 时，正文区块和页脚的最小高度均为 640 px。页脚按视窗高度减去 248 px 计算，再应用最小高度。桌面视窗高 888 px 及以上时，滚动到底会保留最后一个区块底部的 248 px。视窗高 640 px 及以下时，最后一个区块可以完全滚出视窗。

抽屉中的跨页链接使用主题色过场，旧页和抽屉一起右移，`--secondary` 色块先进入，随后 `--primary-container` 色块追上并覆盖它。目标页跟随 `--primary-container` 色块进入。从内页点击页头品牌返回主页时也使用同一过场。过场由 `src/scripts/route-transition.ts` 控制。启用系统的减少动态效果设置时会直接切页。

## 留言表单

全站在页脚上方共用留言表单。接入留言服务时，在 `.env` 或构建环境设置 `PUBLIC_MESSAGE_FORM_ENDPOINT`，并重新构建或重启开发服务。

```dotenv
PUBLIC_MESSAGE_FORM_ENDPOINT=/api/messages
```

前端以 JSON 发送 `POST` 请求，字段为 `name`、`email`、`phone` 和 `message`，其中 `phone` 可为空字符串。接口返回 `2xx` 时显示提交成功并清空表单。使用跨域地址时，接口需允许官网来源及其 JSON `POST` 请求。

## 项目结构

- `src/pages/` 存放各路由对应的 Astro 页面。
- `src/layouts/` 和 `src/components/` 存放页面布局及可复用组件。
- `src/styles/global.css` 存放全局样式，组件局部样式写在各自的 `.astro` 文件里。
- `src/scripts/scroll-animations.ts` 根据浏览器滚动位置更新页头和返回顶部按钮，并提供 GSAP ScrollTrigger 页面动效。
- `src/assets/` 存放机型渲染图等页面素材。
