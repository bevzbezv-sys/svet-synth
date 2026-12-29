import React, { PureComponent } from 'react'
import Term from '../Term/Term.jsx'

import { rings } from '../../javascript/tunes.js'

// Евклид: сколько ударов в ряду; удары раскладываются по кругу как можно ровнее
export default class EuclidControls extends PureComponent {
  render() {
    const { pattern, handleChange } = this.props

    return (
      <div
        className="EuclidControls"
        aria-label="Евклид: удары равномерно по кругу"
      >
        {rings.map((row) => (
          <div className="row" key={row.id}>
            <span>
              <Term item={row} />
            </span>
            <button
              aria-label={'Меньше: ' + row.name}
              onClick={() => handleChange(row.id, -1)}
            >
              −
            </button>
            <b>{pattern[row.id].reduce((sum, hit) => sum + hit, 0)}</b>
            <button
              aria-label={'Больше: ' + row.name}
              onClick={() => handleChange(row.id, 1)}
            >
              +
            </button>
          </div>
        ))}
      </div>
    )
  }
}
