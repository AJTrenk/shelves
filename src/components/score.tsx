import { scoreText, tierLabel, type Tier } from '@/lib/ratings'

/** A member's own score for a comic, out of 10, ringed in its tier's colour. */
export function Score({ score, tier, big }: { score: number; tier: Tier; big?: boolean }) {
  return (
    <span className={`score t${tier}${big ? ' big' : ''}`} title={`Your rating: ${scoreText(score)} out of 10 (${tierLabel(tier)})`}>
      {scoreText(score)}
    </span>
  )
}
