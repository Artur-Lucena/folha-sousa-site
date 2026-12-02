import type { OutgoingMessage } from './chatbot.ts';

/**
 * Envio de mensagens pela WhatsApp Cloud API.
 *
 * Funciona direto com a Meta (padrão) ou com um parceiro (BSP) que expõe a
 * mesma API, como exige a coexistência com o app WhatsApp Business:
 *
 * - `WHATSAPP_ACCESS_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID`: obrigatórios na Meta.
 * - `WHATSAPP_API_URL`: URL completa do envio, se o parceiro usar outra
 *   (padrão: `https://graph.facebook.com/v22.0/{PHONE_NUMBER_ID}/messages`).
 * - `WHATSAPP_API_KEY_HEADER`: nome do cabeçalho da chave, se o parceiro não
 *   usar `Authorization: Bearer` (ex.: `D360-API-KEY`).
 *
 * Servidor apenas. Nenhum segredo no código.
 */
export type CloudApiConfig = {
  url: string;
  headers: Record<string, string>;
};

export const GRAPH_API_VERSION = 'v22.0';

export function readCloudApiConfig(env: Record<string, string | undefined>): CloudApiConfig | null {
  const token = env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!token) return null;
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const url = env.WHATSAPP_API_URL?.trim()
    || (phoneNumberId ? `https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(phoneNumberId)}/messages` : '');
  if (!url) return null;
  const headerName = env.WHATSAPP_API_KEY_HEADER?.trim();
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (headerName) headers[headerName] = token;
  else headers.authorization = `Bearer ${token}`;
  return { url, headers };
}

export type SendResult = { ok: true } | { ok: false; status: number };

export async function sendWhatsAppMessage(
  to: string,
  message: OutgoingMessage,
  config: CloudApiConfig,
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  try {
    const response = await fetchImpl(config.url, {
      method: 'POST',
      headers: config.headers,
      body: JSON.stringify({ ...message, recipient_type: 'individual', to }),
      signal: AbortSignal.timeout(8000),
    });
    return response.ok ? { ok: true } : { ok: false, status: response.status };
  } catch {
    return { ok: false, status: 0 };
  }
}
