export type ChatRequestValidation =
  | { ok: true; message: string; history: unknown }
  | { ok: false; status: 400; error: string };

export function validateChatRequest(body: unknown): ChatRequestValidation {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, status: 400, error: 'A JSON object is required.' };
  }

  const request = body as Record<string, unknown>;
  const message = typeof request.message === 'string' ? request.message : '';
  if (!message.trim() || message.length > 4000) {
    return { ok: false, status: 400, error: 'Message must contain 1 to 4000 characters.' };
  }

  return { ok: true, message, history: request.history };
}
