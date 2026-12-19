// The facts the privacy policy and the terms state about who runs Longbox.
// Change them here and both pages, the footer and the sign-up form follow.

export const LEGAL = {
  /** The company that runs Longbox, by its full legal name. While it is blank the pages say "Longbox". */
  operator: '',
  /** Where privacy requests, account deletions and complaints are sent. Shown in public. While it is blank the pages point to "Report a problem". */
  email: '',
  /** The state whose law the terms are read under. */
  state: 'New Jersey',
  /** The youngest a member may be. */
  minAge: 18,
  /** The day the pages were last changed, as it is shown. Update it with every change to their wording. */
  updated: 'December 18, 2026',
}

/** The name the pages use for whoever runs the site. */
export const WHO = LEGAL.operator || 'Longbox'
