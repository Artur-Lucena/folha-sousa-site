import Image from 'next/image';
import Link from 'next/link';
import { Fragment } from 'react';
import { offices } from '../lib/offices';
import { CONTACT_EMAIL, SITE_NAME, SOCIAL_LINKS } from '../lib/site';
import { WHATSAPP_BASE_URL, buildWhatsAppLink, WHATSAPP_GENERIC_MESSAGE } from '../lib/whatsapp';
import { WhatsAppIcon } from './WhatsAppIcon';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <Image src="/assets/logo-white.webp" alt="Fôlha & Sousa Advogados" width={199} height={50} />
          <p>Soluções jurídicas estratégicas para pessoas e empresas.</p>
          <p className="footer-address">
            {offices.map((office, index) => (
              <Fragment key={office.id}>
                {index > 0 && <br />}
                {office.city} · {office.street}, {office.room}
              </Fragment>
            ))}
          </p>
        </div>
        <div>
          <p className="footer-label">Navegue</p>
          <Link href="/#atuacao">Áreas de atuação</Link>
          <Link href="/#escritorio">O escritório</Link>
          <Link href="/#equipe">Equipe</Link>
          <Link href="/agendar">Agendar consulta</Link>
          <Link href="/perguntas-frequentes">Perguntas frequentes</Link>
        </div>
        <div>
          <p className="footer-label">Informações</p>
          <Link href="/politicas-de-privacidade">Política de privacidade</Link>
          <Link href="/termo-de-consulta-juridica">Termo de consulta jurídica</Link>
          <Link href="/termos-de-uso">Termos de uso</Link>
        </div>
        <div>
          <p className="footer-label">Conecte-se</p>
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>
          <a href={WHATSAPP_BASE_URL} target="_blank" rel="noopener noreferrer">WhatsApp ↗</a>
          <a href={SOCIAL_LINKS.instagram} target="_blank" rel="noopener noreferrer">Instagram ↗</a>
          <a href={SOCIAL_LINKS.facebook} target="_blank" rel="noopener noreferrer">Facebook ↗</a>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© {new Date().getFullYear()} {SITE_NAME}. Todos os direitos reservados.</span>
        <span>Publicidade de caráter exclusivamente informativo.</span>
      </div>
      <a
        className="whatsapp-float"
        href={buildWhatsAppLink(WHATSAPP_GENERIC_MESSAGE)}
        target="_blank"
        rel="noopener noreferrer"
      >
        <b className="whatsapp-float-icon"><WhatsAppIcon size={22} /></b>
        <span className="whatsapp-float-text"><small>Atendimento</small>Fale no WhatsApp<span className="sr-only"> com o Fôlha &amp; Sousa (abre em nova aba)</span></span>
      </a>
    </footer>
  );
}
