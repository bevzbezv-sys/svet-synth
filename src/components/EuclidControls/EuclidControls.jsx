import React, { PureComponent } from 'react'
import Term from '../Term/Term.jsx'

import { rings } from '../../javascript/tunes.js'

// Евклид: сколько ударов в ряду; удары раскладываются по кругу как можно ровнее.
// Панель свёрнута, пока её не откроешь: на круге и так можно тыкать лучи
export default class EuclidControls extends PureComponent {
  constructor(props) {
    super(props)
    this.state = { open: false }
  }

  render() {
    const { pattern, handleChange } = this.props
    const { open } = this.state

    return (
      <div
        className="EuclidControls"
        aria-label="Евклид: удары равномерно по кругу"
      >
        <button
          className="toggle"
          aria-expanded={open}
          onClick={() => this.setState({ open: !open })}
        >
          <span>
            Лучи<span className="term"> (сколько нот в кольце)</span>
          </span>
          <i className={open ? 'lit' : ''} aria-hidden="true" />
        </button>
        {open &&
          rings.map((row) => (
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
