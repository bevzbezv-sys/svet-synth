import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { rings } from '../../javascript/tunes.js'

const STEPS = 16

function ray(step, from, to) {
  const angle = (step / STEPS) * Math.PI * 2 - Math.PI / 2
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    x1: (cos * from).toFixed(1),
    y1: (sin * from).toFixed(1),
    x2: (cos * to).toFixed(1),
    y2: (sin * to).toFixed(1)
  }
}

// Общий круг: лучи по кругу, шесть колец — от центра бас, пэд, звон,
// бочка, малый, хэт. Тыкнула в луч — нота появилась или пропала
export default class RaySequencer extends PureComponent {
  render() {
    const { pattern, step, silent, handleToggle } = this.props

    return (
      <svg
        className="RaySequencer"
        viewBox="-200 -200 400 400"
        aria-label="Общий круг: от центра бас, пэд, звон, бочка, малый, хэт"
      >
        <circle r="6" fill="#fff" filter="url(#glowRays)" />
        {rings.map((row) =>
          pattern[row.id].map((hit, s) => {
            const line = ray(s, row.from, row.to)
            return (
              <g
                key={row.id + s}
                className={classnames(row.id, {
                  tone: row.tone,
                  silent: silent.includes(row.voice)
                })}
                onClick={() => handleToggle(row.id, s)}
              >
                <line
                  className={classnames('ray', { on: hit, now: s === step })}
                  {...line}
                />
                <line className="hitbox" {...line} />
              </g>
            )
          })
        )}
      </svg>
    )
  }
}
