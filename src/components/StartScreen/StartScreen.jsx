import classnames from 'classnames'
import React, { PureComponent } from 'react'
import LightTitle from '../LightTitle/LightTitle.jsx'

// Первый экран: браузер даёт включить звук только после нажатия
export default class StartScreen extends PureComponent {
  buttonText() {
    const { loading, loadError } = this.props
    if (loadError) return 'Звуки не загрузились — обнови страницу'
    if (loading) return 'Загружаю звуки…'
    return 'Прикоснуться к свету'
  }

  render() {
    const { started, handleEnter } = this.props

    return (
      <section className={classnames('StartScreen', { hidden: started })}>
        <div>
          <LightTitle text="Свет" paused={started} />
          {/* Фразы проявляются по очереди, с паузами — как их читаешь вслух */}
          <p>
            <span className="line">
              <span>Из ничего рождается свет,</span> <span>а вместе с ним</span>{' '}
              <span>— звук.</span>
            </span>{' '}
            <span className="line">
              <span>Твоё прикосновение даёт свету жизнь,</span>{' '}
              <span>а музыке</span>{' '}
              <span>— возможность прорваться из пустоты.</span>
            </span>
          </p>
          <button onClick={handleEnter}>{this.buttonText()}</button>
        </div>
      </section>
    )
  }
}
