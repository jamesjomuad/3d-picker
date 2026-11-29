/**
 * Backup file helpers
 *
 * Thin wrappers around Expo's document picker, filesystem and share sheet.
 * Backups never leave the device automatically: export writes a JSON file to
 * the app's documents directory and opens the native share sheet; import only
 * reads a file the user chooses.
 */

import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Builds a stable, sortable file name from the current time.
 * @param {Date} date
 * @returns {string}
 */
function backupFileName(date) {
  const pad = (value) => String(value).padStart(2, '0');
  const stamp = [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
  ].join('');

  return `3d-picker-backup-${stamp}.json`;
}

/**
 * Writes backup JSON and opens the native share sheet for it.
 * @param {string} json
 * @returns {Promise<string>} Created file name
 */
export async function shareBackupFile(json) {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing is not available on this device.');
  }

  const file = new File(Paths.document, backupFileName(new Date()));
  file.create({ overwrite: true });
  await file.write(json);

  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Share 3D Picker backup',
  });

  return file.name;
}

/**
 * Reads text from a user-selected backup file.
 *
 * Uses synchronous modern FileSystem read. Async File.text() can reject on
 * Android with `Call to function 'FileSystemFile.text' has been rejected`
 * when the native shared object is released before argument conversion.
 *
 * @returns {Promise<string|null>} File text, or null when the user cancels
 */
export async function pickBackupText() {
  const result = await DocumentPicker.getDocumentAsync({
    type: '*/*',
    copyToCacheDirectory: true,
  });

  if (result.canceled || !result.assets?.length) return null;

  const asset = result.assets[0];
  if (!asset.uri) {
    console.warn('Backup picker returned an asset without a URI:', asset);
    throw new Error('The selected file has no location. Try selecting it again.');
  }

  let text;
  try {
    const file = new File(asset.uri);
    if (!file.exists) {
      throw new Error('The selected file is no longer available.');
    }

    text = file.textSync();
  } catch (error) {
    console.warn('Backup file read failed:', {
      name: asset.name,
      uri: asset.uri,
      mimeType: asset.mimeType,
      error,
    });
    throw new Error(
      'The selected backup file could not be read. Try selecting it again.',
    );
  }

  if (!text.trim()) {
    throw new Error(
      'The selected backup file is empty. Choose a backup exported from 3D Picker.',
    );
  }

  return text;
}
