import React, { PureComponent } from 'react'

import { BPM, TEMPO_MIN, TEMPO_MAX } from '../../javascript/tunes.js'

// Темп всей музыки сразу; кнопка возвращает исходный темп
export default class TempoSlider extends PureComponent {
  handleInput = (e) => {
    this.props.handleChange(e.target.valueAsNumber)
  }

  render() {
    const { bpm, handleReset } = this.props
    const fill = ((bpm - TEMPO_MIN) / (TEMPO_MAX - TEMPO_MIN)) * 100 + '%'

    return (
      <div className="TempoSlider">
        <div className="row">
          <span>Темп</span>
          <input
            type="range"
            min={TEMPO_MIN}
            max={TEMPO_MAX}
            step="1"
            value={bpm}
            aria-label="Темп"
            style={{ '--fill': fill }}
            onInput={this.handleInput}
            onChange={this.handleInput}
            onKeyDown={(e) => e.stopPropagation()}
          />
          <b>{bpm}</b>
          {/* Кнопка возврата видна, только когда темп поменяли */}
          {bpm !== BPM && (
            <button aria-label={'Вернуть темп ' + BPM} onClick={handleReset}>
              ↺ {BPM}
            </button>
          )}
        </div>
        <p className="hint explain">
          барабаны вдвое быстрее — {bpm * 2}
          {bpm === BPM ? '' : ''}
        </p>
      </div>
    )
  }
}
