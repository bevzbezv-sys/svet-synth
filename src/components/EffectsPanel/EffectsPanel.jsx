import classnames from 'classnames'
import React, { PureComponent } from 'react'
import Term from '../Term/Term.jsx'

import { effects } from '../../javascript/tunes.js'
import SynthKnob from '../SynthKnob/SynthKnob.jsx'

// Страница эффектов: у каждого свой включатель, их можно сочетать как угодно.
// Эффекты стоят после всех голосов, кроме барабанов
export default class EffectsPanel extends PureComponent {
  render() {
    const { values, clean, handleToggle, handleParam } = this.props

    return (
      <div className={classnames('EffectsPanel', { clean })}>
        {clean && (
          <p className="notice">
            Включён «Чистый звук»: эффекты, «плёнка» и шлейф выключены. Слышно
            только осцилляторы, фильтр и огибающие.
          </p>
        )}
        <div className="cards">
          {effects.map((effect) => {
            const value = values[effect.id]
            return (
              <div
                className={classnames('card', { active: value.on })}
                key={effect.id}
              >
                <div className="head">
                  <h4>
                    <Term item={effect} />
                  </h4>
                  <button
                    className={classnames('switch', { active: value.on })}
                    aria-pressed={value.on}
                    aria-label={'Вкл или выкл: ' + effect.name}
                    onClick={() => handleToggle(effect.id)}
                  >
                    {value.on ? 'вкл' : 'выкл'}
                  </button>
                </div>
                <p className="explain">{effect.about}</p>
                <div className="knobs">
                  {effect.knobs.map((param) => (
                    <SynthKnob
                      key={param[0]}
                      param={param}
                      value={value[param[0]]}
                      handleChange={(key, v) => handleParam(effect.id, key, v)}
                    />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    )
  }
}
