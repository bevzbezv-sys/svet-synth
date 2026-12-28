import classnames from 'classnames'
import React, { PureComponent } from 'react'

// Старт и пауза. Пока музыка не запущена, кнопка мягко пульсирует
export default class PlayButton extends PureComponent {
  render() {
    const { playing, waiting, handleClick } = this.props
    const icon = playing ? 'M5 3h4v14H5zM11 3h4v14h-4z' : 'M5 3l12 7-12 7z'

    return (
      <button
        className={classnames('PlayButton', { active: playing, waiting })}
        aria-label="Старт или пауза"
        onClick={handleClick}
      >
        <svg viewBox="0 0 20 20">
          <path d={icon} />
        </svg>
      </button>
    )
  }
}
