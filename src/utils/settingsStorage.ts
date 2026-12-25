import type { AppSettings } from '../types';

/**
 * Browser storage is not an appropriate persistence layer for financial account
 * details. Production browser snapshots therefore omit bank details; authenticated
 * administrators load and save them through the server-side settings endpoint.
 */
export function sanitizeSettingsForBrowserStorage(
  settings: AppSettings,
  allowBankDetails = false,
): AppSettings {
  return {
    ...settings,
    bankAccount: allowBankDetails
      ? { ...settings.bankAccount }
      : {
          accountHolder: '',
          bankName: '',
          accountNumber: '',
          ifsc: '',
          branch: '',
        },
    telegram: {
      ...settings.telegram,
      botToken: '',
    },
  };
}

/**
 * Persist only the sanitized settings snapshot. Browser storage can be disabled
 * or full, so persistence failure must never crash the React application.
 */
export function persistSettingsToBrowserStorage(
  storage: Pick<Storage, 'setItem'> | (() => Pick<Storage, 'setItem'>),
  storageKey: string,
  settings: AppSettings,
  allowBankDetails = false,
): boolean {
  try {
    const safeSettings = sanitizeSettingsForBrowserStorage(settings, allowBankDetails);
    const target = typeof storage === 'function' ? storage() : storage;
    target.setItem(storageKey, JSON.stringify(safeSettings));
    return true;
  } catch {
    return false;
  }
}

/** Best-effort JSON cache write; storage failures must not interrupt application state updates. */
export function persistJsonToBrowserStorage(
  storage: Pick<Storage, 'setItem'> | (() => Pick<Storage, 'setItem'>),
  storageKey: string,
  value: unknown,
): boolean {
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return false;
    const target = typeof storage === 'function' ? storage() : storage;
    target.setItem(storageKey, serialized);
    return true;
  } catch {
    return false;
  }
}

/** Best-effort cleanup for legacy browser caches and identity snapshots. */
export function removeBrowserStorageItems(
  storage: Pick<Storage, 'removeItem'> | (() => Pick<Storage, 'removeItem'>),
  storageKeys: string[],
): boolean {
  try {
    const target = typeof storage === 'function' ? storage() : storage;
    for (const key of storageKeys) target.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
