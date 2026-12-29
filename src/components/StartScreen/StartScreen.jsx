import classnames from 'classnames'
import React, { PureComponent } from 'react'

// Первый экран: браузер даёт включить звук только после нажатия
export default class StartScreen extends PureComponent {
  buttonText() {
    const { loading, loadError } = this.props
    if (loadError) return 'Звуки не загрузились — обнови страницу'
    if (loading) return 'Загружаю звуки…'
    return 'Войти'
  }

  render() {
    const { started, handleEnter } = this.props

    return (
      <section className={classnames('StartScreen', { hidden: started })}>
        {/* Точка и лучи за названием — как свет, который вот-вот родится */}
        <i className="glow" aria-hidden="true" />
        <i className="rays" aria-hidden="true" />
        <div>
          <h1>Свет</h1>
          <p>
            Из ничего рождается свет, а вместе с ним — звук. Твоё прикосновение
            даёт свету жизнь, а музыке — возможность прорваться из пустоты.
          </p>
          <button onClick={handleEnter}>{this.buttonText()}</button>
        </div>
      </section>
    )
  }
}
