/**
 * In-memory reference lock manager (mirrors public.conversation_locks in Supabase).
 * Prevents AI Autopilot and Human Agent race conditions on the same conversation.
 */
interface LockEntry {
  conversationId: string;
  holder: string;
  reason: string;
  expiresAt: number;
}

export class ConversationLockManager {
  private locks = new Map<string, LockEntry>();

  acquire(conversationId: string, holder: string, reason: string, ttlMs = 15_000): boolean {
    const now = Date.now();
    const current = this.locks.get(conversationId);
    if (current && current.expiresAt > now && current.holder !== holder) {
      return false;
    }
    this.locks.set(conversationId, {
      conversationId,
      holder,
      reason,
      expiresAt: now + ttlMs,
    });
    return true;
  }

  release(conversationId: string, holder: string): boolean {
    const current = this.locks.get(conversationId);
    if (!current || current.holder !== holder) return false;
    this.locks.delete(conversationId);
    return true;
  }

  inspect(conversationId: string): LockEntry | null {
    const current = this.locks.get(conversationId);
    if (!current || current.expiresAt <= Date.now()) {
      this.locks.delete(conversationId);
      return null;
    }
    return current;
  }
}
