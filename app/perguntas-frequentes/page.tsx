import type { Metadata } from 'next';
import { consultationPrices } from '../agendar/booking';
import { BUSINESS_HOURS, CONTACT_EMAIL, pageMetadata } from '../lib/site';
import { WHATSAPP_DISPLAY_NUMBER } from '../lib/whatsapp';
import { FaqAccordion } from '../components/FaqAccordion';


export const metadata: Metadata = pageMetadata({
  title: 'Perguntas Frequentes',
  description: 'Valores de consulta, agendamento, atendimento presencial e on-line, reagendamento e proteção de dados.',
  path: '/perguntas-frequentes',
  socialDescription: 'Valores de consulta, agendamento e atendimento do Fôlha & Sousa Advogados.',
});

const sections: { title: string; paragraphs: string[] }[] = [
  {
    title: 'Quanto custa a consulta?',
    paragraphs: [`A consulta sem análise documental tem o valor de ${consultationPrices['Consulta sem análise documental']}. A consulta com análise documental tem o valor de ${consultationPrices['Consulta com análise documental']}. O site não realiza cobrança: a contratação é confirmada pela equipe após verificação de disponibilidade.`],
  },
  {
    title: 'Como solicito um agendamento?',
    paragraphs: ['Na página de agendamento, escolha a área, o formato e o profissional de preferência, indique uma data e informe seus dados de contato. Após o aceite dos termos, uma mensagem é preparada e você conclui o envio pelo WhatsApp oficial do escritório.'],
  },
  {
    title: 'Quem responde no WhatsApp?',
    paragraphs: ['Ao enviar a solicitação, você é atendido primeiro pelo assistente virtual do escritório, que responde dúvidas gerais (valores, horários, endereços, documentos e andamento do agendamento). O assistente não presta consultoria jurídica: quando o assunto envolve o seu caso, ele encaminha a conversa para a nossa equipe, que responde em horário comercial.'],
  },
  {
    title: 'O atendimento é presencial ou on-line?',
    paragraphs: ['Os dois. O atendimento presencial ocorre em Maceió/AL e Paulo Afonso/BA, mediante agendamento prévio. O atendimento on-line alcança todo o território nacional e clientes com interesses fora do país.'],
  },
  {
    title: 'Quais são os dias e horários de atendimento?',
    paragraphs: [`Segunda a sexta, das ${BUSINESS_HOURS.label}, no horário de Maceió. A data e o horário indicados na solicitação dependem de confirmação da equipe conforme disponibilidade.`],
  },
  {
    title: 'A solicitação pelo site já confirma minha consulta?',
    paragraphs: ['Não. O envio da solicitação não confirma agendamento nem contratação. A consulta somente é confirmada após resposta da equipe e cumprimento das condições informadas nos canais oficiais.'],
  },
  {
    title: 'Posso reagendar ou cancelar?',
    paragraphs: ['Sim. O reagendamento pode ser solicitado sem custo com aviso de ao menos 24 horas. O não comparecimento sem aviso no prazo ou atraso superior a 15 minutos poderá ser considerado ausência, conforme o Termo de Consulta Jurídica.'],
  },
  {
    title: 'Devo enviar documentos pelo site?',
    paragraphs: ['Não. Não envie documentos ou detalhes sensíveis nesta etapa. Documentos somente devem ser enviados após orientação da equipe por canal oficial.'],
  },
  {
    title: 'Quais são as áreas de atuação?',
    paragraphs: ['Direito Tributário, Direito Civil e Direito das Sucessões, Direito Administrativo, Direito Empresarial, Direito Trabalhista e Direito Público, com atuação consultiva e contenciosa.'],
  },
  {
    title: 'O resultado do meu caso é garantido?',
    paragraphs: ['Não. A advocacia é atividade de meio: nenhuma consulta ou contratação implica promessa ou garantia de resultado.'],
  },
  {
    title: 'Como meus dados pessoais são tratados?',
    paragraphs: [`Conforme a Política de Privacidade e a LGPD: os dados informados servem para contato, triagem inicial e agendamento. Para dúvidas ou solicitações sobre dados pessoais, utilize ${CONTACT_EMAIL} ou ${WHATSAPP_DISPLAY_NUMBER}.`],
  },
  {
    title: 'Vocês atendem em quais cidades?',
    paragraphs: ['Presencialmente em Maceió/AL e em Paulo Afonso/BA, e on-line em todo o Brasil e para clientes no exterior. Consulte a seção de contato para endereços e mapas.'],
  },
  {
    title: 'Como falo com a equipe antes de agendar?',
    paragraphs: [`Pelo WhatsApp ou telefone ${WHATSAPP_DISPLAY_NUMBER} e pelo e-mail ${CONTACT_EMAIL}, de segunda a sexta, das ${BUSINESS_HOURS.label}.`],
  },
];

const faqData = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: sections.map((section) => ({
    '@type': 'Question',
    name: section.title,
    acceptedAnswer: { '@type': 'Answer', text: section.paragraphs.join(' ') },
  })),
};

export default function FaqPage() {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqData) }}
      />
      <FaqAccordion
        intro="Respostas diretas sobre valores, agendamento, atendimento e proteção de dados. Para situações específicas, solicite uma consulta."
        sections={sections}
      />
    </>
  );
}
