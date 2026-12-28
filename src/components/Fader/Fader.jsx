import React, { PureComponent } from 'react'

import { clamp } from '../../javascript/utilities.js'

const PADDING = 10
const DEFAULT_VALUE = 0.8

// Фейдер: вертикальный ползунок громкости, как на микшерном пульте.
// Засечка — громкость «как задумано», двойное нажатие возвращает к ней
export default class Fader extends PureComponent {
  constructor(props) {
    super(props)
    this.fader = React.createRef()
    this.grab = 0
  }

  componentDidMount() {
    this.fader.current.addEventListener('wheel', this.handleWheel, {
      passive: false
    })
  }

  componentWillUnmount() {
    this.fader.current.removeEventListener('wheel', this.handleWheel)
  }

  set(value) {
    this.props.handleChange(clamp(value))
  }

  valueAt(y) {
    const rect = this.fader.current.getBoundingClientRect()
    return 1 - (y - rect.top - PADDING) / (rect.height - 2 * PADDING)
  }

  handlePointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    const value = this.valueAt(e.clientY)
    // Взялась за колпачок — тянем от него; ткнула мимо — колпачок прыгает туда
    this.grab =
      Math.abs(value - this.props.value) < 0.08 ? this.props.value - value : 0
    this.set(value + this.grab)
  }

  handlePointerMove = (e) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    this.set(this.valueAt(e.clientY) + this.grab)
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
    // Колпачок и засечка стоят по высоте дорожки без отступов
    const position = (v) =>
      `calc(${PADDING}px + (100% - ${2 * PADDING}px) * ${1 - v})`

    return (
      <div
        className="Fader"
        ref={this.fader}
        tabIndex={0}
        role="slider"
        aria-label={label}
        aria-orientation="vertical"
        aria-valuenow={Math.round(value * 100)}
        onPointerDown={this.handlePointerDown}
        onPointerMove={this.handlePointerMove}
        onDoubleClick={() => this.set(DEFAULT_VALUE)}
        onKeyDown={this.handleKeyDown}
      >
        <div className="track">
          <div className="fill" style={{ height: value * 100 + '%' }} />
        </div>
        <div className="mark" style={{ top: position(DEFAULT_VALUE) }} />
        <div className="cap" style={{ top: position(value) }} />
        <div className="number">{Math.round(value * 100)}</div>
      </div>
    )
  }
}
