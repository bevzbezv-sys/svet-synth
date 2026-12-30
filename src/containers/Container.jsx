import classnames from 'classnames'
import React, { PureComponent } from 'react'

import { getStore, subscribe, updateStore } from '../javascript/store.js'
import { getPatchStore } from '../javascript/store.js'
import { lights, pentatonic, piano } from '../javascript/tunes.js'
import { parts } from '../javascript/arrangement.js'
import { startVisual, resizeVisual } from '../javascript/visual.js'

import StartScreen from '../components/StartScreen/StartScreen.jsx'
import HelpCard from '../components/HelpCard/HelpCard.jsx'
import PlayButton from '../components/PlayButton/PlayButton.jsx'
import SceneTimeline from '../components/SceneTimeline/SceneTimeline.jsx'
import VoiceStrip from '../components/VoiceStrip/VoiceStrip.jsx'
import LightControl from '../components/LightControl/LightControl.jsx'
import RecordControls from '../components/RecordControls/RecordControls.jsx'
import KeyboardSwitch from '../components/KeyboardSwitch/KeyboardSwitch.jsx'
import NoteKeys from '../components/NoteKeys/NoteKeys.jsx'
import TempoSlider from '../components/TempoSlider/TempoSlider.jsx'
import RaySequencer from '../components/RaySequencer/RaySequencer.jsx'
import EuclidControls from '../components/EuclidControls/EuclidControls.jsx'
import SynthPanel from '../components/SynthPanel/SynthPanel.jsx'
import EffectsPanel from '../components/EffectsPanel/EffectsPanel.jsx'
import NoteSequencer from '../components/NoteSequencer/NoteSequencer.jsx'
import LightGestures from '../components/LightGestures/LightGestures.jsx'
import Term from '../components/Term/Term.jsx'

const tabs = [
  ['play', 'Игра', 'партии, ручки света, общий круг'],
  [
    'synth',
    { optic: 'Источник', name: 'Синтезатор' },
    'осцилляторы → микшер → фильтр → огибающие; клавиши играют выбранным звуком'
  ],
  [
    'effects',
    { optic: 'Рефракция', name: 'Эффекты' },
    'включай и сочетай; у каждого эффекта есть световой двойник'
  ]
]

export default class Container extends PureComponent {
  constructor(props) {
    super(props)
    this.canvas = React.createRef()
    this.panel = React.createRef()
    this.state = { store: getStore(), scene: 0 }
  }

  componentDidMount() {
    this.unsubscribe = subscribe((store) => this.setState({ store }))
    startVisual(this.canvas.current)

    // Визуал занимает место над панелью; когда панель скрыта — весь экран
    this.panelObserver = new ResizeObserver(this.fitCanvas)
    this.panelObserver.observe(this.panel.current)
    window.addEventListener('resize', this.fitCanvas)
    window.addEventListener('keydown', this.handleKeyDown)
    window.addEventListener('keyup', this.handleKeyUp)
    // Ушла из окна с зажатой клавишей — нота не должна звучать вечно
    window.addEventListener('blur', this.props.actions.releaseAllKeys)
    window.addEventListener('pointermove', this.wake)
    window.addEventListener('pointerdown', this.wake)
    window.addEventListener('keydown', this.wake)
    this.fitCanvas()
    this.wake()
  }

  // Чистый свет: когда панель скрыта и ничего не трогаешь три секунды,
  // кнопки на свету тихо гаснут — остаётся одна иллюминация.
  // Движение мыши, касание или клавиша возвращают их
  wake = () => {
    document.documentElement.classList.remove('calm')
    clearTimeout(this.calmTimer)
    this.calmTimer = setTimeout(() => {
      if (!getStore().panelOpen && getStore().started) {
        document.documentElement.classList.add('calm')
      }
    }, 3000)
  }

  componentDidUpdate(previousProps, previousState) {
    if (
      previousState.store.panelOpen !== this.state.store.panelOpen ||
      previousState.store.started !== this.state.store.started
    ) {
      this.fitCanvas()
      this.wake()
    }
    // Пояснения в скобках прячутся по всей странице, и на свету тоже
    document.documentElement.classList.toggle(
      'noTerms',
      !this.state.store.terms
    )
  }

