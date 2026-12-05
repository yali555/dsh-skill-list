<div align="center">

<img src="icon.svg" width="72" height="72" alt="dsh-skill-list" />

# dsh-skill-list

**See every skill in the current Harness in a single call.**

Name, source, description, when-to-use, invocation policy and location — without opening a single `SKILL.md`.

English · [简体中文](README.md)

![license](https://img.shields.io/badge/license-MIT-blue.svg)
![platform](https://img.shields.io/badge/platform-DSH%20%7C%20Web-4C8BF5.svg)
![runtime](https://img.shields.io/badge/node-%E2%89%A5%2020-3c873a.svg)

</div>

---

## The problem

Once you have more than a handful of skills, nobody can say what is actually loaded. DSH skills come
from four different layers (project `.dsh/skills`, project `.agents/skills`, user `~/.dsh/skills`,
user `~/.agents/skills`) plus runtime registrations and bundled entries, merged and de-duplicated
layer by layer.

Answering "what skills are there?" used to mean `cat`-ing every `SKILL.md` and re-implementing
directory precedence, same-name overrides and frontmatter parsing yourself. **This plugin just hands
you the catalog that DSH already merged.**

- For the model: a zero-argument, read-only tool `skill_list`
- For the human: a searchable **Skill List** page in settings

Both read the same data, so they can never disagree.

## Features

- **One source of truth, two outlets** — the tool and the settings page both use the `ctx.skills`
  registry; no directory rescanning, no re-parsing of frontmatter.
- **Read-only, never loads bodies** — listing the catalog does not pull any `SKILL.md` instruction
  text into context. Answering "what skills are there" costs one call.
- **Transparent provenance** — every entry is labelled with its layer (project / user / runtime /
  bundled) and whether it is model-invocable or user-only.
- **Deterministic conflict resolution** — when several agents expose the same skill name, the winner
  is decided by a fixed layer weight table (project beats user, bundled loses first), not by
  iteration order.
- **Works with no active session** — opening settings right after launch falls back to the last
  successfully read catalog instead of rendering an empty page.
- **Theme-aware** — every colour in the settings page goes through `--dsw-*` semantic tokens, so
  light and dark themes both look right.

## Install

This plugin ships as a DSH **bundle** (declared via `dsh.bundle.patch` in `package.json`).

**From a local directory**

1. Put the directory anywhere, then add a dependency in your DSH profile's `package.json`:

   ```jsonc
   {
     "dependencies": {
       "dsh-skill-list": "link:/absolute/path/to/dsh-skill-list"
     }
   }
   ```

   `file:` pointing at a packed `.tgz` works too, as does a plain npm version range.

2. Add it to the bundle list in the same `package.json`:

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

3. Restart the Harness. The tool and the settings page appear together.

> Installing a local plugin through DSH's plugin manager does exactly the two steps above.

## Usage

### 1. The `skill_list` tool

Zero arguments, returns a human-readable listing:

```
当前可用 skill 共 3 个：

1. 67-breakfast
   来源：项目 .dsh/skills（project-dsh）
   调用策略：模型可调用，用户可调用
   描述：根据冰箱现有食材、忌口、7天预算、用餐人数、烹饪条件，生成7天早餐计划……
   何时使用：用户单独发送「67」或说「按67执行早餐计划」时使用。
   位置：/path/to/.dsh/skills/67-breakfast/SKILL.md
```

(The output text is localized by the Harness, not by this plugin.)

### 2. Settings → **Skill List**

Registered into the `settings.section` slot (`id: skill-list`):

- Total count at the top, with a **Refresh** button
- A search box filtering live on **name / description / when-to-use**
- One card per skill: name + source badge (user-only entries get a red badge) + description +
  when-to-use + path

### 3. HTTP endpoint (same origin, used by the settings page)

```
GET /dsh-skill-list/list
```

```json
{
  "total": 3,
  "skills": [
    {
      "name": "67-breakfast",
      "description": "…",
      "whenToUse": "…",
      "source": "project-dsh",
      "provider": "…",
      "path": "/path/to/.dsh/skills/67-breakfast/SKILL.md",
      "modelInvocable": true,
      "userInvocable": true
    }
  ]
}
```

- Only `GET` / `HEAD`; anything else is `405`
- Read failures return `500` with `{ "error": "..." }`
- Responses carry `cache-control: no-store`

## Where the data comes from

Straight from the host's `ctx.skills` service — the same registry behind the session skill catalog.
It already merges every layer, de-duplicates and sorts by name, so the plugin never scans disk and
never misses entries that live outside the two conventional directories.

The settings page has no "current session", so `readCatalog()` reads each active agent's own layer
and cwd once, then merges by name. Same-name conflicts are arbitrated by a fixed weight table:

| Source | Weight | Notes |
| --- | ---: | --- |
| `project-dsh` / `project-agents` | 50 | Project level, most specific |
| `user-dsh` / `user-agents` | 30 | User level |
| `runtime` | 20 | Runtime registration |
| `bundled` / `custom` | 10 | Shipped with the Harness, yields first |
| any unknown source | 15 | Fallback |

## Compatibility

- Requires the DSH `tools`, `skills`, `workingDirectory` and `agents` services.
- `webServer` is an **optional** dependency: without it the tool still works, only the settings page
  half has no data.
- The client half needs the `dsh-client-modules` module loader (`window.__ModuleLoader__`) and the
  frontend `slots` service (`settings.section`). The server half is unaffected in environments
  without a frontend.

## Layout

```
dsh-skill-list/
├── index.js            # host half: the skill_list tool + /dsh-skill-list/list endpoint
├── client.js           # browser half: the Skill List settings page
├── cordis.patch.yml    # bundle mount declaration
├── package.json        # package metadata + dsh.bundle / dsh.client
├── locale/
│   ├── zh.json         # Chinese title & description
│   └── en.json         # English title & description
└── icon.svg            # settings icon
```

## License

[MIT](LICENSE)
