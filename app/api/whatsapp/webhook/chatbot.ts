/**
 * Roteiro do assistente virtual do Fôlha & Sousa no WhatsApp.
 *
 * Função pura: recebe o que o cliente mandou e o estado da conversa, e
 * devolve as respostas e o novo estado. Não envia nada e não guarda nada;
 * quem faz isso é a rota do webhook.
 *
 * Regras do escritório:
 * - o bot só responde dúvidas gerais (valores, áreas, endereços, horários,
 *   como funciona a consulta, andamento do pedido feito no site);
 * - nunca dá opinião jurídica e nunca pede documentos;
 * - para em certos pontos e passa a conversa para a equipe humana
 *   ("handoff"); a partir daí fica em silêncio até o cliente digitar
 *   "menu" ou a conversa ficar parada por `HUMAN_SILENCE_MS`.
 *
 * Para mudar textos ou opções do menu, edite este arquivo.
 */

import { areas, consultationPrices } from '../../../agendar/booking.ts';
import { formatOfficeAddress, offices } from '../../../lib/offices.ts';
import { BUSINESS_HOURS, SITE_URL } from '../../../lib/site.ts';
import { buildInteractiveButtons, CHATBOT_MENU, isBusinessHours } from '../../../lib/whatsapp.ts';

/** O que chegou do cliente, já interpretado a partir do envelope da Meta. */
export type BotInput =
  | { kind: 'text'; text: string }
  /** Toque em botão ou item de lista (o `id` é o que o bot enviou). */
  | { kind: 'choice'; id: string }
  /** Áudio, imagem, documento, vídeo, localização, contato etc. */
  | { kind: 'media' };

export type ConversationState = {
  /** `bot`: o assistente responde. `human`: a equipe assumiu, o bot fica quieto. */
  mode: 'bot' | 'human';
  /** Quantas mensagens seguidas o bot não entendeu. */
  strikes: number;
  /** Última atividade (ms desde 1970). */
  updatedAt: number;
};

export type HandoffReason = 'agendamento' | 'pedido' | 'urgente' | 'relato' | 'midia';

/** Corpo de mensagem da Cloud API, sem o destinatário (`to`). */
export type OutgoingMessage = Record<string, unknown>;

export type BotDecision = {
  replies: OutgoingMessage[];
  state: ConversationState;
  handoff?: { reason: HandoffReason; priority: boolean };
};

/** Depois de passar para a equipe, o bot fica quieto por até 72h sem atividade. */
export const HUMAN_SILENCE_MS = 72 * 60 * 60 * 1000;

/** Textos com mais caracteres que isso são tratados como relato do caso. */
const LONG_TEXT = 160;

/** Prefixo da mensagem gerada pelo formulário de /agendar (ver `booking.ts`). */
const BOOKING_OPENING = 'olá, gostaria de solicitar um agendamento';

export const MENU_OPTIONS = [
  { id: 'valores', title: 'Valores da consulta', description: 'Quanto custa e como é cobrada' },
  { id: 'areas', title: 'Áreas de atuação', description: 'Em que assuntos o escritório atua' },
  { id: 'unidades', title: 'Endereços e horários', description: 'Maceió, Paulo Afonso e on-line' },
  { id: 'como_funciona', title: 'Como funciona', description: 'Consulta, reagendamento e documentos' },
  { id: 'agendamento', title: 'Meu agendamento', description: 'Pedido feito pelo site' },
  { id: 'humano', title: 'Falar com a equipe', description: 'Para tratar do seu caso' },
] as const;

export type MenuOptionId = (typeof MENU_OPTIONS)[number]['id'];

const AFTER_ANSWER_BUTTONS = [
  { id: 'menu', title: 'Ver o menu' },
  { id: 'humano', title: 'Falar com a equipe' },
] as const;

