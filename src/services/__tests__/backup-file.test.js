import { Directory, File } from 'expo-file-system';
import { readAsStringAsync } from 'expo-file-system/legacy';

import { pickBackupText, saveBackupFile } from '../backup-file';

jest.mock('expo-file-system', () => ({
  File: Object.assign(jest.fn(), {
    pickFileAsync: jest.fn(),
  }),
  Directory: {
    pickDirectoryAsync: jest.fn(),
  },
  Paths: {
    document: 'file:///document',
  },
}));

jest.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: jest.fn(),
}));

describe('pickBackupText', () => {
  const backupText = '{"format":"3d-picker-backup"}';
  let mockTextSync;

  beforeEach(() => {
    jest.clearAllMocks();
    mockTextSync = jest.fn().mockReturnValue(backupText);

    File.mockImplementation((uri) => ({
      exists: true,
      name: 'backup.json',
      uri,
      textSync: mockTextSync,
    }));

    File.pickFileAsync.mockResolvedValue({
      canceled: false,
      result: new File('file:///cache/DocumentPicker/backup.json'),
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns null when the picker is cancelled', async () => {
    File.pickFileAsync.mockResolvedValue({ canceled: true, result: null });

    await expect(pickBackupText()).resolves.toBeNull();
    expect(mockTextSync).not.toHaveBeenCalled();
  });

  it('reads a picked file with the synchronous modern API', async () => {
    const uri = 'file:///cache/DocumentPicker/backup.json';

    await expect(pickBackupText()).resolves.toBe(backupText);
    expect(File.pickFileAsync).toHaveBeenCalledWith({ mimeTypes: '*/*' });
    expect(File).toHaveBeenCalledWith(uri);
    expect(mockTextSync).toHaveBeenCalledTimes(1);
    expect(readAsStringAsync).not.toHaveBeenCalled();
  });

  it('reads an Android content URI with the synchronous modern API', async () => {
    const uri = 'content://com.android.providers.downloads.documents/document/1';
    File.pickFileAsync.mockResolvedValue({
      canceled: false,
      result: new File(uri),
    });

    await expect(pickBackupText()).resolves.toContain('3d-picker-backup');
    expect(mockTextSync).toHaveBeenCalledTimes(1);
  });

  it('falls back to the legacy reader when textSync rejects', async () => {
    const uri = 'content://com.android.providers.downloads.documents/document/1';
    mockTextSync.mockImplementation(() => {
      throw new Error("Call to function 'FileSystemFile.text' has been rejected");
    });
    readAsStringAsync.mockResolvedValue(backupText);
    File.pickFileAsync.mockResolvedValue({
      canceled: false,
      result: new File(uri),
    });

    await expect(pickBackupText()).resolves.toBe(backupText);
    expect(readAsStringAsync).toHaveBeenCalledWith(uri);
  });

  it('reports an empty file instead of passing it to validation', async () => {
    mockTextSync.mockReturnValue('   ');

    await expect(pickBackupText()).rejects.toThrow(
      'The selected backup file is empty',
    );
  });

  it('reports a deleted file and logs the technical error', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    File.mockImplementation((uri) => ({
      exists: false,
      name: 'backup.json',
      uri,
      textSync: mockTextSync,
    }));
    File.pickFileAsync.mockResolvedValue({
      canceled: false,
      result: new File('file:///cache/DocumentPicker/backup.json'),
    });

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

  it('reports a friendly error when both readers fail', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const syncError = new Error('sync read failed');
    mockTextSync.mockImplementation(() => {
      throw syncError;
    });
    readAsStringAsync.mockRejectedValue(new Error('legacy read failed'));

    await expect(pickBackupText()).rejects.toThrow(
      'The selected backup file could not be read',
    );
    expect(warn).toHaveBeenCalledWith(
      'Backup file read failed:',
      expect.objectContaining({ error: syncError }),
    );
  });
});

describe('saveBackupFile', () => {
  const mockWrite = jest.fn();
  const mockCreateFile = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockWrite.mockReset();
    mockCreateFile.mockReset();
    Directory.pickDirectoryAsync.mockReset();
    Directory.pickDirectoryAsync.mockResolvedValue({ createFile: mockCreateFile });
    mockCreateFile.mockReturnValue({
      name: '3d-picker-backup-20261129-1200.json',
      write: mockWrite,
    });
    mockWrite.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('writes JSON to a user-selected folder and returns the saved name', async () => {
    const savedName = await saveBackupFile('{"format":"3d-picker-backup"}');

    expect(Directory.pickDirectoryAsync).toHaveBeenCalledTimes(1);
    expect(mockCreateFile).toHaveBeenCalledWith(
      expect.stringMatching(/^3d-picker-backup-\d{8}-\d{4}\.json$/),
      'application/json',
    );
    expect(mockWrite).toHaveBeenCalledWith('{"format":"3d-picker-backup"}');
    expect(savedName).toBe('3d-picker-backup-20261129-1200.json');
  });

  it('returns null without writing when the folder picker is cancelled', async () => {
    const error = new Error('The file picker was cancelled by the user');
    error.code = 'ERR_PICKER_CANCELLED';
    Directory.pickDirectoryAsync.mockRejectedValue(error);

    await expect(saveBackupFile('{}')).resolves.toBeNull();
    expect(mockCreateFile).not.toHaveBeenCalled();
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it('propagates picker failures without creating a file', async () => {
    Directory.pickDirectoryAsync.mockRejectedValue(new Error('Picker failed'));

    await expect(saveBackupFile('{}')).rejects.toThrow('Picker failed');
    expect(mockCreateFile).not.toHaveBeenCalled();
  });

  it('propagates write failures so the caller can report them', async () => {
    mockWrite.mockRejectedValue(new Error('Write denied'));

    await expect(saveBackupFile('{}')).rejects.toThrow('Write denied');
    expect(mockWrite).toHaveBeenCalledWith('{}');
  });
});
