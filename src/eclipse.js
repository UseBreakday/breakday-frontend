// The eclipse: a black disc with light behind it. One fragment shader draws everything.
export const BASE = { cx: 0, cy: 0, R: .3, glow: 1, spread: 1, iris: 0, blade: 0, ticks: 0, lit: 0, flare: 0, flood: 0, stream: 0, moon: 0, hueA: 0, hueB: 1 };
const KEYS = Object.keys(BASE);
const VERT = `attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;
const FRAG = threads => `precision highp float;
uniform vec2 uRes, uPtr; uniform float uT, uN, ${KEYS.map(k => 'u_' + k).join(', ')};
const float PI=3.14159265;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*noise(p); p=p*2.03+7.1; a*=.5; } return s; }
vec3 ramp(float t){ t=clamp(t,0.,1.)*4.;
  vec3 a=vec3(1.,.63,.24),b=vec3(1.,.3,.22),c=vec3(.9,.2,.58),d=vec3(.43,.27,1.),e=vec3(.13,.47,1.);
  return t<1.?mix(a,b,t):t<2.?mix(b,c,t-1.):t<3.?mix(c,d,t-2.):mix(d,e,t-3.); }
vec3 hue(float t){ return ramp(mix(u_hueA,u_hueB,abs(fract(t)*2.-1.))); }
void main(){
  float m=min(uRes.x,uRes.y); vec2 p=(gl_FragCoord.xy-.5*uRes)/m-vec2(u_cx,u_cy);
  float R=u_R, px=1./(m*R), r=length(p), x=r/R, th=atan(p.x,p.y), T=th/(2.*PI);
  vec3 col=vec3(0.);
  vec2 sp=gl_FragCoord.xy/m*42.; float st=hash(floor(sp)); vec2 sc=fract(sp)-.5-(vec2(hash(floor(sp)+3.),hash(floor(sp)+9.))-.5)*.7;
  col+=vec3(.8,.85,1.)*step(.972,st)*smoothstep(.055,.0,length(sc))*(.25+.35*sin(uT*.7+st*900.))*(1.-u_flood);
  vec3 tint=hue(T*1.+uT*.012+.12);
  float out1=smoothstep(1.-px*1.5,1.+px*1.5,x);
  // soft light
  float ray=.62+.38*fbm(vec2(cos(th),sin(th))*2.6+vec2(uT*.05,-uT*.04))*1.6;
  float streak=fbm(vec2(cos(th),sin(th))*9.+uT*.03); 
  float e=max(x-1.,0.);
  float halo=pow(1./(1.+e*4.2),3.2)*ray+.35*pow(1./(1.+e*1.6),4.)*smoothstep(.3,.8,streak);
  col+=out1*tint*halo*u_glow*.62;
  col+=out1*mix(tint,vec3(1.,.95,.9),.72)*exp(-e*34.)*(.25+1.1*u_glow)*(.55+.45*ray);
  col+=out1*vec3(1.,.97,.94)*exp(-e*160.)*(.35+1.3*u_glow);
  // silk threads, three braids
  if(u_spread>.01){ vec3 sum=vec3(0.);
    for(int s=0;s<3;s++){ float fs=float(s), dir=mod(fs,2.)<.5?1.:-1., k=7.+fs*4.;
      float base=1.+(.13+.30*fs)*u_spread, am=(.10+.055*fs)*u_spread*(.78+.22*sin(2.*th+uT*.13*dir+fs));
      float fade=(1.-fs*.24);
      for(int j=0;j<${threads};j++){ float ph=2.*PI*float(j)/${threads}.+uT*.11*dir+fs;
        float q=k*th*dir+ph, ri=base+am*sin(q), sl=am*k*cos(q)/ri, d=abs(x-ri)/sqrt(1.+sl*sl);
        float w=px*.85; float I=exp(-d*d/(w*w))*.95+.10*w*2./(d+w*2.);
        sum+=hue(T+fs*.17+float(j)*.012+uT*.012)*I*fade*(.35+.65*smoothstep(-1.,1.,sin(3.*th+ph+uT*.3))); } }
    col+=out1*sum*min(1.,u_glow*1.05)*smoothstep(2.9,1.,x)*.95; }
  // day ticks
  if(u_ticks>.01){ float a=fract(T), f=(fract(a*uN)-.5)/uN*2.*PI*x, id=floor(a*uN)/uN; float mon=step(fract(id*12.+.0001),12./uN);
    float len=smoothstep(1.13-px,1.13+px,x)*(1.-smoothstep(1.165+mon*.035-px,1.165+mon*.035+px,x));
    float ln=1.-smoothstep(px*.45,px*1.35,abs(f)); float on=step(id,u_lit-.0001);
    vec3 tc=mix(vec3(.30),mix(hue(a*.5),vec3(1.),.55)*1.5,on);
    col=mix(col,col*.35,u_ticks*smoothstep(1.06,1.12,x)*(1.-smoothstep(1.2,1.4,x)));
    col+=tc*ln*len*u_ticks;
    float ma=u_lit*2.*PI; vec2 mp=vec2(sin(ma),cos(ma))*1.147; float md=length(p/R-mp); col+=u_ticks*vec3(1.,.93,.85)*(smoothstep(.026,.018,md)*1.6+.012/(md*md*14.+.02)*.5); }
  // friend, a small second light on its own orbit
  if(u_moon>.01){ float a=-.75+uT*.12; vec2 q=vec2(cos(a),sin(a)*.96)*1.62; float d=length(p/R-q); float orb=1.-smoothstep(px*.6,px*1.8,abs(x-1.62));
    col+=u_moon*(vec3(.5,.62,1.)*orb*.4*(.3+.7*smoothstep(1.9,0.,d))+vec3(.72,.83,1.)*(smoothstep(.078,.066,d)*1.4+.018/(d*d*8.+.03))); }
  // disc face
  if(x<1.+px*2.){ float in1=1.-out1; vec3 face=vec3(.004,.004,.006);
    face+=tint*pow(x,14.)*.10*u_glow;
    if(u_blade>.01||u_iris>.001){ float h=u_iris*1.12, sw=.95*(1.-u_iris*.5)*x+u_iris*1.1; vec2 q=mat2(cos(sw),-sin(sw),sin(sw),cos(sw))*p/R; float best=-9.,sec=-9.,bi=0.;
      for(int i=0;i<11;i++){ float a=2.*PI*float(i)/11.; float v=dot(q,vec2(cos(a),sin(a))); if(v>best){ sec=best; best=v; bi=float(i);} else if(v>sec) sec=v; }
      float ed=(best-sec), ang=2.*PI*bi/11.-sw; float brushed=noise(vec2(x*190.,bi*9.))*.5+.5;
      float lightd=.5+.5*sin(ang*1.+1.2+uPtr.x*1.2+uPtr.y*.6);
      vec3 metal=vec3(.055,.056,.064)*(.35+1.5*pow(lightd,3.))*(.75+.4*brushed)*(.55+.6*x);
      metal+=vec3(.5,.52,.58)*(1.-smoothstep(0.,px*2.6,ed))*(.2+.6*lightd);
      metal*=1.-.55*smoothstep(.10,0.,ed)*(1.-smoothstep(0.,px*3.,ed)*0.);
      metal+=vec3(.6,.62,.7)*exp(-(1.-x)*70.)*.10;
      face=mix(face,metal,max(u_blade,smoothstep(0.,.06,u_iris)));
      if(u_iris>.001){ float hole=smoothstep(px*1.5,-px*1.5,best-h); vec3 sun=mix(vec3(1.,.96,.9),mix(hue(T),vec3(1.),.35),smoothstep(.2,1.1,x))*(1.7+.5*fbm(p/R*5.+uT*.1)); 
        face+=mix(hue(T),vec3(1.),.4)*exp(-max(best-h,0.)*(7.-4.*u_iris))*.85*smoothstep(0.,.08,u_iris);
        face=mix(face,sun*2.,hole); } }
    col=mix(col,face,in1); }
  // diamond ring flare
  if(u_flare>.01){ vec2 fp=p/R-vec2(.62,.785); float d=length(fp); float a=atan(fp.y,fp.x);
    float s=.03/(d*d*3.+.012)+.10/(d+.06)*pow(abs(cos(a*3.+.5)),40.)*.9+.06/(abs(fp.y)*26.+.12)*exp(-abs(fp.x)*1.1);
    col+=vec3(1.,.95,.88)*s*u_flare*(.95+.05*sin(uT*9.)); }
  col+=vec3(1.,.93,.84)*u_flood*(1.6/(x*x*.25+.35))*1.6;
  col=1.-exp(-col*1.25); col=mix(col,vec3(1.),smoothstep(.55,1.,u_flood));
  col+=(hash(gl_FragCoord.xy+fract(uT))-.5)/255.;
  gl_FragColor=vec4(col,1.); }`;
const PV = `attribute vec4 s; uniform vec2 uRes; uniform float uT,u_R,u_cx,u_cy,u_stream,uD; varying float vA; varying float vH;
void main(){ float l=fract(s.x+uT*(.09+.07*s.y)); float e=1.-pow(1.-l,2.2); float rad=mix(2.4+1.6*s.z,.99,e), a=s.w*6.2832+(1.-e)*1.5;
  float m=min(uRes.x,uRes.y); vec2 p=vec2(sin(a),cos(a))*rad*u_R+vec2(u_cx,u_cy); gl_Position=vec4(p*m/uRes*2.,0.,1.);
  gl_PointSize=(1.2+2.6*s.y*s.y)*uD*(.6+l); vA=u_stream*smoothstep(0.,.18,l)*(1.-smoothstep(.93,1.,l))*step(s.z*.999,u_stream+.001); vH=s.z; }`;
const PF = `precision mediump float; varying float vA; varying float vH; void main(){ float d=length(gl_PointCoord-.5); float g=smoothstep(.5,.05,d); gl_FragColor=vec4(mix(vec3(1.,.72,.4),vec3(1.,.96,.9),vH)*g*vA,1.); }`;

export function eclipse(canvas, { threads = 9 } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) throw new Error('No WebGL here');
  const prog = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(p, o); } gl.linkProgram(p); return p; };
  const A = prog(VERT, FRAG(threads)), B = prog(PV, PF), quad = gl.createBuffer(), dots = gl.createBuffer(), N = 1100;
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, dots); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: N * 4 }, Math.random), gl.STATIC_DRAW);
  const memo = p => { const c = {}; return n => c[n] ??= gl.getUniformLocation(p, n); }, ua = memo(A), ub = memo(B);
  gl.blendFunc(gl.ONE, gl.ONE);
  return {
    canvas,
    size(w, h) { w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } },
    draw(v, t, ptr = [0, 0], dpr = 1) {
      const w = canvas.width, h = canvas.height; gl.viewport(0, 0, w, h); gl.disable(gl.BLEND); gl.useProgram(A);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad); const a = gl.getAttribLocation(A, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
      gl.uniform2f(ua('uRes'), w, h); gl.uniform2f(ua('uPtr'), ptr[0], ptr[1]); gl.uniform1f(ua('uT'), t); gl.uniform1f(ua('uN'), v.R * Math.min(w, h) / dpr > 105 ? 365 : 120);
      for (const k of KEYS) gl.uniform1f(ua('u_' + k), v[k]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (v.stream > .01) {
        gl.enable(gl.BLEND); gl.useProgram(B); gl.bindBuffer(gl.ARRAY_BUFFER, dots); const s = gl.getAttribLocation(B, 's'); gl.enableVertexAttribArray(s); gl.vertexAttribPointer(s, 4, gl.FLOAT, false, 0, 0);
        gl.uniform2f(ub('uRes'), w, h); gl.uniform1f(ub('uT'), t); gl.uniform1f(ub('uD'), dpr); for (const k of ['R', 'cx', 'cy', 'stream']) gl.uniform1f(ub('u_' + k), v[k]);
        gl.drawArrays(gl.POINTS, 0, N);
      }
    }
  };
}