/** Palavras que indicam prazo, prisão ou urgência: vão direto para a equipe. */
const URGENT_PATTERNS = [
  /\bpres[oa]s?\b/, /\bprisao\b/, /\bflagrante\b/, /\bdelegacia\b/, /\bmandado\b/,
  /\baudiencia\b/, /\bprazo\b/, /\bliminar\b/, /\burgen/, /\bintimad[oa]\b/, /\bintimacao\b/,
  /\bcitad[oa]\b/, /\bcitacao\b/, /\bpenhora\b/, /\bbloquei/, /\bdespejo\b/, /\bemergenc/,
];

const KEYWORD_ROUTES: [RegExp, MenuOptionId][] = [
  [/\b(falar|atendente|humano|pessoa|advogad[oa]|equipe|doutor|doutora|dr|dra)\b/, 'humano'],
  [/\b(valor|valores|preco|precos|quanto custa|custa|honorario|honorarios)\b/, 'valores'],
  [/\b(endereco|enderecos|onde fica|onde ficam|localizacao|horario|horarios|funcionamento)\b/, 'unidades'],
  [/\b(area|areas|atuacao|atuam|especialidade)\b/, 'areas'],
  [/\b(agendamento|agendar|agendei|marcar|meu pedido|reagendar|cancelar|remarcar)\b/, 'agendamento'],
  [/\b(como funciona|documento|documentos|online|on-line|presencial)\b/, 'como_funciona'],
];

const GREETING = /^(oi+|ola|bom dia|boa tarde|boa noite|e ai|opa|hello|hi|inicio|comecar|ajuda)\b/;

/** Minúsculas, sem acentos e com espaços simples. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isBookingMessage(text: string): boolean {
  const lower = text.trim().toLowerCase();
  return lower.startsWith(BOOKING_OPENING) || (/^área:/m.test(lower) && /^data preferida:/m.test(lower));
}

export function isUrgent(text: string): boolean {
  const value = normalize(text);
  return URGENT_PATTERNS.some((pattern) => pattern.test(value));
}

function textMessage(body: string): OutgoingMessage {
  return { messaging_product: 'whatsapp', type: 'text', text: { body, preview_url: false } };
}

function answerWithButtons(body: string): OutgoingMessage {
  return buildInteractiveButtons(body, AFTER_ANSWER_BUTTONS);
}

/** Lista interativa da Cloud API (até 10 itens; título de 24 e descrição de 72 caracteres). */
export function buildMenuList(bodyText: string): OutgoingMessage {
  return {
    messaging_product: 'whatsapp',
    type: 'interactive',
    interactive: {
      type: 'list',
      body: { text: bodyText },
      action: {
        button: 'Ver opções',
        sections: [{
          title: 'Como posso ajudar?',
          rows: MENU_OPTIONS.map(({ id, title, description }) => ({
            id,
            title: title.slice(0, 24),
            description: description.slice(0, 72),
          })),
        }],
      },
    },
  };
}

function hoursNote(now: Date): string {
  return isBusinessHours(now)
    ? 'A equipe responde por aqui dentro do horário de atendimento.'
    : `Agora estamos fora do horário de atendimento (${CHATBOT_MENU.businessHours.replace(/\.$/, '')}). A equipe responde no próximo dia útil.`;
}

function welcome(now: Date): OutgoingMessage {
  const parts = [
    'Olá! Sou o assistente virtual do Fôlha & Sousa Advogados.',
    'Posso adiantar dúvidas gerais. Assuntos do seu caso ficam com a nossa equipe de advogados.',
    CHATBOT_MENU.disclaimer,
  ];
  if (!isBusinessHours(now)) parts.push(hoursNote(now));
  parts.push('Toque em "Ver opções" ou digite o número: 1 Valores · 2 Áreas · 3 Endereços e horários · 4 Como funciona · 5 Meu agendamento · 6 Falar com a equipe.');
  return buildMenuList(parts.join('\n\n'));
}

function menuAgain(): OutgoingMessage {
  return buildMenuList('Escolha uma opção em "Ver opções" ou digite o número de 1 a 6.');
}

