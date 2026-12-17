const button = document.querySelector('.checkout-button');
const status = document.querySelector('.checkout-status');

const campaignValues = {
  utm_source: ['instagram', 'whatsapp', 'sms', 'facebook', 'google'],
  utm_medium: ['organic_social', 'messaging', 'sms', 'paid_social', 'cpc'],
  utm_campaign: ['teste_gratis', 'montenegro'],
  utm_content: ['bio', 'stories', 'mensagem', 'lote_validacao', 'anuncio'],
};

const landing = new URL(window.location.href || 'https://empreenda.meisemerros.com.br/');
const referralCode = landing.searchParams.get('ref');
const validReferral = /^[vi][0-9a-f]{32}$/.test(referralCode || '');
const tracking = new URLSearchParams();
let campaignReturn = new URLSearchParams();
try {
  const key = 'trial-campaign-return';
  if (!validReferral) {
    campaignReturn = new URLSearchParams(window.sessionStorage.getItem(key) || '');
    window.sessionStorage.removeItem(key);
  }
} catch { /* The visit works with storage disabled. */ }
for (const [key, values] of Object.entries(campaignValues)) {
  const value = landing.searchParams.get(key) ?? campaignReturn.get(key);
  if (values.includes(value)) tracking.set(key, value);
}
function withCampaign(href) {
  const target = new URL(href);
  for (const [key, value] of tracking) target.searchParams.set(key, value);
  return target.href;
}
const loginHref = withCampaign('https://app.meisemerros.com.br/?login=1');
const appEntries = document.querySelectorAll?.('[data-app-entry]') || [];
for (const link of appEntries) link.href = loginHref;

if (validReferral) {
  try {
    if (tracking.size) window.sessionStorage.setItem('trial-campaign-return', tracking.toString());
    else window.sessionStorage.removeItem('trial-campaign-return');
  } catch { /* Referral capture does not depend on campaign context. */ }
  window.location.replace('https://app.meisemerros.com.br/api/referrals/capture?ref=' + encodeURIComponent(referralCode));
}

const trialOffer = document.querySelector('#teste-gratis');
if (trialOffer && !validReferral) {
  const showTrial = (available, days, revision) => {
    const show = available === true && Number.isSafeInteger(revision) && revision > 0 && [7, 15, 30].includes(days);
    trialOffer.hidden = !show;
    for (const link of appEntries) {
      const label = link.querySelector('[data-app-entry-label]');
      if (label) label.textContent = show ? `Testar grátis por ${days} dias` : 'Acessar o app';
    }
    if (show) document.querySelectorAll?.('[data-trial-days]')?.forEach(node => { node.textContent = String(days); });
  };
  let revision = 0;
  const refreshTrial = async () => {
    const request = ++revision;
    try {
      const response = await fetch('https://app.meisemerros.com.br/api/referrals/bind', { credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!response.ok) throw Error('offer');
      const hint = await response.json();
      if (request !== revision) return;
      if (hint.referralPresent === true) {
        showTrial(hint.trialAvailable, hint.durationDays, hint.revision);
        return;
      }
      if (hint.referralPresent !== false) throw Error('invalid_offer');
      const publicResponse = await fetch('https://app.meisemerros.com.br/api/trial-offer', { credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!publicResponse.ok) throw Error('offer');
      const offer = await publicResponse.json();
      if (request === revision) showTrial(offer.available, offer.durationDays, offer.revision);
    } catch { if (request === revision) showTrial(false, null, null); }
  };
  void refreshTrial();
  window.addEventListener?.('focus', refreshTrial);
  document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'visible') void refreshTrial(); });
}

