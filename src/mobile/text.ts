// Never split a surrogate pair across native bridge calls.
export function* chunks(data: string, limit = 256 * 1024) {
  if (limit < 2) throw new RangeError('The chunk size must hold at least two code units.')
  for (let from = 0; from < data.length;) {
    let end = Math.min(from + limit, data.length)
    const last = data.charCodeAt(end - 1)
    if (end < data.length && last >= 0xd800 && last <= 0xdbff) end--
    yield data.slice(from, end)
    from = end
  }
  if (!data) yield ''
}
