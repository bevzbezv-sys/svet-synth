import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { presetNames, synthSections } from '../../javascript/tunes.js'
import SynthKnob from '../SynthKnob/SynthKnob.jsx'
import WaveButtons from '../WaveButtons/WaveButtons.jsx'

// Панель синтезатора: выбираешь звук (пресет)
// и крутишь его схему — осцилляторы, микшер, фильтр, громкость, LFO, Poly-Mod
export default class SynthPanel extends PureComponent {
  render() {
    const { editing, patch, handleEditing, handleParam, handleReset } =
      this.props

    return (
      <div className="SynthPanel">
        <div
          className="presets"
          role="group"
          aria-label="Какой звук настраиваем"
        >
          <span className="hint">настраиваю:</span>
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
                .map((section) => (
                  <div className="section" key={section.name}>
                    <h4>{section.name}</h4>
                    {section.wave && (
                      <WaveButtons
                        value={patch[section.wave]}
                        handleChange={(wave) => handleParam(section.wave, wave)}
                      />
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
                    </div>
                  </div>
                ))}
            </div>
          ))}
        </div>
      </div>
    )
  }
}