  componentWillUnmount() {
    this.unsubscribe()
    this.panelObserver.disconnect()
    window.removeEventListener('resize', this.fitCanvas)
    window.removeEventListener('keydown', this.handleKeyDown)
    window.removeEventListener('keyup', this.handleKeyUp)
    window.removeEventListener('blur', this.props.actions.releaseAllKeys)
    window.removeEventListener('pointermove', this.wake)
    window.removeEventListener('pointerdown', this.wake)
    window.removeEventListener('keydown', this.wake)
    clearTimeout(this.calmTimer)
  }

  fitCanvas = () => {
    // До входа панели нет: свет на весь экран, за названием
    const { panelOpen, started } = getStore()
    const height =
      panelOpen && started ? this.panel.current.offsetHeight + 'px' : '0px'
    document.documentElement.style.setProperty('--panel-height', height)
    resizeVisual()
  }

  // Клавиши компьютера: ноты — по физическому месту, поэтому
  // работает в любой раскладке
  handleKeyDown = (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey) return
    // Пишешь название звука — клавиши не играют ноты
    if (e.target.tagName === 'INPUT') return

    const { keyMode } = getStore()
    const { actions } = this.props
    const code = e.code
    const keys = keyMode === 'penta' ? pentatonic : piano
    const key = keys.find((k) => k.code === code)

    if (key) return actions.noteOn(key.note)
    if (code === 'Minus') return actions.shiftOctave(-1)
    if (code === 'Equal') return actions.shiftOctave(1)

