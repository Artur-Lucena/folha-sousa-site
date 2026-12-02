import { verifyWebhookChallenge, parseIncomingText } from '../../../lib/whatsapp.ts';
import { runChatbot } from './bot-runner.ts';
import { readCloudApiConfig } from './cloud-api.ts';
import { MemoryConversationStore } from './conversation-store.ts';
import { readMetaNotification } from './payload.ts';
import { authorizeWebhookPost } from './signature.ts';

export const dynamic = 'force-dynamic';

/** Estado das conversas do bot (memória do servidor; ver `conversation-store.ts`). */
const conversationStore = new MemoryConversationStore();

/**
 * Webhook do chatbot de WhatsApp (Meta Cloud API).
 *
 * - GET: verificação do webhook (`hub.mode`, `hub.verify_token`, `hub.challenge`).
 * - POST: recepção de notificações. Exige a assinatura da Meta
 *   (`WHATSAPP_APP_SECRET`); só aceita POST sem assinatura com
 *   `WHATSAPP_ALLOW_UNSIGNED=true` (testes locais).
 * - O assistente (roteiro em `chatbot.ts`) só responde com
 *   `WHATSAPP_BOT_ENABLED=true` e as credenciais de envio configuradas.
 *   Sem isso, o webhook só valida e confirma o recebimento.
 *
 * Nenhum segredo é lido do código: tudo vem de variáveis de ambiente.
 * Ver `docs/WHATSAPP-CHATBOT.md` e `.env.example`.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const result = verifyWebhookChallenge(
    {
      mode: url.searchParams.get('hub.mode'),
      verifyToken: url.searchParams.get('hub.verify_token'),
      challenge: url.searchParams.get('hub.challenge'),
    },
    process.env.WHATSAPP_VERIFY_TOKEN,
  );

  if (!result.ok || !result.challenge) {
    const status = result.reason === 'verify token não configurado no servidor' ? 503 : 403;
    return Response.json({ ok: false, reason: result.reason ?? 'verificação recusada' }, { status });
  }

  return new Response(result.challenge, {
    status: 200,
    headers: { 'content-type': 'text/plain; charset=utf-8' },
  });
}

export async function POST(request: Request) {
  const raw = await request.text();

  // Assinatura antes de qualquer interpretação do corpo (falha fechada).
  const authorization = authorizeWebhookPost(raw, request.headers.get('x-hub-signature-256'), {
    appSecret: process.env.WHATSAPP_APP_SECRET,
    allowUnsigned: process.env.WHATSAPP_ALLOW_UNSIGNED,
  });
  if (!authorization.ok) {
    return Response.json({ ok: false, reason: authorization.reason }, { status: authorization.status });
  }

  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, reason: 'corpo JSON inválido' }, { status: 400 });
  }

  // Envelope Meta: confirma toda notificação (mensagens e status) com 200.
  // Nenhum texto de mensagem é guardado.
  const notification = readMetaNotification(body);
  if (notification) {
    const config = process.env.WHATSAPP_BOT_ENABLED === 'true' ? readCloudApiConfig(process.env) : null;
    if (config) {
      try {
        await runChatbot(notification, {
          store: conversationStore,
          config,
          log: (event, detail) => console.info(`[whatsapp-bot] ${event}`, detail),
        });
      } catch (error) {
        // Falha do bot não pode virar erro para a Meta (ela reenviaria tudo).
        console.error('[whatsapp-bot] falha ao processar', error instanceof Error ? error.message : 'erro');
      }
    }
    return Response.json({ received: true, messages: notification.messages.length, statuses: notification.statuses });
  }

  // Envelope simplificado { from, text }, para testes locais com `curl`.
  if (parseIncomingText(body)) {
    return Response.json({ received: true, messages: 1, statuses: 0 });
  }

  return Response.json({ ok: false, reason: 'mensagem não reconhecida' }, { status: 422 });
}
