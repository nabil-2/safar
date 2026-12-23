import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { chunks } from './text'

export async function writeText(directory: Directory, path: string, body: string) {
  const target = { path, directory, encoding: Encoding.UTF8 }
  let uri = ''
  for (const data of chunks(body)) {
    if (!uri) {
      uri = (await Filesystem.writeFile({ ...target, data, recursive: true })).uri
    } else await Filesystem.appendFile({ ...target, data })
  }
  return uri
}
