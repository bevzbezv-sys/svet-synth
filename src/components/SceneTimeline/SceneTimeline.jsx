import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { parts, DEMO_BARS } from '../../javascript/arrangement.js'

const HEIGHT = 64
const TOP = 8
const BASE = 40

// Линия сцен Демо: кривая жизни света. Шарик едет по ней вместе с музыкой,
// его можно тянуть, чтобы перейти в любое место композиции
export default class SceneTimeline extends PureComponent {
  constructor(props) {
    super(props)
    this.svg = React.createRef()
    this.path = React.createRef()
    this.head = React.createRef()
    this.state = { width: 600, current: 0 }
  }

  componentDidMount() {
    this.observer = new ResizeObserver(() => {
      this.setState({ width: this.svg.current.clientWidth || 600 })
    })
    this.observer.observe(this.svg.current)
    this.frame = requestAnimationFrame(this.moveHead)
  }

  componentWillUnmount() {
    this.observer.disconnect()
    cancelAnimationFrame(this.frame)
  }

  x(bar) {
    return (bar / DEMO_BARS) * this.state.width
  }

  y(level) {
    return BASE - (BASE - TOP) * level
  }

  curve() {
    let d = `M0 ${this.y(0)}`
    parts.forEach((part) => {
      const y = this.y(part.level)
      const middle = part.from + (part.to - part.from) / 2
      d += ` C${this.x(part.from + 1.5)} ${y} ${this.x(part.from + 2)} ${y} ${this.x(middle)} ${y}`
      d += ` S${this.x(part.to - 0.5)} ${y} ${this.x(part.to)} ${y}`
    })
    return d
  }

  // Высота линии в точке x: ищем по самой кривой, чтобы шарик не подпрыгивал
  curveY(x) {
    const path = this.path.current
    if (!path) return BASE
    let low = 0
    let high = path.getTotalLength()
    for (let i = 0; i < 14; i++) {
      const middle = (low + high) / 2
      if (path.getPointAtLength(middle).x < x) low = middle
      else high = middle
    }
    return path.getPointAtLength(low).y
  }

  moveHead = () => {
    const { visible, getPosition, handleSceneChange } = this.props

    if (visible && this.head.current) {
      const bar = Math.min(DEMO_BARS - 0.001, getPosition())
      const x = this.x(bar)
      this.head.current.setAttribute('cx', x)
      this.head.current.setAttribute('cy', this.curveY(x))

      const current = parts.findIndex(
        (part) => bar >= part.from && bar < part.to
      )
      if (current !== this.state.current) {
        this.setState({ current })
        handleSceneChange(current)
      }
    }

    this.frame = requestAnimationFrame(this.moveHead)
  }

  seekTo(e) {
    const rect = this.svg.current.getBoundingClientRect()
    const bar = ((e.clientX - rect.left) / rect.width) * DEMO_BARS
    this.props.handleSeek(Math.max(0, Math.min(DEMO_BARS - 0.01, bar)))
  }

  handlePointerDown = (e) => {
    if (!this.props.visible) return
    e.currentTarget.setPointerCapture(e.pointerId)
    this.seekTo(e)
  }

  handlePointerMove = (e) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) this.seekTo(e)
  }

  render() {
    const { visible } = this.props
    const { width, current } = this.state
    const short = width < 480

    return (
      <div className={classnames('SceneTimeline', { visible })}>
        <span className="label">сцены</span>
        <svg
          ref={this.svg}
          aria-label="Сцены Демо"
          onPointerDown={this.handlePointerDown}
          onPointerMove={this.handlePointerMove}
        >
          <defs>
            <linearGradient id="sceneFade" x1="0" x2="1">
              <stop offset="0" stopColor="#fff" stopOpacity=".2" />
              <stop offset=".5" stopColor="#fff" />
              <stop offset="1" stopColor="#fff" stopOpacity=".2" />
            </linearGradient>
          </defs>
          {parts.map((part, i) => (
            <g key={part.name}>
              <line
                x1={this.x(part.from)}
                x2={this.x(part.from)}
                y1={TOP}
                y2={BASE + 4}
                stroke="#3a3638"
              />
              <text
                x={this.x(part.from) + 5}
                y={BASE + 18}
                fontSize="11"
                fill={i === current ? '#fff' : '#8f8a8e'}
              >
                {short ? i + 1 : `${i + 1} ${part.name}`}
              </text>
            </g>
          ))}
          <path
            ref={this.path}
            d={this.curve()}
            fill="none"
            stroke="url(#sceneFade)"
            strokeWidth="2"
            filter="url(#glowSoft)"
          />
          <circle
            ref={this.head}
            r="5"
            cx="0"
            cy={this.y(0)}
            fill="#fff"
            filter="url(#glowSoft)"
          />
        </svg>
      </div>
    )
  }
}
