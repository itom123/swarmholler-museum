import { useEffect, useRef, useState } from 'react'
import { askDoor, Refusal, signIn } from '@/museum/catalogue'
import { ActionButton } from '@/ui/ActionButton'
import { EyeIcon, EyeOffIcon } from '@/ui/icons'
import { Notice, PageHead, Panel, TextField } from '@/ui/kit'
import { INK } from '@/ui/tones'

type Turnstile = { render: (at: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void }

const CHECK = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const turnstileOf = () => (window as unknown as { turnstile?: Turnstile }).turnstile
let loading: Promise<Turnstile> | undefined

function loadTurnstile() {
  loading ??= new Promise<Turnstile>((ready, failed) => {
    const script = Object.assign(document.createElement('script'), { src: CHECK, async: true })
    const fail = () => {
      loading = undefined
      script.remove()
      failed(new Error('The Cloudflare check did not load. Turn off the blocker for this page and load it again.'))
    }
    script.addEventListener('load', () => { const found = turnstileOf(); if (found) ready(found); else fail() }, { once: true })
    script.addEventListener('error', fail, { once: true })
    document.head.append(script)
  })
  return loading
}

function useCheck(siteKey: string) {
  const place = useRef<HTMLDivElement>(null)
  const token = useRef('')
  const [round, setRound] = useState(0)
  const [failure, setFailure] = useState('')
  useEffect(() => {
    if (!siteKey) return
    let id: string | undefined
    let isHere = true
    loadTurnstile().then((turnstile) => {
      if (!isHere || !place.current) return
      id = turnstile.render(place.current, {
        sitekey: siteKey,
        theme: document.documentElement.getAttribute('data-theme'),
        size: 'flexible',
        callback: (next: string) => { token.current = next },
        'expired-callback': () => { token.current = '' },
        'error-callback': () => { token.current = '' },
      })
    }).catch((error: Error) => { if (isHere) setFailure(error.message) })
    return () => {
      isHere = false
      token.current = ''
      if (id !== undefined) turnstileOf()?.remove(id)
    }
  }, [siteKey, round])
  return { token, failure, again: () => setRound((n) => n + 1), widget: siteKey && <div key={round} ref={place} className="access__check" /> }
}

export function SignIn() {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [isVisible, setVisible] = useState(false)
  const [problem, setProblem] = useState<{ field: string; message: string } | null>(null)
  const [door, setDoor] = useState({ check: '', library: '' })
  const { token, failure, again, widget } = useCheck(door.check)

  useEffect(() => {
    askDoor().then(setDoor).catch((error: Error) => setProblem({ field: '', message: error.message }))
  }, [])

  const problemOf = (field: string) => (problem?.field === field ? problem.message : null)
  const refuse = (field: string, message: string): never => {
    setProblem({ field, message })
    throw new Error('refused')
  }
  const submit = async () => {
    if (!name.trim()) refuse('name', 'Enter your email or username.')
    if (!password) refuse('password', 'Enter your password.')
    if (door.check && !token.current) refuse('password', 'Finish the Cloudflare check first.')
    setProblem(null)
    try { await signIn(name, password, token.current) } catch (error) {
      again()
      refuse((error as Refusal).field, (error as Refusal).message)
    }
  }
  const change = (set: (value: string) => void) => (value: string) => { set(value); setProblem(null) }
  const toggle = isVisible ? 'Hide password' : 'Show password'

  return (
    <div className="access">
      <PageHead title="Sign in" byline="With your account of The Library of Babel" />
      <Panel>
        <form className="access__form" noValidate onSubmit={(event) => event.preventDefault()}>
          {(problemOf('') || failure) && <Notice tone="crit">{problemOf('') || failure}</Notice>}
          <TextField label="Email or username" name="identifier" value={name} onChange={change(setName)} autoComplete="username" error={problemOf('name')} />
          <TextField
            label="Password" name="password" type={isVisible ? 'text' : 'password'} value={password} onChange={change(setPassword)} autoComplete="current-password" error={problemOf('password')}
            end={<button type="button" className="field-clear access__eye" aria-label={toggle} title={toggle} aria-pressed={isVisible} onClick={() => setVisible(!isVisible)}>{isVisible ? <EyeOffIcon /> : <EyeIcon />}</button>}
          />
          {widget}
          <div className="access__end">
            {door.library && <a className="quiet-link" href={`${door.library}/forgot-password`}>Forgot password?</a>}
            <ActionButton type="submit" size="lg" material="tinted" className={INK} pendingLabel="Signing in" successLabel="Signed in" errorLabel="Try again" onAction={submit}>Sign in</ActionButton>
          </div>
        </form>
      </Panel>
    </div>
  )
}
