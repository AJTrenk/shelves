'use client'

/**
 * Ticks, or unticks, every checkbox in the same form whose `data-group`
 * matches. For choosing the books added on one day without ticking each.
 */
export function TickGroup({ group, children }: { group: string; children: React.ReactNode }) {
  return (
    <button
      className="btn ghost small"
      type="button"
      onClick={(e) => {
        const boxes = [...(e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[type=checkbox][data-group]') ?? [])].filter((b) => b.dataset.group === group)
        const all = boxes.every((b) => b.checked)
        for (const box of boxes) box.checked = !all
      }}
    >
      {children}
    </button>
  )
}
