import { call, SignedOut } from './api';
import { esc, say } from './dom';
import './chat.css';

interface Person {handle:string; photo:string|null}
interface Contact extends Person {id:string;state:'accepted'|'pending'|'blocked';incoming:boolean;unread:number}
interface List extends Person {contacts:Contact[]}
interface Post {id:string;mine:boolean;text:string;reaction:string|null;sent:string}
const api = <T=unknown>(action:string, fields:object={}) => call<T>('POST','/chat',{action,...fields});
const button = (action:string,title:string) => `<button type="button" data-chat="${action}">${title}</button>`;
const face = (p:Person) => p.photo ? '<canvas width="48" height="48"></canvas>' : `<i>${esc(p.handle[0]?.toUpperCase())}</i>`;
function paint(el:Element, p:Person) {
  if (!p.photo) return;
  const ctx=el.querySelector('canvas')!.getContext('2d')!, pixels=ctx.createImageData(48,48), data=atob(p.photo);
  for(let i=0;i<2304;i++) pixels.data.set([data.charCodeAt(i*3),data.charCodeAt(i*3+1),data.charCodeAt(i*3+2),255],i*4);
  ctx.putImageData(pixels,0,0);
}
async function shrink(file:File) {
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size>5000000) throw Error('Choose a PNG, JPEG or WebP under 5 MB.');
  const image=await createImageBitmap(file).catch(()=>{throw Error('Unable to open this picture. Try another image.')}), edge=Math.min(image.width,image.height);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=48;
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(image,(image.width-edge)/2,(image.height-edge)/2,edge,edge,0,0,48,48);
  image.close();
  return btoa(String.fromCharCode(...ctx.getImageData(0,0,48,48).data.filter((_,i)=>i%4!==3)));
}
export function openChat() {
  if(document.querySelector('.chat-box')) return;
  const box=document.createElement('dialog');
  box.className='chat-box';
  box.setAttribute('aria-label','Friends and chat');
  document.body.append(box);
  box.innerHTML='<header></header><section></section><small role="status"></small><div class="composer"></div>';
  const header=box.querySelector('header')!, area=box.querySelector('section')!, foot=box.querySelector('.composer')!, status=box.querySelector('small')!;
  const close=button('close','Done');
  header.innerHTML='Loading…'+close;
  box.showModal();
  let current:Contact|undefined, contacts:Contact[]=[], busy=false, last='', timer=0;
  const leave=()=>box.close();
  window.addEventListener('hashchange',leave);
  box.onclose=()=>{clearInterval(timer);window.removeEventListener('hashchange',leave);box.remove()};
  const form=(action:string,label:string)=>`<form data-task="${action}"><input required aria-label="${label}" placeholder="${action==='send'?'Message…':'Username'}" autocomplete="off" maxlength="${action==='send'?1000:21}" ${action==='send'?'':'autocapitalize="none" spellcheck="false"'}><button>${label}</button></form>`;
  async function refresh() {
    if(!current) {
      const me=await api<List>('list');
      if(!box.open || JSON.stringify(me)===last) return;
      const draft=area.querySelector<HTMLInputElement>('[data-task=invite] input')?.value;
      last=JSON.stringify(me);
      header.innerHTML='<strong>Friends &amp; chat</strong>'+close;
      if(!me.handle) {
        area.innerHTML='<h2>Choose a username</h2><p>Friends can find you by your exact username. Choose a permanent name with 3–20 letters, numbers or underscores, starting with a letter.</p>'+form('register','Create')+'<p>Only accepted friends can message you. Messages are encrypted on the server. Never share wallet secrets.</p>';
        return;
      }
      contacts=me.contacts;
      const y=area.scrollTop;
      area.innerHTML=`<div class="chat-person">${face(me)}<strong>@${esc(me.handle)}</strong><label>Photo<input aria-label="Choose profile picture" type="file" accept="image/png,image/jpeg,image/webp"></label>${me.photo?button('clear','Remove'):''}</div>
        <p>Only accepted friends see your photo. Vault balances stay private.</p><h3>Add a friend</h3>
        ${form('invite','Invite')}<h3>Conversations</h3>`+
        (contacts.map(c=>`<div class="chat-person" data-pair="${c.id}">${face(c)}${c.state==='accepted'?button('open','@'+esc(c.handle)+(c.unread?` <b>${c.unread}</b>`:'')):'<strong>@'+esc(c.handle)+'</strong>'}
        ${c.state==='blocked'?button('unblock','Unblock'):c.state==='pending'?(c.incoming?button('accept','Accept')+button('remove','Decline')+button('block','Block'):button('remove','Cancel request')):'<span>›</span>'}</div>`).join('')||'<p>Invite a friend to start your first conversation.</p>');
      if(draft)area.querySelector<HTMLInputElement>('form input')!.value=draft;
      paint(area,me);
      area.querySelectorAll('[data-pair]').forEach((el,i)=>paint(el,contacts[i]!));
      area.scrollTop=y;
      foot.innerHTML='';
      return;
    }
    const {posts}=await api<{posts:Post[]}>('thread',{pair:current.id});
    if(!box.open || last===JSON.stringify(posts)) return;
    const first=!last, bottom=area.scrollHeight-area.scrollTop-area.clientHeight<60;
    if(first) {
      header.innerHTML=button('back','‹ Back')+'<strong>@'+esc(current.handle)+'</strong>'+close;
      foot.innerHTML=form('send','Send');
    }
    const y=area.scrollTop;
    area.innerHTML='<details><summary>Chat settings</summary>'+button('block','Block')+button('remove','Remove friend')+'</details><p>Encrypted on the server · Never share wallet secrets</p>'+
      (posts.length===100?'<p>Latest 100 messages</p>':'')+
      posts.map(p=>`<article data-post="${p.id}" class="${p.mine?'outgoing':''}"><div>${esc(p.text)}</div>
        <details><summary>${esc(p.reaction||'')} ${new Date(p.sent).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})} ·•••</summary>
        ${p.mine?button('delete','Delete for both'):['❤️','🔥','👏','👍'].map(r=>button('react',r)).join('')+(p.reaction?button('unreact','Undo'):'')+button('report','Report')}</details></article>`).join('');
    area.scrollTop=first||bottom?area.scrollHeight:y;
    if(posts.length && !document.hidden && box.open) await api('read',{pair:current.id,post:posts.at(-1)!.id});
    last=JSON.stringify(posts);
  }
  let polling:Promise<void>|undefined;
  function failure(e:unknown) {
    if(!box.open)return;
    if(e instanceof SignedOut) {box.close();say('Sign in again to open chat.');return}
    const message=e instanceof Error?e.message:'Please try again.';
    if(current && message==='Conversation unavailable.') {
      current=undefined;last='';area.replaceChildren();foot.replaceChildren();
      header.innerHTML='<strong>Friends &amp; chat</strong>'+close;
    }
    status.textContent=message+' ';
    status.insertAdjacentHTML('beforeend',button('retry','Refresh'));
  }
  async function run(task:()=>Promise<void>) {
    if(busy||!box.open)return;
    busy=true;
    const buttons=box.querySelectorAll<HTMLButtonElement>('button:not([data-chat=close])');
    buttons.forEach(b=>b.disabled=true);
    try {
      if(polling)await polling;
      if(box.open)await task();
    } catch(e) { failure(e) }
    finally {busy=false;buttons.forEach(b=>b.disabled=false)}
  }
  box.onsubmit=e=>{
    e.preventDefault();
    const f=e.target as HTMLFormElement, input=f.querySelector('input')!, action=f.dataset.task!, value=input.value.trim();
    const handle=value.replace(/^@/,'').toLowerCase();
    if(action!=='send' && !/^[a-z][a-z0-9_]{2,19}$/.test(handle)){
      status.textContent='Use 3–20 letters, numbers or underscores. Start with a letter.';
      input.focus();return;
    }
    if(!value){status.textContent='Type a message first.';input.focus();return}
    const target=current?.id;
    void run(async()=>{
      status.textContent='';
      if(target!==current?.id || !f.isConnected)return;
      await api(action,action==='send'?{pair:target,text:value}:{handle});
      if(input.value.trim()===value)input.value='';
      area.scrollTop=area.scrollHeight;
      await refresh();
    });
  };
  box.onchange=e=>{
    const file=(e.target as HTMLInputElement).files?.[0];
    if(file)void run(async()=>{status.textContent='';(e.target as HTMLInputElement).value='';const photo=await shrink(file);if(box.open){await api('photo',{photo});await refresh()}});
  };
  box.onclick=e=>{
    const b=(e.target as Element).closest('button'), action=b?.dataset.chat;
    if(!b||!action)return;
    if(action==='close')return leave();
    if(action==='retry')return void run(async()=>{status.textContent='';await refresh()});
    if(['block','remove'].includes(action)&&!confirm('End this connection and clear the conversation for both people?'))return;
    if(action==='delete'&&!confirm('Delete this message for both people?'))return;
    if(action==='report'&&!confirm('Save a copy of this message for Breakday to review?'))return;
    const pair=current?.id??b.closest<HTMLElement>('[data-pair]')?.dataset.pair;
    const post=b.closest<HTMLElement>('[data-post]')?.dataset.post;
    void run(async()=>{
      if(!b.isConnected)return;
      status.textContent='';
      if(action==='open'||action==='back'){
        current=action==='open'?contacts.find(c=>c.id===pair):undefined;
        last='';area.replaceChildren();foot.replaceChildren();
      } else if(action==='clear') await api('photo',{photo:''});
      else {
        await api(action==='unreact'?'react':action,{pair,post,text:action==='react'?b.textContent:''});
        if(action==='report')status.textContent='Report saved.';
        if(['remove','block'].includes(action)){current=undefined; last='';area.replaceChildren();foot.replaceChildren()}
      }
      await refresh();
    });
  };
  void run(refresh);
  timer=window.setInterval(()=>{
    if(document.hidden || busy || polling || !box.open || box.querySelector('details[open],section input:focus') ||
       area.querySelector<HTMLInputElement>('form input')?.value)return;
    polling=refresh().then(()=>{
      if(status.querySelector('[data-chat=retry]'))status.textContent='';
    }).catch(failure).finally(()=>{polling=undefined});
  },8000);
}
