export const STYLES = `
.dsw-wiki {
  --dsw-wiki-radius: 14px;
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 520px;
  overflow: hidden;
  container-type: inline-size;
  background: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  line-height: 1.55;
}
.dsw-wiki *, .dsw-wiki *::before, .dsw-wiki *::after { box-sizing: border-box; }
.dsw-wiki button, .dsw-wiki input, .dsw-wiki select { font: inherit; color: inherit; }
.dsw-wiki button { cursor: pointer; }
.dsw-wiki button:disabled { cursor: default; opacity: .48; }
.dsw-wiki :focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.dsw-wiki-icon { flex: none; display: block; }
.dsw-wiki-icon.is-open { transform: rotate(90deg); }
.dsw-wiki-icon.is-spinning, .dsw-wiki-spinner { animation: dsw-wiki-spin .85s linear infinite; }
@keyframes dsw-wiki-spin { to { transform: rotate(360deg); } }
@keyframes dsw-wiki-pulse { 0%,100% { opacity: .35; } 50% { opacity: .9; } }
@keyframes dsw-wiki-slide-in { from { opacity: .5; transform: translateY(5px); } to { opacity: 1; transform: none; } }
.dsw-wiki-header {
  flex: none;
  height: 64px;
  padding: 0 22px;
  display: flex;
  align-items: center;
  gap: 14px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 88%, var(--dsw-alias-bg-base));
  position: relative;
  z-index: 10;
}
.dsw-wiki-brand { display: flex; align-items: center; gap: 11px; min-width: 0; border: 0; background: transparent; padding: 0; text-align: left; color: inherit; border-radius: 10px; }
.dsw-wiki-brand:hover strong { color: var(--dsw-alias-brand-primary); }
.dsw-wiki-brand-text { display: flex; flex-direction: column; line-height: 1.25; min-width: 0; }
.dsw-wiki-brand-text strong { font-size: 16px; font-weight: 650; letter-spacing: .1px; }
.dsw-wiki-brand-text span { color: var(--dsw-alias-label-secondary); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.dsw-wiki-header-actions { margin-left: auto; display: flex; align-items: center; gap: 8px; }
.dsw-wiki-history-buttons { display: flex; gap: 2px; margin-right: 4px; }
.dsw-wiki-icon-btn {
  width: 32px; height: 32px; border: 1px solid transparent; border-radius: 9px;
  display: inline-flex; align-items: center; justify-content: center;
  background: transparent; color: var(--dsw-alias-label-secondary);
}
.dsw-wiki-icon-btn:hover:not(:disabled) { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.dsw-wiki-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  height: 32px; padding: 0 12px; border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l1);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary); font-size: 12.5px; font-weight: 550;
  transition: border-color .15s, background .15s, transform .15s;
}
.dsw-wiki-btn:hover:not(:disabled) { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.dsw-wiki-btn.is-primary { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); }
.dsw-wiki-btn.is-primary:hover:not(:disabled) { background: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); filter: brightness(1.07); }
.dsw-wiki-btn.is-small { height: 28px; padding: 0 9px; font-size: 12px; border-radius: 8px; }
.dsw-wiki-btn.is-full { width: 100%; margin-top: 16px; }
.dsw-wiki-link-btn {
  display: inline-flex; align-items: center; gap: 5px; border: 0; background: transparent; padding: 3px 0;
  color: var(--dsw-alias-brand-primary); font-size: 12.5px; font-weight: 550; text-align: left;
}
.dsw-wiki-link-btn:hover { text-decoration: underline; text-underline-offset: 3px; }
.dsw-wiki-body { flex: 1; min-height: 0; display: flex; position: relative; }
.dsw-wiki-nav {
  width: 296px; flex: none; min-height: 0; display: flex; flex-direction: column;
  background: color-mix(in srgb, var(--dsw-specific-sidebar-fill) 74%, var(--dsw-alias-bg-base));
  border-right: 1px solid var(--dsw-alias-border-l1);
}
.dsw-wiki-nav-head { padding: 13px 12px 10px; display: flex; align-items: center; gap: 8px; }
.dsw-wiki-search {
  flex: 1; min-width: 0; height: 36px; padding: 0 10px; display: flex; align-items: center; gap: 8px;
  border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary);
  transition: border-color .15s, box-shadow .15s;
}
.dsw-wiki-search:focus-within { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); }
.dsw-wiki-search input { flex: 1; min-width: 0; height: 100%; border: 0; outline: 0; background: transparent; color: var(--dsw-alias-label-primary); font-size: 13px; }
.dsw-wiki-search input::placeholder { color: var(--dsw-alias-label-secondary); opacity: .82; }
.dsw-wiki-search-clear { width: 22px; height: 22px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); display: inline-flex; align-items: center; justify-content: center; border-radius: 6px; padding: 0; }
.dsw-wiki-search-clear:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsw-wiki-search.is-compact { flex: 0 1 210px; height: 32px; padding: 0 9px; }
.dsw-wiki-search.is-compact input { font-size: 12px; }
.dsw-wiki-search.is-panel { flex: none; max-width: 420px; height: 38px; margin-bottom: 16px; }
.dsw-wiki-nav-scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 8px 20px; scrollbar-width: thin; }
.dsw-wiki-nav-caption { padding: 8px 8px 10px; color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 650; text-transform: uppercase; letter-spacing: .7px; display: flex; align-items: center; gap: 7px; }
.dsw-wiki-nav-section-wrap { margin-bottom: 12px; }
.dsw-wiki-nav-section {
  width: 100%; display: flex; align-items: center; gap: 7px; padding: 7px 8px; margin: 0 0 2px;
  border: 0; background: transparent; border-radius: 8px; color: var(--dsw-alias-label-secondary);
  font-size: 11.5px; font-weight: 650; letter-spacing: .3px; text-transform: uppercase; text-align: left;
}
.dsw-wiki-nav-section:hover { color: var(--dsw-alias-label-primary); background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 60%, transparent); }
.dsw-wiki-nav-section small { margin-left: auto; font-size: 10.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border-radius: 8px; padding: 1px 6px; }
.dsw-wiki-nav-section.is-static { cursor: default; margin-bottom: 3px; }
.dsw-wiki-nav-section.is-static:hover { background: transparent; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-nav-section-glyph { width: 16px; display: inline-flex; justify-content: center; }
.dsw-wiki-nav-tree { list-style: none; margin: 0; padding: 0; }
.dsw-wiki-nav-row {
  width: 100%; min-height: 30px; padding: 5px 8px 5px calc(10px + var(--depth, 0) * 14px);
  display: flex; align-items: center; gap: 7px; border: 0; border-radius: 8px; background: transparent;
  color: var(--dsw-alias-label-secondary); text-align: left; font-size: 12.8px; line-height: 1.35;
  transition: background .12s, color .12s;
}
.dsw-wiki-nav-tree[style] > li > .dsw-wiki-nav-row { padding-left: 10px; }
.dsw-wiki-nav-tree .dsw-wiki-nav-tree { padding-left: 0; }
.dsw-wiki-nav-row:hover { background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 76%, transparent); color: var(--dsw-alias-label-primary); }
.dsw-wiki-nav-row.is-article { padding-left: 15px; align-items: flex-start; padding-top: 5px; padding-bottom: 5px; }
.dsw-wiki-nav-row.is-article .dsw-wiki-nav-dot { margin-top: 6px; }
.dsw-wiki-nav-row.is-article .dsw-wiki-nav-label { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.4; overflow: hidden; }
.dsw-wiki-nav-label { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-wiki-nav-dot { width: 5px; height: 5px; border-radius: 50%; flex: none; background: var(--dsw-alias-border-l2); margin: 0 5px 0 2px; }
.dsw-wiki-nav-row.is-active { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent); font-weight: 600; }
.dsw-wiki-nav-row.is-active .dsw-wiki-nav-dot { background: var(--dsw-alias-brand-primary); }
.dsw-wiki-nav-status { margin: 3px 8px 7px; padding: 8px 10px; border-radius: 9px; display: flex; align-items: flex-start; gap: 6px; font-size: 12px; line-height: 1.45; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
.dsw-wiki-nav-status.is-error, .dsw-wiki-nav-status.is-missing { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); }
.dsw-wiki-nav-warning { margin: 3px 10px; color: var(--dsw-alias-state-warn-primary); font-size: 11.5px; }
.dsw-wiki-nav-error { margin: 5px 12px; color: var(--dsw-alias-state-error-primary); font-size: 11.5px; }
.dsw-wiki-nav-progress { display: flex; align-items: center; gap: 6px; margin: 6px 12px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-nav-repos { display: flex; flex-direction: column; gap: 3px; }
.dsw-wiki-nav-project { border-radius: 10px; }
.dsw-wiki-nav-project-head {
  width: 100%; display: flex; align-items: center; gap: 7px; min-height: 34px; padding: 6px 8px;
  border: 0; background: transparent; border-radius: 9px; text-align: left; font-weight: 600; font-size: 13px;
}
.dsw-wiki-nav-project-head:hover { background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 76%, transparent); }
.dsw-wiki-project-glyph { width: 23px; height: 23px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); color: var(--dsw-alias-brand-primary); flex: none; }
.dsw-wiki-mini-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); flex: none; }
.dsw-wiki-mini-dot.is-ready { background: var(--dsw-alias-state-success-primary); }
.dsw-wiki-mini-dot.is-error { background: var(--dsw-alias-state-error-primary); }
.dsw-wiki-mini-dot.is-analyzing { background: var(--dsw-alias-state-warn-primary); animation: dsw-wiki-pulse 1.3s infinite; }
.dsw-wiki-nav-project-body { padding: 1px 0 6px 13px; margin-left: 12px; border-left: 1px solid var(--dsw-alias-border-l1); }
.dsw-wiki-nav-row.is-page { min-height: 29px; padding-left: 10px; font-size: 12.6px; }
.dsw-wiki-nav-row.is-page small { margin-left: auto; font-size: 10.5px; background: var(--dsw-alias-bg-layer-2); padding: 0 6px; border-radius: 7px; }
.dsw-wiki-nav-modules { margin: 4px 0 2px 6px; padding-left: 8px; border-left: 1px dashed var(--dsw-alias-border-l1); }
.dsw-wiki-nav-row.is-module { min-height: 27px; padding: 3px 6px; font-size: 12px; gap: 7px; }
.dsw-wiki-kind-dot { width: 7px; height: 7px; border-radius: 2px; display: inline-block; flex: none; background: var(--dsw-alias-brand-primary); }
.dsw-wiki-kind-dot.is-test { background: var(--dsw-alias-state-success-primary); }
.dsw-wiki-kind-dot.is-docs { background: var(--dsw-alias-state-warn-primary); }
.dsw-wiki-kind-dot.is-config { background: var(--dsw-alias-label-secondary); }
.dsw-wiki-kind-dot.is-mixed { background: var(--dsw-alias-state-idle-primary); }
.dsw-wiki-kind-dot.is-generated { background: var(--dsw-alias-border-l2); }
.dsw-wiki-nav-foot { flex: none; padding: 10px 16px; border-top: 1px solid var(--dsw-alias-border-l1); }
.dsw-wiki-readonly { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; color: var(--dsw-alias-label-secondary); letter-spacing: .2px; }
.dsw-wiki-live-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-success-primary); display: inline-block; flex: none; }
.dsw-wiki-nav-placeholder { display: flex; align-items: center; gap: 8px; padding: 14px 10px; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-search-results { padding-bottom: 12px; }
.dsw-wiki-search-hit { width: 100%; display: flex; gap: 10px; padding: 10px 8px; border: 0; border-radius: 10px; background: transparent; text-align: left; }
.dsw-wiki-search-hit:hover { background: var(--dsw-alias-bg-layer-2); }
.dsw-wiki-search-hit-icon { width: 28px; height: 28px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; flex: none; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); }
.dsw-wiki-search-hit-main { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.dsw-wiki-search-hit-top { display: flex; align-items: center; gap: 6px; }
.dsw-wiki-search-hit-top strong { font-size: 13px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-wiki-search-hit-top small { margin-left: auto; font-size: 10px; color: var(--dsw-alias-label-secondary); border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; padding: 0 5px; white-space: nowrap; }
.dsw-wiki-search-hit-sub { font-size: 11.5px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-wiki-search-hit-snippet { font-size: 11.5px; color: var(--dsw-alias-label-secondary); line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dsw-wiki-search-hit mark { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 26%, transparent); color: inherit; padding: 0 1px; border-radius: 2px; }
.dsw-wiki-search-empty { padding: 28px 12px; text-align: center; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-search-empty strong { display: block; margin: 8px 0 3px; color: var(--dsw-alias-label-primary); font-size: 13px; }
.dsw-wiki-search-empty p { font-size: 12px; margin: 0; }
.dsw-wiki-main { flex: 1; min-width: 0; min-height: 0; overflow-y: auto; overflow-x: hidden; scroll-behavior: smooth; }
.dsw-wiki-main > * { animation: dsw-wiki-slide-in .2s ease-out; }
.dsw-wiki-home { position: relative; max-width: 1080px; margin: 0 auto; padding: 54px clamp(24px, 4.2cqw, 52px) 48px; overflow: hidden; }
.dsw-wiki-home-glow { position: absolute; width: 460px; height: 300px; top: -150px; left: 38%; background: radial-gradient(ellipse, color-mix(in srgb, var(--dsw-alias-brand-primary) 17%, transparent), transparent 70%); pointer-events: none; }
.dsw-wiki-home-eyebrow, .dsw-wiki-page-kicker { display: flex; align-items: center; gap: 6px; color: var(--dsw-alias-brand-primary); font-size: 11.5px; font-weight: 700; letter-spacing: .9px; text-transform: uppercase; margin-bottom: 10px; }
.dsw-wiki-home h1 { position: relative; max-width: 920px; margin: 0; font-size: clamp(27px, 3cqw, 40px); line-height: 1.24; letter-spacing: -.8px; font-weight: 700; }
.dsw-wiki-home-lead { position: relative; max-width: 700px; margin: 18px 0 30px; color: var(--dsw-alias-label-secondary); font-size: 14.5px; line-height: 1.75; }
.dsw-wiki-home-grid { position: relative; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; align-items: stretch; }
.dsw-wiki-home-card {
  min-width: 0; display: flex; flex-direction: column; padding: 22px 21px 20px; border-radius: 18px;
  border: 1px solid var(--dsw-alias-border-l1); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 86%, var(--dsw-alias-bg-base));
  position: relative; overflow: hidden; transition: border-color .18s, transform .18s, box-shadow .18s;
}
.dsw-wiki-home-card:hover { transform: translateY(-2px); border-color: var(--dsw-alias-border-l2); box-shadow: 0 10px 28px color-mix(in srgb, var(--dsw-alias-bg-base) 40%, transparent); }
.dsw-wiki-home-card::before { content: ''; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: var(--dsw-alias-brand-primary); opacity: .8; }
.dsw-wiki-home-card.is-code::before { background: var(--dsw-alias-state-success-primary); }
.dsw-wiki-home-card.is-repo::before { background: var(--dsw-alias-state-warn-primary); }
.dsw-wiki-home-card-icon { width: 44px; height: 44px; border-radius: 13px; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, transparent); margin-bottom: 16px; }
.dsw-wiki-home-card.is-code .dsw-wiki-home-card-icon { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, transparent); }
.dsw-wiki-home-card.is-repo .dsw-wiki-home-card-icon { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); }
.dsw-wiki-home-card-kicker { color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-weight: 650; text-transform: uppercase; letter-spacing: .7px; }
.dsw-wiki-home-card-count { display: flex; align-items: baseline; gap: 7px; margin: 3px 0 10px; }
.dsw-wiki-home-card-count strong { font-size: 34px; line-height: 1.25; font-weight: 650; letter-spacing: -1px; }
.dsw-wiki-home-card-count span { font-size: 12.5px; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-home-card p { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.65; margin: 0 0 14px; }
.dsw-wiki-home-card-topics, .dsw-wiki-home-repo-list { flex: 1; display: flex; flex-direction: column; gap: 3px; min-height: 0; }
.dsw-wiki-home-card-topics button { border: 0; background: transparent; text-align: left; padding: 5px 0; color: var(--dsw-alias-label-primary); font-size: 12.5px; display: block; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-wiki-home-card-topics button:hover { color: var(--dsw-alias-brand-primary); }
.dsw-wiki-home-card-topics small { color: var(--dsw-alias-state-warn-primary); font-size: 11.5px; }
.dsw-wiki-home-card-action { margin-top: 16px; width: 100%; height: 36px; display: flex; align-items: center; justify-content: space-between; border-radius: 10px; padding: 0 13px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); font-weight: 600; font-size: 12.5px; }
.dsw-wiki-home-card-action:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.dsw-wiki-home-card-footnote { display: flex; align-items: center; gap: 6px; margin-top: 14px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-home-projects { display: flex; flex-direction: column; gap: 5px; }
.dsw-wiki-home-project { width: 100%; display: flex; align-items: center; gap: 9px; padding: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-2); text-align: left; }
.dsw-wiki-home-project:hover { border-color: var(--dsw-alias-brand-primary); }
.dsw-wiki-home-project-icon { width: 29px; height: 29px; display: inline-flex; align-items: center; justify-content: center; color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); border-radius: 8px; flex: none; }
.dsw-wiki-home-project-text { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 1px; }
.dsw-wiki-home-project-text strong { font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-wiki-home-project-text small { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-home-footer { position: relative; display: flex; align-items: center; gap: 7px; margin: 26px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-article { max-width: 900px; margin: 0 auto; padding: 32px clamp(24px, 4cqw, 52px) 72px; }
.dsw-wiki-article-top { margin-bottom: 26px; }
.dsw-wiki-article-crumb { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; margin-bottom: 10px; }
.dsw-wiki-crumb-path { opacity: .78; }
.dsw-wiki-article-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 9px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-kind-tag { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
.dsw-wiki-kind-tag.is-codewiki { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 28%, transparent); }
.dsw-wiki-kind-tag.is-docs { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent); }
.dsw-wiki-markdown { line-height: 1.82; font-size: 14.2px; overflow-wrap: anywhere; }
.dsw-wiki-markdown > :first-child { margin-top: 0; }
.dsw-wiki-markdown > :last-child { margin-bottom: 0; }
.dsw-wiki-markdown h1, .dsw-wiki-markdown h2, .dsw-wiki-markdown h3, .dsw-wiki-markdown h4, .dsw-wiki-heading { scroll-margin-top: 22px; color: var(--dsw-alias-label-primary); font-weight: 680; line-height: 1.35; }
.dsw-wiki-markdown h1 { font-size: clamp(27px, 3.3cqw, 36px); letter-spacing: -.5px; margin: 0 0 20px; }
.dsw-wiki-markdown h2 { font-size: 22px; margin: 38px 0 14px; padding-bottom: 8px; border-bottom: 1px solid var(--dsw-alias-border-l1); letter-spacing: -.2px; }
.dsw-wiki-markdown h3 { font-size: 17.5px; margin: 28px 0 10px; }
.dsw-wiki-markdown h4 { font-size: 15px; margin: 22px 0 8px; }
.dsw-wiki-markdown p { margin: 0 0 15px; }
.dsw-wiki-markdown a { color: var(--dsw-alias-brand-primary); text-decoration: none; border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 38%, transparent); }
.dsw-wiki-markdown a:hover { border-bottom-color: var(--dsw-alias-brand-primary); }
.dsw-wiki-markdown a.dsw-wiki-link-missing { color: var(--dsw-alias-state-warn-primary); border-bottom-style: dashed; border-bottom-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent); cursor: help; }
.dsw-wiki-markdown ul, .dsw-wiki-markdown ol { padding-left: 24px; margin: 0 0 16px; }
.dsw-wiki-markdown li { margin: 5px 0; }
.dsw-wiki-markdown li > p { margin: 6px 0; }
.dsw-wiki-markdown blockquote { margin: 18px 0; padding: 10px 18px; border-left: 3px solid var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, transparent); color: var(--dsw-alias-label-secondary); border-radius: 0 10px 10px 0; }
.dsw-wiki-markdown blockquote p:last-child { margin-bottom: 0; }
.dsw-wiki-markdown hr { border: 0; border-top: 1px solid var(--dsw-alias-border-l1); margin: 30px 0; }
.dsw-wiki-markdown code { font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace; font-size: .89em; }
.dsw-wiki-markdown :not(pre) > code { padding: 2px 5px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.dsw-wiki-code { margin: 18px 0; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.dsw-wiki-code-head { min-height: 35px; padding: 5px 8px 5px 13px; display: flex; align-items: center; gap: 8px; background: var(--dsw-alias-bg-layer-2); border-bottom: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsw-wiki-code-lang { font-family: "SFMono-Regular", Consolas, monospace; font-weight: 600; letter-spacing: .2px; }
.dsw-wiki-code-note { padding: 1px 6px; border-radius: 5px; border: 1px solid var(--dsw-alias-border-l1); font-size: 10px; }
.dsw-wiki-copy { margin-left: auto; height: 25px; padding: 0 9px; border-radius: 7px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsw-wiki-copy:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2); }
.dsw-wiki-copy.is-copied { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 35%, transparent); }
.dsw-wiki-code pre { margin: 0; padding: 15px 17px; overflow-x: auto; line-height: 1.65; font-size: 12.8px; }
.dsw-wiki-code code { color: var(--dsw-alias-label-primary); white-space: pre; }
.dsw-wiki-table-wrap { margin: 18px 0; overflow-x: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; }
.dsw-wiki-markdown table { width: 100%; border-collapse: collapse; font-size: 13px; line-height: 1.55; margin: 0; }
.dsw-wiki-markdown th { text-align: left; padding: 9px 13px; background: var(--dsw-alias-bg-layer-2); font-weight: 650; white-space: nowrap; }
.dsw-wiki-markdown td { padding: 9px 13px; border-top: 1px solid var(--dsw-alias-border-l1); vertical-align: top; }
.dsw-wiki-markdown tr:nth-child(even) td { background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 42%, transparent); }
.dsw-wiki-img { display: block; max-width: 100%; height: auto; margin: 18px 0; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1); cursor: zoom-in; }
.dsw-wiki-image-button { display: block; max-width: 100%; padding: 0; border: 0; background: transparent; border-radius: 12px; }
.dsw-wiki-image-button .dsw-wiki-img { margin: 18px 0; }
.dsw-wiki-image-button:focus-visible { outline-offset: 5px; }
.dsw-wiki-image-missing { display: inline-flex; padding: 3px 8px; border: 1px dashed var(--dsw-alias-state-warn-primary); border-radius: 7px; color: var(--dsw-alias-state-warn-primary); font-size: 12px; }
.dsw-wiki-markdown input[type="checkbox"] { accent-color: var(--dsw-alias-brand-primary); margin-right: 5px; }
.dsw-wiki-lightbox { position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center; padding: 34px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 89%, transparent); backdrop-filter: blur(8px); }
.dsw-wiki-lightbox figure { margin: 0; max-width: 92vw; max-height: 88vh; display: flex; flex-direction: column; align-items: center; gap: 10px; }
.dsw-wiki-lightbox img { max-width: 92vw; max-height: 80vh; object-fit: contain; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
.dsw-wiki-lightbox figcaption { color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsw-wiki-lightbox-close { position: absolute; top: 20px; right: 22px; width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-overlay); display: flex; align-items: center; justify-content: center; }
.dsw-wiki-loading-page, .dsw-wiki-loading-inline { display: flex; align-items: center; justify-content: center; gap: 9px; color: var(--dsw-alias-label-secondary); padding: 56px 24px; }
.dsw-wiki-empty-card { max-width: 530px; margin: 52px auto; padding: 32px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); }
.dsw-wiki-empty-card h2 { margin: 5px 0 0; color: var(--dsw-alias-label-primary); font-size: 19px; }
.dsw-wiki-empty-card p { margin: 0 0 8px; max-width: 430px; overflow-wrap: anywhere; }
.dsw-wiki-empty-card.is-error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 34%, var(--dsw-alias-border-l1)); }
.dsw-wiki-empty-card.is-error > .dsw-wiki-icon { color: var(--dsw-alias-state-error-primary); }
.dsw-wiki-empty-inline { display: flex; align-items: center; gap: 12px; padding: 22px; border-radius: 14px; border: 1px dashed var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
.dsw-wiki-empty-inline.is-error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 36%, transparent); }
.dsw-wiki-repo-shell { min-height: 100%; }
.dsw-wiki-repo-topbar { position: sticky; top: 0; z-index: 6; display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; padding: 12px clamp(18px, 3.4cqw, 34px); border-bottom: 1px solid var(--dsw-alias-border-l1); background: color-mix(in srgb, var(--dsw-alias-bg-base) 91%, transparent); backdrop-filter: blur(10px); }
.dsw-wiki-repo-topbar > div:first-child { min-width: 0; }
.dsw-wiki-repo-topbar h1 { margin: 2px 0 0; font-size: 17px; }
.dsw-wiki-repo-title-line { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dsw-wiki-repo-updated { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; justify-content: flex-end; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-repo-tabs { display: flex; align-items: center; flex-wrap: wrap; gap: 3px; margin-top: 8px; }
.dsw-wiki-repo-tabs button { display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px; border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11.5px; font-weight: 550; }
.dsw-wiki-repo-tabs button:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dsw-wiki-repo-tabs button.is-active { color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }
.dsw-wiki-tabs-divider { width: 1px; align-self: stretch; margin: 3px 5px; background: var(--dsw-alias-border-l1); }
.dsw-wiki-repo-tabs button.is-technical { opacity: .72; font-weight: 500; }
.dsw-wiki-repo-tabs button.is-technical:hover, .dsw-wiki-repo-tabs button.is-technical.is-active { opacity: 1; }
.dsw-wiki-status { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 550; white-space: nowrap; }
.dsw-wiki-status-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.dsw-wiki-status.is-ok { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 24%, transparent); }
.dsw-wiki-status.is-ok .dsw-wiki-status-dot { background: var(--dsw-alias-state-success-primary); }
.dsw-wiki-status.is-error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 28%, transparent); }
.dsw-wiki-status.is-running { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 28%, transparent); }
.dsw-wiki-banner { display: flex; align-items: center; gap: 8px; padding: 9px clamp(18px, 3.4cqw, 34px); border-bottom: 1px solid var(--dsw-alias-border-l1); font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-banner.is-warning { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent); color: var(--dsw-alias-state-warn-primary); }
.dsw-wiki-banner.is-error { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 8%, transparent); color: var(--dsw-alias-state-error-primary); }
.dsw-wiki-banner.is-running { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, transparent); color: var(--dsw-alias-brand-primary); }
.dsw-wiki-banner .dsw-wiki-link-btn { margin-left: auto; font-size: 11.5px; }
.dsw-wiki-repo-page { max-width: 1000px; margin: 0 auto; padding: 30px clamp(22px, 3.8cqw, 42px) 70px; }
.dsw-wiki-repo-page.is-wide { max-width: 1140px; }
.dsw-wiki-page-title { margin: 0 0 10px; font-size: clamp(26px, 3.1cqw, 35px); line-height: 1.25; font-weight: 680; letter-spacing: -.55px; }
.dsw-wiki-page-title.is-mono { font-family: "SFMono-Regular", Consolas, monospace; font-size: clamp(20px, 2.4cqw, 27px); overflow-wrap: anywhere; }
.dsw-wiki-page-lead { max-width: 760px; margin: 0 0 22px; color: var(--dsw-alias-label-secondary); font-size: 13.5px; line-height: 1.7; }
.dsw-wiki-breadcrumb-row { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin-bottom: 18px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsw-wiki-title-badges { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; margin: 12px 0 20px; }
.dsw-wiki-chip { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); font-size: 11.5px; line-height: 1.4; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-chip.is-accent { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.dsw-wiki-chip.is-small { padding: 1px 6px; font-size: 10px; }
.dsw-wiki-chip.is-button { background: transparent; color: var(--dsw-alias-label-primary); }
.dsw-wiki-chip.is-button:hover { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-brand-primary); }
.dsw-wiki-chips, .dsw-wiki-link-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.dsw-wiki-muted { color: var(--dsw-alias-label-secondary); }
.dsw-wiki-muted.is-small { font-size: 11px; }
.dsw-wiki-fineprint { display: flex; align-items: center; gap: 5px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.6; margin: 10px 0 0; }
.dsw-wiki-stats-grid { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 9px; margin: 24px 0; }
.dsw-wiki-stat { display: flex; flex-direction: column; gap: 2px; padding: 13px 13px 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 13px; background: var(--dsw-alias-bg-layer-1); }
.dsw-wiki-stat strong { font-size: 24px; line-height: 1.25; font-weight: 650; letter-spacing: -.4px; }
.dsw-wiki-stat span { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-stat.is-accent { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1)); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 24%, var(--dsw-alias-border-l1)); }
.dsw-wiki-notice { padding: 14px 16px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); margin: 16px 0; }
.dsw-wiki-notice.is-warning { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 30%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 7%, var(--dsw-alias-bg-layer-1)); }
.dsw-wiki-notice h3 { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; font-size: 12.5px; }
.dsw-wiki-notice ul { margin: 0; padding-left: 19px; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 1.65; }
.dsw-wiki-repo-columns { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, .85fr); gap: 15px; margin: 16px 0; align-items: start; }
.dsw-wiki-panel { padding: 20px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-wiki-radius); background: var(--dsw-alias-bg-layer-1); min-width: 0; }
.dsw-wiki-panel h2, .dsw-wiki-section > h2 { margin: 0 0 12px; font-size: 15px; font-weight: 650; }
.dsw-wiki-panel .dsw-wiki-subheading { margin-top: 22px; }
.dsw-wiki-subheading { margin-top: 22px; }
.dsw-wiki-gap-list, .dsw-wiki-entrypoint-list, .dsw-wiki-evidence-list, .dsw-wiki-file-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.dsw-wiki-gap-list li { display: flex; gap: 9px; align-items: flex-start; font-size: 12.5px; }
.dsw-wiki-gap-list p { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; }
.dsw-wiki-priority { display: inline-flex; align-items: center; justify-content: center; min-width: 29px; padding: 2px 5px; border-radius: 6px; font-size: 10px; font-weight: 650; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); flex: none; }
.dsw-wiki-priority.is-p0, .dsw-wiki-priority.is-p1 { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dsw-wiki-priority.is-p2 { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); }
.dsw-wiki-coverage { margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 9px; }
.dsw-wiki-coverage div { display: flex; flex-direction: column-reverse; padding: 9px 11px; background: var(--dsw-alias-bg-layer-2); border-radius: 9px; }
.dsw-wiki-coverage dt { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsw-wiki-coverage dd { margin: 0; font-weight: 650; font-size: 18px; }
.dsw-wiki-evidence-list li, .dsw-wiki-entrypoint-list li { display: flex; flex-direction: column; gap: 3px; font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.dsw-wiki-evidence-list code { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); padding: 3px 6px; border-radius: 6px; font-size: 11.5px; }
.dsw-wiki-entrypoint-list .dsw-wiki-link-btn { font-family: "SFMono-Regular", Consolas, monospace; font-size: 11.5px; }
.dsw-wiki-section { margin-top: 28px; }
.dsw-wiki-section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.dsw-wiki-count { margin-left: 5px; padding: 1px 7px; font-size: 11px; font-weight: 550; border-radius: 8px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.dsw-wiki-module-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(245px, 1fr)); gap: 11px; }
.dsw-wiki-module-card { display: flex; flex-direction: column; gap: 7px; padding: 15px 15px 13px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 13px; background: var(--dsw-alias-bg-layer-1); text-align: left; min-width: 0; transition: border-color .15s, transform .15s, background .15s; }
.dsw-wiki-module-card:hover { border-color: var(--dsw-alias-brand-primary); transform: translateY(-1px); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 80%, var(--dsw-alias-bg-layer-2)); }
.dsw-wiki-module-card-head { display: flex; align-items: center; gap: 8px; }
.dsw-wiki-module-card-head strong { font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }
.dsw-wiki-module-card p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-wiki-module-card-meta { display: flex; flex-direction: column; gap: 2px; color: var(--dsw-alias-label-secondary); font-size: 11px; margin-top: 1px; }
.dsw-wiki-risk { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 6px; font-size: 10px; line-height: 1.5; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.dsw-wiki-risk.is-medium { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); }
.dsw-wiki-risk.is-high { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dsw-wiki-page-footer { margin: 30px 0 0; padding-top: 14px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-progress-orb { width: 58px; height: 58px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); color: var(--dsw-alias-brand-primary); }
.dsw-wiki-progress { width: min(330px, 100%); height: 6px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; margin-top: 12px; }
.dsw-wiki-progress span { display: block; height: 100%; background: var(--dsw-alias-brand-primary); border-radius: inherit; transition: width .25s; }
.dsw-wiki-progress.is-indeterminate span { width: 36%; animation: dsw-wiki-progress-move 1.25s ease-in-out infinite; }
@keyframes dsw-wiki-progress-move { 0% { transform: translateX(-110%); } 100% { transform: translateX(310%); } }
.dsw-wiki-summary-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 9px; margin: 20px 0; }
.dsw-wiki-summary-strip div { display: flex; flex-direction: column; gap: 2px; padding: 11px 13px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; }
.dsw-wiki-summary-strip span { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsw-wiki-summary-strip strong { font-size: 15px; font-weight: 650; }
.dsw-wiki-map-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; margin: 16px 0; }
.dsw-wiki-segmented { display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); }
.dsw-wiki-segmented button { display: inline-flex; align-items: center; gap: 5px; height: 27px; padding: 0 11px; border-radius: 7px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 550; }
.dsw-wiki-segmented button:hover { color: var(--dsw-alias-label-primary); }
.dsw-wiki-segmented button.is-active { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); box-shadow: 0 1px 3px color-mix(in srgb, var(--dsw-alias-bg-base) 30%, transparent); }
.dsw-wiki-inline-field { display: inline-flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-inline-field select { height: 32px; max-width: 190px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); padding: 0 7px; font-size: 12px; }
.dsw-wiki-inline-warning { display: flex; align-items: center; gap: 6px; color: var(--dsw-alias-state-warn-primary); font-size: 12px; margin: 8px 0; }
.dsw-wiki-map-layout { display: grid; grid-template-columns: minmax(0, 1fr) 266px; gap: 14px; align-items: start; }
.dsw-wiki-map-pane { min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.dsw-wiki-graph-canvas { position: relative; height: 540px; overflow: hidden; background: radial-gradient(circle at 1px 1px, color-mix(in srgb, var(--dsw-alias-border-l2) 35%, transparent) 1px, transparent 0); background-size: 20px 20px; }
.dsw-wiki-graph-svg { display: block; touch-action: none; cursor: grab; user-select: none; }
.dsw-wiki-graph-svg:active { cursor: grabbing; }
.dsw-wiki-graph-toolbar { position: absolute; z-index: 2; top: 12px; right: 12px; display: flex; gap: 3px; padding: 3px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-bg-overlay) 92%, transparent); box-shadow: 0 3px 12px color-mix(in srgb, var(--dsw-alias-bg-base) 20%, transparent); }
.dsw-wiki-graph-toolbar .dsw-wiki-icon-btn { width: 28px; height: 28px; }
.dsw-wiki-graph-node { cursor: pointer; outline: none; transition: opacity .15s; }
.dsw-wiki-node-box { fill: var(--dsw-alias-bg-layer-1); stroke: var(--dsw-alias-border-l2); stroke-width: 1.2; transition: stroke .12s, fill .12s, stroke-width .12s; filter: drop-shadow(0 2px 3px color-mix(in srgb, var(--dsw-alias-bg-base) 16%, transparent)); }
.dsw-wiki-node-accent { fill: var(--dsw-alias-brand-primary); }
.dsw-wiki-graph-node[data-kind="test"] .dsw-wiki-node-accent { fill: var(--dsw-alias-state-success-primary); }
.dsw-wiki-graph-node[data-kind="docs"] .dsw-wiki-node-accent { fill: var(--dsw-alias-state-warn-primary); }
.dsw-wiki-graph-node[data-kind="config"] .dsw-wiki-node-accent { fill: var(--dsw-alias-label-secondary); }
.dsw-wiki-graph-node[data-kind="mixed"] .dsw-wiki-node-accent { fill: var(--dsw-alias-state-idle-primary); }
.dsw-wiki-node-label { fill: var(--dsw-alias-label-primary); font-size: 13px; font-weight: 620; font-family: inherit; pointer-events: none; }
.dsw-wiki-node-meta { fill: var(--dsw-alias-label-secondary); font-size: 10.5px; font-family: inherit; pointer-events: none; }
.dsw-wiki-node-count { fill: var(--dsw-alias-label-secondary); font-size: 10.5px; font-family: inherit; pointer-events: none; }
.dsw-wiki-graph-node:hover .dsw-wiki-node-box { stroke: var(--dsw-alias-brand-primary); }
.dsw-wiki-graph-node.is-selected .dsw-wiki-node-box { stroke: var(--dsw-alias-brand-primary); stroke-width: 2.2; fill: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-1)); }
.dsw-wiki-graph-node:focus-visible .dsw-wiki-node-box { stroke: var(--dsw-alias-brand-primary); stroke-width: 2.4; }
.dsw-wiki-graph-node.is-match .dsw-wiki-node-box { stroke: var(--dsw-alias-state-warn-primary); stroke-width: 2; }
.dsw-wiki-graph-node.is-dimmed { opacity: .22; }
.dsw-wiki-edge { fill: none; stroke: var(--dsw-alias-border-l2); stroke-width: 1.5; transition: opacity .15s; }
.dsw-wiki-edge.is-back { stroke: var(--dsw-alias-state-warn-primary); stroke-dasharray: 6 5; }
.dsw-wiki-edge.is-dimmed { opacity: .12; }
.dsw-wiki-graph-arrow { fill: var(--dsw-alias-label-secondary); }
.dsw-wiki-graph-empty { height: 320px; display: flex; align-items: center; justify-content: center; color: var(--dsw-alias-label-secondary); padding: 24px; text-align: center; }
.dsw-wiki-graph-nomatch { position: absolute; z-index: 2; left: 50%; top: 50%; transform: translate(-50%, -50%); padding: 10px 16px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay); color: var(--dsw-alias-label-primary); font-size: 12.5px; box-shadow: 0 5px 18px color-mix(in srgb, var(--dsw-alias-bg-base) 25%, transparent); pointer-events: none; white-space: nowrap; }
.dsw-wiki-map-legend { min-height: 40px; padding: 9px 14px; display: flex; flex-wrap: wrap; align-items: center; gap: 13px; border-top: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsw-wiki-map-legend span { display: inline-flex; align-items: center; gap: 5px; }
.dsw-wiki-legend-line { width: 22px; height: 0; border-top: 1.5px solid var(--dsw-alias-border-l2); display: inline-block; }
.dsw-wiki-legend-line.is-back { border-top: 1.5px dashed var(--dsw-alias-state-warn-primary); }
.dsw-wiki-map-count { margin-left: auto; }
.dsw-wiki-map-note { margin: 0; padding: 0 14px 12px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-inspector { padding: 18px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 15px; background: var(--dsw-alias-bg-layer-1); position: sticky; top: 72px; min-width: 0; }
.dsw-wiki-inspector h2 { margin: 0 0 12px; font-size: 13px; font-weight: 650; }
.dsw-wiki-inspector h3 { margin: 9px 0 5px; font-size: 17px; overflow-wrap: anywhere; }
.dsw-wiki-inspector p { margin: 6px 0 10px; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; overflow-wrap: anywhere; }
.dsw-wiki-kv { margin: 12px 0 0; display: flex; flex-direction: column; gap: 6px; }
.dsw-wiki-kv div { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); font-size: 11.5px; }
.dsw-wiki-kv dt { color: var(--dsw-alias-label-secondary); }
.dsw-wiki-kv dd { margin: 0; text-align: right; overflow-wrap: anywhere; }
.dsw-wiki-inspector-signature { display: block; padding: 6px 8px; background: var(--dsw-alias-bg-layer-2); border-radius: 6px; font-size: 11px; overflow-wrap: anywhere; }
.dsw-wiki-table-wrap.is-card { border-radius: 14px; background: var(--dsw-alias-bg-layer-1); }
.dsw-wiki-data-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
.dsw-wiki-data-table th { text-align: left; padding: 10px 13px; color: var(--dsw-alias-label-secondary); font-size: 11px; font-weight: 600; background: var(--dsw-alias-bg-layer-2); white-space: nowrap; }
.dsw-wiki-data-table td { padding: 10px 13px; border-top: 1px solid var(--dsw-alias-border-l1); vertical-align: top; }
.dsw-wiki-data-table td:last-child { white-space: nowrap; text-align: right; }
.dsw-wiki-data-table td:last-child .dsw-wiki-link-btn { margin-left: 8px; }
.dsw-wiki-empty-row { padding: 24px; text-align: center; color: var(--dsw-alias-label-secondary); margin: 0; }
.dsw-wiki-flow-list { display: flex; flex-direction: column; gap: 11px; }
.dsw-wiki-flow-list-card { display: flex; flex-direction: column; gap: 11px; padding: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); text-align: left; }
.dsw-wiki-flow-list-card:hover { border-color: var(--dsw-alias-brand-primary); }
.dsw-wiki-flow-list-top { display: flex; align-items: flex-start; gap: 11px; }
.dsw-wiki-flow-icon { width: 36px; height: 36px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); color: var(--dsw-alias-brand-primary); flex: none; }
.dsw-wiki-flow-list-top > div { flex: 1; min-width: 0; }
.dsw-wiki-flow-list-top strong { font-size: 14px; display: block; }
.dsw-wiki-flow-list-top p { margin: 3px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-flow-steps-preview { display: flex; flex-wrap: wrap; align-items: center; gap: 5px 7px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-flow-steps-preview span:not(.dsw-wiki-flow-arrow) { padding: 2px 7px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsw-wiki-flow-arrow { color: var(--dsw-alias-brand-primary); }
.dsw-wiki-flow-count { color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsw-wiki-flow-timeline { list-style: none; margin: 26px 0 0; padding: 0; display: flex; flex-direction: column; gap: 0; }
.dsw-wiki-flow-timeline li { position: relative; display: flex; gap: 13px; padding-bottom: 19px; }
.dsw-wiki-flow-timeline li:not(:last-child)::before { content: ''; position: absolute; left: 14px; top: 29px; bottom: 0; width: 1px; background: var(--dsw-alias-border-l2); }
.dsw-wiki-flow-index { width: 29px; height: 29px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--dsw-alias-brand-primary); color: var(--dsw-alias-bg-base); font-size: 12px; font-weight: 650; z-index: 1; }
.dsw-wiki-flow-card { flex: 1; min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; padding: 13px 14px; background: var(--dsw-alias-bg-layer-1); }
.dsw-wiki-flow-card-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.dsw-wiki-flow-card-head > div { display: flex; align-items: center; gap: 7px; min-width: 0; }
.dsw-wiki-flow-card-head strong { font-size: 13.5px; overflow-wrap: anywhere; }
.dsw-wiki-flow-card p { margin: 7px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; }
.dsw-wiki-flow-card p.dsw-wiki-flow-relation { margin-top: 4px; color: var(--dsw-alias-brand-primary); font-size: 11.5px; }
.dsw-wiki-symbol-kind { font-size: 10px; font-weight: 600; padding: 2px 6px; border-radius: 5px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); color: var(--dsw-alias-brand-primary); white-space: nowrap; }
.dsw-wiki-line-btn { display: inline-flex; align-items: center; gap: 4px; padding: 3px 7px; border-radius: 6px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-family: "SFMono-Regular", Consolas, monospace; font-size: 10.5px; max-width: 100%; overflow-wrap: anywhere; text-align: left; }
.dsw-wiki-line-btn:hover { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }
.dsw-wiki-file-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 7px; }
.dsw-wiki-file-row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); text-align: left; }
.dsw-wiki-file-row:hover { border-color: var(--dsw-alias-brand-primary); }
.dsw-wiki-file-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: "SFMono-Regular", Consolas, monospace; font-size: 11.5px; }
.dsw-wiki-symbol-list { border: 1px solid var(--dsw-alias-border-l1); border-radius: 13px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.dsw-wiki-symbol-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 12px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.dsw-wiki-symbol-row:last-child { border-bottom: 0; }
.dsw-wiki-symbol-main { min-width: 0; }
.dsw-wiki-symbol-main > div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.dsw-wiki-symbol-name { font-family: "SFMono-Regular", Consolas, monospace; font-size: 12px; overflow-wrap: anywhere; }
.dsw-wiki-symbol-main p { margin: 5px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.55; }
.dsw-wiki-file-tree-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); padding: 8px; overflow-x: auto; }
.dsw-wiki-tree { list-style: none; margin: 0; padding: 0; }
.dsw-wiki-tree-row { display: flex; align-items: center; gap: 7px; width: 100%; min-height: 31px; padding: 4px 8px; border: 0; border-radius: 7px; background: transparent; text-align: left; font-size: 12.5px; }
.dsw-wiki-tree-row:hover { background: var(--dsw-alias-bg-layer-2); }
.dsw-wiki-tree-row > span:not(.dsw-wiki-tree-spacer) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-wiki-tree-row small { color: var(--dsw-alias-label-secondary); font-size: 10.5px; white-space: nowrap; }
.dsw-wiki-tree-row.is-folder { font-weight: 600; }
.dsw-wiki-tree-row.is-folder .dsw-wiki-icon.is-open { transform: rotate(90deg); }
.dsw-wiki-tree-spacer { width: 13px; flex: none; }
.dsw-wiki-tree .dsw-wiki-tree { padding-left: 19px; border-left: 1px dashed var(--dsw-alias-border-l1); margin-left: 14px; }
.dsw-wiki-source-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.dsw-wiki-source-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 9px; padding: 9px 12px; border: 1px solid var(--dsw-alias-border-l1); border-bottom: 0; border-radius: 12px 12px 0 0; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-target-chip { display: inline-flex; align-items: center; gap: 4px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); border-radius: 6px; padding: 2px 6px; }
.dsw-wiki-source-pager { margin-left: auto; display: flex; gap: 5px; }
.dsw-wiki-source-view { max-height: calc(100vh - 300px); overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 0 0 12px 12px; background: var(--dsw-alias-bg-layer-1); font-family: "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace; font-size: 12px; line-height: 1.62; padding: 7px 0; }
.dsw-wiki-source-line { display: grid; grid-template-columns: 56px minmax(0, 1fr); min-width: max-content; padding-right: 14px; }
.dsw-wiki-source-line code { white-space: pre; padding-left: 12px; font-family: inherit; color: var(--dsw-alias-label-primary); }
.dsw-wiki-line-no { padding-right: 12px; text-align: right; color: var(--dsw-alias-label-secondary); opacity: .7; user-select: none; font-variant-numeric: tabular-nums; }
.dsw-wiki-source-line.is-target { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent); box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); }
.dsw-wiki-source-line.is-target .dsw-wiki-line-no { color: var(--dsw-alias-brand-primary); opacity: 1; font-weight: 650; }
.dsw-wiki-toast { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); z-index: 1100; max-width: min(620px, 82vw); display: flex; align-items: center; gap: 8px; padding: 9px 11px 9px 13px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay); box-shadow: 0 8px 30px color-mix(in srgb, var(--dsw-alias-bg-base) 42%, transparent); font-size: 12.5px; color: var(--dsw-alias-label-primary); }
.dsw-wiki-toast span { overflow-wrap: anywhere; }
.dsw-wiki-toast button { border: 0; background: transparent; color: var(--dsw-alias-label-secondary); padding: 2px; display: flex; }
.dsw-wiki-mobile-menu, .dsw-wiki-mobile-close { display: none; width: 34px; height: 34px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); align-items: center; justify-content: center; padding: 0; }
.dsw-wiki-nav-scrim { display: none; }
.dsw-wiki-boundary { padding: 40px 20px; }
@container (max-width: 1040px) {
  .dsw-wiki-stats-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dsw-wiki-home-grid { grid-template-columns: 1fr; }
  .dsw-wiki-home-card p { margin-bottom: 10px; }
  .dsw-wiki-home-card-topics { flex-direction: row; flex-wrap: wrap; gap: 4px 12px; }
  .dsw-wiki-home-card-topics button { width: auto; max-width: 100%; }
}
@container (max-width: 860px) {
  .dsw-wiki-nav { position: absolute; inset: 0 auto 0 0; z-index: 40; width: min(86cqw, 320px); transform: translateX(-104%); transition: transform .2s ease; box-shadow: 12px 0 30px color-mix(in srgb, var(--dsw-alias-bg-base) 34%, transparent); }
  .dsw-wiki-nav.is-open { transform: translateX(0); }
  .dsw-wiki-nav-scrim { display: block; position: absolute; inset: 0; z-index: 35; border: 0; background: color-mix(in srgb, var(--dsw-alias-bg-base) 62%, transparent); }
  .dsw-wiki-mobile-menu, .dsw-wiki-mobile-close { display: inline-flex; }
  .dsw-wiki-mobile-close { flex: none; }
  /* DSH collapses its own rail over the top-left corner at narrow widths. */
  .dsw-wiki-header { padding: 0 10px 0 64px; gap: 9px; }
  .dsw-wiki-history-buttons { display: none; }
  .dsw-wiki-repo-columns, .dsw-wiki-map-layout { grid-template-columns: 1fr; }
  .dsw-wiki-inspector { position: static; }
  .dsw-wiki-graph-canvas { height: 460px; }
  .dsw-wiki-summary-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dsw-wiki-repo-topbar { position: static; flex-wrap: wrap; align-items: flex-start; }
  .dsw-wiki-brand-text span { max-width: 46cqw; }
}
@container (max-width: 560px) {
  .dsw-wiki-header { height: 58px; }
  .dsw-wiki-brand-text span { display: none; }
  .dsw-wiki-header-actions .dsw-wiki-btn { padding: 0 9px; }
  .dsw-wiki-home { padding: 32px 18px 38px; }
  .dsw-wiki-article { padding: 24px 19px 56px; }
  .dsw-wiki-repo-page { padding: 24px 18px 56px; }
  .dsw-wiki-stats-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dsw-wiki-summary-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .dsw-wiki-map-controls { align-items: stretch; }
  .dsw-wiki-search.is-compact { flex: 1 1 100%; }
  .dsw-wiki-source-head { flex-direction: column; }
  .dsw-wiki-graph-canvas { height: 410px; }
  .dsw-wiki-source-view { max-height: none; }
  .dsw-wiki-article-top { margin-bottom: 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .dsw-wiki *, .dsw-wiki *::before, .dsw-wiki *::after { animation-duration: .001ms !important; transition-duration: .001ms !important; scroll-behavior: auto !important; }
}

/* v2 visual refresh: tighter chrome, calmer surfaces and clearer type scale. */
.dsw-wiki-header { height: 56px; padding-left: 18px; padding-right: 18px; background: var(--dsw-alias-bg-base); }
.dsw-wiki-brand-text strong { font-size: 15px; letter-spacing: .05px; }
.dsw-wiki-nav { width: 272px; background: color-mix(in srgb, var(--dsw-specific-sidebar-fill) 58%, var(--dsw-alias-bg-base)); }
.dsw-wiki-home { max-width: 1140px; padding-top: 42px; }
.dsw-wiki-home h1 { max-width: 860px; font-size: clamp(28px, 2.8cqw, 37px); letter-spacing: -.9px; }
.dsw-wiki-home-lead { margin: 14px 0 26px; font-size: 14px; }
.dsw-wiki-home-card { border-radius: 16px; padding: 22px; }
.dsw-wiki-article { max-width: 820px; padding-top: 28px; }
.dsw-wiki-repo-page { max-width: 1100px; padding-top: 26px; }
.dsw-wiki-repo-page.is-wide { max-width: 1220px; }
.dsw-wiki-repo-page.is-ai { max-width: 1240px; }
.dsw-wiki-repo-topbar { padding-top: 10px; padding-bottom: 8px; gap: 12px; }
.dsw-wiki-repo-tabs { margin-top: 6px; gap: 2px; }
.dsw-wiki-repo-tabs button { height: 28px; padding: 0 9px; font-size: 12px; border-radius: 8px; }
.dsw-wiki-graph-canvas { height: clamp(480px, calc(100vh - 310px), 720px); }
.dsw-wiki-map-layout { grid-template-columns: minmax(0, 1fr) 300px; gap: 16px; }
.dsw-wiki-inspector { border-radius: 14px; padding: 20px; }
.dsw-wiki-node-label { font-size: 13px; }
.dsw-wiki-node-meta, .dsw-wiki-node-count { font-size: 11px; }
.dsw-wiki-btn { height: 34px; border-radius: 8px; }
.dsw-wiki-btn.is-small { height: 29px; }
.dsw-wiki-panel { box-shadow: 0 1px 0 color-mix(in srgb, var(--dsw-alias-bg-base) 24%, transparent); }
.dsw-wiki-flow-card, .dsw-wiki-module-card { border-radius: 12px; }

/* AI docs and knowledge cards */
.dsw-ai-hero { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 20px; }
.dsw-ai-hero h1 { margin-bottom: 8px; }
.dsw-ai-hero .dsw-wiki-page-lead { margin-bottom: 0; }
.dsw-ai-hero-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; flex: none; }
.dsw-ai-jobbar { display: flex; align-items: center; gap: 12px; margin: 0 0 18px; padding: 12px 14px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 25%, var(--dsw-alias-border-l1)); border-radius: 13px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, var(--dsw-alias-bg-layer-1)); }
.dsw-ai-jobbar.is-error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 30%, var(--dsw-alias-border-l1)); }
.dsw-ai-jobbar-icon { width: 34px; height: 34px; border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); color: var(--dsw-alias-brand-primary); display: flex; align-items: center; justify-content: center; flex: none; }
.dsw-ai-jobbar-main { flex: 1; min-width: 0; }
.dsw-ai-jobbar-main > div:first-child { display: flex; align-items: baseline; gap: 9px; flex-wrap: wrap; }
.dsw-ai-jobbar-main strong { font-size: 13px; }
.dsw-ai-jobbar-main span { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-jobbar .dsw-wiki-progress { width: 100%; height: 4px; margin-top: 8px; }
.dsw-ai-jobbar-actions { display: flex; gap: 6px; flex: none; }
.dsw-ai-empty { margin-top: 18px; padding: 54px 24px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 18px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 64%, transparent); text-align: center; display: flex; flex-direction: column; align-items: center; }
.dsw-ai-empty-art { width: 70px; height: 70px; border-radius: 21px; display: flex; align-items: center; justify-content: center; position: relative; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); margin-bottom: 16px; }
.dsw-ai-empty-art span { position: absolute; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-brand-primary); opacity: .55; }
.dsw-ai-empty-art span:nth-child(2) { right: -3px; top: 12px; }
.dsw-ai-empty-art span:nth-child(3) { left: -5px; bottom: 14px; width: 4px; height: 4px; }
.dsw-ai-empty h2 { margin: 0 0 6px; font-size: 19px; }
.dsw-ai-empty p { color: var(--dsw-alias-label-secondary); margin: 0 0 18px; max-width: 480px; font-size: 13px; }
.dsw-ai-doc-layout { display: grid; grid-template-columns: 218px minmax(0, 1fr); gap: 26px; align-items: start; }
.dsw-ai-doc-nav { display: flex; flex-direction: column; gap: 3px; position: sticky; top: 112px; }
.dsw-ai-nav-caption { padding: 0 8px 8px; font-size: 11px; letter-spacing: .5px; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
.dsw-ai-doc-nav button { display: flex; align-items: flex-start; gap: 9px; width: 100%; padding: 9px 9px; border: 0; border-radius: 9px; background: transparent; text-align: left; color: var(--dsw-alias-label-secondary); }
.dsw-ai-doc-nav button:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.dsw-ai-doc-nav button.is-active { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent); color: var(--dsw-alias-brand-primary); }
.dsw-ai-doc-nav button > span { width: 27px; height: 27px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; background: var(--dsw-alias-bg-layer-2); flex: none; }
.dsw-ai-doc-nav button div { display: flex; flex-direction: column; min-width: 0; gap: 2px; }
.dsw-ai-doc-nav button strong { color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 1.4; }
.dsw-ai-doc-nav button small { font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-doc-reader { min-width: 0; padding: 26px 30px 34px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); }
.dsw-ai-doc-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 18px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-ai-badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 7px; border-radius: 6px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); color: var(--dsw-alias-brand-primary); font-size: 10.5px; font-weight: 650; }
.dsw-ai-doc-actions { margin-left: auto; display: flex; gap: 6px; }
.dsw-ai-summary { font-size: 15px; line-height: 1.65; color: var(--dsw-alias-label-secondary); margin: 0 0 18px; }
.dsw-ai-markdown { padding-top: 20px; border-top: 1px solid var(--dsw-alias-border-l1); margin-top: 16px; }
.dsw-ai-markdown > h1:first-child { margin-top: 0; }
.dsw-ai-citations { padding: 12px 14px; border-radius: 11px; background: var(--dsw-alias-bg-layer-2); display: flex; gap: 10px; align-items: flex-start; }
.dsw-ai-citations > span { flex: none; font-size: 11.5px; font-weight: 550; color: var(--dsw-alias-label-primary); padding-top: 3px; }
.dsw-ai-citations > div { display: flex; flex-wrap: wrap; gap: 5px; }
.dsw-ai-citations button { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary); padding: 2px 6px; font: 10.5px "SFMono-Regular", Consolas, monospace; }
.dsw-ai-citations button:hover { border-color: var(--dsw-alias-brand-primary); }
.dsw-ai-editor { display: flex; flex-direction: column; gap: 12px; }
.dsw-ai-editor-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 4px; }
.dsw-ai-editor-head > div:first-child { display: flex; flex-direction: column; gap: 3px; }
.dsw-ai-editor-head > div:last-child { display: flex; gap: 6px; }
.dsw-ai-editor label { display: flex; flex-direction: column; gap: 5px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-editor input, .dsw-ai-editor textarea, .dsw-ai-editor select { width: 100%; padding: 9px 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; outline: none; }
.dsw-ai-editor textarea { resize: vertical; line-height: 1.7; min-height: 90px; }
.dsw-ai-editor label:nth-of-type(3) textarea { min-height: 360px; font-family: "SFMono-Regular", Consolas, monospace; font-size: 12.5px; }
.dsw-ai-editor input:focus, .dsw-ai-editor textarea:focus { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 2px color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent); }
.dsw-ai-card-toolbar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.dsw-ai-type-filter { display: flex; flex-wrap: wrap; gap: 5px; }
.dsw-ai-type-filter button { border: 1px solid var(--dsw-alias-border-l1); background: transparent; border-radius: 8px; height: 29px; padding: 0 10px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-type-filter button.is-active, .dsw-ai-type-filter button:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l2); }
.dsw-ai-cards-layout { display: grid; grid-template-columns: minmax(300px, .9fr) minmax(0, 1.1fr); gap: 16px; align-items: start; }
.dsw-ai-card-list { display: flex; flex-direction: column; gap: 7px; }
.dsw-ai-card { display: flex; gap: 11px; text-align: left; padding: 13px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); width: 100%; transition: border-color .14s, background .14s; }
.dsw-ai-card:hover { border-color: var(--dsw-alias-border-l2); }
.dsw-ai-card.is-active { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 50%, var(--dsw-alias-border-l1)); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, var(--dsw-alias-bg-layer-1)); }
.dsw-ai-card-icon { width: 31px; height: 31px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; flex: none; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent); }
.dsw-ai-card.is-tech-stack .dsw-ai-card-icon { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
.dsw-ai-card.is-pitfall .dsw-ai-card-icon { color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
.dsw-ai-card.is-convention .dsw-ai-card-icon, .dsw-ai-card.is-domain-rule .dsw-ai-card-icon { color: var(--dsw-alias-state-warn-primary); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 11%, transparent); }
.dsw-ai-card > div { min-width: 0; }
.dsw-ai-card small { font-size: 10.5px; text-transform: uppercase; letter-spacing: .3px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-card strong { display: block; margin-top: 3px; font-size: 13px; line-height: 1.4; }
.dsw-ai-card p { margin: 4px 0 5px; font-size: 12px; color: color-mix(in srgb, var(--dsw-alias-label-primary) 76%, var(--dsw-alias-bg-base)); line-height: 1.55; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.dsw-ai-card p + div { display: flex; gap: 5px; flex-wrap: wrap; }
.dsw-ai-card p + div span { font-size: 10px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-card-detail { padding: 24px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 16px; background: var(--dsw-alias-bg-layer-1); position: sticky; top: 116px; min-width: 0; }
.dsw-ai-card-detail-top { display: flex; align-items: center; gap: 7px; margin-bottom: 12px; }
.dsw-ai-card-type { display: inline-flex; align-items: center; gap: 5px; padding: 3px 7px; border-radius: 7px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, transparent); color: var(--dsw-alias-brand-primary); font-size: 11px; font-weight: 650; }
.dsw-ai-card-detail h2 { margin: 0 0 8px; font-size: 22px; letter-spacing: -.3px; }
.dsw-ai-points { margin: 0 0 18px; padding-left: 20px; font-size: 13.5px; line-height: 1.8; }
.dsw-ai-points li { margin-bottom: 4px; }
.dsw-ai-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 16px; }
.dsw-ai-tags span { font-size: 10.5px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); padding: 2px 7px; border-radius: 6px; }
.dsw-ai-card-detail-meta { margin: 13px 0; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsw-ai-detail-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.dsw-ai-dialog-backdrop { position: fixed; inset: 0; z-index: 1050; display: flex; align-items: center; justify-content: center; padding: 24px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 72%, transparent); backdrop-filter: blur(7px); }
.dsw-ai-dialog { width: min(620px, 94vw); max-height: 88vh; overflow: auto; padding: 24px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; background: var(--dsw-alias-bg-overlay); box-shadow: 0 24px 70px color-mix(in srgb, var(--dsw-alias-bg-base) 55%, transparent); }
.dsw-ai-dialog-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.dsw-ai-dialog-head h2 { margin: 0; font-size: 21px; }
.dsw-ai-model-card { display: flex; align-items: center; gap: 11px; padding: 12px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 12px; }
.dsw-ai-model-card > div { flex: 1; display: flex; flex-direction: column; gap: 2px; }
.dsw-ai-model-card strong { font-size: 13px; }
.dsw-ai-model-card span:not(.dsw-wiki-status):not(.dsw-ai-model-icon) { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-model-pick { display: flex; align-items: center; gap: 9px; margin: 9px 0 2px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsw-ai-model-pick select { flex: 1; height: 32px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 0 8px; font-size: 12px; }
.dsw-ai-model-icon { width: 34px; height: 34px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, transparent); color: var(--dsw-alias-brand-primary); }
.dsw-ai-form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 16px; }
.dsw-ai-form-grid fieldset { border: 0; padding: 0; margin: 0; min-width: 0; }
.dsw-ai-form-grid fieldset:first-child { grid-row: span 2; }
.dsw-ai-form-grid legend { margin-bottom: 7px; font-size: 11.5px; font-weight: 650; color: var(--dsw-alias-label-secondary); }
.dsw-ai-form-grid label { display: flex; align-items: flex-start; gap: 7px; margin-bottom: 8px; font-size: 12.5px; }
.dsw-ai-form-grid label span { display: flex; flex-direction: column; gap: 2px; }
.dsw-ai-form-grid label small { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.5; }
.dsw-ai-form-grid input { accent-color: var(--dsw-alias-brand-primary); margin-top: 3px; }
.dsw-ai-radio-row { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.dsw-ai-radio-row label { margin-bottom: 0; }
.dsw-ai-privacy { display: flex; gap: 8px; align-items: flex-start; margin-top: 14px; padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.65; }
.dsw-ai-privacy p { margin: 0; }
.dsw-ai-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px; }
.dsw-ai-confirm { width: min(460px, 92vw); padding: 26px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 18px; background: var(--dsw-alias-bg-overlay); box-shadow: 0 24px 70px color-mix(in srgb, var(--dsw-alias-bg-base) 55%, transparent); text-align: center; }
.dsw-ai-confirm .dsw-ai-empty-art { margin: 0 auto 14px; width: 54px; height: 54px; border-radius: 16px; }
.dsw-ai-confirm h2 { margin: 0 0 8px; font-size: 18px; line-height: 1.45; }
.dsw-ai-confirm p { margin: 0; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 1.7; }
.dsw-ai-confirm .dsw-ai-dialog-actions { justify-content: center; }

/* 明白 v3 · personal project workspace */
.dsw-mb-add-button { display:inline-flex; align-items:center; gap:7px; height:38px; padding:0 16px; border:0; border-radius:10px; background:#171717; color:#fff; font-weight:650; font-size:13px; }
.dsw-mb-home-add { display:flex; align-items:center; gap:12px; flex-wrap:wrap; margin:0 0 24px; color:var(--dsw-alias-label-secondary); font-size:12px; }
.dsw-mb-dialog { max-width:620px; }
.dsw-mb-dialog-lead { color:var(--dsw-alias-label-secondary); font-size:13px; line-height:1.7; margin:0 0 14px; }
.dsw-mb-field { display:flex; flex-direction:column; gap:5px; margin-bottom:11px; font-size:12px; color:var(--dsw-alias-label-secondary); }
.dsw-mb-field input,.dsw-mb-field textarea,.dsw-mb-form input,.dsw-mb-form textarea { width:100%; border:1px solid var(--dsw-alias-border-l1); border-radius:9px; padding:9px 11px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; outline:none; }
.dsw-mb-field input:focus,.dsw-mb-field textarea:focus,.dsw-mb-form input:focus,.dsw-mb-form textarea:focus,.dsw-mb-big-input:focus { border-color:var(--dsw-alias-brand-primary); box-shadow:0 0 0 2px color-mix(in srgb,var(--dsw-alias-brand-primary) 13%,transparent); }
.dsw-mb-folder-picker { width:100%; }
.dsw-mb-folder-picker > button { width:100%; display:flex; align-items:center; gap:12px; padding:13px 14px; border:1px dashed var(--dsw-alias-border-l2); border-radius:12px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); text-align:left; transition:border-color .15s,background .15s; }
.dsw-mb-folder-picker > button:hover:not(:disabled),.dsw-mb-folder-picker.is-selected > button { border-style:solid; border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,var(--dsw-alias-border-l2)); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 5%,var(--dsw-alias-bg-base)); }
.dsw-mb-folder-picker > button:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.dsw-mb-folder-picker > button:disabled { opacity:.8; cursor:wait; }
.dsw-mb-folder-icon { width:38px; height:38px; flex:none; display:inline-flex; align-items:center; justify-content:center; border-radius:10px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent); color:var(--dsw-alias-brand-primary); }
.dsw-mb-folder-text { min-width:0; flex:1; display:flex; flex-direction:column; gap:3px; }
.dsw-mb-folder-text strong { font-size:13px; font-weight:650; overflow-wrap:anywhere; }
.dsw-mb-folder-text small { font-size:11px; line-height:1.55; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.dsw-mb-folder-change { flex:none; font-size:11.5px; font-weight:600; color:var(--dsw-alias-brand-primary); }
.dsw-mb-page { max-width:1120px; }
.dsw-mb-tabs { display:flex; gap:4px; margin-bottom:20px; padding-bottom:10px; border-bottom:1px solid var(--dsw-alias-border-l1); flex-wrap:wrap; }
.dsw-mb-tabs button { border:0; background:transparent; padding:7px 12px; border-radius:8px; font-size:12.5px; font-weight:600; color:var(--dsw-alias-label-secondary); }
.dsw-mb-tabs button.is-active { color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 9%,transparent); }
.dsw-mb-hero { display:flex; justify-content:space-between; align-items:flex-end; gap:24px; margin-bottom:22px; }
.dsw-mb-hero h1 { margin:6px 0 9px; font-size:clamp(26px,3.2cqw,38px); line-height:1.25; letter-spacing:-.6px; }
.dsw-mb-hero p { max-width:680px; margin:0; color:var(--dsw-alias-label-secondary); font-size:14px; line-height:1.75; }
.dsw-mb-actions { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-top:16px; }
.dsw-mb-goal { flex:none; width:250px; padding:15px 17px; border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary) 25%,var(--dsw-alias-border-l1)); border-radius:14px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 6%,var(--dsw-alias-bg-layer-1)); display:flex; flex-direction:column; gap:5px; }
.dsw-mb-goal small { font-size:11px; color:var(--dsw-alias-label-secondary); }
.dsw-mb-goal strong { font-size:13px; line-height:1.55; font-weight:550; }
.dsw-mb-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; margin-bottom:16px; }
.dsw-mb-card { padding:21px; border:1px solid var(--dsw-alias-border-l1); border-radius:15px; background:var(--dsw-alias-bg-layer-1); min-width:0; }
.dsw-mb-card h2 { margin:4px 0 6px; font-size:19px; }
.dsw-mb-card h3 { margin:10px 0 6px; font-size:15px; }
.dsw-mb-card p { margin:0 0 10px; color:var(--dsw-alias-label-secondary); font-size:12.5px; line-height:1.7; }
.dsw-mb-num { font-size:11px; font-weight:700; color:var(--dsw-alias-brand-primary); letter-spacing:.8px; }
.dsw-mb-technical { border:1px solid var(--dsw-alias-border-l1); border-radius:13px; padding:13px 17px; background:color-mix(in srgb,var(--dsw-alias-bg-layer-1) 55%,transparent); }
.dsw-mb-technical summary { cursor:pointer; font-size:12.5px; font-weight:600; color:var(--dsw-alias-label-secondary); }
.dsw-mb-technical p { color:var(--dsw-alias-label-secondary); font-size:12px; line-height:1.65; }
.dsw-mb-welcome { max-width:700px; margin:40px auto; text-align:center; padding:36px 24px; }
.dsw-mb-welcome h1 { margin:16px 0 10px; font-size:32px; letter-spacing:-.5px; }
.dsw-mb-welcome p { color:var(--dsw-alias-label-secondary); line-height:1.85; font-size:14px; }
.dsw-mb-welcome .dsw-mb-sub { font-size:12px; }
.dsw-mb-welcome .dsw-mb-actions { justify-content:center; }
.dsw-mb-spark { width:68px; height:68px; border-radius:20px; display:inline-flex; align-items:center; justify-content:center; color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent); }
.dsw-mb-form { display:grid; grid-template-columns:1fr 1fr; gap:12px; margin:15px 0; }
.dsw-mb-form label { display:flex; flex-direction:column; gap:5px; font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.dsw-mb-form label.is-wide { grid-column:1 / -1; }
.dsw-mb-switch { display:flex; align-items:flex-start; gap:9px; padding:11px 13px; border-radius:10px; background:var(--dsw-alias-bg-layer-2); }
.dsw-mb-switch input { accent-color:var(--dsw-alias-brand-primary); margin-top:3px; }
.dsw-mb-switch span { display:flex; flex-direction:column; gap:2px; }
.dsw-mb-switch strong { font-size:12px; }
.dsw-mb-switch small { font-size:11px; line-height:1.6; color:var(--dsw-alias-label-secondary); }
.dsw-mb-mode-switch { display:inline-flex; padding:3px; gap:2px; border-radius:11px; background:var(--dsw-alias-bg-layer-2); margin-bottom:14px; }
.dsw-mb-mode-switch button { display:inline-flex; align-items:center; gap:5px; border:0; background:transparent; border-radius:8px; padding:7px 13px; font-size:12.5px; color:var(--dsw-alias-label-secondary); }
.dsw-mb-mode-switch button.is-active { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-layer-1); box-shadow:0 1px 4px color-mix(in srgb,var(--dsw-alias-bg-base) 20%,transparent); font-weight:600; }
.dsw-mb-big-label { display:block; margin-bottom:9px; font-size:12.5px; color:var(--dsw-alias-label-secondary); }
.dsw-mb-big-input { width:100%; border:1px solid var(--dsw-alias-border-l1); border-radius:11px; padding:12px 14px; background:var(--dsw-alias-bg-base); color:var(--dsw-alias-label-primary); font:inherit; font-size:14px; line-height:1.75; resize:vertical; outline:none; }
.dsw-mb-answer { margin-top:18px; padding-top:18px; border-top:1px solid var(--dsw-alias-border-l1); }
.dsw-mb-answer .dsw-wiki-markdown { font-size:14px; line-height:1.85; }
.dsw-mb-sources { display:flex; flex-direction:column; align-items:flex-start; gap:6px; margin-top:16px; padding:12px; border-radius:10px; background:var(--dsw-alias-bg-layer-2); }
.dsw-mb-sources strong { font-size:11.5px; color:var(--dsw-alias-label-secondary); }
.dsw-mb-sources button { display:inline-flex; align-items:center; gap:5px; border:0; background:transparent; padding:0; color:var(--dsw-alias-brand-primary); font:11.5px "SFMono-Regular",Consolas,monospace; }
.dsw-mb-ticket-result { margin-top:20px; padding-top:18px; border-top:1px solid var(--dsw-alias-border-l1); }
.dsw-mb-ticket-head { display:flex; justify-content:space-between; gap:12px; align-items:center; margin-bottom:12px; }
.dsw-mb-ticket-head h2 { margin:5px 0 0; font-size:18px; }
.dsw-mb-confidence { display:inline-block; font-size:11px; font-weight:650; padding:3px 7px; border-radius:6px; background:color-mix(in srgb,var(--dsw-alias-brand-primary) 10%,transparent); color:var(--dsw-alias-brand-primary); }
.dsw-mb-confidence.is-insufficient, .dsw-mb-confidence.is-uncertain { background:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 12%,transparent); color:var(--dsw-alias-state-warn-primary); }
.dsw-mb-handoff { margin:0; padding:17px; max-height:520px; overflow:auto; white-space:pre-wrap; background:var(--dsw-alias-bg-base); border:1px solid var(--dsw-alias-border-l1); border-radius:11px; font:12.5px/1.8 "SFMono-Regular",Consolas,monospace; }
.dsw-mb-notes-layout { display:grid; grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr); gap:14px; align-items:start; }
.dsw-mb-backup-card { margin-top:12px; background:color-mix(in srgb,var(--dsw-alias-bg-layer-2) 45%,var(--dsw-alias-bg-layer-1)); }
.dsw-mb-backup-card h3 { margin:0 0 4px; font-size:14px; }
.dsw-mb-data-path { margin:8px 0 0; font:11px "SFMono-Regular",Consolas,monospace; color:var(--dsw-alias-label-secondary); overflow-wrap:anywhere; }
.dsw-mb-note-kinds { display:flex; gap:6px; margin:12px 0; flex-wrap:wrap; }
.dsw-mb-note-kinds button { border:1px solid var(--dsw-alias-border-l1); background:transparent; color:var(--dsw-alias-label-secondary); padding:5px 9px; border-radius:8px; font-size:11.5px; }
.dsw-mb-note-kinds button.is-active { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); background:color-mix(in srgb,var(--dsw-alias-brand-primary) 7%,transparent); }
.dsw-mb-note-list { display:flex; flex-direction:column; gap:8px; margin-top:12px; }
.dsw-mb-note { padding:12px 14px; border-left:3px solid var(--dsw-alias-brand-primary); border-radius:0 10px 10px 0; background:var(--dsw-alias-bg-layer-1); }
.dsw-mb-note.is-pitfall { border-left-color:var(--dsw-alias-state-warn-primary); }
.dsw-mb-note.is-idea { border-left-color:var(--dsw-alias-state-success-primary); }
.dsw-mb-note > div { display:flex; align-items:center; gap:8px; font-size:11px; color:var(--dsw-alias-label-secondary); }
.dsw-mb-note > div button { margin-left:auto; border:0; background:transparent; color:var(--dsw-alias-label-secondary); padding:2px; }
.dsw-mb-note p { margin:6px 0 0; white-space:pre-wrap; font-size:13px; line-height:1.7; }
@container (max-width:980px) { .dsw-mb-grid { grid-template-columns:1fr; } .dsw-mb-notes-layout { grid-template-columns:1fr; } .dsw-mb-hero { flex-direction:column; align-items:flex-start; } .dsw-mb-goal { width:100%; } }
@container (max-width:620px) { .dsw-mb-form { grid-template-columns:1fr; } .dsw-mb-ticket-head { align-items:flex-start; flex-direction:column; } }

/* 明白 v4 · 一套配色与渐变，去掉大框套小框 */
.dsw-wiki {
  --mb-blue: #3b82f6;
  --mb-violet: #8b5cf6;
  --dsw-alias-brand-primary: #3b82f6;
  --mb-grad: linear-gradient(135deg, var(--mb-blue) 0%, var(--mb-violet) 100%);
  --mb-grad-soft: linear-gradient(135deg, color-mix(in srgb, var(--mb-blue) 13%, transparent) 0%, color-mix(in srgb, var(--mb-violet) 10%, transparent) 100%);
  --mb-surface-hairline: color-mix(in srgb, var(--dsw-alias-border-l1) 72%, transparent);
}
.dsw-wiki-btn.is-primary, .dsw-mb-add-button { background: var(--mb-grad); border: 0; color: #fff !important; -webkit-text-fill-color: #fff; box-shadow: 0 2px 10px color-mix(in srgb, var(--mb-blue) 26%, transparent); }
.dsw-wiki-btn.is-primary:hover:not(:disabled) { filter: brightness(1.05); box-shadow: 0 4px 16px color-mix(in srgb, var(--mb-violet) 32%, transparent); }
.dsw-wiki-btn.is-primary:disabled, .dsw-mb-add-button:disabled { background: color-mix(in srgb, var(--mb-blue) 10%, var(--dsw-alias-bg-layer-2)); color: color-mix(in srgb, var(--mb-blue) 62%, var(--dsw-alias-label-secondary)) !important; -webkit-text-fill-color: color-mix(in srgb, var(--mb-blue) 62%, var(--dsw-alias-label-secondary)); opacity: 1; box-shadow: none; }
.dsw-wiki-home-card, .dsw-mb-card, .dsw-wiki-module-card, .dsw-wiki-flow-card, .dsw-wiki-panel { border: 0; box-shadow: 0 1px 0 var(--mb-surface-hairline); background: linear-gradient(180deg, color-mix(in srgb, var(--dsw-alias-bg-layer-1) 78%, transparent), var(--dsw-alias-bg-layer-1)); }
.dsw-wiki-home-card.is-docs, .dsw-wiki-home-card.is-code, .dsw-wiki-home-card.is-repo { border-top: 3px solid var(--mb-blue); border-image: var(--mb-grad) 1; }
.dsw-wiki-home-card-icon, .dsw-mb-spark, .dsw-ai-model-icon, .dsw-mb-folder-icon, .dsw-ai-empty-art { background: var(--mb-grad-soft); }
.dsw-mb-goal { border: 0; background: var(--mb-grad-soft); box-shadow: inset 0 0 0 1px var(--mb-surface-hairline); }
.dsw-mb-technical { border: 0; background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 64%, transparent); box-shadow: inset 0 1px 0 var(--mb-surface-hairline); }
.dsw-mb-mode-switch button.is-active { box-shadow: inset 0 0 0 1px var(--mb-surface-hairline); }
.dsw-mb-tabs button.is-active, .dsw-wiki-repo-tabs button.is-active, .dsw-ai-doc-nav button.is-active, .dsw-ai-type-filter button.is-active { background: var(--mb-grad-soft); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent); border: 0; }
.dsw-ai-dialog, .dsw-ai-confirm { border: 0; box-shadow: 0 24px 70px color-mix(in srgb, var(--dsw-alias-bg-base) 58%, transparent), inset 0 0 0 1px var(--mb-surface-hairline); }
.dsw-ai-model-card, .dsw-ai-citations, .dsw-ai-jobbar, .dsw-wiki-notice, .dsw-mb-switch { border: 0; background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 82%, transparent); box-shadow: inset 0 0 0 1px var(--mb-surface-hairline); }
.dsw-ai-doc-reader, .dsw-ai-card-detail { border: 0; box-shadow: inset 0 1px 0 var(--mb-surface-hairline); }
.dsw-wiki-nav-row.is-active, .dsw-ai-card.is-active { background: var(--mb-grad-soft); }
.dsw-wiki-home .dsw-wiki-home-glow { background: radial-gradient(520px 180px at 22% 0%, color-mix(in srgb, var(--mb-blue) 16%, transparent) 0%, color-mix(in srgb, var(--mb-violet) 9%, transparent) 60%, transparent 72%); }
.dsw-mb-folder-icon, .dsw-ai-model-icon, .dsw-mb-spark, .dsw-ai-empty-art, .dsw-wiki-home-card-icon { color: var(--mb-blue); }
.dsw-ai-doc-nav button.is-active, .dsw-wiki-repo-tabs button.is-active, .dsw-mb-tabs button.is-active { color: var(--mb-blue); }
.dsw-mb-confidence, .dsw-mb-sources button, .dsw-ai-citations button, .dsw-ai-card-type, .dsw-ai-badge { color: var(--mb-blue); border-color: color-mix(in srgb, var(--mb-blue) 35%, transparent); }
/* 装饰性强调统一为蓝紫；只有真正的警告/错误保留琥珀/红。 */
.dsw-wiki-home-card.is-code::before, .dsw-wiki-home-card.is-repo::before { background: var(--mb-grad); opacity: 1; }
.dsw-wiki-home-card.is-code .dsw-wiki-home-card-icon { color: var(--mb-violet); background: color-mix(in srgb, var(--mb-violet) 13%, transparent); }
.dsw-wiki-home-card.is-repo .dsw-wiki-home-card-icon { color: var(--mb-blue); background: color-mix(in srgb, var(--mb-blue) 12%, transparent); }
.dsw-wiki-home-project-icon { color: var(--mb-blue); background: color-mix(in srgb, var(--mb-blue) 10%, transparent); }
.dsw-wiki-kind-dot.is-test { background: var(--mb-violet); }
.dsw-wiki-kind-dot.is-docs { background: var(--mb-blue); }
.dsw-wiki-graph-node[data-kind="test"] .dsw-wiki-node-accent { fill: var(--mb-violet); }
.dsw-wiki-graph-node[data-kind="docs"] .dsw-wiki-node-accent, .dsw-wiki-graph-node[data-kind="mixed"] .dsw-wiki-node-accent { fill: var(--mb-blue); }
.dsw-wiki-graph-node[data-kind="config"] .dsw-wiki-node-accent { fill: color-mix(in srgb, var(--mb-blue) 45%, var(--mb-violet)); }
.dsw-ai-card.is-tech-stack .dsw-ai-card-icon, .dsw-ai-card.is-convention .dsw-ai-card-icon, .dsw-ai-card.is-domain-rule .dsw-ai-card-icon { color: var(--mb-blue); background: color-mix(in srgb, var(--mb-blue) 10%, transparent); }
.dsw-ai-card.is-pitfall .dsw-ai-card-icon { color: var(--mb-violet); background: color-mix(in srgb, var(--mb-violet) 11%, transparent); }
.dsw-mb-note.is-pitfall { border-left-color: var(--mb-violet); }
.dsw-mb-note.is-idea { border-left-color: color-mix(in srgb, var(--mb-blue) 62%, var(--mb-violet)); }
.dsw-ai-type-filter button.is-active { color: var(--mb-blue); background: var(--mb-grad-soft); border-color: transparent; }
/* 同一套次要按钮：浅蓝紫底 + 蓝字，避免“看起来像纯文字”难找。 */
.dsw-ai-hero-actions .dsw-wiki-btn:not(.is-primary), .dsw-mb-backup-card .dsw-wiki-btn { color: var(--mb-blue); background: var(--mb-grad-soft); border-color: transparent; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mb-blue) 16%, transparent); }
.dsw-ai-hero-actions .dsw-wiki-btn:not(.is-primary):hover:not(:disabled), .dsw-mb-backup-card .dsw-wiki-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--mb-blue) 12%, var(--dsw-alias-bg-layer-1)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mb-blue) 30%, transparent); }
/* 大卡片里不再套小描边盒子：底部动作和项目行改为无框文字链接，悬停才出现淡蓝底。 */
.dsw-wiki-home-card-action { border: 0; background: transparent; box-shadow: none; padding: 0 2px; height: 32px; color: var(--mb-blue); font-weight: 650; }
.dsw-wiki-home-card-action:hover:not(:disabled) { border: 0; background: linear-gradient(90deg, color-mix(in srgb, var(--mb-blue) 10%, transparent), transparent); color: var(--mb-violet); }
.dsw-wiki-home-project { border: 0; background: transparent; box-shadow: none; padding: 8px 0; }
.dsw-wiki-home-project:hover { background: linear-gradient(90deg, color-mix(in srgb, var(--mb-blue) 10%, transparent), transparent); color: var(--mb-blue); }
.dsw-wiki-home-project:hover .dsw-wiki-home-project-icon { background: color-mix(in srgb, var(--mb-violet) 16%, transparent); color: var(--mb-violet); }
/* 地图维护台：一张渐变面 + 细分隔线，不套描边小框。 */
.dsw-mb-map-console { display: flex; flex-direction: column; gap: 12px; margin: 14px 0 4px; }
.dsw-mb-map-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.dsw-mb-map-head h2 { margin: 0 0 4px; font-size: 20px; }
.dsw-mb-map-head .dsw-wiki-status { flex: none; margin-top: 4px; }
.dsw-mb-map-progress { padding: 14px 16px; border-radius: 13px; background: linear-gradient(135deg, color-mix(in srgb, var(--mb-blue) 9%, transparent), color-mix(in srgb, var(--mb-violet) 9%, transparent)); }
.dsw-mb-map-progress-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.dsw-mb-map-progress-head small { color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.dsw-mb-map-progress .dsw-wiki-progress { width: 100%; margin-top: 8px; }
.dsw-mb-map-progress p { margin: 8px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.dsw-mb-map-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.dsw-mb-map-stats > div { display: flex; flex-direction: column; gap: 1px; padding: 10px 12px; border-radius: 11px; background: linear-gradient(180deg, var(--mb-grad-soft), transparent); }
.dsw-mb-map-stats strong { font-size: 21px; line-height: 1.25; font-variant-numeric: tabular-nums; color: var(--dsw-alias-label-primary); }
.dsw-mb-map-stats span { font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsw-mb-map-gaps { border-top: 1px solid var(--mb-surface-hairline); padding-top: 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.dsw-mb-map-gaps summary { cursor: pointer; font-weight: 600; }
.dsw-mb-map-gaps ul { list-style: none; padding: 6px 0 0; margin: 0; display: grid; gap: 4px; }
.dsw-mb-map-gaps li { display: flex; justify-content: space-between; gap: 12px; }
.dsw-mb-map-gaps li strong { font-variant-numeric: tabular-nums; }
@container (max-width: 620px) { .dsw-mb-map-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); } .dsw-mb-map-head { flex-direction: column; } }
@container (max-width: 980px) {
  .dsw-ai-docs-layout, .dsw-ai-cards-layout { grid-template-columns: 1fr; }
  .dsw-ai-doc-layout { grid-template-columns: 1fr; gap: 12px; }
  .dsw-ai-doc-nav { position: static; flex-direction: row; overflow-x: auto; padding-bottom: 4px; }
  .dsw-ai-nav-caption { display: none; }
  .dsw-ai-doc-nav button { flex: none; width: auto; max-width: 220px; }
  .dsw-ai-card-detail { position: static; }
}
@container (max-width: 620px) {
  .dsw-ai-hero { flex-direction: column; }
  .dsw-ai-doc-reader, .dsw-ai-card-detail { padding: 18px; }
  .dsw-ai-form-grid { grid-template-columns: 1fr; }
  .dsw-ai-form-grid fieldset:first-child { grid-row: auto; }
  .dsw-ai-dialog-backdrop { padding: 12px; }
  .dsw-ai-doc-actions { margin-left: 0; width: 100%; }
}

/* --- Project-first UX (2026-12-22) --- */
.dsw-wiki-body-solo { display: block; }
.dsw-wiki-project-switch { display: inline-flex; align-items: center; gap: 6px; margin-left: 18px; font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.dsw-wiki-project-switch select { height: 30px; max-width: 200px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); padding: 0 8px; font-size: 12px; }
.dsw-mb-picker { max-width: 1120px; padding-top: 32px; }
.dsw-mb-picker-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; flex-wrap: wrap; margin-bottom: 22px; }
.dsw-mb-picker-head h1 { margin: 4px 0 6px; font-size: 26px; }
.dsw-mb-picker-head p { margin: 0; color: var(--dsw-alias-label-secondary); max-width: 560px; line-height: 1.7; }
.dsw-mb-picker-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.dsw-mb-project-card { display: flex; flex-direction: column; border-radius: 16px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
.dsw-mb-project-card-main { display: flex; align-items: center; gap: 11px; width: 100%; padding: 18px 16px 12px; text-align: left; background: transparent; border: 0; cursor: pointer; color: inherit; }
.dsw-mb-project-card-main:hover strong { color: var(--mb-blue); }
.dsw-mb-project-card-icon { width: 38px; height: 38px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 11px; background: var(--mb-grad-soft, rgba(59,130,246,.1)); color: var(--mb-blue, #3b82f6); }
.dsw-mb-project-card-text { display: flex; flex-direction: column; gap: 3px; min-width: 0; flex: 1; }
.dsw-mb-project-card-text strong { font-size: 15px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-mb-project-card-text small { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsw-mb-project-card-status { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.dsw-mb-project-card-status.is-ready { color: var(--dsw-alias-state-success-primary); }
.dsw-mb-project-delete { align-self: flex-start; margin: 0 16px 12px; padding: 0; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.dsw-mb-project-delete:hover { color: var(--dsw-alias-state-error-primary, #dc2626); }
.dsw-mb-picker-empty { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 46px 20px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 16px; color: var(--dsw-alias-label-secondary); }
.dsw-mb-delete-check { display: flex; align-items: flex-start; gap: 8px; margin: 12px 0 4px; font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-primary); }
.dsw-mb-delete-check input { margin-top: 3px; }
.dsw-wiki-danger-link { color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.dsw-wiki-danger-link:hover { color: var(--dsw-alias-state-error-primary, #dc2626); }
.dsw-wiki-repo-topbar-simple { align-items: center; }
.dsw-wiki-repo-subtabs { display: flex; flex-wrap: wrap; gap: 3px; margin-top: 7px; padding-top: 7px; border-top: 1px dashed var(--dsw-alias-border-l1); }
.dsw-wiki-repo-subtabs button { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 7px; border-radius: 6px; border: 0; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 11px; cursor: pointer; }
.dsw-wiki-repo-subtabs button:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.dsw-wiki-repo-subtabs button.is-active { color: var(--mb-blue, #3b82f6); background: var(--mb-grad-soft, rgba(59,130,246,.1)); font-weight: 600; }
.dsw-mb-locate-card { margin-bottom: 18px; }
.dsw-mb-locate-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.dsw-mb-locate-head h3 { margin: 4px 0 4px; font-size: 17px; }
.dsw-mb-locate-head p { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--dsw-alias-label-secondary); max-width: 640px; }
.dsw-mb-locate-head code { padding: 1px 5px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2); font-size: 11.5px; }
.dsw-mb-locate-model { display: flex; flex-direction: column; gap: 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
.dsw-mb-locate-model select { height: 30px; max-width: 230px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 0 8px; font-size: 12px; }
.dsw-mb-locate-form { display: flex; gap: 10px; align-items: flex-end; margin-top: 12px; flex-wrap: wrap; }
.dsw-mb-locate-form textarea { flex: 1; min-width: 240px; min-height: 46px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; resize: vertical; }
.dsw-mb-locate-result { margin-top: 14px; border-top: 1px solid var(--dsw-alias-border-l1); padding-top: 12px; }
.dsw-mb-locate-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
.dsw-mb-locate-chip { display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: 999px; font-size: 11px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.dsw-mb-locate-chip.is-ok { color: var(--dsw-alias-state-success-primary); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
.dsw-mb-locate-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.dsw-mb-locate-list li { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; font-size: 12.5px; line-height: 1.6; }
.dsw-mb-locate-list code { font-size: 12px; color: var(--mb-blue, #3b82f6); }
.dsw-mb-locate-conf { font-size: 10.5px; padding: 1px 7px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.dsw-mb-locate-conf.is-high { color: var(--dsw-alias-state-success-primary); }
.dsw-mb-locate-conf.is-medium { color: var(--dsw-alias-state-warn-primary); }
.dsw-mb-locate-routes { margin-top: 10px; padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); font-size: 12px; display: flex; flex-direction: column; gap: 5px; }
.dsw-mb-locate-routes div { display: flex; flex-direction: column; gap: 2px; }
.dsw-mb-locate-routes small { color: var(--dsw-alias-label-secondary); word-break: break-all; }
.dsw-ai-model-empty { margin: 4px 0 2px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
/* Offline Mermaid + clickable source jump + hierarchy + proposals/relations drawers */
.dsw-wiki-mermaid-actions { display: inline-flex; gap: 6px; margin-left: auto; }
.dsw-wiki-mermaid-stage { padding: 16px; overflow-x: auto; background: var(--dsw-alias-bg-base); display: flex; justify-content: center; }
.dsw-wiki-mermaid-stage svg { max-width: 100%; height: auto; }
.dsw-wiki-mermaid.is-rendered:not(.is-source) .dsw-wiki-mermaid-src { display: none; }
.dsw-wiki-mermaid:not(.is-rendered) .dsw-wiki-mermaid-stage:empty { display: none; }
.dsw-wiki-mermaid.is-error .dsw-wiki-mermaid-stage { color: var(--dsw-alias-state-warn-primary); font-size: 12px; justify-content: flex-start; }
.dsw-mermaid-clickable { cursor: pointer; transition: filter .15s ease; }
.dsw-mermaid-clickable:hover { filter: drop-shadow(0 0 4px color-mix(in srgb, var(--mb-blue, #3b82f6) 55%, transparent)); }
.dsw-ai-doc-nav button.is-child { margin-left: 14px; border-left: 2px solid var(--mb-surface-hairline); padding-left: 10px; }
.dsw-ai-drawer { margin: 12px 0 18px; padding: 14px 16px; border-radius: 14px; background: var(--dsw-alias-bg-layer-1); box-shadow: inset 0 0 0 1px var(--mb-surface-hairline); display: flex; flex-direction: column; gap: 10px; }
.dsw-ai-drawer-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.dsw-ai-drawer-head small { color: var(--dsw-alias-label-secondary); flex: 1; font-size: 12px; }
.dsw-ai-proposal-list { display: flex; flex-direction: column; gap: 10px; }
.dsw-ai-proposal-item { padding: 12px 14px; border-radius: 11px; background: var(--dsw-alias-bg-base); box-shadow: inset 0 0 0 1px var(--mb-surface-hairline); display: flex; flex-direction: column; gap: 6px; }
.dsw-ai-proposal-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.dsw-ai-proposal-top small { margin-left: auto; color: var(--dsw-alias-label-secondary); font-size: 11px; }
.dsw-ai-proposal-actions { display: flex; gap: 8px; margin-top: 4px; }
.dsw-ai-rel-form { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.dsw-ai-rel-form input, .dsw-ai-rel-form select { height: 30px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 0 8px; font-size: 12px; }
.dsw-ai-rel-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.dsw-ai-rel-list li { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; padding: 6px 8px; border-radius: 8px; background: var(--dsw-alias-bg-base); }
.dsw-ai-rel-list li small { color: var(--dsw-alias-label-secondary); flex: 1; }
.dsw-ai-plan-input { width: 100%; font: 12px/1.6 "SFMono-Regular", Consolas, monospace; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); resize: vertical; }
`
