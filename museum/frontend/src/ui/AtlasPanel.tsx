import { useEffect, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { askAtlas, type AtlasFacts } from '@/museum/catalogue'
import { inAtlas } from '@/museum/words'
import { SearchField } from './GlassField'
import { SearchIcon } from './icons'
import { Notice, Panel, Stat } from './kit'

const whole = (value: number) => value.toLocaleString('en')

export function AtlasPanel({ atlas }: { atlas: string }) {
  const [facts, setFacts] = useState<AtlasFacts | null>(null)
  const [failure, setFailure] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    let isHere = true
    askAtlas(atlas).then((found) => { if (isHere) setFacts(found) }, (error: Error) => { if (isHere) setFailure(error.message) })
    return () => { isHere = false }
  }, [atlas])
  if (failure) return <Panel title="Atlas"><Notice tone="crit">{failure}</Notice></Panel>
  if (!facts) return null
  const all = facts.access.reduce((sum, [, count]) => sum + count, 0)
  return (
    <>
      <div className="stats atlas-stats">{facts.counts.map(([label, count]) => <Stat key={label} label={label} value={whole(count)} />)}</div>
      <Panel title="Atlas">
        <form className="atlas-find" role="search" aria-label="Files of the atlas" onSubmit={(event) => { event.preventDefault(); location.assign(inAtlas(atlas, q.trim() ? { q: q.trim() } : {})) }}>
          <SearchField label="Search the files" name="atlas-q" value={q} onChange={setQ} />
          <GlassButton type="submit" size="lg" disabled={!q.trim()} icon={<SearchIcon />} iconPosition="start">Search</GlassButton>
        </form>
        <div className="atlas-bar" aria-hidden>{facts.access.map(([label, count]) => <span key={label} style={{ flexGrow: count }} />)}</div>
        <ul className="atlas-access">
          {facts.access.map(([label, count], at) => (
            <li key={label}>
              <a href={inAtlas(atlas, { st: String(1 << at) })}><span>{label}</span><strong>{`${Math.round((100 * count) / all)}%`}</strong></a>
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Findings">
        <ol className="atlas-findings">
          {facts.findings.map((title, at) => <li key={title}><a href={inAtlas(atlas, { g: String(at + 1) })}>{title}</a></li>)}
        </ol>
      </Panel>
    </>
  )
}
