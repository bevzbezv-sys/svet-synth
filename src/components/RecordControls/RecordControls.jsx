import classnames from 'classnames'
import React, { PureComponent } from 'react'

// Запись дорожками: выбрала звук клавиш — записала дорожку этим звуком.
// Дорожки повторяются по кругу из четырёх тактов и звучат вместе.
// Чип дорожки: тап — заглушить, крестик — стереть
export default class RecordControls extends PureComponent {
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
      </div>
    )
  }
}
