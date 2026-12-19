'use client'

import { useState } from 'react'
import { CONDITIONS, SCALE, conditionOf, formatGrade, type ConditionId, type GradeSource } from '@/lib/books'

/** What the member has chosen: one of the five conditions, or a graded case and the grade on it. */
export type ConditionValue = { condition: ConditionId | ''; cgc: boolean; grade: string }

export const NO_CONDITION: ConditionValue = { condition: '', cgc: false, grade: '' }

/** The choice that shows a saved book's condition. */
export function conditionValueOf(grade: number | null, source: GradeSource | null | undefined): ConditionValue {
  if (grade === null) return NO_CONDITION
  if (source === 'certified') return { condition: '', cgc: true, grade: String(Number(grade)) }
  return { condition: conditionOf(grade).id, cgc: false, grade: '' }
}

/**
 * What a choice saves: the number kept on the book and whether it is a grading
 * company's. `incomplete` is a graded case with no grade entered yet.
 */
export function conditionResult(value: ConditionValue): { grade: number | null; certified: boolean; incomplete: boolean } {
  if (value.cgc) {
    const grade = Number(value.grade)
    return (SCALE as readonly number[]).includes(grade) ? { grade, certified: true, incomplete: false } : { grade: null, certified: false, incomplete: true }
  }
  const picked = CONDITIONS.find((c) => c.id === value.condition)
  return { grade: picked ? picked.grade : null, certified: false, incomplete: false }
}

/**
 * Five condition buttons and a "CGC graded" button. Pressing the chosen
 * condition again clears it. With CGC graded on, the grade printed on the case
 * is chosen from a list and the five conditions are put aside.
 */
export function ConditionPicker({ id, value, onChange }: { id: string; value: ConditionValue; onChange: (value: ConditionValue) => void }) {
  return (
    <div className="field" id={id}>
      <span className="lbl" id={`${id}-label`}>Condition</span>
      <div className="choices" role="group" aria-labelledby={`${id}-label`}>
        {CONDITIONS.map((c) => {
          const on = !value.cgc && value.condition === c.id
          return (
            <button
              key={c.id}
              type="button"
              className={value.cgc ? 'choice dim' : 'choice'}
              data-condition={c.id}
              aria-pressed={on}
              onClick={() => onChange(on ? NO_CONDITION : { condition: c.id, cgc: false, grade: '' })}
            >
              {c.label}
            </button>
          )
        })}
      </div>
      <div className="cgc-row">
        <button
          type="button"
          className="choice"
          data-condition="cgc"
          aria-pressed={value.cgc}
          onClick={() => onChange(value.cgc ? NO_CONDITION : { condition: '', cgc: true, grade: value.grade })}
        >
          CGC graded
        </button>
        {value.cgc ? (
          <>
            <label htmlFor={`${id}-grade`}><b>Grade on the case</b></label>
            <select id={`${id}-grade`} value={value.grade} onChange={(e) => onChange({ condition: '', cgc: true, grade: e.target.value })}>
              <option value="">Choose the grade</option>
              {SCALE.map((g) => <option key={g} value={g}>{formatGrade(g)}</option>)}
            </select>
          </>
        ) : (
          <span className="muted small">For a book sealed in a CGC case, or another grading company&apos;s. You then enter the grade on its label.</span>
        )}
      </div>
      {!value.cgc && !value.condition ? <span className="muted small">Not sure? Leave it unset. You can choose a condition later from the book&apos;s page.</span> : null}
    </div>
  )
}

/**
 * The picker for a form that posts to the server: it keeps its own choice and
 * sends it as the fields `condition`, `cgc` and `cgc_grade`.
 */
export function ConditionField({ id, grade, source }: { id: string; grade: number | null; source: GradeSource | null | undefined }) {
  const [value, setValue] = useState(() => conditionValueOf(grade, source))
  return (
    <>
      <ConditionPicker id={id} value={value} onChange={setValue} />
      <input type="hidden" name="condition" value={value.condition} />
      <input type="hidden" name="cgc" value={value.cgc ? '1' : ''} />
      <input type="hidden" name="cgc_grade" value={value.cgc ? value.grade : ''} />
    </>
  )
}
