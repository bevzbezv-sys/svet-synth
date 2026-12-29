import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { pentatonic, rings } from '../../javascript/tunes.js'
import { clamp } from '../../javascript/utilities.js'
import Term from '../Term/Term.jsx'

const SECTORS = pentatonic.length
const STEPS = 16
const DRAG_START = 12

// Игра на свету. Два режима, переключаются кнопкой или клавишей L:
// «играть» — касание играет ноту (направление выбирает одну из 7, как
// 7 лучей), ведёшь не отпуская — меняешь Свет и Призму;
// «сочинять» — свет и есть общий круг: направление от центра — шаг,
// расстояние — партия (у центра бас, у края хэт). Тыкнула — нота
// появилась или пропала, ведёшь — рисуешь ноты по пути.
// В обоих режимах колесо мыши или два пальца врозь тянут лучи (Шлейф)
export default class LightGestures extends PureComponent {
  constructor(props) {
    super(props)
    this.layer = React.createRef()
    this.pointers = new Map()
    this.state = { touch: null, used: false, pinch: false }
  }

  componentDidMount() {
    this.layer.current.addEventListener('wheel', this.handleWheel, {
      passive: false
    })
    // Панель выехала или спряталась — центр света сдвинулся, лучи-ноты за ним
    this.observer = new ResizeObserver(() => this.forceUpdate())
    this.observer.observe(this.layer.current)
  }

  componentWillUnmount() {
    this.observer.disconnect()
    this.layer.current.removeEventListener('wheel', this.handleWheel)
  }

  center() {
    const rect = this.layer.current.getBoundingClientRect()
    return { x: rect.width / 2, y: rect.height / 2, rect }
  }

  // Направление от центра → нота: сверху по часовой стрелке
  sectorAt(x, y) {
    const { x: cx, y: cy } = this.center()
    const angle = Math.atan2(x - cx, cy - y)
    const turn = (angle / (Math.PI * 2) + 1 + 0.5 / SECTORS) % 1
    return Math.floor(turn * SECTORS)
  }

  // Радиус круга на свету: почти до края картинки
  scale() {
    const { rect } = this.center()
    return (Math.min(rect.width, rect.height) * 0.46) / 200
  }

  // Точка на свету → шаг круга и партия (кольцо); мимо колец — null
  cellAt(x, y) {
    const { x: cx, y: cy } = this.center()
    const distance = Math.hypot(x - cx, y - cy) / this.scale()
    const ring = rings.find(
      (r) => distance >= r.from - 3 && distance <= r.to + 3
    )
    if (!ring) return null
    const angle = Math.atan2(x - cx, cy - y)
    const turn = (angle / (Math.PI * 2) + 1 + 0.5 / STEPS) % 1
    return { row: ring.id, step: Math.floor(turn * STEPS) }
  }

  local(e) {
    const { rect } = this.center()
    return { x: e.clientX - rect.left, y: e.clientY - rect.top }
  }

  handlePointerDown = (e) => {
    if (!this.props.started) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const point = this.local(e)
    this.pointers.set(e.pointerId, point)

    // Второй палец: щипок тянет лучи, нота не нужна
    if (this.pointers.size === 2) {
      const [a, b] = Array.from(this.pointers.values())
      this.pinch = {
        distance: Math.hypot(a.x - b.x, a.y - b.y),
        trail: this.props.lights.trail
      }
      this.setState({ pinch: true })
      return
    }

    if (this.props.mode === 'compose') return this.composeStart(e, point)

    const sector = this.sectorAt(point.x, point.y)
    const note = pentatonic[sector].note
    this.drag = {
      id: e.pointerId,
      start: point,
      bright: this.props.lights.bright,
      prism: this.props.lights.prism,
      moved: false,
      note
    }
    this.props.handleNoteOn(note)
    this.setState({
      touch: { ...point, sector, note, moved: false },
      used: true
    })
  }

