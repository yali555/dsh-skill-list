<div align="center">

<img src="icon.svg" width="72" height="72" alt="dsh-skill-list" />

# dsh-skill-list

**一次调用，看清当前 Harness 里到底有哪些 skill。**

名称、来源、描述、何时使用、调用策略、所在位置 —— 不用逐个打开 `SKILL.md`。

[English](README.en.md) · 简体中文

![license](https://img.shields.io/badge/license-MIT-blue.svg)
![platform](https://img.shields.io/badge/platform-DSH%20%7C%20Web-4C8BF5.svg)
![runtime](https://img.shields.io/badge/node-%E2%89%A5%2020-3c873a.svg)

</div>

---

## 它解决什么问题

skill 一多，就没人说得清「现在到底加载了什么」。DSH 的 skill 来自四个不同的层
（项目 `.dsh/skills`、项目 `.agents/skills`、用户 `~/.dsh/skills`、用户 `~/.agents/skills`），
再加上运行时注册和随 Harness 内置的条目，按层去重后合并成一份目录。

想回答「有哪些 skill」本来只有一条路：挨个 `cat` 那些 `SKILL.md`，还要自己处理
目录优先级、同名覆盖和 frontmatter 解析。**这个插件把那份已经合并好的目录直接摊开给你。**

- 对模型：一个零参数的只读工具 `skill_list`
- 对人：设置页里一块可搜索的「Skill 列表」

两者读的是同一份数据，所以永远不会对不上。

## 特性

- **一份数据，两个出口** —— 模型工具与设置页共用 `ctx.skills` 注册表，不重复扫描目录、不重复解析 frontmatter。
- **只读，不加载正文** —— 清点目录时不会把任何 `SKILL.md` 的指令正文塞进上下文，回答「有哪些 skill」的成本是一次调用。
- **来源透明** —— 每个条目都标明来自哪一层（项目 / 用户 / 运行时 / 内置），以及它是模型可调用还是仅用户可调用。
- **同名冲突有确定规则** —— 多 agent 合并时按层优先级仲裁（项目层压过用户层，内置排最后），而不是碰运气看谁先遍历到。
- **没有活跃会话也能看** —— 刚启动就进设置页时，用上一次成功读到的目录兜底，不会白屏。
- **跟着主题走** —— 设置页所有颜色都用 `--dsw-*` 语义 token，亮色/暗色主题都正常。

## 安装

本插件以 DSH **bundle** 形式发布（声明在 `package.json` 的 `dsh.bundle.patch`）。

**从本地目录安装**

1. 把整个目录放到任意位置，然后在 DSH profile 的 `package.json` 里加一条依赖：

   ```jsonc
   {
     "dependencies": {
       "dsh-skill-list": "link:/absolute/path/to/dsh-skill-list"
     }
   }
   ```

   也可以用 `file:` 指向打包好的 `.tgz`，或直接写 npm 上的版本号。

2. 把它加进同一个 `package.json` 的 bundle 列表：

   ```jsonc
   {
     "dsh": {
       "profile": {
         "bundles": [
           // ...
           "dsh-skill-list"
         ]
       }
     }
   }
   ```

3. 重启 Harness。工具和设置页会一起出现。

> 也可以走 DSH 设置里的插件管理器安装本地插件，效果相同 —— 它做的就是上面这两步。

## 使用

### 1. 模型工具 `skill_list`

零参数，返回一段人类可读的清单：

```
当前可用 skill 共 3 个：

1. 67-breakfast
   来源：项目 .dsh/skills（project-dsh）
   调用策略：模型可调用，用户可调用
   描述：根据冰箱现有食材、忌口、7天预算、用餐人数、烹饪条件，生成7天早餐计划……
   何时使用：用户单独发送「67」或说「按67执行早餐计划」时使用。
   位置：/path/to/.dsh/skills/67-breakfast/SKILL.md
```

问它「有哪些 skill」「某个 skill 是干什么的」，一句话就够，不用一个个读文件。

### 2. 设置页「Skill 列表」

设置 → **Skill 列表**（`settings.section` slot，`id: skill-list`）：

- 顶部显示总数，可 **刷新**
- 搜索框按**名称 / 描述 / 何时使用**实时过滤
- 每个 skill 一张卡：名称 + 来源徽章（仅用户可调用的会额外标红）+ 描述 + 何时使用 + 路径

### 3. HTTP 接口（同源，设置页用它取数）

```
GET /dsh-skill-list/list
```

```json
{
  "total": 3,
  "skills": [
    {
      "name": "67-breakfast",
      "description": "根据冰箱现有食材……",
      "whenToUse": "用户单独发送「67」时使用。",
      "source": "project-dsh",
      "provider": "…",
      "path": "/path/to/.dsh/skills/67-breakfast/SKILL.md",
      "modelInvocable": true,
      "userInvocable": true
    }
  ]
}
```

- 只接受 `GET` / `HEAD`，其它方法返回 `405`
- 读取出错返回 `500` 与 `{ "error": "..." }`
- 响应带 `cache-control: no-store`

## 数据是怎么来的

直接用 Host 的 `ctx.skills` 服务 —— 也就是会话 skill 目录背后的那份注册表。它已经把
各层目录合并、去重、按名称排序，所以插件不需要自己扫盘，也不会漏掉「不在那两个目录里」的条目。

设置页没有「当前会话」这个概念，所以 `readCatalog()` 会对每个活跃 agent 各读一次它自己的
层和 cwd，再按名称合并；同名冲突用固定的权重表仲裁：

| 来源 | 权重 | 说明 |
| --- | ---: | --- |
| `project-dsh` / `project-agents` | 50 | 项目级，最具体 |
| `user-dsh` / `user-agents` | 30 | 用户级 |
| `runtime` | 20 | 运行时注册 |
| `bundled` / `custom` | 10 | 随 Harness 内置，最容易让位 |
| 其它未知来源 | 15 | 兜底 |

## 兼容性

- 需要 DSH 的 `tools`、`skills`、`workingDirectory`、`agents` 服务。
- `webServer` 是**可选**依赖：缺席时工具照常工作，只是设置页那半读不到数据。
- 客户端半需要 `dsh-client-modules` 的模块加载器（`window.__ModuleLoader__`）与前端
  `slots` 服务（`settings.section` 槽位）。没有前端的环境下服务端部分不受影响。

## 目录结构

```
dsh-skill-list/
├── index.js            # host 半：skill_list 工具 + /dsh-skill-list/list 接口
├── client.js           # browser 半：设置页「Skill 列表」
├── cordis.patch.yml    # bundle 挂载声明
├── package.json        # 包元信息 + dsh.bundle / dsh.client 声明
├── locale/
│   ├── zh.json         # 中文标题与描述
│   └── en.json         # 英文标题与描述
└── icon.svg            # 设置页图标
```

## 许可

[MIT](LICENSE)
