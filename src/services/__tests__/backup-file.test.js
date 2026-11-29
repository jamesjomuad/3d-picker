import { getDocumentAsync } from 'expo-document-picker';
import { File } from 'expo-file-system';

import { pickBackupText } from '../backup-file';

jest.mock('expo-document-picker', () => ({
  getDocumentAsync: jest.fn(),
}));

jest.mock('expo-file-system', () => ({
  File: jest.fn(),
  Paths: {
    document: 'file:///document',
  },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(),
  shareAsync: jest.fn(),
}));

describe('pickBackupText', () => {
  const mockTextSync = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockTextSync.mockReset();

    File.mockImplementation(() => ({
      exists: true,
      textSync: mockTextSync,
    }));

    getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///cache/DocumentPicker/backup.json',
          name: 'backup.json',
          mimeType: 'application/json',
        },
      ],
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns null when the picker is cancelled', async () => {
    getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });

    await expect(pickBackupText()).resolves.toBeNull();
    expect(File).not.toHaveBeenCalled();
  });

  it('reads the copied cache file with the synchronous modern API', async () => {
    const backupText = '{"format":"3d-picker-backup"}';
    mockTextSync.mockReturnValue(backupText);

    await expect(pickBackupText()).resolves.toBe(backupText);
    expect(getDocumentAsync).toHaveBeenCalledWith({
      type: '*/*',
      copyToCacheDirectory: true,
    });
    expect(File).toHaveBeenCalledWith('file:///cache/DocumentPicker/backup.json');
    expect(mockTextSync).toHaveBeenCalledTimes(1);
  });

  it('reads an Android content URI with the synchronous modern API', async () => {
    const uri = 'content://com.android.providers.downloads.documents/document/1';
    getDocumentAsync.mockResolvedValue({
      canceled: false,
      assets: [{ uri, name: 'backup.json', mimeType: 'application/json' }],
    });
    mockTextSync.mockReturnValue('{"format":"3d-picker-backup"}');

    await expect(pickBackupText()).resolves.toContain('3d-picker-backup');
    expect(File).toHaveBeenCalledWith(uri);
    expect(mockTextSync).toHaveBeenCalledTimes(1);
  });

  it('reports an empty file instead of passing it to validation', async () => {
    mockTextSync.mockReturnValue('   ');

    await expect(pickBackupText()).rejects.toThrow(
      'The selected backup file is empty',
    );
  });

  it('reports a deleted file and logs the technical error', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    File.mockImplementation(() => ({
      exists: false,
      textSync: mockTextSync,
    }));

    await expect(pickBackupText()).rejects.toThrow(
      'The selected backup file could not be read',
    );
    expect(warn).toHaveBeenCalledWith(
      'Backup file read failed:',
      expect.objectContaining({
        uri: 'file:///cache/DocumentPicker/backup.json',
        error: expect.any(Error),
      }),
    );
  });

  it('replaces native read rejections with a friendly error', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    mockTextSync.mockImplementation(() => {
      throw new Error(
        "Call to function 'FileSystemFile.text' has been rejected",
      );
    });

    await expect(pickBackupText()).rejects.toThrow(
      'The selected backup file could not be read',
    );
    expect(warn).toHaveBeenCalledWith(
      'Backup file read failed:',
      expect.objectContaining({
        error: expect.objectContaining({
          message: "Call to function 'FileSystemFile.text' has been rejected",
        }),
      }),
    );
  });
});
