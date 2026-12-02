import type { Metadata } from 'next';
import { BUSINESS_HOURS, pageMetadata } from '../lib/site';
import { BookingForm } from './BookingForm';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { Reveal, Stagger, StaggerItem } from '../components/Reveal';
import { getTodayInMaceio, resolveBookingPreferences } from './booking';

export const metadata: Metadata = pageMetadata({
  title: 'Agendar Consulta',
  description: 'Solicite uma consulta jurídica presencial em Maceió ou Paulo Afonso, ou on-line, com o Fôlha & Sousa Advogados.',
  path: '/agendar',
  socialDescription: 'Solicite uma consulta jurídica presencial em Maceió ou Paulo Afonso, ou on-line.',
});

type BookingPageProps = {
  searchParams: Promise<{
    profissional?: string | string[];
    area?: string | string[];
    unidade?: string | string[];
  }>;
};

export default async function BookingPage({ searchParams }: BookingPageProps) {
  const preferences = resolveBookingPreferences(await searchParams);

  return (
    <>
      <Header />
      <main className="booking-page" id="main-content" tabIndex={-1}>
        <section className="booking-hero">
          <Reveal className="booking-heading">
            <p className="eyebrow">Atendimento jurídico</p>
            <h1>Solicite sua consulta.</h1>
            <p>Escolha o atendimento e indique sua preferência de horário. Nossa equipe confirma os detalhes pelo WhatsApp.</p>
            <div className="booking-badges"><span>Presencial ou on-line</span><span>Segunda a sexta · {BUSINESS_HOURS.label}</span></div>
          </Reveal>
          <Stagger as="ol" className="booking-steps" label="Como funciona a solicitação de consulta">
            <StaggerItem as="li" hoverLift={false}><span>01</span><div><strong>Escolha o atendimento</strong><small>Área, formato e profissional de preferência.</small></div></StaggerItem>
            <StaggerItem as="li" hoverLift={false}><span>02</span><div><strong>Indique uma data</strong><small>A equipe confirma o melhor horário disponível.</small></div></StaggerItem>
            <StaggerItem as="li" hoverLift={false}><span>03</span><div><strong>Continue no WhatsApp</strong><small>A mensagem chega pronta. O assistente tira dúvidas iniciais e a equipe confirma.</small></div></StaggerItem>
          </Stagger>
        </section>
        <BookingForm key={JSON.stringify(preferences)} {...preferences} minDate={getTodayInMaceio()} />
        <Reveal className="booking-note">
          <h2>O que acontece depois</h2>
          <ol>
            <li><strong>Resposta imediata.</strong> No WhatsApp, nosso assistente virtual recebe o pedido e esclarece dúvidas gerais, como valores, endereços e documentos.</li>
            <li><strong>Confirmação humana.</strong> Nossa equipe confere a disponibilidade e confirma data, horário e valor. Questões sobre o seu caso são tratadas sempre por um advogado.</li>
            <li><strong>Sem cobrança pelo site.</strong> Nenhum pagamento é realizado aqui; a contratação segue pelos canais oficiais do escritório.</li>
            <li><strong>Sigilo desde o início.</strong> Não envie documentos agora; eles só serão solicitados após orientação da equipe.</li>
          </ol>
        </Reveal>
      </main>
      <Footer />
    </>
  );
}
