import type { AppSettings } from '../types';

/**
 * Browser storage is not an appropriate persistence layer for financial account
 * details. Keep those values in memory in production until a server-side,
 * admin-authorized settings store is available.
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
  storage: Pick<Storage, 'setItem'>,
  storageKey: string,
  settings: AppSettings,
  allowBankDetails = false,
): boolean {
  try {
    const safeSettings = sanitizeSettingsForBrowserStorage(settings, allowBankDetails);
    storage.setItem(storageKey, JSON.stringify(safeSettings));
    return true;
  } catch {
    return false;
  }
}
