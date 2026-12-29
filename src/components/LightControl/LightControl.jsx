import classnames from 'classnames'
import React, { PureComponent } from 'react'
import Term from '../Term/Term.jsx'

import Knob from '../Knob/Knob.jsx'

// Свойство света: ручка, процент, «дыхание» и что происходит со звуком
export default class LightControl extends PureComponent {
  handleChange = (value) => {
    const { light, handleChange } = this.props
    handleChange(light.id, value)
  }

  handleBreathing = () => {
    const { light, handleToggleBreathing } = this.props
    handleToggleBreathing(light.id)
  }

  render() {
    const { light, value, breathing } = this.props

    return (
      <div className="LightControl">
        <div className="name">
          <Term item={light} />
        </div>
        <Knob
          value={value}
          label={light.name}
          handleChange={this.handleChange}
        />
        <div className="row">
          <span className="value">{Math.round(value * 100)}%</span>
          <button
            className={classnames('breathing', { active: breathing })}
            aria-label={'Дыхание: ' + light.name}
            aria-pressed={breathing}
            onClick={this.handleBreathing}
          >
            ~
          </button>
        </div>
        <div className="sound explain">{light.sound}</div>
      </div>
    )
  }
}
