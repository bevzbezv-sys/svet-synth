import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { presetNames, synthSections } from '../../javascript/tunes.js'
import SynthKnob from '../SynthKnob/SynthKnob.jsx'
import WaveButtons from '../WaveButtons/WaveButtons.jsx'

const OSCILLATOR_WAVES = ['sawtooth', 'square', 'triangle', 'sine']

// Панель синтезатора: выбираешь звук — клавиши сразу играют им —
// и крутишь его схему: осцилляторы, микшер, фильтр, огибающие, LFO, Накал
export default class SynthPanel extends PureComponent {
  renderSection(section) {
    const { patch, handleParam } = this.props

    return (
      <div className="section" key={section.name}>
        <h4>{section.name}</h4>
        {section.wave && (
          <WaveButtons
            value={patch[section.wave]}
            options={section.waves || OSCILLATOR_WAVES}
            handleChange={(wave) => handleParam(section.wave, wave)}
          />
        )}
        {section.choice && (
          <div className="choice">
            {section.choice.options.map(([id, name]) => (
              <button
                key={id}
                className={classnames({
                  active: patch[section.choice.key] === id
                })}
                aria-pressed={patch[section.choice.key] === id}
                onClick={() => handleParam(section.choice.key, id)}
              >
                {name}
              </button>
            ))}
          </div>
        )}
        <div className="knobs">
          {section.knobs.map((param) => (
            <SynthKnob
              key={param[0]}
              param={param}
              value={patch[param[0]]}
              handleChange={handleParam}
            />
          ))}
          {(section.toggles || []).map(([key, label, param]) => (
            <div
              className={classnames('target', { off: !patch[key] })}
              key={key}
            >
              <SynthKnob
                param={param}
                value={patch[param[0]]}
                handleChange={handleParam}
              />
              <button
                className={classnames({ active: patch[key] })}
                aria-pressed={patch[key]}
                onClick={() => handleParam(key, !patch[key])}
              >
                {label}
              </button>
            </div>
          ))}
        </div>
      </div>
    )
  }

  render() {
    const { editing, handleEditing, handleReset } = this.props

    return (
      <div className="SynthPanel">
        <div className="presets" role="group" aria-label="Звук клавиш">
          <span className="hint">клавиши играют:</span>
          {Object.entries(presetNames).map(([id, name]) => (
            <button
              key={id}
              className={classnames({ active: id === editing })}
              onClick={() => handleEditing(id)}
            >
              {name}
            </button>
          ))}
          <button className="reset" onClick={handleReset}>
            Сброс звука
          </button>
        </div>
        <div className="groups">
          {[1, 2].map((group) => (
            <div className="sections" key={group}>
              {synthSections
                .filter((section) => section.group === group)
                .map((section) => this.renderSection(section))}
            </div>
          ))}
        </div>
      </div>
    )
  }
}
