import { describe, expect, it } from 'vitest'
import { isValidMatch, selectMatch } from '../../src/server/domain/matching'
import type { MatchParticipant } from '../../src/shared/types'

const participant = (id: string, decade: MatchParticipant['birthDecade'], options: Partial<MatchParticipant> = {}): MatchParticipant => ({
  id,
  birthDecade: decade,
  gender: 'female',
  prefersSameGender: false,
  reservedAt: Number(id.replace(/\D/g, '')) || 0,
  ...options,
})

describe('matching', () => {
  it.each([0, 1, 2])('%i名では成立しない', (count) => {
    expect(selectMatch(Array.from({ length: count }, (_, index) => participant(`p${index}`, 1990)))).toEqual([])
  })

  it('isValidMatchは6名を上限外として拒否する', () => {
    expect(isValidMatch(Array.from({ length: 6 }, (_, index) => participant(`p${index}`, 1990)))).toBe(false)
  })

  it('3〜5名の最大グループを成立させる', () => {
    const group = [participant('p1', 1990), participant('p2', 1990), participant('p3', 2000), participant('p4', 2000), participant('p5', 1970)]
    expect(selectMatch(group)).toEqual(['p1', 'p2', 'p3', 'p4'])
  })

  it('同じ年代と隣接年代を許可し、離れた年代を拒否する', () => {
    expect(isValidMatch([participant('p1', 1970), participant('p2', 1980), participant('p3', 1980)])).toBe(true)
    expect(isValidMatch([participant('p1', 1970), participant('p2', 1990), participant('p3', 1990)])).toBe(false)
    expect(isValidMatch([participant('p1', 2000), participant('p2', 1990), participant('p3', 1990)])).toBe(true)
  })

  it('同性希望者に同性がいないグループを拒否する', () => {
    const requesting = participant('p1', 1990, { gender: 'male', prefersSameGender: true })
    expect(isValidMatch([requesting, participant('p2', 1990), participant('p3', 2000)])).toBe(false)
    expect(isValidMatch([requesting, participant('p2', 1990), participant('p3', 2000, { gender: 'male' })])).toBe(true)
  })

  it('同人数なら予約の早い組み合わせを選ぶ', () => {
    const group = [
      participant('early', 1990, { reservedAt: 1 }),
      participant('second', 1990, { reservedAt: 2 }),
      participant('third', 1990, { reservedAt: 3 }),
      participant('late', 1970, { reservedAt: 4 }),
    ]
    expect(selectMatch(group)).toEqual(['early', 'second', 'third'])
  })

  it('同時刻はIDで安定して選ぶ', () => {
    const group = [participant('b', 1990, { reservedAt: 1 }), participant('a', 1990, { reservedAt: 1 }), participant('c', 1990, { reservedAt: 1 })]
    expect(selectMatch(group)).toEqual(['a', 'b', 'c'])
  })

  it('純粋関数へ上限超過入力が来ても先着5名だけを返す', () => {
    const group = Array.from({ length: 6 }, (_, index) => participant(`p${index + 1}`, 1990, { reservedAt: index + 1 }))
    expect(selectMatch(group)).toEqual(['p1', 'p2', 'p3', 'p4', 'p5'])
  })
})
