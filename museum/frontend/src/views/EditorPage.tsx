import { useEffect, useState } from 'react'
import { GlassButton } from '@/components/liquid-glass'
import { GlassSelect } from '@/components/liquid-glass/glass-select'
import { navigate } from '@/app/router'
import { toast } from '@/app/toast'
import { addPicture, addSound, entryNow, pictureAt, Refusal, save, useCatalogue, type Entry, type Field, type Kind } from '@/museum/catalogue'
import { addressOf, KIND } from '@/museum/words'
import { ActionButton } from '@/ui/ActionButton'
import { PageHead, Panel, TextArea, TextField } from '@/ui/kit'
import { LinkPicker, ReferencePicker, type CiteDraft, type LinkDraft } from '@/ui/Pickers'
import { PicturePicker, type PictureDraft } from '@/ui/PicturePicker'
import { RoomPicker } from '@/ui/RoomPicker'
import { SoundPicker, type SoundDraft } from '@/ui/SoundPicker'
import { INK } from '@/ui/tones'
import { NotFound } from './NotFound'

const LINKED: Record<Kind, readonly Kind[]> = { work: ['artist'], exhibition: ['space', 'artist', 'work'], artist: [], space: [] }
const SIZES = new Set(['height', 'width', 'depth'])
const SAVED = 'saved'
const NAMED = new Set<Kind>(['artist', 'space'])

export function EditorPage({ id, kind }: { id?: string; kind?: Kind }) {
  const catalogue = useCatalogue()!
  const entry = id ? catalogue.get(id) : undefined
  if (!catalogue.edits || id && !entry) return <NotFound />
  return <Editor kind={entry?.kind ?? kind!} entry={entry} />
}

