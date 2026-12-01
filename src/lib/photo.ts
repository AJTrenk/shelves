// Getting a member's photo ready in the browser: small enough to upload fast,
// and upright. A comic is taller than it is wide, so every photo is saved in
// portrait. Runs in the browser only.

const LONGEST = 1568

async function draw(source: ImageBitmap, turns: number, scale: number): Promise<Blob> {
  const quarter = ((turns % 4) + 4) % 4
  const w = Math.max(1, Math.round(source.width * scale))
  const h = Math.max(1, Math.round(source.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = quarter % 2 ? h : w
  canvas.height = quarter % 2 ? w : h
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((quarter * Math.PI) / 2)
  ctx.drawImage(source, -w / 2, -h / 2, w, h)
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', 0.85))
  if (!blob) throw new Error('encode')
  return blob
}

/**
 * Shrinks a phone photo and stands it upright: the turn the camera recorded is
 * applied, and a photo that is still wider than it is tall is turned a quarter
 * turn so it is portrait. The member can turn it further if that guess is wrong.
 */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const sideways = bitmap.width > bitmap.height * 1.05
  return draw(bitmap, sideways ? 1 : 0, Math.min(1, LONGEST / Math.max(bitmap.width, bitmap.height)))
}

/** The same photo turned clockwise by a number of quarter turns. */
export async function turnBy(photo: Blob, quarterTurns: number): Promise<Blob> {
  return draw(await createImageBitmap(photo), quarterTurns, 1)
}

/**
 * Turns a photo that is not the right way up, and keeps it portrait: one on
 * its side is stood up, and one already standing is turned upside down, so a
 * second press fixes a photo that was stood up the wrong way.
 */
export async function turnPhoto(photo: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(photo)
  return draw(bitmap, bitmap.width > bitmap.height * 1.05 ? 1 : 2, 1)
}
