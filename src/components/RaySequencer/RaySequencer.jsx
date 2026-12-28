import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { drumRows } from '../../javascript/tunes.js'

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

// Секвенсор барабанов: лучи по кругу, три кольца —
// внутри бочка, в середине малый, снаружи хэт
export default class RaySequencer extends PureComponent {
  render() {
    const { pattern, step, muted, handleToggle } = this.props

    return (
      <svg
        className={classnames('RaySequencer', { muted })}
        viewBox="-200 -200 400 400"
        aria-label="Секвенсор барабанов: внутри бочка, в середине малый, снаружи хэт"
      >
        <circle r="6" fill="#fff" filter="url(#glowRays)" />
        {drumRows.map((row) =>
          pattern[row.id].map((hit, s) => {
            const line = ray(s, row.from, row.to)
            return (
              <g key={row.id + s} onClick={() => handleToggle(row.id, s)}>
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
