import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { on } from '../../javascript/store.js'
import { pentatonic, piano } from '../../javascript/tunes.js'

const noteName = (note) => note.replace(/\d/, '')
const isBlack = (note) => note.includes('#')

// Клавиши мелодии: капли света (пентатоника) или пианино на две октавы.
// Нота звучит, пока держишь палец или кнопку мыши. Каждая нажатая
// или сыгранная записью нота подсвечивается
export default class NoteKeys extends PureComponent {
  constructor(props) {
    super(props)
    this.state = { lit: {} }
    this.timers = {}
    // Какой палец держит какую ноту
    this.pointers = new Map()
  }

  componentDidMount() {
    this.unsubscribe = on('key', this.light)
    window.addEventListener('pointerup', this.handlePointerUp)
    window.addEventListener('pointercancel', this.handlePointerUp)
  }

  componentWillUnmount() {
    this.unsubscribe()
    Object.values(this.timers).forEach(clearTimeout)
    window.removeEventListener('pointerup', this.handlePointerUp)
    window.removeEventListener('pointercancel', this.handlePointerUp)
  }

  light = (note) => {
    this.setState(({ lit }) => ({ lit: { ...lit, [note]: true } }))
    clearTimeout(this.timers[note])
    this.timers[note] = setTimeout(() => {
      this.setState(({ lit }) => ({ lit: { ...lit, [note]: false } }))
    }, 220)
  }

  handlePointerDown = (e) => {
    const key = e.target.closest('[data-note]')
    if (!key) return
    e.preventDefault()
    this.pointers.set(e.pointerId, key.dataset.note)
    this.props.handleNoteOn(key.dataset.note)
  }

  handlePointerUp = (e) => {
    const note = this.pointers.get(e.pointerId)
    if (!note) return
    this.pointers.delete(e.pointerId)
    this.props.handleNoteOff(note)
  }

  renderPentatonic() {
    const { lit } = this.state

    return pentatonic.map(({ note, letter }) => (
      <button
        key={note}
        className={classnames('drop', { lit: lit[note] })}
        data-note={note}
        aria-label={'Нота ' + note}
      >
        <b>{noteName(note)}</b>
        <span>{letter}</span>
      </button>
    ))
  }

  // По октаве в ряд: на компьютере рядом, на телефоне друг над другом
  renderPiano() {
    const { lit } = this.state
    const octaves = [piano.slice(0, 12), piano.slice(12)]

    return octaves.map((octave, index) => (
      <div className="octave" key={index}>
        {octave.map(({ note, letter }, i) => {
          const black = isBlack(note)
          const whitesBefore = octave
            .slice(0, i)
            .filter((k) => !isBlack(k.note)).length
          const style = black
            ? {
                left: `calc(${whitesBefore} * 100% / 7 - 100% / 21)`,
                width: 'calc(100% / 10.5)'
              }
            : undefined

          return (
            <button
              key={note}
              className={classnames(black ? 'black' : 'white', {
                lit: lit[note]
              })}
              style={style}
              data-note={note}
              aria-label={'Нота ' + note}
            >
              {noteName(note)}
              <span>{letter}</span>
            </button>
          )
        })}
      </div>
    ))
  }

  render() {
    const { keyMode } = this.props

    return (
      <div
        className={classnames('NoteKeys', { piano: keyMode === 'full' })}
        onPointerDown={this.handlePointerDown}
      >
        {keyMode === 'full' ? this.renderPiano() : this.renderPentatonic()}
      </div>
    )
  }
}
