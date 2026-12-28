import classnames from 'classnames'
import React, { PureComponent } from 'react'

// Запись мелодии: ноты повторяются по кругу из четырёх тактов
export default class RecordControls extends PureComponent {
  label() {
    const { recording, count } = this.props
    if (recording) {
      return 'пишу · играй на клавишах' + (count ? ' · нот: ' + count : '')
    }
    if (count) {
      return (
        'нот в записи: ' + count + ' · повторяются по кругу · можно дописать'
      )
    }
    return 'запиши мелодию — она будет повторяться по кругу'
  }

  render() {
    const { title, recording, count, handleToggle, handleClear } = this.props

    return (
      <div className="RecordControls" role="group" aria-label="Запись мелодии">
        <h3>{title}</h3>
        <button
          className={classnames('record', { active: recording })}
          aria-pressed={recording}
          onClick={handleToggle}
        >
          <i />
          Запись
        </button>
        <button disabled={!count} onClick={handleClear}>
          Стереть
        </button>
        <span className="hint">{this.label()}</span>
      </div>
    )
  }
}
