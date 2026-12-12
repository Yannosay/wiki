export function unpackModules(text) {
  const result = []
  for (const group of text.split('|')) {
    const comma = group.indexOf(',')
    if (comma === -1) {
      if (group) result.push(group)
      continue
    }
    const dot = group.lastIndexOf('.', comma)
    const prefix = dot === -1 ? '' : group.slice(0, dot + 1)
    for (const suffix of group.slice(dot + 1).split(',')) if (suffix) result.push(prefix + suffix)
  }
  return result
}
