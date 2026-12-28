import {voiceWave} from './voice';
import { call } from './api';
import { esc } from './dom';

const request = <T=unknown>(action:string,pair:string,fields:object={}) =>
  call<T>('POST','/chat',{action,pair,...fields});
const stop=(stream?:MediaStream)=>stream?.getTracks().forEach(t=>t.stop());
const label=(type:string)=>type.startsWith('audio/')?'Voice note':type.startsWith('image/')?'Photo':'PDF document';
export interface Ring {mine:boolean; answered:boolean; video:boolean; id:string; sdp:string|null}

async function prepare(file:File){
  if(file.type==='application/pdf')return file;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>10000000)
    throw Error('Choose a JPEG, PNG or WebP up to 10 MB, or a PDF up to 1 MB.');
  const img=await createImageBitmap(file);
  const canvas=document.createElement('canvas'), scale=Math.min(1,1280/Math.max(img.width,img.height));
  canvas.width=Math.max(1,Math.round(img.width*scale));
  canvas.height=Math.max(1,Math.round(img.height*scale));
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0,canvas.width,canvas.height);img.close();
  return new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Cannot resize photo.')),'image/jpeg',.8));
}

export function mediaControls(status:HTMLElement,refresh:()=>Promise<void>){
  let panel:HTMLDialogElement|undefined;
  let cleanup=()=>{};
  let currentCall:string|undefined, peer:RTCPeerConnection|undefined;
  let answering=false;
  const close=()=>{
    const old=panel;
    panel=undefined;
    cleanup();cleanup=()=>{};
    old?.close();old?.remove();
  };
  const report=(e:unknown)=>{
    status.textContent=e instanceof Error?e.message:'Unable to open media.';
  };
  function show(title:string,html:string){
    close();
    const d=document.createElement('dialog');
    panel=d;d.className='chat-media';
    d.setAttribute('aria-label',title);
    d.innerHTML='<h2>'+esc(title)+'</h2>'+html+'<button class="pill soft full" data-dismiss>Cancel</button>';
    d.querySelector('button[data-dismiss]')!.addEventListener('click',close);
    d.oncancel=e=>{e.preventDefault();close()};
    document.body.append(d);d.showModal();
    return d;
  }
  function preview(pair:string,blob:Blob,sending:boolean,name=''){
    if(!blob.size||blob.size>1000000)throw Error('Choose a smaller attachment. Maximum size is 1 MB.');
    const url=URL.createObjectURL(blob);
    const d=show(label(blob.type), (blob.type.startsWith('image/')?'<img alt="Shared photo">':
      blob.type.startsWith('audio/')?'<audio controls></audio>':
      '<p>'+esc(name||'Only open PDFs from people you trust.')+'</p><a download="Breakday-document.pdf">Download PDF</a>')+
      '<small>'+Math.ceil(blob.size/1000)+' KB</small>'+
      (sending?'<button class="pill dark full" data-share>Send attachment</button>':''));
    cleanup=()=>URL.revokeObjectURL(url);
    const el=d.querySelector('img,audio') as HTMLImageElement|HTMLAudioElement|null;
    if(el instanceof HTMLAudioElement){
      const send=d.querySelector<HTMLButtonElement>('[data-share]');
      if(send)send.disabled=true;
      el.preload='auto';
      el.onloadedmetadata=()=>{if(send&&el.duration>0)send.disabled=false};
      el.onerror=async()=>{
        if(panel!==d)return;
        if(send)send.disabled=true;
        if(!sending&&blob.type!=='audio/wav'){
          try{
            const wav=await voiceWave(blob);
            if(panel===d)preview(pair,wav,false);
            return;
          }catch{/* Keep the original available for download. */}
        }
        if(panel!==d)return;
        el.hidden=true;
        const info=document.createElement('p');
        info.textContent=sending?'Cannot preview this recording. Please record again.':'This browser could not play this note. Download it or ask the sender to record it again.';
        el.after(info);
        if(!sending){
          const link=document.createElement('a');link.href=url;
          link.download='voice-note.'+(blob.type==='audio/mp4'?'m4a':blob.type.slice(6));
          link.textContent='Download original';info.after(link);
        }
      };
    }
    if(el)el.src=url;else d.querySelector('a')!.href=url;
    if(!sending){d.querySelector('[data-dismiss]')!.textContent='Close';return}
    const share=d.querySelector<HTMLButtonElement>('[data-share]')!;
    share.onclick=async()=>{
      share.disabled=true;share.textContent='Sending…';
      try{
        const data=await new Promise<string>((resolve,reject)=>{
          const f=new FileReader();
          f.onload=()=>resolve(String(f.result).split(',')[1]!);
          f.onerror=()=>reject(Error('Cannot read file.'));
          f.readAsDataURL(blob);
        });
        if(panel!==d)return;
        d.querySelector<HTMLButtonElement>('[data-dismiss]')!.disabled=true;
        d.oncancel=e=>e.preventDefault();
        await request('attach',pair,{data,mime:blob.type});
        if(panel!==d)return;
        close();status.textContent='Sent';await refresh();
      }catch(e){if(panel===d)close();report(e)}
    };
  }
  function attach(pair:string,recordNow=false){
    const d=show('Add to chat',`<p>Photos are resized. PDFs and voice notes up to 1 MB.</p>
      <label>Take photo<input type="file" accept="image/*" capture="environment"></label>
      <label>Choose photo<input type="file" accept="image/png,image/jpeg,image/webp"></label>
      <label>Choose PDF<input type="file" accept="application/pdf"></label>
      <button class="pill soft full" data-record>Record voice note</button>`);
    d.onchange=async e=>{
      const file=(e.target as HTMLInputElement).files?.[0];
      if(!file)return;
      try{const blob=await prepare(file);if(panel===d)preview(pair,blob,true,file.name)}
      catch(err){if(panel===d){close();report(err)}}
    };
    const record=d.querySelector<HTMLButtonElement>('[data-record]')!;
    record.onclick=async()=>{
      record.disabled=true;
      let stream:MediaStream|undefined;
      try{
        if(!window.MediaRecorder||!navigator.mediaDevices)throw Error('Recording is unavailable in this browser.');
        stream=await navigator.mediaDevices.getUserMedia({audio:true});
        if(panel!==d){stop(stream);return}
        const mimeType=['audio/mp4;codecs=mp4a.40.2','audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg'].find(t=>MediaRecorder.isTypeSupported(t));
        if(!mimeType)throw Error('Unsupported recording format.');
        const recorder=new MediaRecorder(stream,{mimeType,audioBitsPerSecond:64000});
        const parts:Blob[]=[];
        recorder.ondataavailable=e=>parts.push(e.data);
        recorder.onstop=async()=>{
          stop(stream);
          if(panel!==d)return;
          record.disabled=true;record.textContent='Checking audio…';
          try{
            const wave=await voiceWave(new Blob(parts,{type:recorder.mimeType||mimeType}));
            if(panel===d)preview(pair,wave,true);
          }
          catch(err){if(panel===d){close();report(err)}}
        };
        d.querySelectorAll('label').forEach(l=>l.remove());
        const audio=new AudioContext(), analyser=audio.createAnalyser();
        audio.createMediaStreamSource(stream).connect(analyser);
        const wave=document.createElement('canvas');wave.width=300;wave.height=56;record.before(wave);
        const ctx=wave.getContext('2d')!,samples=new Uint8Array(256);
        let frame=0;
        const draw=()=>{
          analyser.getByteTimeDomainData(samples);ctx.clearRect(0,0,300,56);ctx.fillStyle='#1475ef';
          for(let i=0;i<50;i++){const h=Math.min(54,3+Math.abs(samples[i*5]!-128)*2);ctx.fillRect(i*6,28-h/2,3,h)}
          frame=requestAnimationFrame(draw);
        };
        draw();
        let seconds=45;
        const tick=()=>{
          d.querySelector('p')!.textContent='Recording · '+seconds+'s remaining';
          if(seconds--===0&&recorder.state==='recording')recorder.stop();
        };
        recorder.start();tick();
        const timer=setInterval(tick,1000);
        cleanup=()=>{cancelAnimationFrame(frame);void audio.close();clearInterval(timer);if(recorder.state==='recording')recorder.stop();stop(stream)};
        record.textContent='Stop and preview';record.disabled=false;
        record.onclick=()=>{if(recorder.state==='recording')recorder.stop()};
      }catch(e){stop(stream);if(panel===d){close();report(e)}}
    };
    if(recordNow)record.click();
  }
  async function download(pair:string,post:string){
    const {mime,data}=await request<{mime:string;data:string}>('download',pair,{post});
    if(!['image/jpeg','image/png','audio/webm','audio/mp4','audio/ogg','audio/wav','application/pdf'].includes(mime))throw Error('Unsupported attachment.');
    preview(pair,new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:mime}),false);
  }
  function dial(pair:string,handle:string,video:boolean,incoming?:Ring){
    const d=show((incoming?'Incoming ':'')+(video?'video':'voice')+' call',`
      <p>@${esc(handle)}</p><p role="status">Direct calls may reveal your IP address to this friend. Keep this chat open.</p>
      <video autoplay playsinline hidden></video><video autoplay playsinline muted hidden></video>
      <button class="pill dark full" data-start>${incoming?'Answer':'Start call'}</button>
      <div hidden><button data-mute>Mute</button><button data-sound>Mute speaker</button>
      ${video?'<button data-flip>Switch camera</button>':''}</div>`);
    const info=d.querySelector<HTMLElement>('[role=status]')!;
    const start=d.querySelector<HTMLButtonElement>('[data-start]')!;
    const end=d.querySelector<HTMLButtonElement>('[data-dismiss]')!;
    const remote=d.querySelector('video')!, local=d.querySelectorAll('video')[1]!;
    let stream:MediaStream|undefined,timeout=0;
    const hangup=(post:string)=>request('hangup',pair,{post}).catch(()=>{status.textContent='Could not confirm hangup.'});
    currentCall=incoming?.id;
    if(incoming)end.textContent='Decline';
    cleanup=()=>{
      clearTimeout(timeout);stop(stream);peer?.close();peer=undefined;
      local.srcObject=remote.srcObject=null;
      if(currentCall)void hangup(currentCall);
      currentCall=undefined;answering=false;
    };
    start.onclick=async()=>{
      start.hidden=true;end.textContent='End call';info.textContent='Waiting for device permission…';
      try{
        if(!navigator.mediaDevices||!window.RTCPeerConnection)throw Error('Calling is unavailable in this browser.');
        stream=await navigator.mediaDevices.getUserMedia({audio:true,video});
        if(panel!==d){stop(stream);return}
        const {iceServers}=await request<{iceServers:RTCIceServer[]}>('ice',pair);
        if(panel!==d){stop(stream);return}
        const pc=new RTCPeerConnection({iceServers});
        peer=pc;
        for(const track of stream.getTracks())pc.addTrack(track,stream);
        local.srcObject=stream;local.hidden=!video;
        d.querySelector('div')!.hidden=false;
        const mute=d.querySelector<HTMLButtonElement>('[data-mute]')!;
        mute.onclick=()=>{
          const audio=stream!.getAudioTracks()[0]!;
          audio.enabled=!audio.enabled;mute.textContent=audio.enabled?'Mute':'Unmute';
        };
        const sound=d.querySelector<HTMLButtonElement>('[data-sound]')!;
        sound.onclick=()=>{
          remote.muted=!remote.muted;sound.textContent=remote.muted?'Unmute speaker':'Mute speaker';
          if(!remote.muted)void remote.play().catch(()=>{remote.controls=true});
        };
        let front=true;
        const flip=d.querySelector<HTMLButtonElement>('[data-flip]');
        if(flip)flip.onclick=async()=>{
          flip.disabled=true;
          let next:MediaStream|undefined;
          try{
            next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{exact:front?'environment':'user'}}});
            if(panel!==d){stop(next);return}
            const track=next.getVideoTracks()[0]!,old=stream!.getVideoTracks()[0]!;
            await pc.getSenders().find(s=>s.track===old)!.replaceTrack(track);
            if(panel!==d){stop(next);return}
            old.stop();stream!.removeTrack(old);stream!.addTrack(track);front=!front;
          }catch{stop(next);info.textContent='Could not switch cameras.'}
          finally{flip.disabled=false}
        };
        pc.ontrack=e=>{
          remote.srcObject=e.streams[0]??new MediaStream([e.track]);remote.hidden=!video;
          void remote.play().catch(()=>{remote.hidden=false;remote.controls=true});
        };
        pc.onconnectionstatechange=()=>{
          if(panel!==d)return;
          if(pc.connectionState==='connected'){clearTimeout(timeout);info.textContent='Connected'}
          if(pc.connectionState==='failed'){close();status.textContent='Call failed. Try another network.'}
        };
        info.textContent='Connecting…';
        timeout=window.setTimeout(()=>{if(panel===d){close();status.textContent='Call timed out.'}},55000);
        if(incoming)await pc.setRemoteDescription({type:'offer',sdp:incoming.sdp!});
        await pc.setLocalDescription(incoming?await pc.createAnswer():await pc.createOffer());
        if(pc.iceGatheringState!=='complete')await new Promise<void>(resolve=>{
          const timer=setTimeout(resolve,4000);
          pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete'){clearTimeout(timer);resolve()}};
        });
        if(panel!==d)return;
        const {id}=await request<{id:string}>(incoming?'answer':'offer',pair,
          {post:incoming?.id,data:pc.localDescription!.sdp,text:video?'video':'voice'});
        if(panel!==d){void hangup(id);return}
        currentCall=id;
        if(!incoming)info.textContent='Calling @'+handle+'…';
      }catch(e){stop(stream);if(panel===d){close();report(e)}}
    };
  }
  async function sync(pair:string,handle:string,ring:Ring|null){
    if(currentCall&&ring?.id!==currentCall){
      currentCall=undefined;close();status.textContent='Call ended.';return;
    }
    if(!ring)return;
    if(!panel&&!ring.mine&&!ring.answered)dial(pair,handle,ring.video,ring);
    if(peer&&currentCall===ring.id&&ring.mine&&ring.sdp&&!peer.remoteDescription&&!answering){
      answering=true;
      try{await peer.setRemoteDescription({type:'answer',sdp:ring.sdp})}
      catch(e){if(currentCall===ring.id){close();report(e)}}
      finally{answering=false}
    }
  }
  return {attach,download,dial,sync,close};
}
