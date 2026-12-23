import { createHash } from 'node:crypto'
import { readFile, writeFile, readdir, stat } from 'node:fs/promises'
import path from 'node:path'

const files = []
async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) await scan(file)
    else if (!['.nojekyll', 'sw.js'].includes(entry.name))
      files.push(path.relative('dist', file).replaceAll('\\', '/'))
  }
}
await scan('dist')
files.sort()
const tracks = files.filter((f) => /^data\/flights\/\d+\.bin$/.test(f))
const summer = files.filter((f) => /^data\/flights\/07\/\d+\.bin$/.test(f))
const times = files.filter((f) => /^data\/times\/\d+\.bin$/.test(f))
const optional = new Set([...tracks, ...summer, ...times])
// The install guide and its QR code can be opened from an offline browser.
// Only the AltStore listing needs the extra iPhone and iPad gallery images.
const core = files.filter(
  (f) => !optional.has(f) && !/^screenshots\/(iphone|ipad)-.+\.jpg$/.test(f),
)
async function version(paths) {
  const hash = createHash('sha256')
  for (const name of paths) hash.update(name).update(await readFile('dist/' + name))
  return hash.digest('hex').slice(0, 16)
}
const size = async (list) =>
  (await Promise.all(list.map((f) => stat('dist/' + f)))).reduce((acc, file) => acc + file.size, 0)
const manifest = {
  files: core,
  tracks: [...tracks, ...summer],
  bytes: await size([...tracks, ...summer]),
  times,
  timingBytes: await size(times),
  timings: await version(times),
  archive: await version(tracks),
  summer: await version(summer),
  revision: await version([...core, 'sw.js']),
}
const script = await readFile('dist/sw.js', 'utf8')
await writeFile('dist/sw.js', 'self.SAFAR_BUILD=' + JSON.stringify(manifest) + '\n' + script)
await writeFile('dist/.nojekyll', '')
console.log(
  'Offline app',
  manifest.revision,
  core.length,
  'assets +',
  tracks.length + summer.length,
  'track files +',
  times.length,
  'timing files',
)
