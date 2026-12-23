export interface ChatHistoryTurn {
  role: 'user' | 'model';
  text: string;
}

export function sanitizeChatHistory(history: unknown): ChatHistoryTurn[] {
  if (!Array.isArray(history)) return [];

  // Walk backwards and stop once the newest eight valid turns are collected.
  // This bounds work even when a client submits a very large history array.
  const latestTurns: ChatHistoryTurn[] = [];
  for (let index = history.length - 1; index >= 0 && latestTurns.length < 8; index -= 1) {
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
