import { splitVolume, titleKey } from '@/lib/series'

// Which character or team a comic is about, worked out from its title, so a
// collection can be grouped the way many collectors box it: every Spider-Man
// title together, every Batman title together. It is a starting point: the
// member can file any book under whatever they like.

/**
 * Well-known characters and teams, and the words in a title that mean them.
 * Checked in order, so the more exact names come before the names they
 * contain (She-Hulk before Hulk, Spider-Woman before Spider-Man). Each pattern
 * is tested against the plain form of the title: lower case, punctuation as
 * spaces ("g i joe a real american hero").
 */
const KNOWN: [string, RegExp][] = [
  ['Spider-Woman', /\bspider woman\b/],
  ['Spider-Gwen', /\b(spider gwen|ghost spider)\b/],
  ['Miles Morales', /\bmiles morales\b/],
  ['Spider-Man', /\bspider (man|men|verse|versity)\b|\bspidey\b|\bweb of spider\b/],
  ['Venom', /\bvenom\b/],
  ['Carnage', /\bcarnage\b/],
  ['Morbius', /\bmorbius\b/],
  ['Black Cat', /\bblack cat\b/],
  ['She-Hulk', /\bshe hulk\b/],
  ['Hulk', /\bhulk\b/],
  ['Iron Man', /\biron man\b/],
  ['Captain America', /\bcaptain america\b/],
  ['Captain Marvel', /\bcaptain marvel\b/],
  ['Ms. Marvel', /\bms marvel\b/],
  ['Thor', /\bthor\b/],
  ['Black Panther', /\bblack panther\b/],
  ['Black Widow', /\bblack widow\b/],
  ['Doctor Strange', /\b(doctor|dr) strange\b/],
  ['Moon Knight', /\bmoon knight\b/],
  ['Daredevil', /\bdaredevil\b/],
  ['Punisher', /\bpunisher\b/],
  ['Ghost Rider', /\bghost rider\b/],
  ['Deadpool', /\bdeadpool\b/],
  ['Wolverine', /\bwolverine\b/],
  ['X-Men', /\bx (men|force|factor|calibur)\b|\bnew mutants\b|\bexcalibur\b|\bgeneration x\b/],
  ['Fantastic Four', /\bfantastic four\b/],
  ['Silver Surfer', /\bsilver surfer\b/],
  ['Guardians of the Galaxy', /\bguardians of the galaxy\b/],
  ['Nick Fury', /\bnick fury\b/],
  ['Avengers', /\bavengers\b/],
  ['Conan', /\bconan\b/],
  ['Batgirl', /\bbatgirl\b/],
  ['Batwoman', /\bbatwoman\b/],
  ['Batman', /\bbatman\b|\bdetective comics\b|\bdark knight\b|\blegends of the dark\b/],
  ['Nightwing', /\bnightwing\b/],
  ['Robin', /\brobin\b/],
  ['Catwoman', /\bcatwoman\b/],
  ['Harley Quinn', /\bharley quinn\b/],
  ['Joker', /\bjoker\b/],
  ['Supergirl', /\bsupergirl\b/],
  ['Superboy', /\bsuperboy\b/],
  ['Superman', /\bsuperm[ae]n\b|\baction comics\b|\bman of steel\b/],
  ['Wonder Woman', /\bwonder woman\b/],
  ['Flash', /\bflash\b/],
  ['Green Lantern', /\bgreen lantern\b/],
  ['Green Arrow', /\bgreen arrow\b/],
  ['Aquaman', /\baquaman\b/],
  ['Shazam', /\bshazam\b/],
  ['Teen Titans', /\bteen titans\b|\btitans\b/],
  ['Justice League', /\bjustice league\b|\bjla\b/],
  ['Swamp Thing', /\bswamp thing\b/],
  ['Sandman', /\bsandman\b/],
  ['Hellboy', /\bhellboy\b/],
  ['Spawn', /\bspawn\b/],
  ['Savage Dragon', /\bsavage dragon\b/],
  ['Invincible', /^invincible\b/],
  ['Walking Dead', /\bwalking dead\b/],
  ['Teenage Mutant Ninja Turtles', /\bteenage mutant ninja turtles\b|\btmnt\b/],
  ['Transformers', /\btransformers\b/],
  ['G.I. Joe', /\bg i joe\b|\bgi joe\b/],
  ['Star Wars', /\bstar wars\b/],
  ['Star Trek', /\bstar trek\b/],
  ['KISS', /^kiss\b/],
  ['Archie', /\barchie\b/],
  ['Sonic the Hedgehog', /\bsonic\b/],
]

/**
 * The character or team a title is about. A title that names none Longbox
 * knows is filed under its own name: the part before a colon, without "The"
 * or the year of its run, so "Harbinger (2012)" and "Harbinger: Omegas" sit
 * together under Harbinger.
 */
export function characterOf(title: string): string {
  const key = titleKey(title)
  for (const [name, pattern] of KNOWN) if (pattern.test(key)) return name
  const base = splitVolume(title).base.split(':')[0].trim().replace(/^the\s+/i, '')
  return (base || title.trim() || 'Other').slice(0, 40)
}

/** Where a book is filed: what the member chose, or else the character worked out from its title. */
export const filedUnder = (book: { title: string; filed_under?: string | null }) => book.filed_under?.trim() || characterOf(book.title)

/** The characters and teams Longbox knows by name, A to Z, for choosing one to follow. */
export const KNOWN_CHARACTERS = KNOWN.map(([name]) => name).sort((a, b) => a.localeCompare(b))

/**
 * A character's name as a member typed it, tidied: one Longbox knows comes
 * back under its usual name ("spiderman", "Spidey" and "spider-man" are all
 * Spider-Man); any other name is kept as typed, up to 40 characters, with
 * capitals added when it was typed without any.
 */
export function tidyCharacter(typed: string): string {
  const name = typed.replace(/\s+/g, ' ').trim().slice(0, 40)
  const key = titleKey(name)
  const squeezed = key.replace(/ /g, '')
  for (const [known, pattern] of KNOWN) if (titleKey(known).replace(/ /g, '') === squeezed || pattern.test(key)) return known
  // A name typed all in small letters gets its capitals: "moon knight" is Moon Knight.
  return name === name.toLowerCase() ? name.replace(/(^|[\s-])(\p{L})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase()) : name
}

const isKnown = (name: string) => KNOWN.some(([known]) => known === name)

/**
 * Whether a series features a character, going by its title. A character
 * Longbox knows is matched the way books are filed (so She-Hulk is not Hulk),
 * on the whole title and on each side of a team-up ("Batman/Superman",
 * "Wolverine vs. Hulk"). Any other name matches a title that has it as whole
 * words ("Moon Knight" in "Vengeance of the Moon Knight").
 */
export function featuresCharacter(title: string, character: string): boolean {
  const parts = [title, ...title.split(/\s*(?:\/|&|\bvs\.?(?=\s)|\bversus\b|\band\b)\s*/i)].filter((p) => p.trim())
  if (parts.some((p) => characterOf(p) === character)) return true
  if (isKnown(character)) return false
  const key = titleKey(character)
  return key.length > 1 && ` ${titleKey(title)} `.includes(` ${key} `)
}
