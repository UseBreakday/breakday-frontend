import { expect, test, type Page } from '@playwright/test';

const ME = 'GCF3W2OBMTWJ5GRVD4FXP2CQIVEIZLZR2JZSUFTBTMQBWSN3GPKAUVPN', TOKEN = 'a'.repeat(32), DAY = 86_400, now = () => Math.floor(Date.now() / 1000);
let problems: string[] = [], calls: { path: string; body: unknown }[] = [];
const refuse = (status: number, message: string) => ({ status, json: { error: { code: 'x', message } } });
type Reply = { status?: number; json?: unknown } | undefined;

/** A stand-in for the backend. Anything a test doesn't expect is a 404, which fails it. */
async function service(page: Page, reply: (path: string) => Reply) {
  const usual: Record<string, Reply> = { 'GET /me/settings': { json: { settings: null } }, 'PUT /me/settings': {}, 'GET /activity': { json: { items: [], complete: true, gap: false } } };
  await page.route(/^https?:\/\/(?!localhost)/, r => r.abort());
  await page.route('**/api/v1/**', r => {
    const path = `${r.request().method()} ${new URL(r.request().url()).pathname.replace('/api/v1', '')}`;
    if (path === 'GET /rates') return r.fulfill(refuse(503, 'None'));
    if (path === 'GET /features') return r.fulfill({ json: { emails: true } });
    if (path !== 'PUT /me/settings') calls.push({ path, body: r.request().postDataJSON() });
    const a = reply(path) ?? usual[path];
    return a ? r.fulfill(a.json === undefined ? { status: 204 } : { status: a.status ?? 200, json: a.json }) : r.fulfill(refuse(404, 'Not in this test'));
  });
}
async function realVault(page: Page, signed=false) {
  await page.goto('/#vault-0');
  await page.evaluate(([address,enabled]) => {
    const day = 864e5;
    (window as unknown as { useStore(s: unknown,sign?: unknown): void }).useStore({ sample: false, address, state: 'ready', wallet: 500000000n, gifts: [], refresh: async () => {},
      vaults: [{ id: 0, kind: 'rent', name: 'Rent', target: 9000000000n, saved: 250000000n, createdAt: Date.now() - day, openAt: Date.now() + 60 * day, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null }] },enabled?async()=>{throw Error("Unexpected signature")}:undefined);
  }, [ME,signed] as const);
}
test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('breakday-settings', JSON.stringify({ toured: true }))); problems = []; calls = []; page.on('pageerror', e => problems.push(e.message)); });
test.afterEach(() => expect(problems).toEqual([]));

test('someone signed in invites a friend, then removes them', async ({ page }) => {
  let friend: object | null = null;
  await service(page, path => {
    if (path === 'GET /me') return { json: { address: ME, email: null, emailVerified: false } };
    if (path === 'GET /vaults') return { json: { vaults: [{ id: 0, friend }] } };
    if (path === 'GET /vaults/0/messages') return { json: { messages: [{ text: '<img src=x>', at: now(), from: 'Tobi' }] } };
    if (path === 'GET /vaults/0/history') return { json: { items: [{ type: 'deposited', amount: '250000000', at: now(), txHash: 'x' }, { type: 'created', amount: null, at: now(), txHash: 'x' }], nextCursor: null } };
    if (path === 'PUT /vaults/0/friend') { friend = { firstName: 'Tobi', status: 'invited', shareProgress: false, shareAmount: false, alerts: true, link: null }; return {}; }
    if (path === 'DELETE /vaults/0/friend') { friend = null; return {}; }
  });
  await realVault(page);
  await expect(page.locator('#vault-side')).toContainText('What happened');
  await expect(page.locator('#vault-side')).toContainText('Put in $25');
  await expect(page.locator('.notes')).toContainText('<img src=x>');
  await page.getByRole('button', { name: 'Choose a friend' }).click();
  await page.getByRole('button', { name: 'Invite by email' }).click();
  await page.getByLabel('Their first name').fill('Tobi');
  await page.getByRole('button', { name: 'Send the invitation' }).click();
  await expect(page.getByRole('alert')).toHaveText('Check their email address.');
  await page.getByLabel('Their email').fill('tobi@example.com');
  await page.getByLabel(/^Your first name/).fill('Ada');
  await page.getByLabel(/^Your first name/).press('Enter');
  await expect(page.locator('#vault-side')).toContainText('We’ve asked Tobi.');
  expect(calls.find(c => c.path.startsWith('PUT'))!.body).toEqual({ firstName: 'Tobi', email: 'tobi@example.com', ownerName: 'Ada' });
  await page.getByRole('button', { name: 'Remove' }).click();
  await page.locator('#sheet').getByRole('button', { name: 'Remove' }).click();
  await expect(page.getByRole('button', { name: 'Choose a friend' })).toBeVisible();
});

