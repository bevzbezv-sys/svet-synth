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
uniform mat4 uMVP;uniform float uZ,uGrow,uPx,uScaleZ,uSpread,uWave;
varying float vS;
${NOISE}
void main(){
 // волны: часть трека задаёт крупность
 vec2 q=(aUV-.5)*mix(1.,1.3,uWave);
 vec3 p=vec3(snoise(vec3(q,uZ)),snoise(vec3(q+vec2(17.3,3.1),uZ)),snoise(vec3(q+vec2(41.7,9.2),uZ)));
 p*=mix(.62,.95,uWave);
 p+=mix(.1,.2,uWave)*vec3(snoise(vec3(q*2.4,uZ*1.3+5.)),snoise(vec3(q*2.4+11.,uZ*1.3)),snoise(vec3(q*2.4+23.,uZ*1.3)));
 p*=uGrow;
 float s=clamp(.5+.6*snoise(vec3(q*3.,uScaleZ)),0.,1.);
 p*=uSpread;
 gl_Position=uMVP*vec4(p,1.);
 gl_PointSize=max(1.,uPx*(.3+1.2*s)/gl_Position.w);
 vS=s;
}`

const pointsFrag = `precision mediump float;
uniform float uAlpha;varying float vS;
void main(){vec2 c=gl_PointCoord-.5;float d=dot(c,c);if(d>.25)discard;
 float a=uAlpha*(1.-d*4.)*(.4+vS);gl_FragColor=vec4(a,a,a,1.);}`

const quadVert = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

// лучи и шлейф: radialBlur (красный размыт сильнее) → add → feedback
const fbFrag = `precision highp float;
uniform sampler2D uNow,uPrev;uniform vec2 uRes;uniform float uDecay,uRays,uLen;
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
 vec2 z=(uv-.5)*.997+.5;
 gl_FragColor=vec4(cur+max(texture2D(uPrev,z).rgb*uDecay-2./255.,0.),1.);}`

// яркость (brightness от mid, gamma 1.26), вспышка и точка в центре
const postFrag = `precision highp float;
uniform sampler2D uTex;uniform vec2 uRes;uniform float uBright,uFlash,uDot;
void main(){
 vec2 uv=gl_FragCoord.xy/uRes;
 vec3 col=texture2D(uTex,uv).rgb*uBright;
 col=pow(col,vec3(1./1.26));
 col=1.-exp(-col*1.5);
 col+=uFlash;
 float r=(.0055+.003*max(0.,uDot-.5))*uRes.y;
 float dd=length(gl_FragCoord.xy-.5*uRes);
 col+=vec3(smoothstep(r,r*.55,dd)+.35*exp(-dd*dd/(r*r*9.)))*uDot;
 gl_FragColor=vec4(col,1.);
}`

export { pointsVert, pointsFrag, quadVert, fbFrag, postFrag }
