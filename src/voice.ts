// Decode before sending so the recorder's browser-specific container never
// becomes a compatibility requirement on the recipient's phone.
export async function voiceWave(blob:Blob){
  const rate=10000;
  const context=new OfflineAudioContext(1,1,rate);
  const decoded=await context.decodeAudioData(await blob.arrayBuffer()).catch(()=>{
    throw Error('Could not decode the recording. Please record it again.');
  });
  if(decoded.duration<0.25||decoded.duration>49)throw Error('Record between 1 and 45 seconds.');
  const render=new OfflineAudioContext(1,Math.ceil(decoded.duration*rate),rate);
  const source=render.createBufferSource();
  source.buffer=decoded;source.connect(render.destination);source.start();
  const samples=(await render.startRendering()).getChannelData(0);
  if(!samples.some(x=>Math.abs(x)>0.001))throw Error('No sound detected. Check your microphone and record again.');
  const buffer=new ArrayBuffer(44+samples.length*2),v=new DataView(buffer);
  const tag=(offset:number,s:string)=>{for(let i=0;i<s.length;i++)v.setUint8(offset+i,s.charCodeAt(i))};
  tag(0,'RIFF');v.setUint32(4,buffer.byteLength-8,true);tag(8,'WAVEfmt ');
  v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
  v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);
  v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,buffer.byteLength-44,true);
  samples.forEach((x,i)=>v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,x))*32767),true));
  return new Blob([buffer],{type:'audio/wav'});
}
