export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

const MAX_CHAT_HISTORY_TURNS = 8;
const MAX_CHAT_HISTORY_ITEMS_SCANNED = 64;

export function sanitizeChatHistory(history: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(history)) return [];

  // Inspect only the newest 64 submitted items, so a mostly-invalid array
  // cannot force a full scan of the request body.
  const latestTurns: ChatHistoryTurn[] = [];
  const oldestScannedIndex = Math.max(0, history.length - MAX_CHAT_HISTORY_ITEMS_SCANNED);
  for (let index = history.length - 1;
    index >= oldestScannedIndex && latestTurns.length < MAX_CHAT_HISTORY_TURNS;
    index -= 1) {
    const item: unknown = history[index];
    if (!item || typeof item !== 'object') continue;

    const turn = item as { role?: unknown; text?: unknown };
    if ((turn.role !== 'user' && turn.role !== 'model')
      || typeof turn.text !== 'string'
      || !turn.text.trim()) continue;

    latestTurns.push({
      role: turn.role,
      text: turn.text.slice(0, 4000),
    });
  }

  return latestTurns.reverse();
}