function Editor({ kind, entry }: { kind: Kind; entry?: Entry }) {
  const catalogue = useCatalogue()!
  const words = KIND[kind]
  const [title, setTitle] = useState(entry?.title ?? '')
  const [details, setDetails] = useState<Record<string, string>>(entry?.details ?? {})
  const [rooms, setRooms] = useState(() => {
    if (entry?.roomList.length) return entry.roomList
    const folder = details.room
    return folder ? [{ id: folder, label: folder, folder }] : []
  })
  const [links, setLinks] = useState<Partial<Record<Kind, LinkDraft[]>>>(() =>
    Object.fromEntries(LINKED[kind].map((other) => [other, entry ? catalogue.linked(entry.id, other).map((one) => ({ to: one.entry.id, number: one.number })) : []])))
  const [cites, setCites] = useState<CiteDraft[]>(() => (entry ? catalogue.cites(entry.id) : []).map((one) => ({ ...one, key: one.id, itemId: one.item?.id, book: one.item, authors: one.authors.join(', ') })))
  const [pictures, setPictures] = useState<PictureDraft[]>(() => (entry?.pictures ?? []).map((picture) => ({ key: picture.id, id: picture.id, address: pictureAt(picture, 640), caption: picture.caption })))
  const [sound, setSound] = useState<SoundDraft | null>(entry?.sound ?? null)
  const [refusal, setRefusal] = useState<Refusal | null>(null)
  const [version, setVersion] = useState(entry?.updatedAt)
  const [savedId, setSavedId] = useState(entry?.id ?? null)

  useEffect(() => { toast.dismiss(SAVED) }, [])

  const errorOf = (name: string) => (refusal?.field === name ? refusal.message : null)
  const store = async () => {
    setRefusal(null)
    try {
      const fields = { ...details }
      if (fields.room) fields.room = rooms[0]?.folder ?? ''
      let at = await save(savedId, {
        kind, title, details: rooms.length ? { ...fields, rooms } : fields, updatedAt: version,
        links: LINKED[kind].flatMap((other) => links[other] ?? []),
        citations: cites.map(({ id: known, itemId, title: named, authors, year, code, passage, note }) => ({ id: known, itemId, title: named, authors: authors.split(',').map((name) => name.trim()).filter(Boolean), year, code, passage, note })),
        pictures: pictures.filter((picture) => picture.id).map((picture) => ({ id: picture.id!, caption: picture.caption })),
        ...(!sound && { sound: null }),
      })
      setSavedId(at)
      setVersion(entryNow(at)?.updatedAt)
      for (const picture of pictures) {
        if (!picture.file) continue
        at = await addPicture(at, picture.file, picture.caption)
        const stored = entryNow(at)
        setVersion(stored?.updatedAt)
        setPictures((now) => now.map((one) => (one.key === picture.key ? { ...one, file: undefined, id: stored?.pictures.at(-1)?.id } : one)))
      }
      if (sound?.file) {
        at = await addSound(at, sound.file)
        setVersion(entryNow(at)?.updatedAt)
        setSound({ name: sound.name })
      }
      toast.success('Saved', { id: SAVED })
      navigate(`/${kind}/${at}`, { replace: !entry })
    } catch (error) {
      const refused = error as Refusal
      setRefusal(refused)
      if (!refused.field || refused.field === 'citations') toast.error(refused.message)
      throw error
    }
  }

  const input = (field: Field) => {
    const { name, label, form, choices } = field
    const value = details[name] ?? ''
    const set = (next: string) => setDetails((now) => ({ ...now, [name]: next }))
    if (form === 'long') return <TextArea key={name} label={label} name={name} rows={7} value={value} onChange={set} />
    if (form === 'rooms') return <RoomPicker key={name} rooms={rooms} onChange={setRooms} error={errorOf(name)} />
    if (form === 'choice') {
      return <GlassSelect key={name} label={label} value={value || 'none'} onValueChange={(next) => set(!next || next === 'none' ? '' : next)} options={[{ value: 'none', label: 'None' }, ...choices.map((option) => ({ value: option, label: option }))]} className="w-full" />
    }
    return <TextField key={name} label={label} name={name} value={value} onChange={set} error={errorOf(name)} placeholder={form === 'date' ? '2026-04-05' : form === 'web' ? 'https://' : undefined} />
  }
  const fields = catalogue.fields[kind]
  const short = fields.filter(({ form, name }) => !['long', 'room', 'rooms'].includes(form) && !SIZES.has(name))
  const sizes = fields.filter(({ name }) => SIZES.has(name))

  return (
    <>
      <PageHead title={entry ? words.edit : words.add} />
      <Panel>
        <div className="mb-editor mb-editor--art">
          <div className="mb-editor__cover">
            <PicturePicker pictures={pictures} onChange={setPictures} />
            {kind === 'work' && <SoundPicker sound={sound} onChange={setSound} />}
          </div>
          <div className="mb-fields">
            <TextField label={NAMED.has(kind) ? 'Name' : 'Title'} name="title" value={title} onChange={setTitle} required marked error={errorOf('title')} />
            {LINKED[kind].map((other) => <LinkPicker key={other} kind={other} numbered={kind === 'exhibition' && other === 'work'} links={links[other] ?? []} onChange={(next) => setLinks((now) => ({ ...now, [other]: next }))} />)}
            <div className="mb-fields__row">{short.map(input)}</div>
            {sizes.length > 0 && <div className="mb-fields__row fields-sizes">{sizes.map(input)}</div>}
            {fields.filter(({ form }) => form === 'long' || form === 'rooms').map(input)}
            <ReferencePicker cites={cites} onChange={setCites} />
          </div>
        </div>
        <div className="mb-actions">
          <span className="mb-visibility" />
          <GlassButton size="lg" onClick={() => navigate(entry ? addressOf(entry) : words.list)}>Cancel</GlassButton>
          <ActionButton size="lg" material="tinted" className={INK} onAction={store} pendingLabel="Saving" successLabel="Saved" errorLabel="Not saved">Save</ActionButton>
        </div>
      </Panel>
    </>
  )
}
