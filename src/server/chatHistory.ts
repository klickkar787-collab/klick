export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export function sanitizeChatHistory(history: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(history)) return [];

  return history
    .filter((item): item is { role: unknown; text: unknown } =>
      item !== null &&
      typeof item === 'object' &&
      (item.role === 'user' || item.role === 'model') &&
      typeof item.text === 'string' &&
      item.text.trim().length > 0
    )
    .slice(-8)
    .map((item) => ({
      role: item.role as 'user' | 'model',
      text: (item.text as string).slice(0, 4000),
    }));
}
