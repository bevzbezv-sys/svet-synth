import React, { PureComponent } from 'react'

// Название из света. Буквы проходят ту же обработку, что и облако в сети
// TouchDesigner: level — буквы разгораются из темноты, по краю бежит блик;
// blur — мягкое свечение по контуру; rgbaDelay — каналы свечения разной
// ширины, отсюда цветная кайма; дальше свечение ровно дышит; gamma 1.26
const vertex = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'

const fragment = `precision highp float;
uniform sampler2D uText;uniform vec2 uRes;uniform float uTime;
// в текстуре: r — сами буквы, g — близкое размытие, b — дальнее
vec3 tex(vec2 p){return texture2D(uText,p).rgb;}
void main(){
 vec2 uv=gl_FragCoord.xy/uRes;uv.y=1.-uv.y;
 float t=uTime;
 vec2 c=vec2(.5);vec2 d=uv-c;
 float letters=tex(uv).r;
 // Появление: тёмные буквы, по краю пробегает блик, буквы разгораются
 vec2 px=1.5/uRes;
 float gx=tex(uv+vec2(px.x,0.)).r-tex(uv-vec2(px.x,0.)).r;
 float gy=tex(uv+vec2(0.,px.y)).r-tex(uv-vec2(0.,px.y)).r;
 float edge=clamp(length(vec2(gx,gy))*1.6,0.,1.);
 float sweep=t/2.4*1.6-.3;
 float band=exp(-pow((uv.x-sweep)*5.,2.))*(1.-smoothstep(2.4,3.,t));
 float fill=smoothstep(1.,3.5,t);
 // level: дальше свечение ровно дышит
 float breath=.5-.5*cos(6.2832*max(t-3.5,0.)/7.);
 float glowAmt=smoothstep(2.,4.,t)*(.3+.7*breath);
 // rgbaDelay: свечение в каждом канале разной ширины — цветная кайма
 vec3 nearGlow=vec3(tex(c+d*.975).g,tex(uv).g,tex(c+d*1.025).g);
 vec3 farGlow=vec3(tex(c+d*.955).b,tex(uv).b,tex(c+d*1.045).b);
 vec3 glow=nearGlow*.8+farGlow*.9;
 // в окошках букв (в, е) свет не копится: там вокруг одни буквы
 float enclosed=smoothstep(.42,.7,tex(uv).b);
 glow*=(1.-letters)*(1.-.85*enclosed);
 vec3 col=vec3(letters)*(.06+.88*fill);
 col+=glow*glowAmt*vec3(1.,.92,1.1);
 // блик с цветной каймой, как в призме
 float er=clamp(length(vec2(tex(uv+vec2(px.x*2.,0.)).r-letters,gy))*1.6,0.,1.);
 float eb=clamp(length(vec2(letters-tex(uv-vec2(px.x*2.,0.)).r,gy))*1.6,0.,1.);
 col+=vec3(er*1.1,edge,eb*1.2)*band*1.8;
 col=pow(max(col,0.),vec3(1./1.26));
 col=1.-exp(-col*1.8);
 gl_FragColor=vec4(col,1.);
}`

// Размытие: три прохода коробочного размытия по строкам и столбцам —
// почти гауссово, мягкое, без зерна и острых углов
function blur(source, width, height, radius) {
  let a = Float32Array.from(source)
  let b = new Float32Array(a.length)
  const pass = (from, to, step, count, stride, lines) => {
    for (let line = 0; line < lines; line++) {
      const base = line * stride
      let sum = 0
      for (let i = -radius; i <= radius; i++) {
        sum += from[base + Math.min(count - 1, Math.max(0, i)) * step]
      }
      for (let i = 0; i < count; i++) {
        to[base + i * step] = sum / (radius * 2 + 1)
        const add = Math.min(count - 1, i + radius + 1)
        const sub = Math.max(0, i - radius)
        sum += from[base + add * step] - from[base + sub * step]
      }
    }
  }
  for (let k = 0; k < 3; k++) {
    pass(a, b, 1, width, width, height)
    pass(b, a, width, height, 1, width)
  }
  return a
}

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

  // Тап по экрану пропускает вступление: буквы сразу горят
  componentDidUpdate(previous) {
    if (this.props.skip && !previous.skip) {
      const t = (performance.now() - this.start) / 1000
      if (t < 4.5) this.start = performance.now() - 4500
    }
  }

  componentWillUnmount() {
    cancelAnimationFrame(this.raf)
    window.removeEventListener('resize', this.resize)
  }

  // Буквы рисуются белым на чёрном — это «источник света» для шейдера
  draw() {
    const { gl } = this
    const canvas = this.canvas.current
    // лучей много — холст считается чуть мельче, свет и так мягкий
    const dpr = Math.min(devicePixelRatio || 1, 1.5)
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
    const size = Math.min(height * 0.5, width * 0.22)
    ctx.fillStyle = '#000'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#fff'
    ctx.font = '800 ' + size + 'px ' + family
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // Буквы чуть разрежены, чтобы свет от соседних не сливался
    const letters = Array.from(this.props.text)
    const gap = size * 0.06
    const widths = letters.map((letter) => ctx.measureText(letter).width)
    const total =
      widths.reduce((sum, w) => sum + w, 0) + gap * (letters.length - 1)
    ctx.textAlign = 'left'
    let x = (width - total) / 2
    letters.forEach((letter, i) => {
      ctx.fillText(letter, x, height / 2)
      x += widths[i] + gap
    })

    // Свечение считается один раз: буквы размываются (как blur в TD)
    // близко и далеко, и всё кладётся в три канала одной текстуры
    const image = ctx.getImageData(0, 0, width, height)
    const shape = new Float32Array(width * height)
    for (let i = 0; i < shape.length; i++) {
      shape[i] = image.data[i * 4] / 255
    }
    const near = blur(shape, width, height, Math.round(size * 0.06))
    const far = blur(shape, width, height, Math.round(size * 0.2))
    for (let i = 0; i < shape.length; i++) {
      image.data[i * 4 + 1] = Math.min(255, near[i] * 255 * 1.3)
      image.data[i * 4 + 2] = Math.min(255, far[i] * 255)
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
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
