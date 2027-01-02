import type { AppSettings } from '../types';
import { normalizeIndianMobile } from '../utils/indianMobile.ts';

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const boundedString = (value: unknown, maxLength: number): value is string =>
  typeof value === 'string' && value.length <= maxLength;

const boundedNumber = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

const booleanValue = (value: unknown): value is boolean => typeof value === 'boolean';

/** Only absolute HTTP(S) URLs without embedded credentials may be rendered as external links. */
const isSafeExternalUrl = (value: string): boolean => {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return value.trim() === value
      && parsed.protocol === 'https:'
      && parsed.hostname.length > 0
      && parsed.username === ''
      && parsed.password === '';
  } catch {
    return false;
  }
};

/**
 * Validate the persisted company settings contract and explicitly omit integration
 * credentials. Telegram bot tokens must be held in server secret storage, never
 * in app_settings or returned to a browser.
 */
export function validatePersistedAppSettings(value: unknown): AppSettings | null {
  if (!isRecord(value)) return null;

  const bank = value.bankAccount;
  const whatsapp = value.whatsapp;
  const telegram = value.telegram;
  const aiChatbot = value.aiChatbot;
  const paymentTerms = value.paymentTerms;

  if (!isRecord(bank) || !isRecord(whatsapp) || !isRecord(telegram)
    || !isRecord(aiChatbot) || !isRecord(paymentTerms)) return null;

  const stringFields: Array<[string, number]> = [
    ['companyName', 160], ['legalEntity', 250], ['gstin', 32], ['cin', 32],
    ['pan', 20], ['tan', 20], ['msme', 64], ['address', 1000], ['phone', 40],
    ['email', 254], ['website', 2048], ['shopCode', 100], ['googleProfileUrl', 2048],
  ];
  for (const [key, limit] of stringFields) {
    if (!boundedString(value[key], limit)) return null;
  }

  if (!isSafeExternalUrl(value.website as string)
    || !isSafeExternalUrl(value.googleProfileUrl as string)) return null;

  const bankFields: Array<[string, number]> = [
    ['accountHolder', 160], ['bankName', 160], ['accountNumber', 64],
    ['ifsc', 20], ['branch', 160],
  ];
  for (const [key, limit] of bankFields) {
    if (!boundedString(bank[key], limit)) return null;
  }

  if (!booleanValue(whatsapp.enabled) || !boundedString(whatsapp.phoneNumber, 40)
    || !boundedString(whatsapp.defaultMessage, 1000)) return null;
  if (whatsapp.enabled && !normalizeIndianMobile(whatsapp.phoneNumber as string)) return null;

  if (!booleanValue(telegram.enabled) || !boundedString(telegram.botUsername, 100)
    || !booleanValue(telegram.autoReply)) return null;

  if (!booleanValue(aiChatbot.enabled) || !boundedString(aiChatbot.welcomeMessage, 1000)
    || !boundedString(aiChatbot.botName, 120)) return null;

  if (!boundedNumber(paymentTerms.standardAdvancePercentage, 0, 100)
    || !booleanValue(paymentTerms.allowCashOnSite)
    || !boundedNumber(paymentTerms.cashOnSiteMaxLimit, 0, 100_000_000)
    || !Array.isArray(paymentTerms.termsClauses)
    || paymentTerms.termsClauses.length > 30
    || !paymentTerms.termsClauses.every((clause) => boundedString(clause, 1000))
    || !boundedString(paymentTerms.cancellationRefundPolicy, 4000)) return null;

  return {
    companyName: value.companyName as string,
    legalEntity: value.legalEntity as string,
    gstin: value.gstin as string,
    cin: value.cin as string,
    pan: value.pan as string,
    tan: value.tan as string,
    msme: value.msme as string,
    address: value.address as string,
    phone: value.phone as string,
    email: value.email as string,
    website: value.website as string,
    shopCode: value.shopCode as string,
    googleProfileUrl: value.googleProfileUrl as string,
    bankAccount: {
      accountHolder: bank.accountHolder as string,
      bankName: bank.bankName as string,
      accountNumber: bank.accountNumber as string,
      ifsc: bank.ifsc as string,
      branch: bank.branch as string,
    },
    whatsapp: {
      enabled: whatsapp.enabled,
      phoneNumber: whatsapp.phoneNumber as string,
      defaultMessage: whatsapp.defaultMessage as string,
    },
    telegram: {
      enabled: telegram.enabled,
      botToken: '',
      botUsername: telegram.botUsername as string,
      autoReply: telegram.autoReply,
    },
    aiChatbot: {
      enabled: aiChatbot.enabled,
      welcomeMessage: aiChatbot.welcomeMessage as string,
      botName: aiChatbot.botName as string,
    },
    paymentTerms: {
      standardAdvancePercentage: paymentTerms.standardAdvancePercentage,
      allowCashOnSite: paymentTerms.allowCashOnSite,
      cashOnSiteMaxLimit: paymentTerms.cashOnSiteMaxLimit,
      termsClauses: [...paymentTerms.termsClauses] as string[],
      cancellationRefundPolicy: paymentTerms.cancellationRefundPolicy as string,
    },
  };
}