export const ANSWERS: Record<Exclude<MenuOptionId, 'humano'>, () => string> = {
  valores: () => {
    const [[withoutDocs, priceWithout], [withDocs, priceWith]] = Object.entries(consultationPrices);
    return [
      `• ${withoutDocs}: ${priceWithout}`,
      `• ${withDocs}: ${priceWith}`,
      '',
      'O valor é confirmado pela equipe junto com a data e o horário. Nenhuma cobrança é feita pelo site.',
      `Para pedir um horário: ${SITE_URL}/agendar`,
    ].join('\n');
  },
  areas: () => [
    'Atuamos de forma consultiva e em processos nestas áreas:',
    ...areas.filter((area) => area !== 'Orientação jurídica inicial').map((area) => `• ${area}`),
    '',
    'Não sabe em qual área seu caso se encaixa? Peça uma orientação jurídica inicial.',
  ].join('\n'),
  unidades: () => [
    ...offices.map((office) => `📍 ${office.city}/${office.state}: ${formatOfficeAddress(office)}\nMapa: ${office.mapUrl}`),
    '💻 On-line: todo o Brasil e clientes no exterior.',
    '',
    `Horário: segunda a sexta, das ${BUSINESS_HOURS.label} (horário de Maceió). Atendimento presencial só com agendamento.`,
  ].join('\n\n'),
  como_funciona: () => [
    '• A consulta pode ser on-line ou presencial, em Maceió ou Paulo Afonso.',
    '• O pedido feito pelo site não confirma a consulta: a equipe confirma data, horário e valor por aqui.',
    '• Reagendar é gratuito com pelo menos 24h de aviso.',
    '• Não envie documentos nem detalhes do caso antes de a equipe orientar.',
    '• A advocacia não promete resultado: nenhuma consulta garante o desfecho do caso.',
    '',
    `Termo de consulta: ${SITE_URL}/termo-de-consulta-juridica`,
  ].join('\n'),
  agendamento: () => [
    'Se você enviou o pedido pelo site, ele já está com a nossa equipe, que confirma a data e o horário por aqui.',
    'Ainda não pediu? É rápido:',
    `${SITE_URL}/agendar`,
    '',
    'Para reagendar, cancelar ou saber do seu pedido, toque em "Falar com a equipe".',
  ].join('\n'),
};

function readBookingField(text: string, label: string): string {
  const line = text.split('\n').find((row) => row.trim().toLowerCase().startsWith(`${label.toLowerCase()}:`));
  return line ? line.slice(line.indexOf(':') + 1).trim() : '';
}

function bookingConfirmation(text: string, now: Date): OutgoingMessage {
  const name = readBookingField(text, 'Nome').split(' ')[0];
  const summary = [
    ['Área', readBookingField(text, 'Área')],
    ['Formato', readBookingField(text, 'Formato')],
    ['Data preferida', readBookingField(text, 'Data preferida')],
    ['Período', readBookingField(text, 'Período')],
  ].filter(([, value]) => value).map(([label, value]) => `• ${label}: ${value}`);
  return textMessage([
    `Recebemos seu pedido de agendamento${name ? `, ${name}` : ''}! ✅`,
    ...(summary.length ? ['', ...summary, ''] : []),
    'A equipe vai conferir a disponibilidade e confirmar o horário por aqui. O pedido ainda não confirma a consulta.',
    hoursNote(now),
    'Por favor, não envie documentos até a equipe orientar.',
  ].join('\n'));
}

function handoffMessage(reason: HandoffReason, now: Date): OutgoingMessage {
  const opening: Record<Exclude<HandoffReason, 'agendamento'>, string> = {
    pedido: 'Certo! Sua conversa segue agora com a nossa equipe.',
    urgente: 'Entendi que pode haver urgência ou prazo. Sua conversa segue agora com a nossa equipe, com prioridade.',
    relato: 'Obrigado por explicar. Como é um assunto do seu caso, ele precisa da análise de um advogado, e a conversa segue agora com a nossa equipe.',
    midia: 'Recebemos seu arquivo. A nossa equipe vai avaliar e orientar por aqui.',
  };
  const tips: Record<Exclude<HandoffReason, 'agendamento'>, string> = {
    pedido: 'Se quiser, adiante em poucas palavras do que se trata, sem enviar documentos.',
    urgente: 'Se houver audiência ou prazo, escreva a data na próxima mensagem.',
    relato: 'Não é preciso repetir nada: a equipe vai ler o que você escreveu.',
    midia: 'Por segurança, não envie outros documentos até a equipe orientar.',
  };
  if (reason === 'agendamento') throw new Error('use bookingConfirmation');
  return textMessage([opening[reason], hoursNote(now), tips[reason], 'Para voltar ao menu automático, digite menu.'].join('\n\n'));
}

