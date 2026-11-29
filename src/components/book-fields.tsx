'use client'

import { useState } from 'react'
import { PLAIN_VARIANT, PUBLISHERS } from '@/lib/books'

const OTHER = '__other'

/** Publisher: the common ones in a list, or "Other" with a box to type the name. */
export function PublisherPicker({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const [other, setOther] = useState(false)
  const typed = other || (value !== '' && !PUBLISHERS.includes(value))
  return (
    <>
      <select
        id={id}
        value={typed ? OTHER : value}
        onChange={(e) => {
          setOther(e.target.value === OTHER)
          onChange(e.target.value === OTHER ? '' : e.target.value)
        }}
      >
        <option value="">Choose a publisher</option>
        {PUBLISHERS.map((name) => (
          <option key={name} value={name}>{name}</option>
        ))}
        <option value={OTHER}>Other</option>
      </select>
      {typed ? (
        <input
          id={`${id}-other`} type="text" autoComplete="off" maxLength={60} placeholder="Publisher name" aria-label="Publisher name"
          value={value} onChange={(e) => onChange(e.target.value)}
        />
      ) : null}
    </>
  )
}

/** The publisher picker inside a plain form: sends its value as `name`. */
export function PublisherField({ id, name, defaultValue }: { id: string; name: string; defaultValue: string }) {
  const [value, setValue] = useState(defaultValue)
  return (
    <>
      <PublisherPicker id={id} value={value} onChange={setValue} />
      <input type="hidden" name={name} value={value} />
    </>
  )
}

/** The saved value for the variant tick box and its description: blank for a regular cover. */
export const variantValue = (on: boolean, text: string) => (on ? text.trim().slice(0, 60) || PLAIN_VARIANT : '')

/** A tick box for a variant cover, with room to say which one. */
export function VariantPicker({
  id, on, text, onToggle, onText,
}: {
  id: string
  on: boolean
  text: string
  onToggle: (on: boolean) => void
  onText: (text: string) => void
}) {
  return (
    <div className="stack">
      <label className="check">
        <input id={id} type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} />
        <span>
          <b>Variant cover</b>
          <br />
          <span className="muted small">Tick this if your copy is not the regular cover.</span>
        </span>
      </label>
      {on ? (
        <input
          id={`${id}-which`} type="text" autoComplete="off" maxLength={60} aria-label="Which variant"
          placeholder="Which one? Cover B, newsstand, second printing" value={text} onChange={(e) => onText(e.target.value)}
        />
      ) : null}
    </div>
  )
}

/** The variant picker inside a plain form: sends its value as `name`. */
export function VariantField({ id, name, defaultValue }: { id: string; name: string; defaultValue: string }) {
  const [on, setOn] = useState(defaultValue !== '')
  const [text, setText] = useState(defaultValue === PLAIN_VARIANT ? '' : defaultValue)
  return (
    <>
      <VariantPicker id={id} on={on} text={text} onToggle={setOn} onText={setText} />
      <input type="hidden" name={name} value={variantValue(on, text)} />
    </>
  )
}