const checkoutLabel = 'Garantir minha vaga de fundador →';
const checkoutError = 'Não conseguimos abrir o pagamento. Tente de novo ou fale com a gente no WhatsApp.';
const setCheckoutLabel = label => { if (button) button.textContent = label; };
let currentOffer = null;
if (button && status) {
  setCheckoutLabel('Carregando…');
  fetch('/api/offer', { cache: 'no-store' }).then(async response => {
    if (!response.ok) throw new Error('offer');
    const offer = await response.json();
    currentOffer = offer;
    if (offer.commercial === true) {
      const { renderCommercialOffer } = await import('./commercial-offer.js');
      renderCommercialOffer(offer);
    }
    if (offer.available === true) {
      document.querySelectorAll?.('[data-purchase-entry]')?.forEach(link => {
        link.hidden = false;
        if (offer.commercial && offer.code !== 'founders') link.textContent = 'Conhecer a oferta atual →';
      });
      button.disabled = false;
      setCheckoutLabel(offer.commercial ? 'Contratar ' + offer.title + ' →' : checkoutLabel);
      status.textContent = 'Pagamento seguro pela Stripe após entrar na sua conta.';
    } else if (offer.sold_out === true && offer.commercial !== true) {
      // A API atual não fornece sold_out. Não inferir esgotamento de available=false.
      button.hidden = true;
      const waitlist = document.querySelector('#waitlist');
      if (waitlist) waitlist.hidden = false;
      status.textContent = 'As vagas do Plano Fundadores foram preenchidas.';
    } else {
      button.disabled = true;
      setCheckoutLabel(checkoutLabel);
      status.textContent = 'Oferta indisponível no momento. Consulte novamente ou escreva para contato@meisemerros.com.br.';
    }
  }).catch(() => {
    button.disabled = true;
    setCheckoutLabel(checkoutLabel);
    status.textContent = 'Não conseguimos consultar a oferta agora. Tente novamente mais tarde.';
  });
  button.addEventListener('click', async () => {
    button.disabled = true;
    setCheckoutLabel('Carregando…');
    status.textContent = 'Preparando o acesso seguro ao pagamento…';
    try {
      const response = await fetch('/api/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await response.json();
      if (response.status === 503) {
        status.textContent = 'Oferta indisponível no momento. Tente novamente mais tarde.';
        setCheckoutLabel(checkoutLabel);
        return;
      }
      if (!response.ok || !data.url) throw new Error('checkout');
      const target = new URL(data.url);
      if (target.protocol !== 'https:' || target.hostname !== 'app.meisemerros.com.br' || !['/fundadores', '/assinatura'].includes(target.pathname)) throw new Error('invalid_url');
      trackLandingEvent('begin_login');
      window.location.assign(withCampaign(target.href));
    } catch {
      status.textContent = checkoutError;
      setCheckoutLabel(currentOffer?.commercial ? 'Contratar ' + currentOffer.title + ' →' : checkoutLabel);
      button.disabled = false;
    }
  });
}

function trackLandingEvent(eventName) {
  // Só usar integrações de analytics previamente configuradas; não instalar novos trackers.
  if (typeof window.gtag === 'function') window.gtag('event', eventName);
  if (typeof window.fbq === 'function') window.fbq('trackCustom', eventName);
}
document.querySelectorAll?.('[data-analytics]')?.forEach(node => node.addEventListener('click', () => trackLandingEvent(node.dataset.analytics)));
document.querySelector('#demo-video')?.addEventListener?.('play', () => trackLandingEvent('demo_video_play'));

const stickyCta = document.querySelector('.mobile-sticky-cta');
const hero = document.querySelector('.hero');
const offerSection = document.querySelector('#fundadores');
if (stickyCta && hero && offerSection && 'IntersectionObserver' in window) {
  let heroVisible = true;
  let offerVisible = false;
  const refresh = () => { stickyCta.hidden = heroVisible || offerVisible; };
  const heroObserver = new IntersectionObserver(entries => { heroVisible = entries[0].isIntersecting; refresh(); }, { threshold: 0 });
  const offerObserver = new IntersectionObserver(entries => { offerVisible = entries[0].isIntersecting; refresh(); }, { threshold: 0 });
  heroObserver.observe(hero);
  offerObserver.observe(offerSection);
  refresh();
}

// A seção só aparece quando o arquivo de vídeo está efetivamente publicado.
const demoSection = document.querySelector('#demo');
if (demoSection) {
  fetch('/assets/demo.mp4', { method: 'HEAD', cache: 'no-store' })
    .then(response => {
      if (response.ok && (response.headers.get('content-type') || '').includes('video/')) { demoSection.hidden = false; const link = document.querySelector('#hero-demo-link'); if (link) link.hidden = false; }
    })
    .catch(() => {});
}

// Carrossel acessível: botões apenas movem o scroll, sem alterar dados do aplicativo.
const featureCarousel = document.querySelector('#feature-carousel');
if (featureCarousel) {
  const move = direction => {
    const card = featureCarousel.querySelector('.feature-card');
    if (!card) return;
    const distance = featureCarousel.clientWidth;
    featureCarousel.scrollBy({ left: direction * distance, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  document.querySelector('[data-carousel-prev]')?.addEventListener?.('click', () => move(-1));
  document.querySelector('[data-carousel-next]')?.addEventListener?.('click', () => move(1));
}
