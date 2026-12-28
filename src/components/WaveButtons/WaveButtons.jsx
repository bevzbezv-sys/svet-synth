import classnames from 'classnames'
import React, { PureComponent } from 'react'

const waves = {
  sine: { name: 'синус', icon: 'M1 6 C4 -2 7 -2 10 6 S16 14 19 6' },
  triangle: { name: 'треугольник', icon: 'M1 11 L5.5 1 L10 11 L14.5 1 L19 11' },
  sawtooth: { name: 'пила', icon: 'M1 11 L10 1 L10 11 L19 1' },
  square: { name: 'квадрат', icon: 'M1 11 V1 H10 V11 H19 V1' },
  random: { name: 'случайная', icon: 'M1 8 H4 V2 H8 V10 H12 V4 H15 V9 H19' }
}

// Форма волны: осциллятора или LFO
export default class WaveButtons extends PureComponent {
  render() {
    const { value, options, handleChange } = this.props

    return (
      <div className="WaveButtons">
        {options.map((id) => (
          <button
            key={id}
            className={classnames({ active: value === id })}
            aria-label={waves[id].name}
            title={waves[id].name}
            aria-pressed={value === id}
            onClick={() => handleChange(id)}
          >
            <svg viewBox="0 0 20 12">
              <path d={waves[id].icon} />
            </svg>
          </button>
        ))}
      </div>
    )
  }
}