  handlePointerMove = (e) => {
    if (!this.pointers.has(e.pointerId)) return
    const point = this.local(e)
    this.pointers.set(e.pointerId, point)

    if (this.pinch && this.pointers.size === 2) {
      const [a, b] = Array.from(this.pointers.values())
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      this.props.handleLight(
        'trail',
        clamp(this.pinch.trail + (distance - this.pinch.distance) / 300)
      )
      return
    }

    const drag = this.drag
    if (!drag || drag.id !== e.pointerId) return
    if (drag.paint !== undefined) return this.composeMove(point)
    const dx = point.x - drag.start.x
    const dy = point.y - drag.start.y
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_START) return
    drag.moved = true

    // Ведёшь вверх — ярче и звонче, вправо — цвета и звук расходятся
    const { rect } = this.center()
    this.props.handleLight(
      'bright',
      clamp(drag.bright - dy / (rect.height * 0.7))
    )
    this.props.handleLight('prism', clamp(drag.prism + dx / (rect.width * 0.5)))
    this.setState(({ touch }) => ({
      touch: touch && { ...touch, x: point.x, y: point.y, moved: true }
    }))
  }

  handlePointerUp = (e) => {
    if (!this.pointers.has(e.pointerId)) return
    this.pointers.delete(e.pointerId)

    if (this.pinch) {
      if (this.pointers.size < 2) {
        this.pinch = null
        this.setState({ pinch: false })
      }
      if (this.drag && this.drag.id === e.pointerId) this.endDrag()
      return
    }
    if (this.drag && this.drag.id === e.pointerId) this.endDrag()
  }

  // Сочинять: первое касание решает, ставим ноты или стираем,
  // и всё, по чему проведёшь, получает то же самое
  composeStart(e, point) {
    const cell = this.cellAt(point.x, point.y)
    this.setState({ touch: { ...point, cell }, used: true })
    if (!cell) return
    const { pattern, playing, handleStep, handlePlay } = this.props
    const paint = pattern[cell.row][cell.step] ? 0 : 1
    this.drag = { id: e.pointerId, paint, last: cell.row + cell.step }
    handleStep(cell.row, cell.step, paint)
    // Поставила ноту, а круг стоит — запускаем, чтобы сразу было слышно
    if (paint && !playing) handlePlay()
  }

  composeMove(point) {
    const cell = this.cellAt(point.x, point.y)
    this.setState({ touch: { ...point, cell } })
    if (!cell || cell.row + cell.step === this.drag.last) return
    this.drag.last = cell.row + cell.step
    this.props.handleStep(cell.row, cell.step, this.drag.paint)
  }

  endDrag() {
    if (this.drag.paint !== undefined) {
      this.drag = null
      this.setState({ touch: null })
      return
    }
    this.props.handleNoteOff(this.drag.note)
    this.drag = null
    this.setState({ touch: null })
  }

  // Колесо мыши вытягивает лучи — Шлейф
  handleWheel = (e) => {
    if (!this.props.started) return
    e.preventDefault()
    this.props.handleLight(
      'trail',
      clamp(this.props.lights.trail - e.deltaY / 1000)
    )
    this.setState({ used: true })
  }

  renderRays() {
    const { touch } = this.state
    const { x: cx, y: cy } = this.layer.current ? this.center() : { x: 0, y: 0 }
    const inner = 34
    const outer = 58

    return pentatonic.map(({ note }, i) => {
      const angle = (i / SECTORS) * Math.PI * 2
      const sin = Math.sin(angle)
      const cos = -Math.cos(angle)
      const active = touch && touch.sector === i
      return (
        <g key={note} className={classnames('ray', { active })}>
          <line
            x1={cx + sin * inner}
            y1={cy + cos * inner}
            x2={cx + sin * outer}
            y2={cy + cos * outer}
          />
          <text x={cx + sin * (outer + 14)} y={cy + cos * (outer + 14) + 4}>
            {note.replace(/\d/, '')}
          </text>
        </g>
      )
    })
  }

  // Сетка общего круга прямо на свету: лучи-шаги на шести кольцах,
  // поставленные ноты горят, бегущий луч показывает, что играет сейчас
  renderRing() {
    const { pattern, step, silent } = this.props
    const { touch } = this.state
    const { x: cx, y: cy } = this.center()
    const k = this.scale()
    const point = (s, r) => {
      const angle = (s / STEPS) * Math.PI * 2 - Math.PI / 2
      return [cx + Math.cos(angle) * r * k, cy + Math.sin(angle) * r * k]
    }
    const pointed = touch && touch.cell

    return (
      <g className="ring">
        {rings.map((row) =>
          pattern[row.id].map((hit, s) => {
            const [x1, y1] = point(s, row.from)
            const [x2, y2] = point(s, row.to)
            const here = pointed && pointed.row === row.id && pointed.step === s
            return (
              <line
                key={row.id + s}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                className={classnames({
                  on: hit,
                  now: s === step,
                  tone: row.tone,
                  silent: silent.includes(row.voice),
                  here
                })}
              />
            )
          })
        )}
        {step >= 0 && (
          <line
            className="head"
            x1={cx}
            y1={cy}
            x2={point(step, 200)[0]}
            y2={point(step, 200)[1]}
          />
        )}
        {rings.map((row) => {
          const [x, y] = point(-0.5, (row.from + row.to) / 2)
          const active = pointed && pointed.row === row.id
          return (
            <text
              key={row.id}
              x={x - 6}
              y={y + 4}
              className={classnames({ active })}
            >
              {row.optic}
              <tspan className="term"> ({row.name})</tspan>
            </text>
          )
        })}
      </g>
    )
  }

  render() {
    const { started, lights, mode, handleMode } = this.props
    const compose = mode === 'compose'
    const { touch, used, pinch } = this.state
    const center = this.layer.current ? this.center() : null

    return (
      <div
        className={classnames('LightGestures', {
          active: started,
          touching: touch || pinch,
          compose
        })}
        ref={this.layer}
        aria-label="Играй прямо на свету"
        onPointerDown={this.handlePointerDown}
        onPointerMove={this.handlePointerMove}
        onPointerUp={this.handlePointerUp}
        onPointerCancel={this.handlePointerUp}
      >
        {center && (
          <svg>
            {compose ? this.renderRing() : this.renderRays()}
            {touch && !compose && (
              <g className="hand">
                <line x1={center.x} y1={center.y} x2={touch.x} y2={touch.y} />
                <circle cx={touch.x} cy={touch.y} r="16" />
              </g>
            )}
          </svg>
        )}
        {touch && compose && touch.cell && (
          <div className="values">
            <b>
              <Term item={rings.find((r) => r.id === touch.cell.row)} />
            </b>
            <span>шаг {touch.cell.step + 1} из 16</span>
          </div>
        )}
        {((touch && !compose) || pinch) && (
          <div className="values">
            {touch && touch.note && <b>{touch.note.replace(/\d/, '')}</b>}
            <span>Апертура {Math.round(lights.bright * 100)}%</span>
            <span>Дисперсия {Math.round(lights.prism * 100)}%</span>
            <span>Послесвечение {Math.round(lights.trail * 100)}%</span>
          </div>
        )}
        {started && (
          <button
            className="mode"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={handleMode}
            aria-pressed={compose}
          >
            {compose ? 'Свет сочиняет' : 'Свет играет'}
            <span className="key"> · L</span>
          </button>
        )}
        {started && (
          <button
            className="glow"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={this.props.handleGlow}
            aria-label={
              'Яркость света: ' + Math.round(this.props.glow * 100) + '%'
            }
            title="Яркость картинки света, звук не меняется"
          >
            Яркость
            {[1, 0.55, 0.25].map((level) => (
              <i key={level} className={this.props.glow >= level ? 'on' : ''} />
            ))}
          </button>
        )}
        {started && !used && (
          <p className="hint explain">
            {compose
              ? 'Тыкай в свет — нота на круге: у центра частота (бас), у края мерцание (хэт) · веди — рисуешь ноты'
              : 'Касайся света — нота · веди не отпуская — апертура и дисперсия · колесо или два пальца — послесвечение'}
          </p>
        )}
      </div>
    )
  }
}
