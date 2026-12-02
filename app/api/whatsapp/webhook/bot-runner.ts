import { decide } from './chatbot.ts';
import { sendWhatsAppMessage, type CloudApiConfig } from './cloud-api.ts';
import type { ConversationStore } from './conversation-store.ts';
import type { MetaNotification } from './payload.ts';

export type BotRunDeps = {
  store: ConversationStore;
  config: CloudApiConfig;
  now?: () => Date;
  fetchImpl?: typeof fetch;
  /** Registro sem dados pessoais (motivo do handoff, falhas de envio). */
  log?: (event: string, detail: Record<string, unknown>) => void;
};

export type BotRunSummary = { replied: number; silenced: number; handoffs: number; failures: number };

/**
 * Aplica o roteiro do bot a uma notificação da Meta:
 * 1. respostas da equipe pelo app calam o bot naquela conversa;
 * 2. cada mensagem nova de cliente (sem repetição) recebe a resposta do roteiro.
 */
export async function runChatbot(notification: MetaNotification, deps: BotRunDeps): Promise<BotRunSummary> {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? (() => {});
  const summary: BotRunSummary = { replied: 0, silenced: 0, handoffs: 0, failures: 0 };

  for (const contact of notification.humanReplies) {
    await deps.store.set(contact, { mode: 'human', strikes: 0, updatedAt: now().getTime() });
  }

  for (const message of notification.inbound) {
    if (message.messageId && !(await deps.store.markProcessed(message.messageId))) continue;

    const decision = decide(message.input, await deps.store.get(message.from), now());
    await deps.store.set(message.from, decision.state);

    if (decision.handoff) {
      summary.handoffs += 1;
      log('handoff', { reason: decision.handoff.reason, priority: decision.handoff.priority });
    }
    if (!decision.replies.length) {
      summary.silenced += 1;
      continue;
    }
    for (const reply of decision.replies) {
      const result = await sendWhatsAppMessage(message.from, reply, deps.config, deps.fetchImpl);
      if (result.ok) summary.replied += 1;
      else {
        summary.failures += 1;
        log('send_failed', { status: result.status });
      }
    }
  }
  return summary;
}
