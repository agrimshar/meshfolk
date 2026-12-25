// A browser saves the file to the person's downloads.
export async function shareFile({ name, text, mimeType }: { name: string; text: string; mimeType: string }): Promise<void> {
  const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Safari reads the address a moment after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
}

/** The browser keeps no copy of ours. */
export function clearSharedFiles(): void {}
