import { createRoot } from 'react-dom/client'

import {
  enter,
  togglePlay,
  setDemo,
  getPosition,
  seek,
  jumpToScene,
  getAutoBalance,
  setLight,
  toggleBreathing,
  toggleVoice,
  setVoiceVolume,
  setTempo,
  resetTempo,
  toggleDrumStep,
  changeDrumCount,
  shuffleArp,
  playNote,
  setKeyMode,
  shiftOctave,
  toggleRecording,
  clearRecording,
  setEditing,
  setPatchParam,
  resetPatch
} from './javascript/controller.js'
import { setBreathingBase } from './javascript/automation.js'

import Container from './containers/Container.jsx'

// Всё, что умеет инструмент: интерфейс зовёт эти действия,
// а звук и свет живут в controller.js, automation.js и visual.js
const actions = {
  enter,
  togglePlay,
  setDemo,
  getPosition,
  seek,
  jumpToScene,
  getAutoBalance,
  // Рука двигает ручку — новое значение становится центром «дыхания»
  setLight: (id, value) => {
    setLight(id, value)
    setBreathingBase(id, value)
  },
  toggleBreathing,
  toggleVoice,
  setVoiceVolume,
  setTempo,
  resetTempo,
  toggleDrumStep,
  changeDrumCount,
  shuffleArp,
  playNote,
  setKeyMode,
  shiftOctave,
  toggleRecording,
  clearRecording,
  setEditing,
  setPatchParam,
  resetPatch
}

const root = createRoot(document.getElementById('root'))
root.render(<Container actions={actions} />)
