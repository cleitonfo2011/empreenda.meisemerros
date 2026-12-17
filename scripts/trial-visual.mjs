import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';

const empreenda = process.env.LANDING_KIND === 'empreenda';
const browser = await chromium.launch();
await mkdir('comparativo', {recursive:true});
try {
 for (const [size,width,height] of [['desktop',1440,1000],['celular',390,844]]) {
  for(const [version,port] of [['antes',3100],['depois',3200]]) {
   const page = await browser.newPage({viewport:{width,height}});
   let offer = {available:true,durationDays:15,revision:2};
   await page.route('**/*', async route => {
     const url = new URL(route.request().url());
     if(url.pathname==='/api/offer')return route.fulfill({json:{available:true}});
     if(url.pathname==='/api/checkout')return route.fulfill({json:{url:'https://app.meisemerros.com.br/fundadores?oferta=fundador'}});
     if(url.pathname==='/api/trial-offer')return offer ? route.fulfill({json:offer,headers:{'access-control-allow-origin':'*'}}) : route.abort();
     if(url.pathname==='/api/referrals/bind')return route.fulfill({json:{referralPresent:false},headers:{'access-control-allow-origin':`http://127.0.0.1:${port}`,'access-control-allow-credentials':'true'}});
     if(url.hostname==='127.0.0.1')return route.continue();
     return route.abort();
   });
   const entry=`http://127.0.0.1:${port}/?utm_source=instagram&utm_medium=organic_social&utm_campaign=teste_gratis&utm_content=bio`;
   await page.goto(entry);
   const expected=version==='depois'?'Testar grátis por 15 dias':empreenda?'Garantir minha vaga de fundador':'Começar teste grátis por 15 dias';
   await page.getByRole('link',{name:new RegExp(expected,'i')}).first().waitFor();
   await page.screenshot({path:`comparativo/${version}-${size}.png`,animations:'disabled'});
   if(version==='depois'){
    const cta=page.getByRole('link',{name:/Testar grátis por 15 dias/i}).first();
    const link=new URL(await cta.getAttribute('href'));
    assert.equal(link.searchParams.get('login'),'1');
    assert.equal(link.searchParams.get('utm_source'),'instagram');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(empreenda){
     await page.getByRole('link',{name:/Quero ser Fundador/i}).first().waitFor();
     const purchase=page.locator('.checkout-button');
     await purchase.waitFor();
     const navigation=page.waitForRequest(req=>req.url().includes('app.meisemerros.com.br/fundadores'));
     await purchase.click({noWaitAfter:true});
     const request=await navigation;
     assert.equal(new URL(request.url()).searchParams.get('utm_source'),'instagram');
    }
    for(const unavailable of [{available:false,revision:2},null]){
     offer=unavailable;
     await page.goto(entry);
     await page.getByRole('link',{name:/Acessar o app/i}).first().waitFor();
     assert.equal(await page.getByRole('link',{name:/Testar grátis por/i}).count(),0);
    }
   }
   await page.close();
  }
 }
} finally {await browser.close();}
