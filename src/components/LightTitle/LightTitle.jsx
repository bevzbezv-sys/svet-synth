import React, { PureComponent } from 'react'

// Название из света. Буквы проходят ту же обработку, что и облако в сети
// TouchDesigner: level — разгораются из темноты (по краю бежит блик);
// radialBlur — лучи от источника под буквами уходят вверх, красный длиннее;
// rgbaDelay — каналы лучей чуть сдвинуты, отсюда цветная кайма;
// gamma 1.26. Потом буквы спокойно дышат. Иллюминация здесь не рисуется
const vertex = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

const fragment = `precision highp float;
uniform sampler2D uText;uniform vec2 uRes;uniform float uTime;
float tex(vec2 p){return texture2D(uText,p).r;}
void main(){
 vec2 uv=gl_FragCoord.xy/uRes;uv.y=1.-uv.y;
 float t=uTime;
 float letters=tex(uv);
 // Край букв: по нему бежит блик, пока буквы ещё тёмные
 vec2 px=1.5/uRes;
 float gx=tex(uv+vec2(px.x,0.))-tex(uv-vec2(px.x,0.));
 float gy=tex(uv+vec2(0.,px.y))-tex(uv-vec2(0.,px.y));
 float edge=clamp(length(vec2(gx,gy))*1.6,0.,1.);
 float sweep=fract(t/7.)*1.6-.3;
 float band=exp(-pow((uv.x-sweep)*5.,2.));
 // level: буквы разгораются из темноты, потом мягко дышат
 float fill=smoothstep(1.,3.5,t);
 float breath=.5+.5*sin(t*.8);
 // radialBlur от источника под буквами: лучи уходят вверх,
 // красный тянется дальше, синий короче (как в сети TD)
 vec2 c=vec2(.5,1.9);vec2 d=uv-c;
 float len=.13+.04*breath;
 vec3 acc=vec3(0.);float ws=0.;
 for(int i=0;i<36;i++){float k=float(i)/36.;float w=exp(-k*2.2);
  // лучи — мягкие столбы света: чем дальше от букв, тем шире размыты
  vec2 side=vec2(.035*k+.004,0.);
  vec2 pr=c+d*(1.-k*len*1.15);vec2 pg=c+d*(1.-k*len);vec2 pb=c+d*(1.-k*len*.82);
  // rgbaDelay: каналы чуть сдвинуты — цветная кайма лучей
  acc.r+=(tex(pr+side)+tex(pr)+tex(pr-side))/3.*w;
  acc.g+=(tex(pg+side)+tex(pg)+tex(pg-side))/3.*w;
  acc.b+=(tex(pb+side)+tex(pb)+tex(pb-side))/3.*w;ws+=w;}
 acc/=ws;
 float rays=smoothstep(2.,4.,t)*(1.-.55*smoothstep(5.5,8.,t))+.12*breath*smoothstep(6.,9.,t);
 vec3 col=vec3(letters)*(.05+.9*fill*(.9+.1*breath));
 // блик по краю — с цветной каймой, как в призме
 float er=clamp(length(vec2(tex(uv+vec2(px.x*2.,0.))-tex(uv-vec2(px.x*0.,0.)),gy))*1.6,0.,1.);
 float eb=clamp(length(vec2(tex(uv+vec2(px.x*0.,0.))-tex(uv-vec2(px.x*2.,0.)),gy))*1.6,0.,1.);
 col+=vec3(er*1.1,edge,eb*1.2)*band*(1.5-fill)*1.6;
 col+=max(acc-vec3(letters)*.5,0.)*rays*1.3*vec3(.95,.9,1.12);
 col=pow(max(col,0.),vec3(1./1.26));
 col=1.-exp(-col*1.7);
 gl_FragColor=vec4(col,1.);
}`

export default class LightTitle extends PureComponent {
  constructor(props) {
    super(props)
    this.canvas = React.createRef()
    this.frame = this.frame.bind(this)
  }

  componentDidMount() {
    const canvas = this.canvas.current
    const gl = canvas.getContext('webgl', { premultipliedAlpha: false })
    if (!gl) return
    this.gl = gl

    const shader = (type, source) => {
      const s = gl.createShader(type)
      gl.shaderSource(s, source)
      gl.compileShader(s)
      return s
    }
    const program = gl.createProgram()
    gl.attachShader(program, shader(gl.VERTEX_SHADER, vertex))
    gl.attachShader(program, shader(gl.FRAGMENT_SHADER, fragment))
    gl.bindAttribLocation(program, 0, 'a')
    gl.linkProgram(program)
    gl.useProgram(program)
    this.program = program

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    )
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    this.texture = gl.createTexture()
    // для проверки фаз анимации: можно остановить время (frozen)
    canvas.lightTitle = this
    this.start = performance.now()
    this.resize = () => this.draw()
    window.addEventListener('resize', this.resize)
    // Шрифт мог ещё не загрузиться — перерисуем буквы, когда загрузится
    if (document.fonts) document.fonts.ready.then(this.resize)
    this.draw()
    this.raf = requestAnimationFrame(this.frame)
  }

  componentWillUnmount() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
  }

  // Буквы рисуются белым на чёрном — это «источник света» для шейдера
  draw() {
    const { gl } = this
    const canvas = this.canvas.current
    const dpr = Math.min(devicePixelRatio || 1, 2)
    const width = Math.round(canvas.clientWidth * dpr)
    const height = Math.round(canvas.clientHeight * dpr)
    if (!width || !height) return
    canvas.width = width
    canvas.height = height

    const text = document.createElement('canvas')
    text.width = width
    text.height = height
    const ctx = text.getContext('2d')
    const family = getComputedStyle(canvas).fontFamily
    const size = Math.min(height * 0.46, width * 0.26)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#fff'
    ctx.font = '800 ' + size + 'px ' + family
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // буквы ниже середины: сверху место для лучей
    ctx.fillText(this.props.text, width / 2, height * 0.64)

    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, text)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.viewport(0, 0, width, height)
    gl.uniform2f(gl.getUniformLocation(this.program, 'uRes'), width, height)
  }

  frame() {
    const { gl } = this
    // Пока экран входа скрыт, буквы не рисуем
    if (!this.props.paused) {
      const t =
        this.frozen !== undefined
          ? this.frozen
          : (performance.now() - this.start) / 1000
      gl.uniform1f(gl.getUniformLocation(this.program, 'uTime'), t)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    this.raf = requestAnimationFrame(this.frame)
  }

  render() {
    return (
      <h1 className="LightTitle">
        <span className="label">{this.props.text}</span>
        <canvas ref={this.canvas} aria-hidden="true" />
      </h1>
    )
  }
}
