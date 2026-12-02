import { createHash } from 'node:crypto';
import type { ConversationState } from './chatbot.ts';

/**
 * Onde o bot lembra em que ponto cada conversa está (menu ou equipe).
 *
 * LGPD: guarda só o mínimo. A chave é um hash do número (nunca o número
 * em claro), e o valor é o modo da conversa, um contador e a data da última
 * atividade. Nenhum texto de mensagem é guardado. Tudo expira sozinho.
 *
 * A implementação padrão fica na memória do servidor. Ela basta para testar
 * e para começar, mas é apagada quando o servidor reinicia: nesse caso o bot
 * pode voltar a responder numa conversa que a equipe já assumiu (até a
 * próxima resposta da equipe pelo app, que o cala de novo). Para produção,
 * troque por um armazenamento persistente com a mesma interface.
 */
export interface ConversationStore {
  get(contact: string): Promise<ConversationState | undefined>;
  set(contact: string, state: ConversationState): Promise<void>;
  /** Marca uma mensagem como processada. Retorna `false` se já tinha sido vista. */
  markProcessed(messageId: string): Promise<boolean>;
}

/** Hash do número para não manter telefones em claro. */
export function contactKey(phone: string): string {
  return createHash('sha256').update(phone.replace(/\D/g, ''), 'utf8').digest('hex');
}

const STATE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const PROCESSED_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 5000;

export class MemoryConversationStore implements ConversationStore {
  private states = new Map<string, ConversationState>();
  private processed = new Map<string, number>();
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  async get(contact: string) {
    const key = contactKey(contact);
    const state = this.states.get(key);
    if (state && this.now() - state.updatedAt > STATE_TTL_MS) {
      this.states.delete(key);
      return undefined;
    }
    return state;
  }

  async set(contact: string, state: ConversationState) {
    const key = contactKey(contact);
    this.states.delete(key);
    this.states.set(key, state);
    trim(this.states);
  }

  async markProcessed(messageId: string) {
    const now = this.now();
    const seenAt = this.processed.get(messageId);
    if (seenAt !== undefined && now - seenAt < PROCESSED_TTL_MS) return false;
    this.processed.set(messageId, now);
    trim(this.processed);
    return true;
  }
}

/** Mantém no máximo `MAX_ENTRIES`, descartando as mais antigas (ordem de inserção). */
function trim(map: Map<string, unknown>) {
  while (map.size > MAX_ENTRIES) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}
