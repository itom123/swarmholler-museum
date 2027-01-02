import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './fonts.css'
import './app.css'
import './ui/parts.css'
import './app/shell.css'
import './finder.css'
import './rail.css'
import './results.css'
import './views/member/member.css'
import './ui/cover.css'
import './museum.css'
import './app/leave'
import { Shell } from './app/Shell'
import { load } from './museum/catalogue'
import { GlassStart } from './ui/GlassStart'
import { followThePage, glassStarted } from './ui/glass-start'

const GLASS_WAIT_MS = 300

const forced = new URLSearchParams(location.search).get('theme')
const media = matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () =>
  document.documentElement.setAttribute('data-theme', forced === 'dark' || forced === 'light' ? forced : media.matches ? 'dark' : 'light')
applyTheme()
media.addEventListener('change', applyTheme)

followThePage()
void load()
document.addEventListener('visibilitychange', () => { if (!document.hidden) void load() })
void Promise.race([glassStarted, new Promise((late) => setTimeout(late, GLASS_WAIT_MS))]).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <GlassStart><Shell /></GlassStart>
    </StrictMode>,
  )
})
