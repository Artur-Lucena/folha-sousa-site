/**
 * Leitura do envelope de notificações da WhatsApp Cloud API
 * (`entry[].changes[].value.messages[] | statuses[]`).
 *
 * Módulo puro (sem imports relativos) para ser testado pelo runner do Node.
 */

export type MetaTextMessage = { from: string; text: string; messageId?: string };

/** Mensagem recebida de um cliente, de qualquer tipo, já no formato do bot. */
export type MetaInboundMessage = {
  from: string;
  messageId?: string;
  input: { kind: 'text'; text: string } | { kind: 'choice'; id: string } | { kind: 'media' };
};

export type MetaNotification = {
  /** Mensagens de texto recebidas. */
  messages: MetaTextMessage[];
  /** Todas as mensagens de clientes: texto, toque em botão/lista e mídia. */
  inbound: MetaInboundMessage[];
  /**
   * Números de clientes a quem a equipe respondeu pelo app WhatsApp Business
   * (coexistência: campo `smb_message_echoes`). O bot se cala nessas conversas.
   */
  humanReplies: string[];
  /** Quantidade de atualizações de status (enviada, entregue, lida, falha). */
  statuses: number;
};

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const MEDIA_TYPES = ['audio', 'image', 'video', 'document', 'sticker', 'location', 'contacts'];

function readInput(message: Record<string, unknown>): MetaInboundMessage['input'] | null {
  const text = asRecord(message.text)?.body;
  if (typeof text === 'string' && text.trim()) return { kind: 'text', text: text.trim() };

  const interactive = asRecord(message.interactive);
  const reply = asRecord(interactive?.button_reply) ?? asRecord(interactive?.list_reply);
  if (typeof reply?.id === 'string' && reply.id) return { kind: 'choice', id: reply.id };

  // Botão de modelo (template) chega como `button.text`.
  const buttonText = asRecord(message.button)?.text;
  if (typeof buttonText === 'string' && buttonText.trim()) return { kind: 'text', text: buttonText.trim() };

  if (typeof message.type === 'string' && MEDIA_TYPES.includes(message.type)) return { kind: 'media' };
  return null;
}

/**
 * Retorna `null` quando o corpo não é um envelope da Meta. Um envelope
 * válido sem mensagens (ex.: só `statuses`) não é erro: a Meta espera
 * `200` para toda notificação recebida, senão reenvia e pode desativar
 * o webhook.
 */
export function readMetaNotification(body: unknown): MetaNotification | null {
  const root = asRecord(body);
  if (!root || !Array.isArray(root.entry)) return null;

  const notification: MetaNotification = { messages: [], inbound: [], humanReplies: [], statuses: 0 };
  for (const entry of root.entry) {
    for (const change of asArray(asRecord(entry)?.changes)) {
      const value = asRecord(asRecord(change)?.value);
      if (!value) continue;
      notification.statuses += asArray(value.statuses).length;
      for (const raw of asArray(value.message_echoes)) {
        const to = asRecord(raw)?.to;
        if (typeof to === 'string' && to && !notification.humanReplies.includes(to)) notification.humanReplies.push(to);
      }
      for (const raw of asArray(value.messages)) {
        const message = asRecord(raw);
        if (!message || typeof message.from !== 'string' || !message.from) continue;
        const messageId = typeof message.id === 'string' ? message.id : undefined;
        const input = readInput(message);
        if (!input) continue;
        notification.inbound.push({ from: message.from, messageId, input });
        if (input.kind === 'text') notification.messages.push({ from: message.from, text: input.text, messageId });
      }
    }
  }
  return notification;
}
