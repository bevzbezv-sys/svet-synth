import classnames from 'classnames'
import React, { PureComponent } from 'react'
import LightTitle from '../LightTitle/LightTitle.jsx'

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
          <LightTitle text="Свет" paused={started} />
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
