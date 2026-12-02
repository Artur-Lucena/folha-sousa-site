/**
 * Central de WhatsApp do site Fôlha & Sousa.
 *
 * Hoje o site usa links `wa.me` (click-to-chat) sem backend.
 * Este módulo centraliza o número oficial e prepara o vocabulário
 * e os contratos para um futuro chatbot via WhatsApp Business Cloud API,
 * sem guardar segredos no repositório.
 *
 * Segredos (token, phone number id, verify token) vivem apenas em
 * variáveis de ambiente no servidor — ver `.env.example` e
 * `docs/WHATSAPP-CHATBOT.md`.
 *
 * Este módulo é propositalmente livre de APIs do Node: ele é importado
 * também por componentes cliente. Código exclusivo do servidor
 * (ex.: HMAC da assinatura Meta) vive junto às rotas de API.
 */

export const WHATSAPP_DISPLAY_NUMBER = '(82) 99410-4373';
export const WHATSAPP_INTERNATIONAL_NUMBER = '5582994104373';
export const WHATSAPP_BASE_URL = `https://wa.me/${WHATSAPP_INTERNATIONAL_NUMBER}`;

export const WHATSAPP_GENERIC_MESSAGE =
  'Olá, gostaria de atendimento jurídico com o Fôlha & Sousa Advogados.';

/**
 * Primeira linha da mensagem gerada pelo formulário de /agendar.
 * O chatbot do WhatsApp usa esta abertura para reconhecer que o cliente
 * veio do site com os dados do agendamento já preenchidos (e não precisa
 * perguntar tudo de novo). Mudou aqui? Ajuste também o roteamento do bot.
 */
export const WHATSAPP_BOOKING_OPENING =
  'Olá, gostaria de solicitar um agendamento com o Fôlha & Sousa Advogados.';

/** Como o site apresenta o atendimento no WhatsApp (assistente + equipe). */
export const WHATSAPP_JOURNEY = [
  {
    title: 'Agende pelo site',
    text: 'Escolha a área, o formato e a data de preferência. Leva menos de dois minutos.',
  },
  {
    title: 'Continue no WhatsApp',
    text: 'Nosso assistente virtual recebe o pedido e responde às dúvidas iniciais: valores, horários, endereços e documentos.',
  },
  {
    title: 'Fale com um advogado',
    text: 'Para o seu caso concreto, a conversa segue com a nossa equipe, com sigilo e atenção humana.',
  },
] as const;

export function buildWhatsAppLink(message: string): string {
  const text = message.trim() || WHATSAPP_GENERIC_MESSAGE;
  return `${WHATSAPP_BASE_URL}?text=${encodeURIComponent(text)}`;
}

export function getDefaultWhatsAppLink(): string {
  return buildWhatsAppLink(WHATSAPP_GENERIC_MESSAGE);
}

/**
 * Vocabulário oficial do futuro chatbot.
 * Deve espelhar `app/agendar/booking.ts` (áreas, consultas, formatos,
 * períodos e profissionais) para que site e bot falem a mesma língua.
 * `booking.ts` importa o número daqui; a paridade do vocabulário é
 * verificada por `tests/whatsapp.test.mjs`.
 */
export const CHATBOT_MENU = {
  greeting:
    'Olá! Sou o assistente virtual do Fôlha & Sousa Advogados. Escolha uma opção:',
  options: [
    'Agendar consulta',
    'Falar com a equipe',
    'Ver áreas de atuação',
    'Ver valores de consulta',
  ],
  disclaimer:
    'Este atendimento é informativo. Não envie documentos ou detalhes sensíveis até ser orientado pela equipe em canal oficial.',
  businessHours: 'Segunda a sexta, das 9h às 18h (horário de Maceió).',
} as const;

export type ChatbotMenuOption = (typeof CHATBOT_MENU.options)[number];

export type WebhookVerificationParams = {
  mode: string | null;
  verifyToken: string | null;
  challenge: string | null;
};

export function verifyWebhookChallenge(
  params: WebhookVerificationParams,
  expectedVerifyToken: string | undefined,
): { ok: boolean; challenge?: string; reason?: string } {
  if (!expectedVerifyToken) return { ok: false, reason: 'verify token não configurado no servidor' };
  if (params.mode !== 'subscribe' || !params.challenge) {
    return { ok: false, reason: 'parâmetros de verificação ausentes' };
  }
  if (!constantTimeEqual(params.verifyToken ?? '', expectedVerifyToken)) {
    return { ok: false, reason: 'verify token inválido' };
  }
  return { ok: true, challenge: params.challenge };
}

/**
 * Comparação em tempo constante para segredos curtos. Implementada em JS
 * puro porque este módulo também é importado por componentes cliente.
 */
export function constantTimeEqual(received: string, expected: string): boolean {
  const length = Math.max(received.length, expected.length);
  let difference = received.length ^ expected.length;
  for (let index = 0; index < length; index += 1) {
    difference |= (received.charCodeAt(index) || 0) ^ (expected.charCodeAt(index) || 0);
  }
  return difference === 0;
}

export type IncomingWhatsAppMessage = {
  from: string;
  text: string;
  messageId?: string;
};

export function parseIncomingText(body: unknown): IncomingWhatsAppMessage | null {
  if (typeof body !== 'object' || body === null) return null;
  const record = body as Record<string, unknown>;
  const from = typeof record.from === 'string' ? record.from.trim() : '';
  const text = typeof record.text === 'string' ? record.text.trim() : '';
  if (!from || !text) return null;
  const messageId = typeof record.messageId === 'string' ? record.messageId : undefined;
  return { from, text, messageId };
}

/** Segunda a sexta, 9h–18h no horário de Maceió (limites inclusivo/exclusivo). */
export function isBusinessHours(now = new Date()): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Maceio', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  if (!['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(values.weekday ?? '')) return false;
  const minutes = Number.parseInt(values.hour ?? '', 10) * 60 + Number.parseInt(values.minute ?? '', 10);
  if (Number.isNaN(minutes)) return false;
  return minutes >= 9 * 60 && minutes < 18 * 60;
}

export type ChatbotButton = { id: string; title: string };

/**
 * Monta o envelope `interactive` de botões da Cloud API (máx. 3 botões,
 * títulos de até 20 caracteres, conforme o contrato da Meta).
 */
export function buildInteractiveButtons(bodyText: string, buttons: readonly ChatbotButton[]) {
  const actionButtons = buttons.slice(0, 3).map((button) => ({
    type: 'reply' as const,
    reply: { id: button.id, title: button.title.slice(0, 20) },
  }));
  return {
    messaging_product: 'whatsapp',
    type: 'interactive',
    interactive: {
      type: 'button',
      body: { text: bodyText },
      action: { buttons: actionButtons },
    },
  };
}
