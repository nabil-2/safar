import { registerPlugin } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { writeText } from './files'
import { android } from './platform'

const documents = registerPlugin<{
  save(options: { uri: string; mime: string }): Promise<{ saved: boolean }>
  print(options: { title: string }): Promise<void>
}>('SafarDocuments')

const directory = Directory.Cache
const folder = 'safar-exports'

export async function cleanExports() {
  const { files } = await Filesystem.readdir({ directory, path: folder })
  // Recipients of Android Sharesheet URIs may read the file after the activity closes.
  for (const file of files) {
    if (file.type === 'directory' && Date.now() - file.mtime > 86400000) {
      await Filesystem.rmdir({ directory, path: folder + '/' + file.name, recursive: true })
    }
  }
}

export async function exportFile(filename: string, body: string, mime: string, share: boolean) {
  const path = folder + '/' + Date.now()
  let keep = false
  try {
    const uri = await writeText(directory, path + '/' + filename, body)
    if (android && !share) {
      const { saved } = await documents.save({ uri, mime })
      return saved ? 'File saved.' : ''
    }
    await Share.share({ title: filename, files: [uri], dialogTitle: 'Share from Safar' })
    keep = android
    return 'Export complete.'
  } catch (e) {
    if (e instanceof Error && /cancel/i.test(e.message)) return ''
    throw e
  } finally {
    if (!keep) await Filesystem.rmdir({ directory, path, recursive: true }).catch(() => {})
  }
}

export const printTrip = (title: string) => documents.print({ title })