    const digit = code.startsWith('Digit') ? +code.slice(5) : 0
    if (digit >= 1 && digit <= parts.length) actions.jumpToScene(digit - 1)
    if (code === 'KeyP') this.togglePanel()
    if (code === 'KeyL') actions.toggleLightMode()
    if (code === 'Space') {
      e.preventDefault()
      actions.togglePlay()
    }
    if (code === 'Escape') updateStore({ helpOpen: false })
  }

  handleKeyUp = (e) => {
    const { keyMode } = getStore()
    const keys = keyMode === 'penta' ? pentatonic : piano
    const key = keys.find((k) => k.code === e.code)
    if (key) this.props.actions.noteOff(key.note)
  }

  togglePanel = () => {
    updateStore({ panelOpen: !getStore().panelOpen })
  }

  statusText() {
    const { started, playing, mode } = this.state.store
    if (mode === 'demo') {
      return (playing ? 'Демо · ' : 'Пауза · ') + parts[this.state.scene].name
    }
    // Кнопка ▶ и так мигает — подсказка «Нажми» не нужна
    if (!started || !playing) return ''
    return 'Свободно · ставь ноты на круге'
  }

  ringNote() {
    const { mode } = this.state.store
    if (mode === 'demo')
      return 'Демо само ведёт круг, фейдеры и ручки — тронь, чтобы взять себе'
    return ''
  }

  silentVoices() {
    return this.state.store.voices
      .filter((voice) => !voice.on || voice.volume < 0.01)
      .map((voice) => voice.id)
  }

  renderTop() {
    const { store } = this.state
    const { actions } = this.props

    return (
      <div className={classnames('top', { demo: store.mode === 'demo' })}>
        <PlayButton
          playing={store.playing}
          waiting={store.started && !store.playing}
          handleClick={actions.togglePlay}
        />
        <div className="title">
          NOCTA<small>{this.statusText()}</small>
        </div>
        {this.renderTabs()}
        <SceneTimeline
          visible={store.mode === 'demo'}
          getPosition={actions.getPosition}
          handleSeek={actions.seek}
          handleSceneChange={(scene) => this.setState({ scene })}
        />
        <button
          className={classnames('pill', 'demo', {
            active: store.mode === 'demo'
          })}
          aria-pressed={store.mode === 'demo'}
          title="Готовая композиция играет сама"
          onClick={() => actions.setDemo(store.mode !== 'demo')}
        >
          Демо
        </button>
        <button
          className={classnames('terms', { active: store.terms })}
          aria-pressed={store.terms}
          aria-label="Пояснения"
          title="Пояснения: привычные названия и подсказки"
          onClick={() => updateStore({ terms: !store.terms })}
        >
          <i />
        </button>
        <button
          className="round"
          aria-label="Как играть"
          onClick={() => updateStore({ helpOpen: !store.helpOpen })}
        >
          ?
        </button>
        <button
          className="pill"
          aria-label="Скрыть панель"
          onClick={this.togglePanel}
        >
          <span className="wide">Скрыть</span>
          <span className="narrow">↓</span>
          <span className="key"> · P</span>
        </button>
      </div>
    )
  }

  renderTabs() {
    const { tab, clean } = this.state.store
    const { actions } = this.props
    const hint = tabs.find(([id]) => id === tab)[2]

    return (
      <div className="tabs" role="tablist">
        {tabs.map(([id, name]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={classnames({ active: tab === id })}
            onClick={() => updateStore({ tab: id })}
          >
            {typeof name === 'string' ? name : <Term item={name} />}
          </button>
        ))}
        <button
          className={classnames('clean', { active: clean })}
          aria-pressed={clean}
          title="Только осцилляторы, фильтр и огибающие — без эффектов"
          onClick={actions.toggleClean}
        >
          <Term item={{ optic: 'Просветление', name: 'Чистый звук' }} />
        </button>
        <span className="hint explain">{hint}</span>
      </div>
    )
  }

  renderVoices() {
    const { store } = this.state
    const { actions } = this.props

    return (
      <section className="block voices" aria-label="Спектр (партии)">
        <h3>
          <Term item={{ optic: 'Спектр', name: 'Партии' }} />
        </h3>
        <p className="explain">
          сколько каждой партии — и в звуке, и в свете. Фейдер в ноль — партия
          молчит. Работает, пока на кольце партии есть ноты
        </p>
        <div className="strips">
          {store.voices.map((voice) => (
            <VoiceStrip
              key={voice.id}
              voice={voice}
              handleVolume={actions.setVoiceVolume}
            />
          ))}
        </div>
      </section>
    )
  }

  renderLights() {
    const { store } = this.state
    const { actions } = this.props
    const balance = actions.getAutoBalance()

    return (
      <section className="block lights" aria-label="Оптика (как звучит)">
        <h3>
          <Term item={{ optic: 'Оптика', name: 'Как звучит' }} />
        </h3>
        <p className="explain">
          какой весь звук и весь свет сразу — что бы ни играло, хоть одна твоя
          нота
        </p>
        <div className="knobs">
          {lights.map((light) => (
            <LightControl
              key={light.id}
              light={light}
              value={store.lights[light.id]}
              breathing={store.breathing[light.id]}
              handleChange={actions.setLight}
              handleToggleBreathing={actions.toggleBreathing}
            />
          ))}
        </div>
        <div className="hint">
          {balance > 0.5 ? `автобаланс −${balance.toFixed(1)} дБ` : ''}
        </div>
      </section>
    )
  }

  renderMelody() {
    const { store } = this.state
    const { actions } = this.props

    return (
      <section className="block melody" aria-label="Твоя мелодия">
        {/* Запись и авто-ноты — одной строкой, лад и октава — над клавишами */}
        <div className="melodyTop">
          <RecordControls
            title={<Term item={{ optic: 'Луч', name: 'Твоя мелодия' }} />}
            recording={store.recording}
            playing={store.playing}
            recordCircle={store.recordCircle}
            tracks={store.tracks}
            recordingTrack={store.recordingTrack}
            note={store.recordNote}
            sound={actions.soundName(store.editing)}
            handleToggle={actions.toggleRecording}
            handleCircle={actions.toggleRecordCircle}
            handleTrack={actions.toggleTrack}
            handleRemove={actions.removeTrack}
            handleShift={actions.shiftTrack}
            getProgress={actions.getLoopProgress}
            circle={store.circle}
          />
          <NoteSequencer
            mode={store.sequencerMode}
            rate={store.sequencerRate}
            handleMode={actions.setSequencerMode}
            handleRate={actions.setSequencerRate}
          />
        </div>
        <KeyboardSwitch
          keyMode={store.keyMode}
          octave={store.octave}
          handleKeyMode={actions.setKeyMode}
          handleOctave={actions.shiftOctave}
        />
        <NoteKeys
          keyMode={store.keyMode}
          handleNoteOn={actions.noteOn}
          handleNoteOff={actions.noteOff}
        />
      </section>
    )
  }

  renderRhythm() {
    const { store } = this.state
    const { actions } = this.props
    const note = this.ringNote()

    return (
      <section className="block rhythm" aria-label="Период (круг)">
        <h3>
          <Term item={{ optic: 'Период', name: 'Круг' }} />
        </h3>
        <TempoSlider
          bpm={store.bpm}
          handleChange={actions.setTempo}
          handleReset={actions.resetTempo}
        />
        <p className="explain">
          тыкай лучи: кольца от центра — как в списке ниже. Пустое кольцо —
          партия молчит
        </p>
        <div className="sequencer">
          <RaySequencer
            pattern={store.pattern}
            step={store.started ? store.step : -1}
            silent={this.silentVoices()}
            handleToggle={actions.toggleStep}
          />
          <div className="note">{note}</div>
          <EuclidControls
            pattern={store.pattern}
            handleChange={actions.changeStepCount}
          />
        </div>
      </section>
    )
  }

  renderSynth() {
    const { store } = this.state
    const { actions } = this.props

    return (
      <section className="block synth" aria-label="Синтезатор">
        <SynthPanel
          editing={store.editing}
          patch={{
            ...getPatchStore()[store.editing],
            version: store.patchVersion
          }}
          handleEditing={actions.setEditing}
          customSounds={store.customSounds}
          handleSave={actions.saveSound}
          handleRename={actions.renameSound}
          handleRemove={actions.removeSound}
          handleParam={actions.setPatchParam}
          handleReset={actions.resetPatch}
        />
      </section>
    )
  }

  renderEffects() {
    const { store } = this.state
    const { actions } = this.props

    return (
      <section className="block synth" aria-label="Эффекты">
        <EffectsPanel
          values={store.effects}
          clean={store.clean}
          handleToggle={actions.toggleEffect}
          handleParam={actions.setEffectParam}
        />
      </section>
    )
  }

  render() {
    const { store } = this.state
    const { actions } = this.props

    return (
      <>
        <canvas
          className="visual"
          ref={this.canvas}
          aria-label="Визуал NOCTA"
        />
        <GlowFilters />
        <LightGestures
          started={store.started}
          mode={store.lightMode}
          pattern={store.pattern}
          step={store.playing ? store.step : -1}
          silent={this.silentVoices()}
          playing={store.playing}
          lights={store.lights}
          handleMode={actions.toggleLightMode}
          glow={store.glow}
          handleGlow={actions.cycleGlow}
          handleStep={actions.setStep}
          handlePlay={actions.togglePlay}
          handleNoteOn={actions.noteOn}
          handleNoteOff={actions.noteOff}
          handleLight={actions.setLight}
        />

        <StartScreen
          started={store.started}
          loading={store.loading}
          loadError={store.loadError}
          handleEnter={actions.enter}
        />
        <HelpCard
          open={store.helpOpen}
          handleClose={() => updateStore({ helpOpen: false })}
        />
        <button
          className={classnames('showPanel', { visible: !store.panelOpen })}
          onClick={this.togglePanel}
        >
          Показать панель · P
        </button>

        <section
          ref={this.panel}
          className={classnames('panel', {
            hidden: !store.panelOpen || !store.started
          })}
          aria-label="Панель управления"
        >
          {this.renderTop()}
          <div
            className={classnames('body', { synthTab: store.tab !== 'play' })}
          >
            {store.tab === 'synth' ? this.renderSynth() : null}
            {store.tab === 'effects' ? this.renderEffects() : null}
            {store.tab === 'play' ? this.renderVoices() : null}
            {store.tab === 'play' ? this.renderLights() : null}
            {this.renderMelody()}
            {store.tab === 'play' ? this.renderRhythm() : null}
          </div>
        </section>
      </>
    )
  }
}

// Свечение для ручек, линии сцен и лучей: одно на весь интерфейс
function GlowFilters() {
  return (
    <svg className="filters" aria-hidden="true">
      <defs>
        <filter id="glowSoft" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <filter
          id="glowRays"
          filterUnits="userSpaceOnUse"
          x="-200"
          y="-200"
          width="400"
          height="400"
        >
          <feGaussianBlur stdDeviation="2.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
    </svg>
  )
}
