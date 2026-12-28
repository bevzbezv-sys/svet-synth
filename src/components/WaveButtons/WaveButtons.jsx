import classnames from 'classnames'
import React, { PureComponent } from 'react'

const waves = [
  { id: 'sawtooth', name: 'пила', icon: 'M1 11 L10 1 L10 11 L19 1' },
  { id: 'square', name: 'квадрат', icon: 'M1 11 V1 H10 V11 H19 V1' },
  {
    id: 'triangle',
    name: 'треугольник',
    icon: 'M1 11 L5.5 1 L10 11 L14.5 1 L19 11'
  }
]

// Форма волны осциллятора: пила, квадрат, треугольник
export default class WaveButtons extends PureComponent {
  render() {
    const { value, handleChange } = this.props

    return (
      <div className="WaveButtons">
        {waves.map((wave) => (
          <button
            key={wave.id}
            className={classnames({ active: value === wave.id })}
            aria-label={wave.name}
            aria-pressed={value === wave.id}
            onClick={() => handleChange(wave.id)}
          >
            <svg viewBox="0 0 20 12">
              <path d={wave.icon} />
            </svg>
          </button>
        ))}
      </div>
    )
  }
}
