// dsh-skill-list — 设置页「Skill 列表」（browser half）。
//
// 由 dsh-client-modules 加载为 /plugins/dsh-skill-list/client.js，经 vendored
// cordis Loader 的 lazy-CJS 模块表执行（window.__ModuleLoader__.load）。
// 数据走同源 fetch：GET /dsh-skill-list/list（由 host 半注册）。
//
// 注册一个设置页（slot `settings.section`，id `skill-list`）：
//   · 顶部计数 + 刷新
//   · 每个 skill 一张卡：名称、来源、描述、何时使用、位置
// 所有颜色走主题 token，亮/暗主题通用。
window.__ModuleLoader__.load({
	id: 'dsh-skill-list',
	factory: function (require) {
		var React = require('react');
		var h = React.createElement;

		var ENDPOINT = '/dsh-skill-list/list';

		var SOURCE_LABELS = {
			'project-dsh': '项目 .dsh',
			'project-agents': '项目 .agents',
			'user-dsh': '用户 ~/.dsh',
			'user-agents': '用户 ~/.agents',
			runtime: '运行时',
			bundled: '内置',
			custom: '内置/自定义',
		};

		function sourceLabel(source) {
			return SOURCE_LABELS[source] || String(source);
		}

		function SkillCard(props) {
			var skill = props.skill;
			var badges = [];
			badges.push(h('span', { className: 'skl-badge src', key: 'src' }, sourceLabel(skill.source)));
			if (!skill.modelInvocable) badges.push(h('span', { className: 'skl-badge warn', key: 'mi' }, '仅用户可调用'));
			return h('div', { className: 'skl-card' },
				h('div', { className: 'skl-card-head' },
					h('span', { className: 'skl-name' }, skill.name),
					h('span', { className: 'skl-badges' }, badges)),
				skill.description ? h('div', { className: 'skl-desc' }, skill.description) : null,
				skill.whenToUse ? h('div', { className: 'skl-when' },
					h('span', { className: 'skl-when-label' }, '何时使用'),
					h('span', { className: 'skl-when-text' }, skill.whenToUse)) : null,
				skill.path ? h('div', { className: 'skl-path' }, skill.path) : null);
		}

		function SkillListSection() {
			var statePair = React.useState({ phase: 'loading', skills: [], total: 0, error: null });
			var state = statePair[0], setState = statePair[1];
			var queryPair = React.useState('');
			var query = queryPair[0], setQuery = queryPair[1];

			var load = React.useCallback(function () {
				setState(function (cur) { return { phase: 'loading', skills: cur.skills, total: cur.total, error: null }; });
				fetch(ENDPOINT, { headers: { accept: 'application/json' }, cache: 'no-store' })
					.then(function (r) {
						return r.json().then(function (value) { return { status: r.status, value: value }; });
					})
					.then(function (out) {
						if (out.status !== 200) {
							throw new Error((out.value && out.value.error) || ('HTTP ' + out.status));
						}
						var skills = (out.value && out.value.skills) || [];
						setState({ phase: 'ready', skills: skills, total: typeof out.value.total === 'number' ? out.value.total : skills.length, error: null });
					})
					.catch(function (e) {
						setState({ phase: 'error', skills: [], total: 0, error: String(e && e.message ? e.message : e) });
					});
			}, []);

			React.useEffect(function () { load(); }, [load]);

			if (state.phase === 'loading' && state.skills.length === 0) {
				return h('div', { className: 'skl-page' }, h('div', { className: 'skl-hint' }, '加载中…'));
			}
			if (state.phase === 'error') {
				return h('div', { className: 'skl-page' },
					h('div', { className: 'skl-error' }, '加载失败：' + state.error),
					h('div', { className: 'skl-actions' },
						h('button', { className: 'skl-btn', onClick: load }, '重试')));
			}

			var skills = state.skills;
			var needle = query.trim().toLowerCase();
			var visible = needle
				? skills.filter(function (skill) {
					return (skill.name + ' ' + skill.description + ' ' + skill.whenToUse).toLowerCase().indexOf(needle) >= 0;
				})
				: skills;

			var head = h('div', { className: 'skl-head' },
				h('div', { className: 'skl-count' },
					needle ? '共 ' + skills.length + ' 个 · 匹配 ' + visible.length + ' 个' : '共 ' + skills.length + ' 个 skill'),
				h('button', { className: 'skl-btn', onClick: load, title: '重新读取' }, '刷新'));

			if (skills.length === 0) {
				return h('div', { className: 'skl-page' }, head,
					h('div', { className: 'skl-hint' }, '没有发现任何 skill。'));
			}

			return h('div', { className: 'skl-page' }, head,
				h('input', {
					className: 'skl-search',
					type: 'search',
					value: query,
					placeholder: '搜索名称、描述或何时使用',
					'aria-label': '搜索 skill',
					onChange: function (e) { setQuery(e.target.value); },
				}),
				h('div', { className: 'skl-hint' }, '来自项目 .dsh/.agents、用户 ~/.dsh/.agents、运行时注册与随 Harness 内置的 skill 目录，已合并去重。'),
				visible.length === 0
					? h('div', { className: 'skl-hint' }, '没有匹配的 skill，换个词试试。')
					: h('div', { className: 'skl-list' }, visible.map(function (skill) {
						return h(SkillCard, { key: skill.name, skill: skill });
					})));
		}

		return {
			inject: ['slots'],
			apply: function apply(ctx) {
				var slots = ctx.get('slots');
				if (slots === undefined) return;

				ctx.effect(function () {
					var style = document.createElement('style');
					// 主题 token（见 Theme.listTokens）：
					//   --dsw-alias-bg-base / bg-layer-1 / bg-layer-2
					//   --dsw-alias-border-l1 / border-l2
					//   --dsw-alias-label-primary / label-secondary
					//   --dsw-alias-brand-primary / state-error-primary
					// 每个都带 fallback，主题缺失时仍可读。
					style.textContent =
						'.skl-page{display:flex;flex-direction:column;gap:14px;padding:2px 2px 28px;box-sizing:border-box;max-width:760px}' +
						'.skl-page *{box-sizing:border-box}' +
						'.skl-head{display:flex;align-items:center;justify-content:space-between;gap:12px}' +
						'.skl-count{font-weight:600;font-size:13.5px;color:var(--dsw-alias-label-primary,inherit);letter-spacing:.01em}' +
						'.skl-search{width:100%;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.3));border-radius:9px;background:var(--dsw-alias-bg-base,transparent);color:var(--dsw-alias-label-primary,inherit);padding:8px 11px;font-size:12.5px;font-family:inherit;transition:border-color .14s ease}' +
						'.skl-search::placeholder{color:var(--dsw-alias-label-secondary,inherit);opacity:.6}' +
						'.skl-search:focus{outline:none;border-color:var(--dsw-alias-brand-primary,#4a7dff)}' +
						'.skl-hint{color:var(--dsw-alias-label-secondary,inherit);font-size:12px;line-height:1.65}' +
						'.skl-error{color:var(--dsw-alias-state-error-primary,#e5484d);font-size:12px;line-height:1.6}' +
						'.skl-actions{display:flex;gap:8px}' +
						'.skl-btn{border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.3));background:transparent;color:var(--dsw-alias-label-primary,inherit);border-radius:8px;padding:5px 13px;font-size:12px;cursor:pointer;transition:background .14s ease}' +
						'.skl-btn:hover{background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.08))}' +
						'.skl-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#4a7dff);outline-offset:2px}' +
						'.skl-list{display:flex;flex-direction:column;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.18));border-radius:12px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,transparent)}' +
						'.skl-card{display:flex;flex-direction:column;gap:6px;padding:13px 15px;border-top:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.14))}' +
						'.skl-card:first-child{border-top:0}' +
						'.skl-card-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}' +
						'.skl-name{font-weight:600;font-size:13px;color:var(--dsw-alias-label-primary,inherit);word-break:break-all}' +
						'.skl-badges{display:flex;align-items:center;gap:6px;flex-wrap:wrap}' +
						'.skl-badge{font-size:10.5px;line-height:1;padding:3px 7px;border-radius:999px;border:1px solid var(--dsw-alias-border-l1,rgba(128,128,128,.24));color:var(--dsw-alias-label-secondary,inherit);white-space:nowrap}' +
						'.skl-badge.src{background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.06))}' +
						'.skl-badge.warn{color:var(--dsw-alias-state-error-primary,#e5484d);border-color:var(--dsw-alias-state-error-primary,#e5484d);opacity:.85}' +
						'.skl-desc{font-size:12px;line-height:1.6;color:var(--dsw-alias-label-secondary,inherit)}' +
						'.skl-when{display:flex;gap:8px;font-size:11.5px;line-height:1.55;color:var(--dsw-alias-label-secondary,inherit);background:var(--dsw-alias-bg-layer-2,rgba(128,128,128,.05));border-radius:8px;padding:7px 9px}' +
						'.skl-when-label{flex:none;font-weight:600;color:var(--dsw-alias-label-primary,inherit);opacity:.75}' +
						'.skl-when-text{min-width:0;word-break:break-word}' +
						'.skl-path{font-size:10.5px;line-height:1.5;color:var(--dsw-alias-label-secondary,inherit);opacity:.7;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}';
					document.head.appendChild(style);
					return function () { style.remove(); };
				}, 'dsh-skill-list: settings stylesheet');

				ctx.effect(function () {
					return slots.inject('settings.section', function () {
						return slots.register(
							{ name: 'settings.section', id: 'skill-list', order: 18, label: 'Skill 列表' },
							SkillListSection
						);
					});
				}, 'dsh-skill-list: skill list settings section');
			},
		};
	},
});
