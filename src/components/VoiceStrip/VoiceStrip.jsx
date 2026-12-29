import classnames from 'classnames'
import React, { PureComponent } from 'react'
import Term from '../Term/Term.jsx'

import { on } from '../../javascript/store.js'
import Fader from '../Fader/Fader.jsx'

// Полоса микшера: точка (горит, когда голос звучит), вкл/выкл,
// фейдер громкости и имя
export default class VoiceStrip extends PureComponent {
  constructor(props) {
    super(props)
    this.state = { hit: false }
  }

  componentDidMount() {
    // Точка подпрыгивает на каждой ноте голоса
    this.unsubscribe = on('flash', (id) => {
      if (id !== this.props.voice.id) return
      this.setState({ hit: true })
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.setState({ hit: false }), 90)
    })
  }

  componentWillUnmount() {
    this.unsubscribe()
    clearTimeout(this.timer)
  }

  handleToggle = () => {
    const { voice, handleToggle } = this.props
    handleToggle(voice.id)
  }

  handleVolume = (value) => {
    const { voice, handleVolume } = this.props
    handleVolume(voice.id, value)
  }

  render() {
    const { voice } = this.props
    const silent = !voice.on || voice.volume < 0.01

    return (
      <div className={classnames('VoiceStrip', { silent })}>
        <button
          className={classnames('dot', { hit: this.state.hit })}
          aria-label={'Вкл или выкл: ' + voice.name}
          onClick={this.handleToggle}
        >
          <i />
        </button>
        <button
          className={classnames('switch', {
            active: voice.on,
            hidden: voice.alwaysOn
          })}
          aria-pressed={voice.on}
          onClick={this.handleToggle}
        >
          {voice.on ? 'вкл' : 'выкл'}
        </button>
        <div className="faderWrap">
          <Fader
            value={voice.volume}
            label={'Громкость: ' + voice.name}
            handleChange={this.handleVolume}
          />
        </div>
        <span className="name" title={'В свете: ' + voice.light}>
          <Term item={voice} />
          <span className="term role">{voice.light}</span>
        </span>
      </div>
    )
  }
}