const NUMBERED: Record<string, MenuOptionId> = Object.fromEntries(
  MENU_OPTIONS.map((option, index) => [String(index + 1), option.id]),
);

function routeText(value: string): MenuOptionId | 'menu' | null {
  if (value === 'menu' || value === 'voltar' || value === '0') return 'menu';
  const number = value.match(/^(\d)\s*[.)-]?$/)?.[1];
  if (number && NUMBERED[number]) return NUMBERED[number];
  for (const [pattern, route] of KEYWORD_ROUTES) if (pattern.test(value)) return route;
  return null;
}

function isMenuOption(id: string): id is MenuOptionId {
  return MENU_OPTIONS.some((option) => option.id === id);
}

/**
 * Decide o que responder. `state` é `undefined` no primeiro contato ou
 * depois que o estado expirou.
 */
export function decide(input: BotInput, state: ConversationState | undefined, now = new Date()): BotDecision {
  const at = now.getTime();
  const silenced = state?.mode === 'human' && at - state.updatedAt < HUMAN_SILENCE_MS;
  const bot = (strikes = 0): ConversationState => ({ mode: 'bot', strikes, updatedAt: at });
  const human: ConversationState = { mode: 'human', strikes: 0, updatedAt: at };
  const handoff = (reason: HandoffReason, priority = false): BotDecision => ({
    replies: [handoffMessage(reason, now)],
    state: human,
    handoff: { reason, priority },
  });
  const answer = (route: MenuOptionId | 'menu', isFirst: boolean): BotDecision => {
    if (route === 'menu') return { replies: [isFirst ? welcome(now) : menuAgain()], state: bot() };
    if (route === 'humano') return handoff('pedido');
    return { replies: [answerWithButtons(ANSWERS[route]())], state: bot() };
  };

  // Equipe assumiu: só sai do silêncio se o cliente pedir o menu.
  if (silenced) {
    if (input.kind === 'text' && routeText(normalize(input.text)) === 'menu') return answer('menu', false);
    if (input.kind === 'choice' && input.id === 'menu') return answer('menu', false);
    return { replies: [], state: human };
  }

  const isFirst = !state;

  if (input.kind === 'media') return handoff('midia');

  if (input.kind === 'choice') {
    if (input.id === 'menu') return answer('menu', false);
    if (isMenuOption(input.id)) return answer(input.id, false);
    return answer('menu', isFirst);
  }

  const raw = input.text;
  if (isBookingMessage(raw)) {
    return {
      replies: [bookingConfirmation(raw, now)],
      state: human,
      handoff: { reason: 'agendamento', priority: false },
    };
  }

  if (isUrgent(raw)) return handoff('urgente', true);

  const value = normalize(raw);
  if (value.length > LONG_TEXT) return handoff('relato');

  const route = routeText(value);
  if (route) return answer(route, isFirst && route === 'menu');

  // Primeiro contato, saudação ou a mensagem padrão do botão do site: menu.
  if (isFirst || GREETING.test(value) || value.startsWith('ola, gostaria de atendimento')) {
    return answer('menu', true);
  }

  // Não entendeu: tenta uma vez; na segunda, é provável que seja o relato do caso.
  const strikes = state?.strikes ?? 0;
  if (strikes >= 1) return handoff('relato');
  return {
    replies: [buildMenuList('Desculpe, não entendi. Escolha uma opção em "Ver opções" ou digite o número de 1 a 6. Para tratar do seu caso, digite 6.')],
    state: bot(strikes + 1),
  };
}
