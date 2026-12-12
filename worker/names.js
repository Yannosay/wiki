export function assetName(title) {
  return title.replace(/[^A-Za-z0-9_.()',!\-/]/gu, (character) =>
    [...new TextEncoder().encode(character)].map((byte) => `~${byte.toString(16).toUpperCase().padStart(2, '0')}`).join('')
  )
}
