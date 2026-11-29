/**
 * Backup file helpers
 *
 * Thin wrappers around Expo's file system APIs. Backups never leave the device
 * automatically: export opens Android's system folder picker and writes the
 * JSON file there. Import opens Android's system file picker and reads only a
 * file the user chooses.
 */

import { Directory, File } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';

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

function isPickerCancellation(error) {
  if (!error) return false;
  if (error.code === 'ERR_PICKER_CANCELLED') return true;
  return /picker.*cancel/i.test(error.message ?? '');
}

/**
 * Reads a File with the modern API first, then falls back to the legacy FileSystem
 * reader. Android document providers can return URIs that one path rejects but
 * the other accepts.
 * @param {File} file
 * @returns {Promise<string>}
 */
async function readBackupText(file) {
  let syncError;
  try {
    return file.textSync();
  } catch (error) {
    syncError = error;
  }

  try {
    return await readAsStringAsync(file.uri);
  } catch {
    throw syncError;
  }
}

/**
 * Opens Android's system folder picker and writes backup JSON to the chosen
 * location. Uses Expo's bundled filesystem module, so no custom native module
 * or development build is required.
 * @param {string} json
 * @returns {Promise<string|null>} Saved file name, or null when cancelled
 */
export async function saveBackupFile(json) {
  const name = backupFileName(new Date());
  let directory;

  try {
    directory = await Directory.pickDirectoryAsync();
  } catch (error) {
    if (isPickerCancellation(error)) return null;
    throw error;
  }

  const file = directory.createFile(name, 'application/json');
  await file.write(json);
  return file.name ?? name;
}

/**
 * Reads text from a user-selected backup file.
 * @returns {Promise<string|null>} File text, or null when the user cancels
 */
export async function pickBackupText() {
  const result = await File.pickFileAsync({ mimeTypes: '*/*' });

  if (result.canceled || !result.result) return null;

  const file = result.result;
  let text;
  try {
    if (!file.exists) {
      throw new Error('The selected file is no longer available.');
    }

    text = await readBackupText(file);
  } catch (error) {
    console.warn('Backup file read failed:', {
      name: file.name,
      uri: file.uri,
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
