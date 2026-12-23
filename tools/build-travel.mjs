import { build } from 'vite'
import { readFile, writeFile } from 'node:fs/promises'

// Single classic script for file:// documents, including calculation tables.
const output = await build({
  configFile: false,
  publicDir: false,
  build: {
    lib: { entry: 'src/storage/portable.ts', formats: ['iife'], name: 'SafarTravel' },
    target: 'es2022',
    write: false,
    minify: 'esbuild',
  },
})
const chunk = [output]
  .flat()
  .flatMap((v) => v.output)
  .filter((v) => v.type === 'chunk')
if (chunk.length !== 1) throw new Error('The offline travel page must contain a single script.')
await writeFile('public/travel-script.js', chunk[0].code)

const dependencies = JSON.parse(await readFile('package.json', 'utf8')).dependencies
const notices = ['Third-party components distributed with Safar']
for (const name of [...Object.keys(dependencies), 'scheduler']) {
  notices.push(name, await readFile('node_modules/' + name + '/LICENSE', 'utf8'))
}
notices.push(
  '@capacitor/synapse',
  await readFile('node_modules/@capacitor/synapse/LICENSE.md', 'utf8'),
)
for (const name of ['world-atlas', 'iata-utils']) {
  notices.push(name, await readFile('docs/' + name + '-LICENSE.txt', 'utf8'))
}
await writeFile('public/notices.txt', notices.join('\n\n'))
