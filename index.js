// dsh-skill-list — 一次列出当前 Harness 里的全部 skill。
//
// 数据源是 Host 的 skills 服务（ctx.skills），也就是会话 skill 目录背后的注册表：
// 它已经把项目级 .dsh/.agents、用户级 ~/.dsh/.agents、运行时注册与随 Harness 内置的
// skill 合并、按层去重，并按名称排序。所以这里不需要再自己扫目录、解析 frontmatter，
// 也不会漏掉「不在那两个目录里」的 skill。
//
// 两个出口共用同一份数据：
//   · 模型工具 skill_list
//   · 设置页「Skill 列表」用的同源 HTTP 接口 /dsh-skill-list/list
export const name = 'dsh-skill-list';
export const inject = ['tools', 'skills', 'workingDirectory', 'agents'];

const SOURCE_LABELS = {
  'project-dsh': '项目 .dsh/skills',
  'project-agents': '项目 .agents/skills',
  'user-dsh': '用户 ~/.dsh/skills',
  'user-agents': '用户 ~/.agents/skills',
  runtime: '运行时注册',
  bundled: '随 Harness 内置',
  custom: '内置/自定义',
};

// 跨 agent 合并同名 skill 时的仲裁权重：越具体的层越优先，和注册表自己的
// 「项目层压过用户层」一致。内置/自定义来源排最后，避免它挡掉项目级同名项。
const SOURCE_RANK = {
  'project-dsh': 50,
  'project-agents': 50,
  'user-dsh': 30,
  'user-agents': 30,
  runtime: 20,
  bundled: 10,
  custom: 10,
};

// 上一次成功读到的目录。没有活跃 agent 时（例如刚启动 App 就直接进设置页）
// 拿它兜底，避免因为拿不到 preset 作用域的 provider 而显示空列表。
let lastGoodCatalog = [];

const outputText = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: value }],
};

function oneLine(text) {
  return String(text).replace(/\s+/g, ' ').trim();
}

function sourceLabel(source) {
  return SOURCE_LABELS[source] || source;
}

function sourceRank(source) {
  return SOURCE_RANK[source] === undefined ? 15 : SOURCE_RANK[source];
}

function invocationLabel(invocation) {
  const model = Boolean(invocation && invocation.modelInvocable);
  const user = Boolean(invocation && invocation.userInvocable);
  return (model ? '模型可调用' : '模型不可调用') + '，' + (user ? '用户可调用' : '用户不可调用');
}

function formatSkills(skills) {
  if (skills.length === 0) return '当前没有发现任何 skill。';
  const lines = ['当前可用 skill 共 ' + skills.length + ' 个：', ''];
  skills.forEach((skill, index) => {
    lines.push((index + 1) + '. ' + skill.name);
    lines.push('   来源：' + sourceLabel(skill.source) + '（' + skill.source + '）');
    lines.push('   调用策略：' + invocationLabel(skill.invocation));
    if (skill.description) lines.push('   描述：' + oneLine(skill.description));
    if (skill.whenToUse) lines.push('   何时使用：' + oneLine(skill.whenToUse));
    if (skill.path) lines.push('   位置：' + oneLine(skill.path));
    lines.push('');
  });
  return lines.join('\n').trimEnd();
}

// 给设置页的纯 JSON 视图：只带渲染需要的字段。
function toEntry(skill) {
  return {
    name: skill.name,
    description: skill.description || '',
    whenToUse: skill.whenToUse || '',
    source: skill.source,
    provider: skill.provider,
    path: skill.path || '',
    modelInvocable: Boolean(skill.invocation && skill.invocation.modelInvocable),
    userInvocable: Boolean(skill.invocation && skill.invocation.userInvocable),
  };
}

// 设置页不是某个 Session 的场景，所以不能直接拿一个 scope：
// 对每个活跃 agent 各读一次它自己的层和 cwd，按名称合并。
// 同名冲突按 SOURCE_RANK 仲裁（项目层压过内置层），而不是靠遍历顺序碰运气。
async function readCatalog(ctx) {
  const fallbackCwd = ctx.workingDirectory.defaultDirectory;
  const agents = ctx.agents.list();
  const merged = new Map();

  for (const agent of agents) {
    let cwd = fallbackCwd;
    try { cwd = ctx.workingDirectory.get(agent.session); } catch { /* 无 projection 时用默认目录 */ }
    const list = await ctx.skills.list({ cwd, scope: agent });
    for (const skill of list) {
      const previous = merged.get(skill.name);
      if (previous === undefined || sourceRank(skill.source) > sourceRank(previous.source)) {
        merged.set(skill.name, skill);
      }
    }
  }

  // 没有活跃 agent 时读不到各 preset 作用域的 provider：优先用上次成功结果，
  // 连缓存都没有才退到全局层 + 默认目录（可能是空的）。
  if (agents.length === 0) {
    if (lastGoodCatalog.length > 0) return lastGoodCatalog;
    const fallback = await ctx.skills.list({ cwd: fallbackCwd });
    return [...fallback].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  }

  const catalog = [...merged.values()].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  // 有活跃 agent 时以实时结果为准，即使是空（用户确实删光了所有 skill）。
  lastGoodCatalog = catalog;
  return catalog;
}

export function apply(ctx) {
  const tool = {
    name: 'skill_list',
    description: '列出当前会话可用的全部 skill：名称、来源、调用策略、描述、何时使用与所在位置。用于回答「有哪些 skill」「某个 skill 是做什么的」这类问题，无需逐个打开 SKILL.md。只读清点，不加载任何 skill 的指令正文。',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: outputText,
    async execute(_args, exec) {
      const cwd = exec.agent === undefined
        ? undefined
        : await ctx.workingDirectory.ensure(exec.agent, exec.signal);
      const skills = await ctx.skills.list({ cwd, signal: exec.signal, scope: exec.agent });
      // 顺手留下兜底副本：页面在没有活跃 agent 时可以直接用。
      if (skills.length > 0) lastGoodCatalog = skills;
      return formatSkills(skills);
    },
  };
  ctx.tools.register(tool);

  // 设置页「Skill 列表」的数据接口。webServer 缺席时插件照常工作，只是那页读不到数据。
  ctx.inject(['webServer'], (c) => {
    c.effect(() => c.webServer.register({
      kind: 'exact',
      path: '/dsh-skill-list/list',
      async handler(req, res) {
        const sendJson = (code, payload) => {
          try {
            res.statusCode = code;
            res.setHeader('content-type', 'application/json; charset=utf-8');
            res.setHeader('cache-control', 'no-store');
            res.end(JSON.stringify(payload));
          } catch { /* 响应已发出时忽略 */ }
        };
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          sendJson(405, { error: '仅支持 GET' });
          return;
        }
        try {
          const skills = await readCatalog(ctx);
          sendJson(200, { total: skills.length, skills: skills.map(toEntry) });
        } catch (e) {
          sendJson(500, { error: String(e && e.message ? e.message : e) });
        }
      },
    }));
  });
}
