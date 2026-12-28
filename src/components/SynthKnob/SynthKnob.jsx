import React, { PureComponent } from 'react'

import Knob from '../Knob/Knob.jsx'
import { toNorm, fromNorm, formatParam } from '../../javascript/utilities.js'

// Маленькая ручка параметра патча: подпись и значение в своих единицах
export default class SynthKnob extends PureComponent {
  handleChange = (norm) => {
    const { param, handleChange } = this.props
    const [key, , low, high, scale] = param
    handleChange(key, fromNorm(norm, low, high, scale))
  }

  render() {
    const { param, value } = this.props
    const [key, label, low, high, scale] = param

    return (
      <div className="SynthKnob">
        <Knob
          value={toNorm(value, low, high, scale)}
          label={label}
          handleChange={this.handleChange}
        />
        <b>{label}</b>
        <span>{formatParam(value, key, scale)}</span>
      </div>
    )
  }
}
