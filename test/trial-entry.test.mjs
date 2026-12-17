import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
async function page({url = 'https://empreenda.meisemerros.com.br/', offer, referral, offline = false, saved = ''} = {}) {
  const label = {textContent:'Acessar o app'};
  const link = {querySelector: () => label};
  const section = {hidden:true};
  const calls = [];
  let redirect;
  const storage = new Map(saved ? [['trial-campaign-return',saved]] : []);
  const document = {
    querySelector: selector => selector === '#teste-gratis' ? section : null,
    querySelectorAll: selector => selector === '[data-app-entry]' ? [link] : [],
  };
  const window = {location:{href:url,replace: target => {redirect=target;}},sessionStorage:{
    getItem: key => storage.get(key),setItem:(key,value) => storage.set(key,value),removeItem:key => storage.delete(key),
  }};
  runInNewContext(script,{document,window,URL,URLSearchParams,AbortSignal,fetch: async target => {
    calls.push(target);
    if (offline) throw Error('offline');
    return {ok:true,json: async () => target.endsWith('/bind') ? (referral ?? {referralPresent:false}) : offer};
  }});
  await new Promise(resolve => setImmediate(resolve));
  return {label:label.textContent, href:link.href, section, calls, redirect, storage};
}

for (const durationDays of [7, 15, 30]) {
  test(`uses the official ${durationDays}-day offer`, async () => {
    const view = await page({offer:{available:true, durationDays, revision:2}});
    assert.equal(view.label,`Testar grátis por ${durationDays} dias`);
    assert.equal(view.section.hidden,false);
  });
}
test('fails neutral for paused, malformed and offline offers', async () => {
  for (const options of [{offer:{available:false,revision:2}}, {offer:{available:true,durationDays:15}}, {offline:true}]) {
    const view = await page(options);
    assert.equal(view.label,'Acessar o app');
    assert.equal(view.section.hidden,true);
    assert.equal(new URL(view.href).searchParams.get('login'),'1');
  }
});
test('never falls through to the public offer when a referral is present', async () => {
  const view = await page({referral:{referralPresent:true,trialAvailable:false,revision:2},offer:{available:true,durationDays:15,revision:2}});
  assert.equal(view.label,'Acessar o app');
  assert.equal(view.calls.length,1);
});
test('keeps campaign context in the referral round trip without changing the capture link', async () => {
  const ref = 'v'+'a'.repeat(32);
  const view = await page({url:'https://empreenda.meisemerros.com.br/?ref='+ref+'&utm_source=instagram&utm_content=bio&email=secret@example.test'});
  assert.equal(view.redirect,'https://app.meisemerros.com.br/api/referrals/capture?ref='+ref);
  const returned = await page({saved:view.storage.get('trial-campaign-return'),referral:{referralPresent:true,trialAvailable:true,durationDays:15,revision:2}});
  assert.equal(returned.label,'Testar grátis por 15 dias');
  assert.equal(new URL(returned.href).searchParams.get('utm_source'),'instagram');
  assert.equal(new URL(returned.href).searchParams.has('email'),false);
  assert.equal(returned.storage.size,0);
});
