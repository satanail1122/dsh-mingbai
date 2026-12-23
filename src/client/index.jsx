import React from 'react'
import { WikiApp, WikiErrorBoundary } from './app.jsx'
import { en, zh } from './i18n.js'
import { STYLES } from './styles.js'

export { renderMarkdown } from './markdown.js'

const KEY = 'workspace-wiki'
const NS = 'workspaceWiki'

function PanelIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
      <path d="M4 5.5v15" />
      <path d="M8 7h8M8 11h6" />
    </svg>
  )
}

export default {
  inject: ['slots', 'locale'],
  apply(ctx) {
    const t = ctx.locale.bind(NS)
    async function pickDirectory() {
      const desktop = globalThis.__DSH_DIRECTORY_PICKER__
      if (desktop && typeof desktop.pick === 'function') return await desktop.pick()
      let workspace
      try { workspace = typeof ctx.get === 'function' ? ctx.get('uiWorkspace') : undefined } catch {}
      if (!workspace) { try { workspace = ctx.uiWorkspace } catch {} }
      if (workspace && typeof workspace.pickDirectory === 'function') return await workspace.pickDirectory()
      throw new Error('当前环境没有可用的文件夹选择器')
    }
    ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'workspace-wiki: dictionaries')
    function WikiSurface() {
      return (
        <WikiErrorBoundary>
          <style>{STYLES}</style>
          <WikiApp ctx={ctx} t={t} pickDirectory={pickDirectory} />
        </WikiErrorBoundary>
      )
    }
    ctx.effect(() => {
      const disposers = [
        ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: KEY }, WikiSurface)),
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: KEY,
          order: 60,
          label: () => t('title'),
        }, PanelIcon)),
      ]
      return () => disposers.forEach((dispose) => { try { dispose?.() } catch {} })
    }, 'workspace-wiki: slots')
  },
}
