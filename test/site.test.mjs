import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { makeServer } from '../server.mjs';

test('página, recursos e barreira de vendas funcionam juntos', async t => {
  const oldLink = process.env.FOUNDER_LINK_ENABLED;
  const oldReady = process.env.FOUNDER_PAYMENT_METHOD_PRICING_READY;
  process.env.FOUNDER_LINK_ENABLED = 'true';
  delete process.env.FOUNDER_PAYMENT_METHOD_PRICING_READY;
  t.after(() => {
    if (oldLink === undefined) delete process.env.FOUNDER_LINK_ENABLED; else process.env.FOUNDER_LINK_ENABLED = oldLink;
    if (oldReady === undefined) delete process.env.FOUNDER_PAYMENT_METHOD_PRICING_READY; else process.env.FOUNDER_PAYMENT_METHOD_PRICING_READY = oldReady;
  });
  const server = makeServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(base);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /R\$<\/span> 147/);
  assert.match(html, /Por que não uma planilha ou app grátis/);
  assert.match(html, /id="demo"/);
  assert.match(html, /demo-poster.jpg/);
  assert.match(html, /wa.me\/5547936183942/);
  assert.doesNotMatch(html, /Verificando a disponibilidade do checkout/);
  assert.match(html, /checkout-button[^>]*disabled/);
  assert.match(html, /30 dias/);
  assert.match(html, /R\$ 247,00/);
  assert.match(html, /À VISTA NO PIX/);
  assert.doesNotMatch(html, /cartão à vista/i);
  assert.doesNotMatch(html, /anual regular de R\$ 197/);
  assert.match(html, /R\$ 298,80/);
  assert.match(html, /condição exclusiva de fundador/);
  assert.doesNotMatch(html, /duas renovações anuais de R\$ 298,80/);
  for (const path of ['/styles.css', '/app.js', '/condicoes.html']) {
    const response = await fetch(base + path);
    assert.equal(response.status, 200, path);
    assert.ok((await response.text()).length > 100);
  }
  const terms = await (await fetch(base + '/condicoes.html')).text();
  assert.match(terms, /R\$ 147,00 à vista no Pix, em pagamento único antecipado/);
  assert.match(terms, /mais 12 meses por R\$ 247,00/);
  assert.match(terms, /R\$ 298,80/);
  const offer = await fetch(base + '/api/offer');
  assert.deepEqual(await offer.json(), { available: false, currency: 'BRL', amount: 14700, amounts: { pix: 14700 }, initial_payment_methods: ['pix'], months: 12 });
  const checkout = await fetch(base + '/api/checkout', { method: 'POST' });
  assert.equal(checkout.status, 503);
  assert.match((await checkout.json()).error, /Plano Fundadores está indisponível/);
  assert.equal((await fetch(base + '/api/checkout')).status, 405);
  assert.equal((await fetch(base + '/.env')).status, 404);
  assert.equal((await fetch(base + '/arquivo-inexistente')).status, 404);
});

test('landing prioriza a entrada no app, condiciona o teste e preserva compra e carrossel', async () => {
  const server = makeServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const html = await (await fetch(base)).text();
    const js = await (await fetch(base + '/app.js')).text();
    assert.match(html, /data-analytics="hero_cta"/);
    assert.match(html, /data-app-entry data-analytics="hero_cta"/);
    assert.match(html, /data-purchase-entry href="#fundadores" hidden/);
    assert.match(html, /id="teste-gratis"[^>]*hidden/);
    assert.match(html, /id="feature-carousel"/);
    assert.equal((html.match(/class="feature-card"/g) || []).length, 5);
    assert.match(html, /checkout-button[^>]*disabled/);
    assert.match(js, /showTrial\(hint.trialAvailable, hint.durationDays, hint.revision\)/);
    assert.match(js, /data-carousel-next/);
  } finally { await new Promise(resolve => server.close(resolve)); }
});

// Garante que o carrossel e a demonstração não apontem para arquivos ausentes.
test('mídias da landing estão disponíveis no servidor', async () => {
  const server = makeServer().listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const path of ['/assets/financas-480.webp', '/assets/precos-480.webp', '/assets/limite-480.webp', '/assets/relatorios-financeiros.jpg', '/assets/guia-das.jpg', '/assets/demo.mp4', '/assets/demo-poster.jpg']) {
      const response = await fetch(base + path, { method: 'HEAD' });
      assert.equal(response.status, 200, path);
    }
  } finally { await new Promise(resolve => server.close(resolve)); }
});
