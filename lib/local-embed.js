/**
 * Pure Node.js inference for Model2Vec StaticModel embeddings
 * (WordPiece tokenizer + safetensors Int8/Float32 lookup table + L2 normalization).
 * Zero Python / uvx / network dependencies; runs in < 5ms per query.
 */
import fs from 'node:fs'
import path from 'node:path'

const modelCache = new Map()

/** True when `dir` holds a local Model2Vec StaticModel (config + safetensors + tokenizer). */
export function isStaticModelDir(dir) {
  if (!dir || typeof dir !== 'string') return false
  try {
    const cfgPath = path.join(dir, 'config.json')
    if (!fs.existsSync(cfgPath)) return false
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'))
    const isModel2Vec = cfg?.model_type === 'model2vec' || (Array.isArray(cfg?.architectures) && cfg.architectures.includes('StaticModel'))
    if (!isModel2Vec) return false
    return fs.existsSync(path.join(dir, 'model.safetensors')) && fs.existsSync(path.join(dir, 'tokenizer.json'))
  } catch {
    return false
  }
}

function isWhitespace(code) {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || /\s/.test(String.fromCodePoint(code))
}

function isPunctuation(ch, code) {
  if ((code >= 33 && code <= 47) || (code >= 58 && code <= 64) || (code >= 91 && code <= 96) || (code >= 123 && code <= 126)) return true
  return /[\p{P}\p{S}]/u.test(ch)
}

/** Matches HF BertPreTokenizer: splits on whitespace and isolates punctuation while keeping CJK/alnum runs intact. */
export function bertPreTokenize(text) {
  const out = []
  let current = ''
  for (const ch of text) {
    const code = ch.codePointAt(0)
    if (isWhitespace(code)) {
      if (current) { out.push(current); current = '' }
      continue
    }
    if (isPunctuation(ch, code)) {
      if (current) { out.push(current); current = '' }
      out.push(ch)
      continue
    }
    current += ch
  }
  if (current) out.push(current)
  return out
}

function readSafetensorsEmbeddings(filePath) {
  const buf = fs.readFileSync(filePath)
  const headerLen = Number(buf.readBigUInt64LE(0))
  const header = JSON.parse(buf.subarray(8, 8 + headerLen).toString('utf8'))
  const meta = header.embeddings || Object.values(header).find((entry) => Array.isArray(entry?.shape) && entry.shape.length === 2)
  if (!meta) throw new Error('safetensors 缺少 2D embeddings 张量')
  const [vocabSize, dim] = meta.shape
  const [startOffset, endOffset] = meta.data_offsets
  const base = 8 + headerLen + startOffset
  const byteLen = endOffset - startOffset
  if (meta.dtype === 'I8') {
    const table = new Int8Array(buf.buffer, buf.byteOffset + base, byteLen)
    return { dtype: 'I8', vocabSize, dim, table }
  }
  if (meta.dtype === 'F32') {
    const aligned = Buffer.from(buf.subarray(base, base + byteLen))
    const table = new Float32Array(aligned.buffer, aligned.byteOffset, aligned.byteLength / 4)
    return { dtype: 'F32', vocabSize, dim, table }
  }
  throw new Error(`暂不支持的 safetensors 精度类型：${meta.dtype}`)
}

export function loadStaticModel(modelDir) {
  const resolved = path.resolve(String(modelDir))
  if (modelCache.has(resolved)) return modelCache.get(resolved)
  const config = JSON.parse(fs.readFileSync(path.join(resolved, 'config.json'), 'utf8'))
  const tokJson = JSON.parse(fs.readFileSync(path.join(resolved, 'tokenizer.json'), 'utf8'))
  const { dtype, vocabSize, dim, table } = readSafetensorsEmbeddings(path.join(resolved, 'model.safetensors'))

  const rawVocab = tokJson?.model?.vocab || {}
  const vocab = new Map()
  for (const [token, id] of Object.entries(rawVocab)) vocab.set(token, Number(id))
  const unkToken = tokJson?.model?.unk_token || '[UNK]'
  const unkId = vocab.has(unkToken) ? vocab.get(unkToken) : 0
  const prefix = tokJson?.model?.continuing_subword_prefix || '##'
  const maxChars = Number(tokJson?.model?.max_input_chars_per_word) || 100
  const maxLength = Number(config.max_length) || 512
  const specialIds = new Set((tokJson?.added_tokens || []).filter((t) => t?.special).map((t) => Number(t.id)))
  specialIds.add(unkId)

  function encodeIds(text) {
    const normalized = String(text || '').normalize('NFKC').toLowerCase()
    const words = bertPreTokenize(normalized)
    const ids = []
    for (const word of words) {
      if (ids.length >= maxLength) break
      if (word.length > maxChars) { ids.push(unkId); continue }
      const exact = vocab.get(word)
      if (exact !== undefined) { ids.push(exact); continue }
      const subIds = []
      let start = 0
      let failed = false
      while (start < word.length) {
        let end = word.length
        let found = undefined
        while (start < end) {
          const piece = start > 0 ? prefix + word.slice(start, end) : word.slice(start, end)
          const hit = vocab.get(piece)
          if (hit !== undefined) { found = hit; break }
          end -= 1
        }
        if (found === undefined) { failed = true; break }
        subIds.push(found)
        start = end
      }
      if (failed || !subIds.length) ids.push(unkId)
      else {
        for (const id of subIds) {
          ids.push(id)
          if (ids.length >= maxLength) break
        }
      }
    }
    return ids
  }

  function embedFloat(text) {
    const ids = encodeIds(text)
    const acc = new Float32Array(dim)
    let used = 0
    for (const id of ids) {
      if (id < 0 || id >= vocabSize || specialIds.has(id)) continue
      const offset = id * dim
      for (let d = 0; d < dim; d += 1) acc[d] += table[offset + d]
      used += 1
    }
    if (!used) {
      for (const id of ids) {
        if (id < 0 || id >= vocabSize) continue
        const offset = id * dim
        for (let d = 0; d < dim; d += 1) acc[d] += table[offset + d]
        used += 1
      }
    }
    if (!used) return acc
    let normSq = 0
    for (let d = 0; d < dim; d += 1) {
      const v = acc[d] / used
      acc[d] = v
      normSq += v * v
    }
    if (normSq > 0) {
      const inv = 1 / Math.sqrt(normSq)
      for (let d = 0; d < dim; d += 1) acc[d] *= inv
    }
    return acc
  }

  function embedInt8(text) {
    const vec = embedFloat(text)
    const out = new Int8Array(dim)
    for (let d = 0; d < dim; d += 1) {
      const q = Math.round(vec[d] * 127)
      out[d] = q > 127 ? 127 : q < -127 ? -127 : q
    }
    return out
  }

  const instance = { dir: resolved, dtype, vocabSize, dim, encodeIds, embedFloat, embedInt8 }
  modelCache.set(resolved, instance)
  return instance
}

/** Cosine similarity approximation for two L2-normalized Int8 vectors (scaled by 127). */
export function dotInt8(a, b, offsetB = 0) {
  let sum = 0
  const len = a.length
  for (let i = 0; i < len; i += 1) sum += a[i] * b[offsetB + i]
  return sum / (127 * 127)
}

export function clearStaticModelCache() {
  modelCache.clear()
}
