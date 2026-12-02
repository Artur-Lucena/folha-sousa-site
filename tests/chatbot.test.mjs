import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANSWERS,
  HUMAN_SILENCE_MS,
  MENU_OPTIONS,
  buildMenuList,
  decide,
  isBookingMessage,
  isUrgent,
} from '../app/api/whatsapp/webhook/chatbot.ts';
import { runChatbot } from '../app/api/whatsapp/webhook/bot-runner.ts';
import { readCloudApiConfig } from '../app/api/whatsapp/webhook/cloud-api.ts';
import { MemoryConversationStore, contactKey } from '../app/api/whatsapp/webhook/conversation-store.ts';
import { readMetaNotification } from '../app/api/whatsapp/webhook/payload.ts';
import { consultationPrices } from '../app/agendar/booking.ts';

// Terça-feira, 10h em Maceió (13h UTC) e sábado à noite.
const OPEN = new Date('2026-12-01T13:00:00Z');
const CLOSED = new Date('2026-12-05T23:00:00Z');

const bodyOf = (message) =>
  message.text?.body ?? message.interactive?.body?.text ?? '';

const BOOKING_TEXT = [
  'Olá, gostaria de solicitar um agendamento com o Fôlha & Sousa Advogados.', '',
  'Área: Direito Trabalhista', 'Consulta: Consulta sem análise documental — R$ 350,00',
  'Profissional: Primeiro profissional disponível', 'Formato: On-line',
  'Data preferida: 10/12/2026', 'Período: Manhã · 9h às 12h', '',
  'Nome: Maria Souza', 'Telefone: 82 99999-0000', 'E-mail: maria@exemplo.com.br',
].join('\n');

test('primeiro contato recebe boas-vindas com o menu em lista', () => {
  const { replies, state, handoff } = decide({ kind: 'text', text: 'Oi' }, undefined, OPEN);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].interactive.type, 'list');
  assert.match(bodyOf(replies[0]), /assistente virtual/);
  assert.match(bodyOf(replies[0]), /Não envie documentos/);
  assert.equal(state.mode, 'bot');
  assert.equal(handoff, undefined);
});

test('menu respeita os limites da Cloud API (10 itens, 24 e 72 caracteres)', () => {
  const rows = buildMenuList('x').interactive.action.sections[0].rows;
  assert.ok(rows.length <= 10);
  for (const row of rows) {
    assert.ok(row.title.length <= 24, row.title);
    assert.ok(row.description.length <= 72, row.description);
  }
  assert.ok(buildMenuList('x').interactive.action.button.length <= 20);
});

test('fora do horário, as boas-vindas avisam quando a equipe volta', () => {
  const { replies } = decide({ kind: 'text', text: 'Boa noite' }, undefined, CLOSED);
  assert.match(bodyOf(replies[0]), /fora do horário/);
});

test('cada opção informativa responde com botões de voltar e falar com a equipe', () => {
  for (const option of MENU_OPTIONS.filter((item) => item.id !== 'humano')) {
    const { replies, state } = decide({ kind: 'choice', id: option.id }, undefined, OPEN);
    assert.equal(replies[0].interactive.type, 'button', option.id);
    assert.ok(bodyOf(replies[0]).length <= 1024, `${option.id} passa de 1024 caracteres`);
    const ids = replies[0].interactive.action.buttons.map((button) => button.reply.id);
    assert.deepEqual(ids, ['menu', 'humano']);
    assert.equal(state.mode, 'bot');
  }
});

test('valores vêm da mesma fonte do site', () => {
  for (const price of Object.values(consultationPrices)) assert.match(ANSWERS.valores(), new RegExp(price.replace(/[$.,]/g, '\\$&')));
});

test('números e palavras-chave levam à opção certa', () => {
  const state = { mode: 'bot', strikes: 0, updatedAt: OPEN.getTime() };
  assert.match(bodyOf(decide({ kind: 'text', text: '1' }, state, OPEN).replies[0]), /R\$ 350,00/);
  assert.match(bodyOf(decide({ kind: 'text', text: 'Qual o endereço?' }, state, OPEN).replies[0]), /Paulo Afonso/);
  assert.match(bodyOf(decide({ kind: 'text', text: 'quanto custa a consulta' }, state, OPEN).replies[0]), /R\$ 500,00/);
});

