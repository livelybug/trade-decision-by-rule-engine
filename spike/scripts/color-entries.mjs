// Fail closed on unknown source keys, same style as gen-ui-schemas.mjs: a
// typo'd or new color.yaml field stops the run naming the class and the key —
// before any LLM call — instead of silently dropping it from the rubric.
export const COLOR_KEYS = new Set(['class', 'color', 'words', 'note'])

export function buildColorClassMap(entries) {
  if (!Array.isArray(entries)) throw new Error('color.yaml must be a list of class entries')
  const classes = new Set()
  const wordClass = new Map()
  for (const entry of entries) {
    for (const key of Object.keys(entry)) {
      if (!COLOR_KEYS.has(key)) {
        throw new Error(`unknown key ${key} for color class ${entry.class}`)
      }
    }
    if (classes.has(entry.class)) throw new Error(`duplicate color class ${entry.class}`)
    classes.add(entry.class)
    for (const word of entry.words ?? []) {
      const other = wordClass.get(word)
      // A duplicate class was rejected above, so a word already mapped to this
      // class can only repeat inside this entry's own list (#72) — a
      // validation error, not a drift condition (CHECK 2 is set-equality).
      if (other === entry.class) {
        throw new Error(`duplicate word ${word} in color class ${entry.class}`)
      }
      if (other !== undefined) {
        throw new Error(`word ${word} appears under classes ${other} and ${entry.class}`)
      }
      wordClass.set(word, entry.class)
    }
  }
  return wordClass
}
