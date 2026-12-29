import React, { PureComponent } from 'react'

// Название из света. Буквы собраны так же, как облако в сети TouchDesigner:
// geo1 — светящиеся точки на сетке, размер дышит от шума; rgbaDelay —
// каналы чуть расходятся; radialBlur — короткие лучи, красный длиннее;
// level — яркость дышит, gamma 1.26. Сама иллюминация здесь не рисуется
const vertex = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

const fragment = `precision highp float;
uniform sampler2D uText;uniform vec2 uRes;uniform float uTime;uniform float uCell;
vec3 tex(vec2 p){return texture2D(uText,p).rgb;}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
// geo1: буквы собраны из светящихся точек на сетке, как облако —
// из кружков circle1; размер точки дышит от шума (Noise TOP «scale»)
float dots(vec2 px,vec2 shift){
 vec2 cell=floor((px+shift)/uCell);
 vec2 center=(cell+.5)*uCell-shift;
 vec2 uv=center/uRes;uv.y=1.-uv.y;
 float cover=tex(uv).r;
 float n=hash(cell);
 float size=.25+.5*(.5+.5*sin(uTime*(.6+n)+n*6.283));
 if(cover<.02)return 0.;
 float r=uCell*.42*size;
 float d=length(px-center);
 // мягкая светящаяся точка, как кружок облака
 return cover*exp(-d*d/(r*r+.5))*(.5+.7*n);}
void main(){
 vec2 px=gl_FragCoord.xy;
 vec2 uv=px/uRes;uv.y=1.-uv.y;
 vec2 c=vec2(.5);vec2 d=uv-c;
 float breath=.5+.5*sin(uTime*.8);
 // rgbaDelay: каналы одних и тех же точек чуть разъехались
 float shift=uCell*(.12+.1*breath);
 vec3 col=vec3(dots(px,vec2(shift,0.)),dots(px,vec2(0.)),dots(px,vec2(-shift,0.)));
 // radialBlur: короткие лучи от букв, красный тянется дальше
 float len=.04+.05*breath;
 vec3 acc=vec3(0.);float ws=0.;
 for(int i=0;i<24;i++){float k=float(i)/24.;float w=1.-k*.6;
  acc.r+=tex(c+d*(1.-k*len*1.06)).r*w;
  acc.g+=tex(c+d*(1.-k*len)).g*w;
  acc.b+=tex(c+d*(1.-k*len*.94)).b*w;ws+=w;}
 acc/=ws;
 col+=acc*(.18+.18*breath);
 // level: яркость дышит, gamma 1.26
 col*=1.2+.5*breath;
 col=pow(col,vec3(1./1.26));
 col=1.-exp(-col*1.8);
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
    const size = Math.min(height * 0.72, width * 0.26)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#fff'
    ctx.font = '800 ' + size + 'px ' + family
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(this.props.text, width / 2, height / 2)

    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, text)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.viewport(0, 0, width, height)
    gl.uniform2f(gl.getUniformLocation(this.program, 'uRes'), width, height)
    // шаг сетки точек: чем крупнее буквы, тем крупнее точки
    gl.uniform1f(
      gl.getUniformLocation(this.program, 'uCell'),
      Math.max(4, Math.round(size / 18))
    )
  }

  frame() {
    const { gl } = this
    // Пока экран входа скрыт, буквы не рисуем
    if (!this.props.paused) {
      const t = (performance.now() - this.start) / 1000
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
