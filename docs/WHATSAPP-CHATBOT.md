# Chatbot de WhatsApp — guia de integração

O site hoje usa links `wa.me` (click-to-chat). O formulário de agendamento
valida tudo no navegador e abre o WhatsApp com a mensagem pronta. Nenhum
dado é armazenado pelo site.

Este documento prepara a evolução para um chatbot automático via
**WhatsApp Business Cloud API (Meta)**, sem expor segredos no repositório.

## Arquitetura atual → futura

| Etapa | Atual | Com chatbot |
|---|---|---|
| Origem | `app/agendar/booking.ts` + `app/lib/whatsapp.ts` | mesmas listas como fonte de verdade |
| Transporte | `https://wa.me/5582994104373?text=...` | Cloud API (`POST /v22.0/{PHONE_NUMBER_ID}/messages`) |
| Webhook | `GET/POST /api/whatsapp/webhook` (validação + confirmação, sem persistência) | mesmo endpoint, acrescido de envio de respostas e handoff humano |
| Segredos | nenhum no repo | só em variáveis de ambiente no servidor |

## Variáveis de ambiente (servidor, nunca no Git)

Ver `.env.example`:

- `WHATSAPP_VERIFY_TOKEN` — string aleatória criada pelo escritório, usada na verificação do webhook.
- `WHATSAPP_ACCESS_TOKEN` — token do app Meta (curta/longa duração ou token de sistema).
- `WHATSAPP_PHONE_NUMBER_ID` — ID do número na Cloud API.
- `WHATSAPP_APP_SECRET` — obrigatório para receber POST: valida a assinatura `X-Hub-Signature-256`. Sem ele, o webhook responde 503.
- `WHATSAPP_ALLOW_UNSIGNED` — `true` somente em testes locais, para aceitar POST sem assinatura quando não há segredo. Nunca em produção.

## Passo a passo (Meta)

1. Criar um app em `developers.facebook.com` e adicionar o produto **WhatsApp**.
2. Registrar o número comercial e anotar o **Phone Number ID**.
3. Gerar o **Access Token** (em produção, usuário de sistema, nunca token pessoal).
4. Configurar o webhook no painel Meta:
   - URL: `https://SEU-DOMINIO/api/whatsapp/webhook`
   - Verify Token: o mesmo valor de `WHATSAPP_VERIFY_TOKEN` no servidor.
   - Assinar o campo `messages`.
5. Testar a verificação (exemplo sem segredos reais):

```bash
curl -i "http://localhost:3000/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=SEU_TOKEN&hub.challenge=1234"
```

6. Testar a recepção simplificada (local, com `WHATSAPP_ALLOW_UNSIGNED=true` e sem `WHATSAPP_APP_SECRET`):

```bash
curl -i -X POST http://localhost:3000/api/whatsapp/webhook \
  -H 'content-type: application/json' \
  -d '{"from":"5582999990000","text":"Agendar consulta"}'
```

Resposta esperada nesta fase: `{"received":true,"messages":1,"statuses":0}`. Notificações da Meta só com `statuses` (entregue, lida) também recebem 200, para a Meta não reenviar nem desativar o webhook.

## Regras do escritório (LGPD e sigilo)

- Não persistir mensagens, documentos ou dados pessoais no webhook.
- Manter o aviso: não pedir documentos ou detalhes sensíveis antes da orientação humana.
- Exigir aceite do Termo de Consulta e da Política de Privacidade antes de confirmar qualquer agendamento.
- Todo handoff para humano deve preservar contexto mínimo (área, formato, data preferida) e apagar o restante.
- Registrar qualquer decisão de retenção em `tuco-ai-memory/decisions/`, nunca neste repo.

## Pronto nesta fase (2026-09-28)

- Validação de `X-Hub-Signature-256` com `WHATSAPP_APP_SECRET`, obrigatória e com falha fechada (`authorizeWebhookPost` em `app/api/whatsapp/webhook/signature.ts`).
- Leitura do envelope Meta completo, com todas as mensagens de texto e contagem de status (`readMetaNotification` em `app/api/whatsapp/webhook/payload.ts`).
- Comparação do verify token em tempo constante (`constantTimeEqual`).
- Horário comercial em `isBusinessHours` (seg–sex, 9h–18h, Maceió) e mensagem fora de horário a partir de `CHATBOT_MENU.businessHours`.
- Montador de botões interativos `buildInteractiveButtons` no contrato da Cloud API (máx. 3, títulos de 20 caracteres).
- Testes de contrato em `tests/whatsapp.test.mjs` (assinatura, horário, botões).

