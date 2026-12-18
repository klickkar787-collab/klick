import type { TelegramLead } from '../types';

const LEAD_STATUSES = new Set(['New', 'Contacted', 'Qualified', 'Converted', 'Closed']);
const MESSAGE_SENDERS = new Set(['user', 'bot', 'admin']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Accept only well-formed local preview records and strip Telegram identity fields. */
export function sanitizeLocalPreviewLeads(value: unknown): TelegramLead[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((candidate): TelegramLead[] => {
    if (!isRecord(candidate)
      || typeof candidate.id !== 'string'
      || !candidate.id.startsWith('lead-tg-')
      || typeof candidate.name !== 'string' || candidate.name.length > 120
      || typeof candidate.phone !== 'string' || candidate.phone.length > 20
      || typeof candidate.serviceRequired !== 'string' || candidate.serviceRequired.length > 220
      || typeof candidate.location !== 'string' || candidate.location.length > 240
      || typeof candidate.budget !== 'string' || candidate.budget.length > 80
      || typeof candidate.createdAt !== 'string' || candidate.createdAt.length > 100
      || typeof candidate.status !== 'string' || !LEAD_STATUSES.has(candidate.status)
      || !Array.isArray(candidate.chatHistory) || candidate.chatHistory.length > 100) {
      return [];
    }

    const chatHistory = candidate.chatHistory.flatMap((entry) => {
      if (!isRecord(entry)
        || typeof entry.sender !== 'string' || !MESSAGE_SENDERS.has(entry.sender)
        || typeof entry.message !== 'string' || entry.message.length > 4000
        || typeof entry.timestamp !== 'string' || entry.timestamp.length > 100) return [];
      return [{
        sender: entry.sender as 'user' | 'bot' | 'admin',
        message: entry.message,
        timestamp: entry.timestamp,
      }];
    });

    if (chatHistory.length !== candidate.chatHistory.length) return [];

    return [{
      id: candidate.id,
      telegramChatId: '',
      username: '',
      name: candidate.name,
      phone: candidate.phone,
      serviceRequired: candidate.serviceRequired,
      location: candidate.location,
      budget: candidate.budget,
      status: candidate.status as TelegramLead['status'],
      createdAt: candidate.createdAt,
      chatHistory,
      ...(typeof candidate.adminNotes === 'string' && candidate.adminNotes.length <= 2000
        ? { adminNotes: candidate.adminNotes } : {}),
      ...(typeof candidate.linkedBookingId === 'string' && candidate.linkedBookingId.length <= 100
        ? { linkedBookingId: candidate.linkedBookingId } : {}),
    }];
  });
}
