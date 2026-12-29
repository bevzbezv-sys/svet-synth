// Шейдеры света. Повторяют сеть TouchDesigner:
// шум раскладывает сетку точек в 3D (Noise TOP «pose» → geo1), второй шум
// задаёт размер («scale»); дальше RGB-задержка, лучи и шлейф
// (radialBlur → feedback) и яркость от средних частот (level2)

const NOISE = `
vec3 mod289(vec3 x){return x-floor(x*(1./289.))*289.;}
vec4 mod289(vec4 x){return x-floor(x*(1./289.))*289.;}
vec4 permute(vec4 x){return mod289(((x*34.)+1.)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-.85373472095314*r;}
float snoise(vec3 v){
 const vec2 C=vec2(1./6.,1./3.);const vec4 D=vec4(0.,.5,1.,2.);
 vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
 vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
 vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
 i=mod289(i);
 vec4 p=permute(permute(permute(i.z+vec4(0.,i1.z,i2.z,1.))+i.y+vec4(0.,i1.y,i2.y,1.))+i.x+vec4(0.,i1.x,i2.x,1.));
 float n_=.142857142857;vec3 ns=n_*D.wyz-D.xzx;
 vec4 j=p-49.*floor(p*ns.z*ns.z);
 vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.*x_);
 vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.-abs(x)-abs(y);
 vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
 vec4 s0=floor(b0)*2.+1.;vec4 s1=floor(b1)*2.+1.;vec4 sh=-step(h,vec4(0.));
 vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
 vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
 vec4 nm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
 p0*=nm.x;p1*=nm.y;p2*=nm.z;p3*=nm.w;
 vec4 m=max(.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.);m=m*m;
 return 42.*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));}
`

const pointsVert = `precision highp float;
attribute vec2 aUV;
uniform mat4 uMVP;uniform float uZ,uGrow,uPx,uScaleZ,uSpread,uWave,uDensity,uDepth;
varying float vS,vNear,vSoft;
${NOISE}
void main(){
 // волны: часть трека задаёт крупность
 // плотность (пэд): больше складок и слоёв ткани
 vec2 q=(aUV-.5)*mix(1.,1.3,uWave)*(.7+1.1*uDensity);
 vec3 p=vec3(snoise(vec3(q,uZ)),snoise(vec3(q+vec2(17.3,3.1),uZ)),snoise(vec3(q+vec2(41.7,9.2),uZ)));
 p*=mix(.62,.95,uWave);
 p+=mix(.1,.2,uWave)*(.5+1.1*uDensity)*vec3(snoise(vec3(q*2.4,uZ*1.3+5.)),snoise(vec3(q*2.4+11.,uZ*1.3)),snoise(vec3(q*2.4+23.,uZ*1.3)));
 // складки не должны раздувать вуаль: размер — работа звона
 p*=uGrow*(1.-.18*uDensity);
 float s=clamp(.5+.6*snoise(vec3(q*3.,uScaleZ)),0.,1.);
 p*=uSpread;
 gl_Position=uMVP*vec4(p,1.);
 // глубина: ближние точки ярче, дальние тонут в дымке; вне резкости
 // точки расплываются в мягкие пятна, как в объективе
 float w=gl_Position.w;
 vNear=clamp((3.9-w)/1.8,0.,1.);
 float blur=1.+uDepth*2.2*min(1.,abs(w-2.85)*1.4);
 gl_PointSize=max(1.,uPx*(.3+1.2*s)/w*blur);
 vSoft=1./(blur*blur);
 vS=s;
}`

const pointsFrag = `precision mediump float;
uniform float uAlpha,uChannel;uniform highp float uDepth;varying float vS,vNear,vSoft;
void main(){vec2 c=gl_PointCoord-.5;float d=dot(c,c);if(d>.25)discard;
 float a=uAlpha*(1.-d*4.)*(.4+vS);
 // ближнее светит сильнее, дальнее — тусклее и холоднее (воздушная дымка)
 a*=mix(1.,mix(.45,1.6,vNear),uDepth)*mix(1.,vSoft*1.6,uDepth);
 vec3 tint=mix(vec3(1.),mix(vec3(.75,.9,1.25),vec3(1.12,1.,.88),vNear),uDepth);
 a*=uChannel<.5?tint.r:uChannel<1.5?tint.g:tint.b;
 gl_FragColor=vec4(a,a,a,1.);}`

const quadVert = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

