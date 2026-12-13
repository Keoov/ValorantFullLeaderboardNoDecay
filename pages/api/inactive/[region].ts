import type { NextApiRequest, NextApiResponse } from 'next'
import { getInactivePlayers, getActiveSeason } from '@/lib/ranking/engine'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { region } = req.query
  const { seasonId, date } = req.query

  if (!region || typeof region !== 'string') {
    return res.status(400).json({ error: 'Region is required' })
  }

  const validRegions = ['EU', 'NA', 'AP', 'KR', 'BR', 'LATAM']
  if (!validRegions.includes(region.toUpperCase())) {
    return res.status(400).json({ error: 'Invalid region' })
  }

  try {
    let targetSeasonId = seasonId as string
    if (!targetSeasonId) {
      const activeSeason = await getActiveSeason()
      if (!activeSeason) {
        return res.status(404).json({ error: 'No active season found' })
      }
      targetSeasonId = activeSeason.id
    }

    const targetDate = date ? new Date(date as string) : new Date()

    const inactivePlayers = await getInactivePlayers(
      region.toUpperCase(),
      targetSeasonId,
      targetDate
    )

    res.status(200).json({
      region: region.toUpperCase(),
      seasonId: targetSeasonId,
      date: targetDate,
      players: inactivePlayers,
      total: inactivePlayers.length
    })
  } catch (error) {
    console.error('Inactive players API error:', error)
    res.status(500).json({ error: 'Failed to fetch inactive players' })
  }
}