test('mensagem do formulário do site confirma o pedido e passa para a equipe', () => {
  assert.ok(isBookingMessage(BOOKING_TEXT));
  const { replies, state, handoff } = decide({ kind: 'text', text: BOOKING_TEXT }, undefined, OPEN);
  const body = bodyOf(replies[0]);
  assert.match(body, /Recebemos seu pedido de agendamento, Maria/);
  assert.match(body, /Área: Direito Trabalhista/);
  assert.match(body, /Data preferida: 10\/12\/2026/);
  assert.match(body, /não confirma a consulta/);
  assert.doesNotMatch(body, /maria@exemplo/, 'não repete e-mail nem telefone');
  assert.equal(state.mode, 'human');
  assert.deepEqual(handoff, { reason: 'agendamento', priority: false });
});

test('"Falar com a equipe" passa para humano e o bot se cala depois', () => {
  const first = decide({ kind: 'choice', id: 'humano' }, undefined, OPEN);
  assert.equal(first.state.mode, 'human');
  assert.equal(first.handoff.reason, 'pedido');
  const later = decide({ kind: 'text', text: 'Quanto custa?' }, first.state, new Date(OPEN.getTime() + 60_000));
  assert.deepEqual(later.replies, []);
  assert.equal(later.state.mode, 'human');
});

test('em silêncio, "menu" reativa o bot', () => {
  const human = { mode: 'human', strikes: 0, updatedAt: OPEN.getTime() };
  const { replies, state } = decide({ kind: 'text', text: 'Menu' }, human, OPEN);
  assert.equal(replies[0].interactive.type, 'list');
  assert.equal(state.mode, 'bot');
});

test('o silêncio expira depois de 72h sem atividade', () => {
  const human = { mode: 'human', strikes: 0, updatedAt: OPEN.getTime() - HUMAN_SILENCE_MS - 1 };
  assert.equal(decide({ kind: 'text', text: 'oi' }, human, OPEN).replies.length, 1);
});

test('urgências vão direto para a equipe, com prioridade', () => {
  for (const text of ['Meu filho foi preso', 'tenho audiência amanhã', 'O prazo acaba hoje', 'recebi uma intimação']) {
    assert.ok(isUrgent(text), text);
    const { handoff, state } = decide({ kind: 'text', text }, undefined, OPEN);
    assert.deepEqual(handoff, { reason: 'urgente', priority: true }, text);
    assert.equal(state.mode, 'human');
  }
  assert.equal(isUrgent('Atendimento presencial'), false);
});

test('relato longo do caso passa para a equipe', () => {
  const text = 'Trabalhei por cinco anos numa empresa e fui demitido sem receber as verbas rescisórias, '.repeat(3);
  assert.equal(decide({ kind: 'text', text }, undefined, OPEN).handoff.reason, 'relato');
});

test('não entendeu: tenta uma vez, na segunda passa para a equipe', () => {
  const state = { mode: 'bot', strikes: 0, updatedAt: OPEN.getTime() };
  const first = decide({ kind: 'text', text: 'meu vizinho construiu um muro' }, state, OPEN);
  assert.match(bodyOf(first.replies[0]), /não entendi/);
  assert.equal(first.state.strikes, 1);
  const second = decide({ kind: 'text', text: 'e agora o que faço' }, first.state, OPEN);
  assert.equal(second.handoff.reason, 'relato');
});

test('arquivos e áudios vão para a equipe', () => {
  const { handoff, replies } = decide({ kind: 'media' }, undefined, OPEN);
  assert.equal(handoff.reason, 'midia');
  assert.match(bodyOf(replies[0]), /não envie outros documentos/);
});

test('nenhuma resposta do bot dá opinião jurídica nem pede documentos', () => {
  const inputs = [
    ...MENU_OPTIONS.map((option) => ({ kind: 'choice', id: option.id })),
    { kind: 'text', text: 'oi' }, { kind: 'text', text: BOOKING_TEXT }, { kind: 'media' },
  ];
  for (const input of inputs) {
    for (const reply of decide(input, undefined, OPEN).replies) {
      assert.doesNotMatch(bodyOf(reply), /(envie|mande) (seus|os|o) documentos?/i);
    }
  }
});

