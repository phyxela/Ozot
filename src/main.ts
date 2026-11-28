import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'
import FramedWarning from './lib/FramedWarning.svelte'

/**
 * Clickjacking guard. Another site could load Ozot invisibly inside a frame and trick
 * people into dropping files on it. GitHub Pages can't send the header that forbids
 * framing, so Ozot refuses to run when it isn't the top-level page.
 */
function isFramed(): boolean {
  try {
    return window.self !== window.top
  } catch {
    // Accessing window.top across origins throws: that also means we're framed.
    return true
  }
}

const target = document.getElementById('app')!
const app = isFramed() ? mount(FramedWarning, { target }) : mount(App, { target })

export default app
