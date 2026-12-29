import classnames from 'classnames'
import React, { PureComponent } from 'react'
import Term from '../Term/Term.jsx'

import { on } from '../../javascript/store.js'
import Fader from '../Fader/Fader.jsx'

// Полоса микшера: точка (вспыхивает на каждой ноте партии),
// фейдер громкости и имя. Заглушить партию — фейдер в ноль или пустое кольцо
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

  handleVolume = (value) => {
    const { voice, handleVolume } = this.props
    handleVolume(voice.id, value)
  }

  render() {
    const { voice } = this.props
    const silent = !voice.on || voice.volume < 0.01

    return (
      <div className={classnames('VoiceStrip', { silent })}>
        <span
          className={classnames('dot', { hit: this.state.hit })}
          aria-hidden="true"
        >
          <i />
        </span>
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
