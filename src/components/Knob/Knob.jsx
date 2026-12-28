import React, { PureComponent } from 'react'

import { clamp } from '../../javascript/utilities.js'

const RADIUS = 26
const ARC = 2 * Math.PI * RADIUS * 0.75

// Ручка: дуга света. Тянуть вверх-вниз, колесо мыши или стрелки
export default class Knob extends PureComponent {
  constructor(props) {
    super(props)
    this.knob = React.createRef()
    this.startY = 0
    this.startValue = 0
  }

  componentDidMount() {
    // Колесо мыши крутит ручку, а не листает страницу
    this.knob.current.addEventListener('wheel', this.handleWheel, {
      passive: false
    })
  }

  componentWillUnmount() {
    this.knob.current.removeEventListener('wheel', this.handleWheel)
  }

  set(value) {
    this.props.handleChange(clamp(value))
  }

  handlePointerDown = (e) => {
    this.startY = e.clientY
    this.startValue = this.props.value
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  handlePointerMove = (e) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    this.set(this.startValue + (this.startY - e.clientY) / 160)
  }

  handleWheel = (e) => {
    e.preventDefault()
    this.set(this.props.value - e.deltaY / 800)
  }

  handleKeyDown = (e) => {
    const up = e.key === 'ArrowUp' || e.key === 'ArrowRight'
    const down = e.key === 'ArrowDown' || e.key === 'ArrowLeft'
    if (!up && !down) return
    e.preventDefault()
    e.stopPropagation()
    this.set(this.props.value + (up ? 0.05 : -0.05))
  }

  render() {
    const { value, label } = this.props
    const angle = ((135 + 270 * value) * Math.PI) / 180

    return (
      <div
        className="Knob"
        ref={this.knob}
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-valuenow={Math.round(value * 100)}
        onPointerDown={this.handlePointerDown}
        onPointerMove={this.handlePointerMove}
        onKeyDown={this.handleKeyDown}
      >
        <svg viewBox="-32 -32 64 64">
          <circle
            r={RADIUS}
            fill="none"
            stroke="#3a3638"
            strokeWidth="3"
            strokeDasharray={`${ARC} 999`}
            transform="rotate(135)"
            strokeLinecap="round"
          />
          <circle
            r={RADIUS}
            fill="none"
            stroke="#fff"
            strokeWidth="3"
            strokeDasharray={`${ARC * value} 999`}
            transform="rotate(135)"
            strokeLinecap="round"
            filter="url(#glowSoft)"
            opacity={0.35 + 0.65 * value}
          />
          <circle
            r="3"
            fill="#fff"
            cx={Math.cos(angle) * RADIUS}
            cy={Math.sin(angle) * RADIUS}
          />
        </svg>
      </div>
    )
  }
}
