interface Payload {
  count: number
}

export function parse(text: string): number {
  const payload = JSON.parse(text) as Payload
  return payload.count
}
