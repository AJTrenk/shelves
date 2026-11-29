'use client'

import { useState } from 'react'
import { PLAIN_VARIANT, PUBLISHERS, type SignatureKind } from '@/lib/books'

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

/** What the signature and remark boxes hold while a form is open. */
export type MarksValue = { signed: boolean; signedBy: string; kind: SignatureKind; remarked: boolean; remarkBy: string }
export const NO_MARKS: MarksValue = { signed: false, signedBy: '', kind: 'uncertified', remarked: false, remarkBy: '' }

/** Tick boxes for a signed book (who signed, certified or not) and for an artist's remark. */
export function MarksPicker({ id, value, onChange }: { id: string; value: MarksValue; onChange: (value: MarksValue) => void }) {
  const set = (patch: Partial<MarksValue>) => onChange({ ...value, ...patch })
  return (
    <>
      <div className="stack">
        <label className="check">
          <input id={`${id}-signed`} type="checkbox" checked={value.signed} onChange={(e) => set({ signed: e.target.checked })} />
          <span>
            <b>Signed</b>
            <br />
            <span className="muted small">Tick this if someone signed your copy.</span>
          </span>
        </label>
        {value.signed ? (
          <>
            <input
              id={`${id}-signed-by`} type="text" autoComplete="off" maxLength={120} aria-label="Signed by"
              placeholder="Signed by: Stan Lee, John Romita" value={value.signedBy} onChange={(e) => set({ signedBy: e.target.value })}
            />
            <select id={`${id}-kind`} aria-label="Is the signature certified?" value={value.kind} onChange={(e) => set({ kind: e.target.value as SignatureKind })}>
              <option value="uncertified">Not certified (signed, with no certificate)</option>
              <option value="certified">Certified (witnessed or verified by a grading company)</option>
            </select>
          </>
        ) : null}
      </div>
      <div className="stack">
        <label className="check">
          <input id={`${id}-remarked`} type="checkbox" checked={value.remarked} onChange={(e) => set({ remarked: e.target.checked })} />
          <span>
            <b>Remark from an artist</b>
            <br />
            <span className="muted small">Tick this if an artist drew a sketch on your copy.</span>
          </span>
        </label>
        {value.remarked ? (
          <input
            id={`${id}-remark-by`} type="text" autoComplete="off" maxLength={120} aria-label="Remark by"
            placeholder="Which artist? Todd McFarlane" value={value.remarkBy} onChange={(e) => set({ remarkBy: e.target.value })}
          />
        ) : null}
      </div>
    </>
  )
}

/** The signature and remark boxes inside a plain form: sends `signature`, `signed_by`, `remarked` and `remark_by`. */
export function MarksField({ id, defaultValue }: { id: string; defaultValue: MarksValue }) {
  const [value, setValue] = useState(defaultValue)
  return (
    <>
      <MarksPicker id={id} value={value} onChange={setValue} />
      <input type="hidden" name="signature" value={value.signed ? value.kind : ''} />
      <input type="hidden" name="signed_by" value={value.signed ? value.signedBy : ''} />
      <input type="hidden" name="remarked" value={value.remarked ? '1' : ''} />
      <input type="hidden" name="remark_by" value={value.remarked ? value.remarkBy : ''} />
    </>
  )
}
