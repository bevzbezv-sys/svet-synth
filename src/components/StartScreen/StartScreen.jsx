import classnames from 'classnames'
import React, { PureComponent } from 'react'
import LightTitle from '../LightTitle/LightTitle.jsx'

// Первый экран: браузер даёт включить звук только после нажатия
export default class StartScreen extends PureComponent {
  constructor(props) {
    super(props)
    this.state = { skip: false, ready: false }
  }

  // Тап или клавиша во время вступления — всё сразу проявляется
  handleSkip = () => {
    if (!this.state.skip) this.setState({ skip: true, ready: true })
  }

  componentDidMount() {
    window.addEventListener('keydown', this.handleSkip)
  }

  componentWillUnmount() {
    window.removeEventListener('keydown', this.handleSkip)
  }

  buttonText() {
    const { loading, loadError } = this.props
    if (loadError) return 'Звуки не загрузились — обнови страницу'
    if (loading) return 'Загружаю звуки…'
    return 'Прикоснуться к свету'
  }

  render() {
    const { started, handleEnter } = this.props
    const { skip, ready } = this.state

    return (
      <section
        className={classnames('StartScreen', { hidden: started, skip, ready })}
        onPointerDown={this.handleSkip}
      >
        <div>
          <LightTitle text="NOCTA" paused={started} skip={skip} />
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
          {/* Пока кнопка не проявилась, нажать её нельзя: тап лишь пропускает
              вступление */}
          <button
            onClick={handleEnter}
            onAnimationEnd={() => this.setState({ ready: true })}
          >
            {this.buttonText()}
          </button>
        </div>
      </section>
    )
  }
}
