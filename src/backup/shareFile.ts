export type ShareResult = 'shared' | 'downloaded' | 'cancelled' | 'needs-tap';

function download(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * Opens the share sheet for a file, or downloads it where sharing files is not
 * supported. Nothing leaves the phone unless a destination is chosen there.
 *
 * Only the file is passed: with a title or text, "Save to Files" on iOS would
 * save that as a second file.
 */
export async function shareFile(file: File): Promise<ShareResult> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name === 'AbortError') return 'cancelled';
      // Safari only shares straight after a tap. If preparing the file took too
      // long, the caller offers a button for a fresh one.
      if (name === 'NotAllowedError') return 'needs-tap';
    }
  }
  download(file);
  return 'downloaded';
}
