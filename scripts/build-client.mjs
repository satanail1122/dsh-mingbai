import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const packageJson = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
const result = await build({
  entryPoints: [path.join(root, 'src/client/index.jsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'browser',
  target: ['chrome110'],
  external: ['react'],
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  minify: true,
  keepNames: false,
  legalComments: 'inline',
  charset: 'utf8',
  logLevel: 'warning',
})
// Do not re-indent the generated code: minified template literals are line-sensitive.
const body = result.outputFiles[0].text.trim()
const output = [
  '/* Built by scripts/build-client.mjs. Source is in src/client/. React is supplied by the host module loader. */',
  'window.__ModuleLoader__.load({',
  `  id: ${JSON.stringify(packageJson.name)},`,
  '  factory(require) {',
  '    const module = { exports: {} };',
  '    const exports = module.exports;',
  body,
  '    return module.exports.default || module.exports;',
  '  },',
  '});',
  '',
].join('\n')
await mkdir(path.join(root, 'dist'), { recursive: true })
await writeFile(path.join(root, 'client.js'), output)
process.stdout.write(`client.js ${(Buffer.byteLength(output) / 1024).toFixed(1)} KiB\n`)
