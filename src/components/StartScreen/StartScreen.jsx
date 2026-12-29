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
        <div>
          <h1>Свет</h1>
          <p>
            Инструмент, у которого звук и свет — одно целое. В темноте горит
            точка: ставь ноты на круг или касайся света — он разгорается от
            музыки, ручки света меняют и картинку, и звук.
          </p>
          <button onClick={handleEnter}>{this.buttonText()}</button>
        </div>
      </section>
    )
  }
}