test('payload: lê texto, botões, listas, mídia e respostas da equipe pelo app', () => {
  const notification = readMetaNotification({
    object: 'whatsapp_business_account',
    entry: [{
      changes: [
        {
          field: 'messages',
          value: {
            messages: [
              { from: '5582999990001', id: 'm1', type: 'text', text: { body: 'Oi' } },
              { from: '5582999990002', id: 'm2', type: 'interactive', interactive: { type: 'list_reply', list_reply: { id: 'valores', title: 'Valores' } } },
              { from: '5582999990003', id: 'm3', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'menu', title: 'Ver o menu' } } },
              { from: '5582999990004', id: 'm4', type: 'audio', audio: { id: 'a1' } },
              { from: '5582999990005', id: 'm5', type: 'reaction', reaction: { emoji: '👍' } },
            ],
          },
        },
        {
          field: 'smb_message_echoes',
          value: { message_echoes: [{ from: '5582994104373', to: '5582999990009', id: 'e1', type: 'text', text: { body: 'Olá, aqui é a equipe' } }] },
        },
      ],
    }],
  });
  assert.equal(notification.messages.length, 1);
  assert.deepEqual(notification.inbound.map((item) => item.input), [
    { kind: 'text', text: 'Oi' },
    { kind: 'choice', id: 'valores' },
    { kind: 'choice', id: 'menu' },
    { kind: 'media' },
  ]);
  assert.deepEqual(notification.humanReplies, ['5582999990009']);
});

test('config: Meta direto usa Bearer e o Phone Number ID; parceiro usa URL e cabeçalho próprios', () => {
  assert.equal(readCloudApiConfig({}), null);
  assert.equal(readCloudApiConfig({ WHATSAPP_ACCESS_TOKEN: 't' }), null);
  const meta = readCloudApiConfig({ WHATSAPP_ACCESS_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '123' });
  assert.equal(meta.url, 'https://graph.facebook.com/v22.0/123/messages');
  assert.equal(meta.headers.authorization, 'Bearer t');
  const partner = readCloudApiConfig({ WHATSAPP_ACCESS_TOKEN: 'k', WHATSAPP_API_URL: 'https://parceiro.example/messages', WHATSAPP_API_KEY_HEADER: 'D360-API-KEY' });
  assert.equal(partner.url, 'https://parceiro.example/messages');
  assert.equal(partner.headers['D360-API-KEY'], 'k');
  assert.equal(partner.headers.authorization, undefined);
});

test('store guarda só hash do número e ignora mensagens repetidas', async () => {
  const store = new MemoryConversationStore(() => OPEN.getTime());
  await store.set('5582999990001', { mode: 'bot', strikes: 0, updatedAt: OPEN.getTime() });
  assert.equal(contactKey('+55 82 99999-0001'), contactKey('5582999990001'));
  assert.ok(!JSON.stringify([...store['states'].keys()]).includes('5582999990001'));
  assert.equal(await store.markProcessed('m1'), true);
  assert.equal(await store.markProcessed('m1'), false);
});

function fakeFetch() {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response('{}', { status: 200 });
  };
  return { calls, impl };
}

const config = { url: 'https://graph.example/messages', headers: { authorization: 'Bearer t' } };

test('runner: responde, não repete mensagem reenviada pela Meta e se cala após a equipe responder', async () => {
  const store = new MemoryConversationStore(() => OPEN.getTime());
  const { calls, impl } = fakeFetch();
  const deps = { store, config, now: () => OPEN, fetchImpl: impl };
  const customer = '5582999990001';
  const inbound = (id, text) => ({ messages: [], inbound: [{ from: customer, messageId: id, input: { kind: 'text', text } }], humanReplies: [], statuses: 0 });

  const first = await runChatbot(inbound('m1', 'Oi'), deps);
  assert.equal(first.replied, 1);
  assert.equal(calls[0].body.to, customer);
  assert.equal(calls[0].body.messaging_product, 'whatsapp');

  await runChatbot(inbound('m1', 'Oi'), deps);
  assert.equal(calls.length, 1, 'mensagem repetida não gera nova resposta');

  await runChatbot({ messages: [], inbound: [], humanReplies: [customer], statuses: 0 }, deps);
  const after = await runChatbot(inbound('m2', 'Quanto custa?'), deps);
  assert.equal(after.silenced, 1);
  assert.equal(calls.length, 1, 'bot fica quieto depois que a equipe respondeu pelo app');
});

test('runner: falha de envio é contada sem lançar erro', async () => {
  const store = new MemoryConversationStore(() => OPEN.getTime());
  const failing = async () => new Response('{}', { status: 401 });
  const events = [];
  const summary = await runChatbot(
    { messages: [], inbound: [{ from: '1', messageId: 'x', input: { kind: 'text', text: 'oi' } }], humanReplies: [], statuses: 0 },
    { store, config, now: () => OPEN, fetchImpl: failing, log: (event, detail) => events.push([event, detail]) },
  );
  assert.equal(summary.failures, 1);
  assert.deepEqual(events, [['send_failed', { status: 401 }]]);
});
