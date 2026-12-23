/** Calls the host-owned LLM service. No credentials are read or stored here. */
function service(ctx, name) {
  try {
    const value = typeof ctx?.get === 'function' ? ctx.get(name) : undefined
    if (value != null) return value
  } catch {}
  return ctx?.[name]
}

function pick(...values) {
  return values.find((value) => typeof value === 'string' && value.length > 0) || null
}

export function createHostLlm(ctx, config = {}) {
  let modelCache = null
  function resolveRoute(override) {
    if (override?.provider && override?.model) return { provider: override.provider, model: override.model, reasoningEffort: override.reasoningEffort ?? config.reasoningEffort, source: override.source || 'selected', tier: override.tier || 'default' }
    const explicitProvider = pick(config.provider)
    const explicitModel = pick(config.model)
    if (explicitProvider && explicitModel) return { provider: explicitProvider, model: explicitModel, reasoningEffort: config.reasoningEffort, source: 'config' }
    let selection
    try {
      const svc = service(ctx, 'agentDefaultModel')
      selection = typeof svc?.currentSelection === 'function' ? svc.currentSelection() : undefined
    } catch {}
    const provider = explicitProvider || pick(selection?.provider, selection?.model?.provider, selection?.route?.provider)
    const model = explicitModel || pick(typeof selection?.model === 'string' ? selection.model : undefined, selection?.model?.id, selection?.modelId, selection?.route?.model)
    if (!provider || !model) return null
    return { provider, model, reasoningEffort: config.reasoningEffort ?? selection?.reasoningEffort, source: 'host-default' }
  }
  async function listModels(provider) {
    const llm = service(ctx, 'llm')
    if (typeof llm?.listModels !== 'function' || !provider) return []
    const now = Date.now()
    if (!modelCache || modelCache.provider !== provider || now - modelCache.at > 60_000) {
      const raw = await llm.listModels(provider)
      modelCache = { provider, at: now, models: Array.isArray(raw) ? raw : [] }
    }
    return modelCache.models
  }
  /**
   * Pick the normal host default, or the provider's strongest listed "pro" model
   * for first-time owner guides. If the catalog cannot confirm a pro route,
   * fall back to the host default instead of guessing an arbitrary model id.
   */
  async function selectRoute({ preferStrong = false } = {}) {
    const base = resolveRoute()
    if (!base) return null
    if (!preferStrong) return { ...base, tier: 'default' }
    const preferred = pick(config.strongModel, 'deepseek-v4-pro')
    let models = []
    try { models = await listModels(base.provider) } catch {}
    const ids = models.map((item) => typeof item === 'string' ? item : pick(item?.id, item?.model)).filter(Boolean)
    const chosen = ids.find((id) => id === preferred) || ids.find((id) => /(^|[-_.])pro($|[-_.])|reasoner/i.test(id) && !/flash|mini|lite/i.test(id))
    if (chosen) return { ...base, model: chosen, source: 'strong-auto', tier: 'strong' }
    return { ...base, tier: 'default', fallbackReason: ids.length ? `目录里没有更强模型，继续用 ${base.model}` : `暂时无法读取模型目录，继续用 ${base.model}` }
  }
  function describe(override) {
    const llm = service(ctx, 'llm')
    if (typeof llm?.stream !== 'function') return { available: false, provider: null, model: null, reason: '宿主未提供可用的模型服务' }
    const route = resolveRoute(override)
    if (!route) return { available: false, provider: null, model: null, reason: '没有可用的 DSH 默认模型' }
    return { available: true, provider: route.provider, model: route.model, reasoningEffort: route.reasoningEffort, source: route.source, tier: route.tier || 'default', maxOutputTokens: Number(config.maxOutputTokens) || 8000 }
  }
  async function complete({ system, prompt, maxTokens, signal, onDelta, route: routeOverride }) {
    const status = describe(routeOverride)
    if (!status.available) throw new Error(status.reason)
    const llm = service(ctx, 'llm')
    const route = resolveRoute(routeOverride)
    const options = {
      provider: route.provider,
      model: route.model,
      // Evidence extraction is a bounded formatting task. Low effort avoids
      // reasoning models spending the whole output allowance before emitting text.
      reasoningEffort: config.reasoningEffort || 'low',
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: String(prompt) }] }],
      maxTokens: Number.isFinite(maxTokens) ? Math.trunc(maxTokens) : status.maxOutputTokens,
      signal,
      retryPolicy: { mode: 'normal', maxRetries: 0 },
    }
    // Assemble text per block index. The DSH stream emits both incremental
    // `text-delta` chunks and a final `block-end` carrying the authoritative
    // full block text; appending both would double the output. Deltas build the
    // block, block-end overwrites it with the settled text.
    const textBlocks = new Map()
    let unindexed = ''
    let usage = null
    let finishReason = null
    let stream
    try {
      stream = llm.stream(options)
      for await (const chunk of stream) {
        if (signal?.aborted) break
        if (chunk?.type === 'text-delta' && typeof chunk.text === 'string') {
          if (Number.isInteger(chunk.index)) textBlocks.set(chunk.index, (textBlocks.get(chunk.index) || '') + chunk.text)
          else unindexed += chunk.text
          onDelta?.(chunk.text)
        } else if (chunk?.type === 'block-end' && chunk.block?.type === 'text' && typeof chunk.block.text === 'string') {
          if (Number.isInteger(chunk.index)) textBlocks.set(chunk.index, chunk.block.text)
          else unindexed = chunk.block.text
        } else if (chunk?.type === 'usage') {
          usage = chunk.usage ?? usage
        } else if (chunk?.type === 'finish') {
          finishReason = chunk.reason?.kind ?? null
          if (chunk.reason?.kind === 'error') throw new Error(chunk.reason.failure?.message || '模型调用失败')
          if (chunk.reason?.kind === 'aborted') throw new Error('模型调用已中止')
        }
      }
      if (signal?.aborted) {
        const abort = new Error('已停止生成')
        abort.code = 'ABORTED'
        throw abort
      }
    } catch (error) {
      if (signal?.aborted) {
        const abort = new Error('已停止生成')
        abort.code = 'ABORTED'
        throw abort
      }
      throw error
    }
    const text = [...textBlocks.keys()].sort((a, b) => a - b).map((index) => textBlocks.get(index)).join('') + unindexed
    return { text, usage, finishReason, provider: route.provider, model: route.model }
  }
  /** Models the host currently exposes for the active provider, for a picker. */
  function normalizeModels(raw, providerInfo) {
    return (Array.isArray(raw) ? raw : [])
      .map((item) => typeof item === 'string' ? { id: item, label: item } : { id: pick(item?.id, item?.model), label: pick(item?.label, item?.name, item?.id, item?.model) })
      .filter((item) => item.id)
      .map((item) => ({ ...item, provider: providerInfo.id, providerName: providerInfo.name || providerInfo.id }))
  }
  /** Models from every provider DSH currently exposes (not just the default one). */
  async function catalog() {
    const llm = service(ctx, 'llm')
    const base = resolveRoute()
    const errors = []
    let providers = []
    try { providers = typeof llm?.listProviders === 'function' ? await llm.listProviders() : [] } catch (error) { errors.push({ provider: '*', message: String(error?.message || error).slice(0, 200) }) }
    if (!Array.isArray(providers) || !providers.length) {
      if (base?.provider) providers = [{ id: base.provider, name: base.provider }]
    }
    if (base?.provider) {
      const current = providers.filter((p) => p.id === base.provider)
      providers = [...current, ...providers.filter((p) => p.id !== base.provider)]
    }
    const models = []
    const groups = []
    for (const provider of providers) {
      const info = { id: provider.id, name: provider.name || provider.id }
      try {
        const raw = await listModels(info.id)
        const normalized = normalizeModels(raw, info)
        if (normalized.length) { models.push(...normalized); groups.push({ provider: info.id, providerName: info.name, models: normalized }) }
      } catch (error) { errors.push({ provider: info.id, message: String(error?.message || error).slice(0, 200) }) }
    }
    return { provider: base?.provider || null, defaultModel: base?.model || null, models, providers: groups, errors }
  }
  return { describe, complete, listModels, selectRoute, catalog }
}
