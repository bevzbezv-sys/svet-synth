import classnames from 'classnames'
import React, { PureComponent } from 'react'

// Запись дорожками: выбрала звук клавиш — записала дорожку этим звуком.
// Дорожки повторяются по кругу из четырёх тактов и звучат вместе.
// Чип дорожки: тап — заглушить, крестик — стереть.
// Под чипами — дорожки на одной линейке из четырёх тактов: видно, где
// стоят ноты и что все дорожки идут вместе. Дорожку можно потянуть
// вбок — она сдвинется раньше или позже
const SIXTEENTHS = 64

export default class RecordControls extends PureComponent {
  constructor(props) {
    super(props)
    this.heads = []
    this.drag = null
    this.frame = this.frame.bind(this)
  }

  componentDidMount() {
    this.raf = requestAnimationFrame(this.frame)
  }

  componentWillUnmount() {
    cancelAnimationFrame(this.raf)
  }

  // Бегущая линия: двигаем напрямую, без перерисовки панели
  frame() {
    const progress = this.props.getProgress ? this.props.getProgress() : null
    this.heads.forEach((head) => {
      if (!head) return
      head.style.opacity = progress === null ? 0 : 1
      if (progress !== null) head.style.left = progress * 100 + '%'
    })
    this.raf = requestAnimationFrame(this.frame)
  }

  startDrag(event, id) {
    const lane = event.currentTarget
    lane.setPointerCapture(event.pointerId)
    this.drag = { id, lane, x: event.clientX, steps: 0 }
  }

  moveDrag(event) {
    const drag = this.drag
    if (!drag) return
    const width = drag.lane.clientWidth || 1
    drag.steps = Math.round(((event.clientX - drag.x) / width) * SIXTEENTHS)
    const notes = drag.lane.querySelector('.notes')
    notes.style.transform =
      'translateX(' + (drag.steps / SIXTEENTHS) * width + 'px)'
  }

  endDrag() {
    const drag = this.drag
    if (!drag) return
    this.drag = null
    drag.lane.querySelector('.notes').style.transform = ''
    if (drag.steps) this.props.handleShift(drag.id, drag.steps)
  }

  playingNow() {
    const { playing, tracks, circle } = this.props
    if (!playing || !tracks.length) return ''
    const live = tracks.filter((t) => !t.muted).length
    const own = live ? 'твои дорожки (' + live + ')' : 'дорожки заглушены'
    return circle ? 'сейчас звучат: круг + ' + own : 'сейчас звучат: ' + own
  }

  label() {
    const { recording, playing, tracks, recordingTrack, note, sound } =
      this.props
    if (note) return note
    if (recording && !playing) return 'играй — запись начнётся с первой ноты'
    if (recording) {
      const track = tracks.find((t) => t.id === recordingTrack)
      return 'пишу: ' + (track ? track.name : sound) + ' · щелчок держит ритм'
    }
    if (tracks.length) return 'запиши ещё дорожку другим звуком — они сложатся'
    return 'выбери звук клавиш и запиши свою дорожку — до четырёх'
  }

  render() {
    const {
      title,
      recording,
      recordCircle,
      tracks,
      recordingTrack,
      handleToggle,
      handleCircle,
      handleTrack,
      handleRemove
    } = this.props

    return (
      <div
        className="RecordControls"
        role="group"
        aria-label="Запись дорожками"
      >
        <h3>{title}</h3>
        <button
          className={classnames('record', { active: recording })}
          aria-pressed={recording}
          onClick={handleToggle}
        >
          <i />
          {recording ? 'Стоп' : 'Запись'}
        </button>
        <button
          className={classnames('circle', { active: recordCircle })}
          aria-pressed={recordCircle}
          title="Писать поверх круга или в тишине со щелчком"
          onClick={handleCircle}
        >
          с кругом
        </button>
        {tracks.map((track) => (
          <span
            key={track.id}
            className={classnames('track', {
              muted: track.muted,
              live: track.id === recordingTrack
            })}
          >
            <button
              aria-pressed={!track.muted}
              title="Заглушить или включить дорожку"
              onClick={() => handleTrack(track.id)}
            >
              {track.name} · {track.count}
            </button>
            <button
              className="remove"
              aria-label={'Стереть дорожку: ' + track.name}
              onClick={() => handleRemove(track.id)}
            >
              ×
            </button>
          </span>
        ))}
        <span className="hint">{this.label()}</span>
        {tracks.length > 0 && (
          <div className="lanes">
            <span />
            <div className="ruler">
              {[1, 2, 3, 4].map((bar) => (
                <span key={bar}>{bar}</span>
              ))}
            </div>
            {tracks.map((track, i) => [
              <span key={'n' + track.id} className="name">
                {track.name}
              </span>,
              <div
                key={track.id}
                className={classnames('lane', { muted: track.muted })}
                title="Потяни вбок — дорожка сдвинется раньше или позже"
                onPointerDown={(event) => this.startDrag(event, track.id)}
                onPointerMove={(event) => this.moveDrag(event)}
                onPointerUp={() => this.endDrag()}
                onPointerCancel={() => this.endDrag()}
              >
                <div className="notes">
                  {track.notes.map((note, k) => (
                    <i
                      key={k}
                      style={{
                        left: note.at * 100 + '%',
                        width: Math.max(0.6, note.length * 100) + '%'
                      }}
                    />
                  ))}
                </div>
                <b className="head" ref={(el) => (this.heads[i] = el)} />
              </div>
            ])}
            <p className="hint explain">
              Все дорожки идут по одному кругу из четырёх тактов и начинаются
              вместе. Потяни дорожку вбок, чтобы сдвинуть её.{' '}
              {this.playingNow()}
            </p>
          </div>
        )}
      </div>
    )
  }
}