test('reminders and erasing, one dialog after another', async ({ page }) => {
  await service(page, path => {
    if (path === 'GET /me') return { json: { address: ME, email: 'ada@example.com', emailVerified: true } };
    if (path === 'GET /vaults') return { json: { vaults: [] } };
    if (path.startsWith('GET')) return { json: { messages: [], items: [], nextCursor: null } };
    if (path === 'DELETE /me') return {};
  });
  await realVault(page);
  await expect(page.getByRole('button', { name: 'Choose a friend' })).toBeVisible();
  await page.locator('#nav-wallet').click();
  await page.getByRole('button', { name: 'Reminders and privacy' }).click();
  await expect(page.locator('#sheet')).toContainText('We’ll email ada@example.com');
  await page.getByRole('button', { name: 'Erase what you hold about me' }).click();
  expect(calls.some(c => c.path === 'DELETE /me')).toBe(false);
  await page.getByRole('button', { name: 'Erase it', exact: true }).click();
  await expect(page.locator('#toast')).toContainText('Erased');
  expect(calls.some(c => c.path === 'DELETE /me')).toBe(true);
});

test('another wallet’s session is never shown', async ({ page }) => {
  await service(page, path => {
    if (path === 'GET /me') return { json: { address: 'GSOMEONEELSE', email: 'private@example.com', emailVerified: true } };
    if (path === 'GET /vaults') return { json: { vaults: [{ id: 0, friend: { firstName: 'Secret', status: 'accepted' } }] } };
    if (path === 'POST /auth/signout') return {};
  });
  await realVault(page);
  await expect(page.getByRole('button', { name: 'Sign in to choose a friend' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('Secret');
  expect(calls.some(c => c.path === 'POST /auth/signout')).toBe(true);
});

test('a vault still works when the service is down', async ({ page }) => {
  await service(page, () => refuse(500, 'Down'));
  await realVault(page);
  await expect(page.locator('#vault-side')).toContainText('Your vault works as usual.');
  await expect(page.locator('[data-do=add]')).toBeEnabled();
});

test('a sign-in request that isn’t one never reaches the wallet', async ({ page }) => {
  await service(page, path => (path.startsWith('GET /auth/challenge') ? { json: { transaction: 'AAAA', networkPassphrase: 'x' } } : refuse(401, 'Please sign in with your wallet.')));
  await page.goto('/#vault-0');
  await page.evaluate((address) => {
    const w = window as unknown as { asked: boolean; useStore(s: unknown, sign: unknown): void };
    w.asked = false;
    w.useStore({ sample: false, address, state: 'ready', wallet: 1n, gifts: [], refresh: async () => {}, vaults: [{ id: 0, kind: 'rent', name: 'Rent', target: 9n, saved: 1n, createdAt: Date.now(), openAt: Date.now() + 864e6, earlyAt: null, closed: false, rule: 'wait', percent: 0, shareUsed: false, accepting: false, giver: null }] }, async () => { w.asked = true; return 'x'; });
  }, ME);
  await page.getByRole('button', { name: 'Sign in to choose a friend' }).click();
  await page.getByRole('button', { name: 'Sign in with your wallet' }).click();
  await expect(page.locator('#toast')).toContainText('Nothing was signed.');
  expect(await page.evaluate(() => (window as unknown as { asked: boolean }).asked)).toBe(false);
});

test('a friend says yes, writes, and can stop', async ({ page }) => {
  let status = 'invited';
  await service(page, path => {
    if (path === `GET /friend/${TOKEN}`) return { json: { status, friendFirstName: 'Tobi', alerts: true, vault: { name: 'Rent', progress: null, amount: null, openAt: now() + 60 * DAY, earlyAt: now() + 2 * DAY, state: 'asked' } } };
    if (path.endsWith('/accept')) { status = 'accepted'; return {}; }
    if (path.endsWith('/messages') || path.endsWith('/stop')) return {};
  });
  await page.goto(`/#friend-${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Will you be their one friend, Tobi?');
  await expect(page.locator('#chip')).toBeHidden();
  expect(calls.every(c => c.path.startsWith('GET'))).toBe(true);
  await page.getByRole('button', { name: 'Yes, I’m in' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('They asked to open it early.');
  // The light, measured, always ends above the words.
  await expect.poll(() => page.evaluate(() => document.querySelector('#friend-low h1')!.getBoundingClientRect().top - (() => { const m = document.querySelector<HTMLElement>('#friend-mid')!, b = m.getBoundingClientRect(); return b.top + b.height / 2 + parseFloat(m.style.getPropertyValue('--r')) * 1.15; })())).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Send it to them' }).click();
  await expect(page.locator('#toast')).toContainText('Write something first');
  await page.getByRole('button', { name: 'Call me before you do anything.' }).click();
  await page.getByRole('button', { name: 'Send it to them' }).click();
  await expect(page.locator('#toast')).toContainText('Sent.');
  expect(calls.at(-1)).toEqual({ path: `POST /friend/${TOKEN}/messages`, body: { text: 'Call me before you do anything.' } });
  await page.getByRole('button', { name: 'Stop these emails' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('We’ve stopped those emails.');
});

test('stopping and confirming wait for a press, and dead links say so', async ({ page }) => {
  await service(page, path => (path.endsWith('/stop') || path === 'POST /email/confirm' ? {} : refuse(404, 'This link doesn’t work any more.')));
  await page.goto(`/#stop-${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Stop these emails?');
  expect(calls).toEqual([]);
  await page.getByRole('button', { name: 'Stop them' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('We’ve stopped those emails.');
  await page.goto(`/#confirm-${TOKEN}`);
  await page.getByRole('button', { name: 'Confirm my email' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reminders are on.');
  expect(calls.at(-1)).toEqual({ path: 'POST /email/confirm', body: { token: TOKEN } });
  await page.goto(`/#friend-${TOKEN}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('This link doesn’t work any more.');
});

test('profile picture preview, cancel, save and remove',async({page})=>{
  await page.emulateMedia({reducedMotion:"reduce"});
  let photo='';
  await service(page,path=>{
    if(path==='GET /me')return {json:{address:ME,email:null,emailVerified:false}};
    if(path==='GET /vaults')return {json:{vaults:[]}};
    if(path==='POST /chat'){
      const body=calls.at(-1)!.body as {action:string;photo:string};
      if(body.action==='photo')photo=body.photo;
      return {json:{handle:'demo',photo,unread:0,requests:0}};
    }
  });
  await realVault(page);
  await page.goto('/#profile');
  await expect(page.locator('[data-handle]')).toHaveText('@demo');
  const camera=page.locator('.photo-camera'),sheet=page.locator('#sheet');
  await camera.click();
  await sheet.locator('input[type=file]:visible').setInputFiles('public/icons/192.png');
  await expect(sheet.locator('canvas')).toBeVisible();
  await sheet.getByText('Cancel').click();
  expect(photo).toBe('');
  await page.locator('[data-panel=edit] summary').click();
  await page.locator('[data-panel=edit] [data-act=profile-photo]').click();
  await sheet.locator('input[type=file]:visible').setInputFiles('public/icons/192.png');
  await expect(sheet.locator('canvas')).toBeVisible();
  await sheet.getByText('Save picture').click();
  await expect(camera.locator('canvas')).toBeVisible();
  expect(photo).toHaveLength(9216);
  await camera.click();
  await sheet.locator('[data-x=remove]').click();
  await sheet.locator('[data-x=yes]').click();
  await expect(camera.locator('canvas')).toHaveCount(0);
  expect(photo).toBe('');
});

test('friend media and two browser call signaling',async({page,context})=>{
  test.setTimeout(90000);
  let offer='',answer='',photo='',video=false,voice='';
  const other=await context.newPage();
  for(const client of [page,other]){
    await client.addInitScript(()=>{
      localStorage.setItem('breakday-settings',JSON.stringify({toured:true}));
      navigator.mediaDevices.getUserMedia=async constraints=>{
        const audio=new AudioContext(),tone=audio.createOscillator(),dest=audio.createMediaStreamDestination();
        tone.connect(dest);tone.start();
        if(constraints?.video){
          const canvas=document.createElement('canvas');
          dest.stream.addTrack(canvas.captureStream(5).getVideoTracks()[0]!);
        }
        return dest.stream;
      };
    });
    const mine=client===page;
    await service(client,path=>{
      if(path==='GET /me')return {json:{address:ME,email:null,emailVerified:false}};
      if(path==='GET /vaults')return {json:{vaults:[]}};
      if(path!=='POST /chat')return;
      const b=calls.at(-1)!.body as {action:string;data:string;mime:string;text:string};
      if(b.action==='attach'&&b.mime==='image/jpeg')photo=b.data;
      if(b.action==='attach'&&b.mime==='audio/wav')voice=b.data;
      if(b.action==='download')return {json:{mime:'audio/wav',data:voice}};
      if(b.action==='offer'){offer=b.data;video=b.text==='video'}
      if(b.action==='answer')answer=b.data;
      if(b.action==='hangup'){offer='';answer=''}
      return {json:{id:'1',handle:'demo',contacts:[{handle:'friend',state:'accepted',id:'1'}],unread:0,requests:0,
        posts:voice?[{id:'42',text:'Voice note',mine,mime:'audio/wav',seen:true,sent:'2026-12-28T12:00:00Z'}]:[],ring:offer?{id:'1',video,mine,answered:!!answer,sdp:mine?answer:offer}:null}};
    });
    await realVault(client,true);
    await client.goto('/#friends');
    await client.locator('[data-act=open-chat]').click({timeout:5000});
    await client.locator('[data-chat=open]').click({timeout:5000});
  }
  await page.locator('[data-chat=attach]').click();
  await page.locator('.chat-media input').nth(1).setInputFiles('public/icons/192.png');
  await expect.poll(()=>page.locator('.chat-media img').evaluate(e=>(e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await page.getByText('Send attachment').click();
  await expect.poll(()=>photo.length).toBeGreaterThan(100);
  await page.locator('[data-chat=attach]').click();
  await page.getByText('Record voice note').click();
  await page.waitForTimeout(900);
  await page.getByText('Stop and preview').click();
  await expect(page.locator('.chat-media audio')).toBeVisible();
  await page.getByText('Send attachment').click({timeout:5000});
  await other.locator('[data-chat=download]').click({timeout:9000});
  const player=other.locator('.chat-media audio');
  await player.evaluate(async el=>{await (el as HTMLAudioElement).play()});
  await expect.poll(()=>player.evaluate(el=>(el as HTMLAudioElement).currentTime)).toBeGreaterThan(0.1);
  const pcm=Buffer.from(voice,'base64');
  expect(pcm.toString('ascii',0,4)).toBe('RIFF');
  expect(pcm.subarray(44).some(x=>x!==0)).toBe(true);
  await other.locator('.chat-media [data-dismiss]').click();
  for(const action of ['voice','video']){
    await page.locator('[data-chat='+action+']').click();
    await page.getByText('Start call').click();
    await other.getByText('Answer',{exact:true}).click({timeout:13000});
    await expect.poll(()=>answer.startsWith('v=0'),{timeout:13000}).toBe(true);
    if(process.env.TEST_RTC_NETWORK)await expect(page.locator('.chat-media [role=status]')).toHaveText('Connected',{timeout:20000});
    await page.locator('.chat-media [data-mute]').click();
    await page.locator('.chat-media [data-dismiss]').click();
    await expect(other.locator('.chat-media')).toHaveCount(0);
  }
});

test('full screen conversation, reply and retry',async({page})=>{
  const posts=['Did you set up your travel vault?','Yes! I just made my first deposit.','When does it unlock?','The first week of June.','Time to plan the trip ✈️','Exactly. Let’s check in every Friday.','Deal 🤝'].map((text,i)=>({id:String(i+1),text,mine:i%2===1,seen:true,sent:new Date(2026,11,28,15,i*3+(i>3?65:0)).toISOString()}));
  await page.addInitScript(()=>{
    class Events {
      onmessage?:(e:{data:string})=>void;
      send=(e:Event)=>this.onmessage?.({data:(e as CustomEvent).detail});
      constructor(){window.addEventListener('chat-test',this.send)}
      close(){window.removeEventListener('chat-test',this.send)}
    }
    Object.defineProperty(window,'EventSource',{value:Events});
  });
  let first=true,clientId='';
  await service(page,path=>{
    if(path==='GET /me')return {json:{address:ME,email:null,emailVerified:false}};
    if(path==='GET /vaults')return {json:{vaults:[]}};
    if(path!=='POST /chat')return;
    const b=calls.at(-1)!.body as {action:string;text:string;post:string;clientId:string};
    if(b.action==='send'){
      expect(b.post).toBe('7');
      if(first){first=false;clientId=b.clientId;return refuse(503,'Offline')}
      expect(b.clientId).toBe(clientId);
      posts.push({id:'8',text:b.text,mine:true,seen:false,sent:new Date().toISOString()});
    }
    return {json:{handle:'demo',contacts:[{handle:'amara',state:'accepted',id:'1'}],unread:0,requests:0,posts,ring:null}};
  });
  await realVault(page,true);
  await page.goto('/#friends');
  await page.locator('[data-act=open-chat]').click();
  await page.locator('[data-chat=open]').click();
  await expect(page.locator('.thread article')).toHaveCount(7);
  await page.evaluate(()=>document.documentElement.dataset.theme='dark');
  await page.locator('[data-post="7"] .bubble').click();
  await page.locator('[data-post="7"] [data-chat=reply]').click();
  await page.locator('.thread textarea').fill('Friday it is!');
  await page.evaluate(()=>document.documentElement.dataset.theme='light');
  await page.locator('.thread [aria-label=Send]').click();
  await page.locator('[data-chat=resend]').click({timeout:4000});
  await expect(page.locator('.thread article')).toHaveCount(8);
  const signal=async(detail:string)=>page.evaluate(value=>window.dispatchEvent(new CustomEvent('chat-test',{detail:value})),detail);
  await signal('typing');
  await expect(page.locator('.writing')).toBeVisible();
  const append=()=>posts.push({...posts[0]!,id:String(posts.length+1),text:'One more message',sent:new Date().toISOString()});
  for(let i=0;i<35;i++)append();
  await signal('changed');
  await expect(page.locator('.thread article')).toHaveCount(43);
  const scroll=page.locator('.thread section');
  await scroll.evaluate(e=>e.scrollTop=150);
  append();await signal('changed');
  await expect(page.locator('.thread article')).toHaveCount(44);
  expect(await scroll.evaluate(e=>e.scrollTop)).toBeCloseTo(150,0);
  await page.locator('[data-chat=back]').click();
  await expect(page.locator('[data-chat=open]')).toBeVisible();
});
