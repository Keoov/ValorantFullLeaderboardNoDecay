import type { NextApiRequest, NextApiResponse } from 'next'
import { getPlayerProfile, getActiveSeason } from '@/lib/ranking/engine'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { puuid } = req.query
  const { seasonId } = req.query

  if (!puuid || typeof puuid !== 'string') {
    return res.status(400).json({ error: 'Player PUUID is required' })
  }

  try {
    let targetSeasonId = seasonId as string
    if (!targetSeasonId) {
      const activeSeason = await getActiveSeason()
      if (activeSeason) {
        targetSeasonId = activeSeason.id
      }
    }

    const profile = await getPlayerProfile(puuid, targetSeasonId)

    if (!profile) {
      return res.status(404).json({ error: 'Player not found' })
    }

    res.status(200).json(profile)
  } catch (error) {
    console.error('Player profile API error:', error)
    res.status(500).json({ error: 'Failed to fetch player profile' })
  }
}