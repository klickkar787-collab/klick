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
