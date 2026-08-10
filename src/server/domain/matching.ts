import type { MatchParticipant } from '../../shared/types'

function combinations<T>(items: readonly T[], size: number): T[][] {
  if (size === 0) return [[]]
  if (items.length < size) return []
  const [head, ...tail] = items
  return [
    ...combinations(tail, size - 1).map((rest) => [head, ...rest]),
    ...combinations(tail, size),
  ]
}

export function isValidMatch(group: readonly MatchParticipant[]): boolean {
  if (group.length < 3 || group.length > 5) return false
  return group.every((person) => {
    const peers = group.filter((candidate) => candidate.id !== person.id)
    const hasNearbyDecade = peers.some((candidate) => Math.abs(candidate.birthDecade - person.birthDecade) <= 10)
    const hasRequestedGender =
      !person.prefersSameGender || peers.some((candidate) => candidate.gender === person.gender)
    return hasNearbyDecade && hasRequestedGender
  })
}

export function selectMatch(participants: readonly MatchParticipant[]): string[] {
  const ordered = [...participants].sort((a, b) => a.reservedAt - b.reservedAt || a.id.localeCompare(b.id))
  for (let size = Math.min(5, ordered.length); size >= 3; size -= 1) {
    const valid = combinations(ordered, size).filter(isValidMatch)
    if (valid.length > 0) {
      // combinations() preserves the reservedAt/id order, so the first valid
      // maximum-size group is also the deterministic early-reservation tie-break.
      return valid[0].map((person) => person.id)
    }
  }
  return []
}