// лучи и шлейф: radialBlur (красный размыт сильнее) → add → feedback
const fbFrag = `precision highp float;
uniform sampler2D uNow,uPrev;uniform vec2 uRes;uniform float uDecay,uRays,uLen,uZoom,uBlur;
void main(){vec2 uv=gl_FragCoord.xy/uRes;vec2 c=vec2(.5);vec2 d=uv-c;
 vec3 now=texture2D(uNow,uv).rgb;
 vec3 acc=vec3(0.);float ws=0.;
 for(int i=0;i<48;i++){float k=float(i)/48.;float w=1.-k*.6;
  vec2 pr=c+d*(1.-k*uLen*1.04);vec2 off=vec2(-d.y,d.x)*(.04+.08*k);
  acc.r+=(texture2D(uNow,pr).r+texture2D(uNow,pr+off).r+texture2D(uNow,pr-off).r+texture2D(uNow,pr+off.yx*.7).r)*.25*w;
  acc.g+=texture2D(uNow,c+d*(1.-k*uLen)).g*w;
  acc.b+=texture2D(uNow,c+d*(1.-k*uLen*.96)).b*w;ws+=w;}
 acc/=ws;
 vec3 cur=now+acc*uRays;
 // задержка: прошлые кадры расходятся кругами — отголоски вспышек
 vec2 z=(uv-.5)*uZoom+.5;
 vec3 prev=texture2D(uPrev,z).rgb;
 // реверб: след мягко размывается, как звук в зале
 vec2 px=2./uRes;
 vec3 soft=(texture2D(uPrev,z+vec2(px.x,0.)).rgb+texture2D(uPrev,z-vec2(px.x,0.)).rgb+texture2D(uPrev,z+vec2(0.,px.y)).rgb+texture2D(uPrev,z-vec2(0.,px.y)).rgb)*.25;
 prev=mix(prev,soft,uBlur);
 gl_FragColor=vec4(cur+max(prev*uDecay-2./255.,0.),1.);}`

// яркость (brightness от mid, gamma 1.26), вспышка и точка в центре
const postFrag = `precision highp float;
uniform sampler2D uTex;uniform vec2 uRes;uniform float uBright,uFlash,uDot,uTime;
uniform float uPixel,uGrain,uWarm,uTear,uDouble,uPhase,uPhaseRate,uDepth,uGlow;
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec3 look(vec2 uv){
 // хорус: облако двоится и чуть расходится
 vec3 c=texture2D(uTex,uv).rgb;
 if(uDouble>0.){c=c*.62+texture2D(uTex,uv+vec2(uDouble,0.)).rgb*vec3(.5,.62,.75)+texture2D(uTex,uv-vec2(uDouble*.7,0.)).rgb*vec3(.4,.32,.25);}
 return c;}
void main(){
 vec2 uv=gl_FragCoord.xy/uRes;
 // восьмибитка: свет рассыпается на крупные пиксели
 if(uPixel>1.){vec2 cell=uPixel/uRes;uv=(floor(uv/cell)+.5)*cell;}
 // кольцевая: строки света рвутся и дрожат
 if(uTear>0.){float row=floor(uv.y*uRes.y/6.);uv.x+=uTear*(hash(vec2(row,floor(uTime*24.)))-.5);}
 vec3 col=look(uv)*uBright;
 // ореол: яркие места мягко светятся вокруг, как свет в воздухе
 if(uDepth>0.){vec3 g=vec3(0.);
  for(int i=0;i<12;i++){float an=float(i)*.5236;vec2 o=vec2(cos(an),sin(an))/uRes*uRes.y;
   g+=texture2D(uTex,uv+o*.018).rgb+texture2D(uTex,uv+o*.045).rgb*.6;}
  col+=g/19.2*uBright*.55*uDepth;}
 col=pow(col,vec3(1./1.26));
 col=1.-exp(-col*1.5);
 // фейзер: по свету плывут цветовые волны
 if(uPhase>0.){float a=uPhase*2.2*sin(uv.x*6.2832+uv.y*3.1+uTime*uPhaseRate*6.2832);
  float cs=cos(a),sn=sin(a);mat3 m=mat3(.299,.587,.114,.299,.587,.114,.299,.587,.114)+mat3(.701,-.587,-.114,-.299,.413,-.114,-.3,-.588,.886)*cs+mat3(.168,.330,-.497,-.328,.035,.292,1.25,-1.05,-.203)*sn;
  col=clamp(col*m,0.,1.);}
 // сатурация: свет теплеет и зернится, как плёнка
 if(uWarm>0.){col*=mix(vec3(1.),vec3(1.12,.98,.8),uWarm);col=mix(col,col*col*(3.-2.*col),uWarm*.6);}
 if(uGrain>0.){col+=(hash(gl_FragCoord.xy+fract(uTime)*97.)-.5)*uGrain;}
 // виньетка и тонкое зерно: картинка, а не плоский экран
 if(uDepth>0.){vec2 v=uv-.5;v.x*=uRes.x/uRes.y;col*=1.-uDepth*.45*smoothstep(.35,1.05,length(v));
  col+=(hash(gl_FragCoord.xy+fract(uTime*7.)*131.)-.5)*.018*uDepth;}
 col+=uFlash;
 float r=(.0055+.003*max(0.,uDot-.5))*uRes.y;
 float dd=length(gl_FragCoord.xy-.5*uRes);
 col+=vec3(smoothstep(r,r*.55,dd)+.35*exp(-dd*dd/(r*r*9.)))*uDot;
 // яркость фона (кнопка «Яркость») — в самом конце, после всех пересветов,
 // иначе в ярких местах её не видно
 gl_FragColor=vec4(col*uGlow,1.);
}`

export { pointsVert, pointsFrag, quadVert, fbFrag, postFrag }
