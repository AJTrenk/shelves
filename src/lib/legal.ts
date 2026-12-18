// The facts the privacy policy and the terms state about who runs Longbox.
// Change them here and both pages, the footer and the sign-up form follow.

export const LEGAL = {
  /** The company that runs Longbox, by its full legal name. */
  operator: 'COMPANY NAME TO COME',
  /** Where privacy requests, account deletions and complaints are sent. Shown in public. */
  email: 'EMAIL TO COME',
  /** The state whose law the terms are read under. */
  state: 'New Jersey',
  /** The youngest a member may be. */
  minAge: 18,
  /** The day the pages were last changed, as it is shown. Update it with every change to their wording. */
  updated: 'December 17, 2026',
}

/** True once the company name and contact email are filled in. The pages must not go live before that. */
export const legalReady = !/TO COME/.test(`${LEGAL.operator} ${LEGAL.email}`)