## Assistente virtual (2026-12-02)

Decisão do Tuco em 02/12/2026: o bot roda **no mesmo número** (82) 99410-4373, com a equipe continuando a responder pelo app WhatsApp Business ("coexistência"), por meio de um parceiro oficial da Meta. O roteiro é por regras e menus, sem IA generativa.

### Fluxo

1. O cliente agenda no site (`/agendar`) ou toca no botão do WhatsApp.
2. No WhatsApp, o assistente responde dúvidas gerais por menu (lista interativa) ou pelo número da opção:
   1 Valores · 2 Áreas · 3 Endereços e horários · 4 Como funciona · 5 Meu agendamento · 6 Falar com a equipe.
3. O assistente **para e passa para a equipe** quando:
   - chega a mensagem do formulário do site (confirma o recebimento, resume área, formato, data e período, e avisa que a equipe confirma);
   - o cliente toca em "Falar com a equipe";
   - aparece urgência ou prazo (preso, flagrante, audiência, prazo, liminar, intimação, citação, penhora, despejo, urgente…), marcado como prioridade no log;
   - o cliente manda um relato longo, ou o bot não entende duas vezes seguidas;
   - o cliente manda áudio, foto ou documento;
   - **alguém da equipe responde pelo app** (webhook `smb_message_echoes`).
4. Depois da passagem, o bot fica em silêncio naquela conversa até o cliente digitar `menu` ou passar 72h sem atividade.

O bot nunca dá opinião jurídica, nunca pede documentos e avisa quando está fora do horário (seg–sex, 9h–18h, Maceió).

### Onde mexer

| O quê | Arquivo |
|---|---|
| Textos, opções do menu, palavras de urgência, regras de passagem | `app/api/whatsapp/webhook/chatbot.ts` |
| Leitura do envelope da Meta (texto, botões, lista, mídia, ecos da equipe) | `app/api/whatsapp/webhook/payload.ts` |
| Envio pela Cloud API (Meta direto ou parceiro) | `app/api/whatsapp/webhook/cloud-api.ts` |
| Estado das conversas (hash do número, sem texto) | `app/api/whatsapp/webhook/conversation-store.ts` |
| Orquestração e repetição de mensagens | `app/api/whatsapp/webhook/bot-runner.ts` |
| Testes do roteiro | `tests/chatbot.test.mjs` |

Valores, áreas, endereços e horários vêm das mesmas fontes do site (`booking.ts`, `offices.ts`, `site.ts`), então mudar lá muda no bot.

### Ligar em produção

1. Contratar um parceiro oficial da Meta (BSP / Tech Provider) que ofereça **coexistência** para números do Brasil, e confirmar com ele antes de assinar.
2. No celular do escritório, atualizar o WhatsApp Business (versão 2.24.17 ou superior) e fazer a conexão pelo fluxo do parceiro. Atenção: os aparelhos vinculados (WhatsApp Web) são desconectados nessa hora e precisam ser religados; aceitar o compartilhamento do histórico dos últimos 6 meses dentro de 24h.
3. Recursos do app que deixam de funcionar nesse número: mensagem de saudação e de ausência, respostas rápidas, etiquetas, catálogo e criação de listas de transmissão. O bot substitui saudação e ausência.
4. No servidor, configurar `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` (ou `WHATSAPP_API_URL` e `WHATSAPP_API_KEY_HEADER`, se o parceiro usar URL ou cabeçalho próprios) e por último `WHATSAPP_BOT_ENABLED=true`.
5. Assinar os campos `messages` e `smb_message_echoes` no webhook.
6. Testar com um número pessoal antes de divulgar.

### Custos (Meta)

Como é sempre o cliente quem inicia a conversa, as respostas do bot dentro da janela de 24h são gratuitas (mensagens não-template). Só há cobrança da Meta se o escritório enviar mensagens ativas (modelos), como lembretes fora da janela. O custo fixo é a mensalidade do parceiro.

### Pendências antes de ligar

- **Estado persistente.** Hoje o estado fica na memória do servidor. Se o servidor reiniciar, o bot pode voltar a responder numa conversa que a equipe assumiu, até a equipe responder de novo pelo app. Para produção, trocar por um armazenamento persistente com a mesma interface `ConversationStore` (ex.: D1, que exige ajustar `.openai/hosting.json`).
- **Aviso de prioridade à equipe.** A urgência fica no log do servidor e na própria conversa; o app em coexistência não aceita etiquetas automáticas.
- **Feriados.** `isBusinessHours` ainda não conhece feriados.
- Escolher o parceiro e confirmar a coexistência no Brasil.
