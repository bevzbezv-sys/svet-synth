import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { OCTAVE_MIN, OCTAVE_MAX } from '../../javascript/tunes.js'

const hints = {
  penta: 'любая нота звучит красиво',
  full: 'как пианино: нижний ряд Z–M белые, над ним S D G H J чёрные; выше Q–U белые и 2 3 5 6 7 чёрные'
}

// Какие клавиши: пентатоника или все ноты; и сдвиг октавы
export default class KeyboardSwitch extends PureComponent {
  octaveLabel() {
    const { octave } = this.props
    if (octave === 0) return 'октава 4–5'
    return (octave > 0 ? 'выше на ' : 'ниже на ') + Math.abs(octave)
  }

  render() {
    const { keyMode, octave, handleKeyMode, handleOctave } = this.props

    return (
      <div className="KeyboardSwitch" role="group" aria-label="Клавиатура">
        <button
          className={classnames({ active: keyMode === 'penta' })}
          onClick={() => handleKeyMode('penta')}
        >
          Пентатоника
        </button>
        <button
          className={classnames({ active: keyMode === 'full' })}
          onClick={() => handleKeyMode('full')}
        >
          Все ноты
        </button>
        <span className="octave" role="group" aria-label="Октава">
          <button
            aria-label="Октава ниже"
            disabled={octave <= OCTAVE_MIN}
            onClick={() => handleOctave(-1)}
          >
            −
          </button>
          <b>{this.octaveLabel()}</b>
          <button
            aria-label="Октава выше"
            disabled={octave >= OCTAVE_MAX}
            onClick={() => handleOctave(1)}
          >
            +
          </button>
        </span>
        <span className="hint explain">{hints[keyMode]}</span>
      </div>
    )
  }
}
