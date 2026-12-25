// Puts a text on the clipboard; false when it could not (then show the text instead).
// iOS and Android: React Native's own module, which every build already contains. It is looked
// up, not imported, so a build without it answers false. The web: copyText.web.ts.
import { TurboModuleRegistry, type TurboModule } from 'react-native';

type NativeClipboard = TurboModule & { setString: (text: string) => void };

export async function copyText(text: string): Promise<boolean> {
  const clipboard = TurboModuleRegistry.get<NativeClipboard>('Clipboard');
  clipboard?.setString(text);
  return Boolean(clipboard);
}
