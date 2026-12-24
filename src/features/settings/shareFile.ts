// iOS and Android: a file goes out through the system's share sheet (Files, Mail, Drive, …).
//
// It is written to the app's cache first, in a folder of its own, and that folder is emptied when
// the person is done, at every start and at a sign-out (clearSharedFiles): the file holds private
// lines and messages.
//
// Loaded when needed: a build that lacks one of the two modules still starts, and there the call
// throws and the popup says that the file did not save.
import type * as FileSystemModule from 'expo-file-system';
import type * as SharingModule from 'expo-sharing';
import { Platform } from 'react-native';

const FOLDER = 'shared';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const files = () => require('expo-file-system') as typeof FileSystemModule;

/** Resolves when the share sheet has closed. */
export async function shareFile({ name, text, mimeType }: { name: string; text: string; mimeType: string }): Promise<void> {
  const { Directory, File, Paths } = files();
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Sharing = require('expo-sharing') as typeof SharingModule;
  const folder = new Directory(Paths.cache, FOLDER);
  folder.create({ idempotent: true, intermediates: true });
  const file = new File(folder, name);
  file.create({ overwrite: true });
  file.write(text);
  // iOS reads the kind of file from its name.
  await Sharing.shareAsync(file.uri, Platform.OS === 'android' ? { mimeType, dialogTitle: name } : undefined);
}

/** Nothing of an earlier download stays in the app. */
export function clearSharedFiles(): void {
  try {
    const { Directory, Paths } = files();
    const folder = new Directory(Paths.cache, FOLDER);
    if (folder.exists) folder.delete();
  } catch {
    // No such module in this build, so there is no file either.
  }
}
