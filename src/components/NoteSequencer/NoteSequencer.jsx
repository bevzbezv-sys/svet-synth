import classnames from 'classnames'
import React, { PureComponent } from 'react'

import {
  noteSequencerModes,
  noteSequencerRates
} from '../../javascript/tunes.js'

// Секвенсор нот: синтезатор сам играет ноты аккорда, а если держишь
// клавиши — перебирает их. «Случайно» — сам придумывает мелодию
export default class NoteSequencer extends PureComponent {
  render() {
    const { mode, rate, handleMode, handleRate } = this.props

    return (
      <div className="NoteSequencer" role="group" aria-label="Секвенсор нот">
        <span className="label">Авто-ноты</span>
        {noteSequencerModes.map(([id, name]) => (
          <button
            key={id}
            className={classnames({ active: mode === id })}
            aria-pressed={mode === id}
            onClick={() => handleMode(id)}
          >
            {name}
          </button>
        ))}
        <span className="rates">
          {noteSequencerRates.map(([steps, name]) => (
            <button
              key={steps}
              className={classnames({ active: rate === steps })}
              aria-pressed={rate === steps}
              disabled={mode === 'off'}
              onClick={() => handleRate(steps)}
            >
              {name}
            </button>
          ))}
        </span>
      </div>
    )
  }
}
