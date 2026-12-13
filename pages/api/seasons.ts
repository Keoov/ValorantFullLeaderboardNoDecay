import type { NextApiRequest, NextApiResponse } from 'next'
import { getSeasons, getActiveSeason } from '@/lib/ranking/engine'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    const seasons = await getSeasons()
    const activeSeason = await getActiveSeason()

    res.status(200).json({ seasons, activeSeason })
  } catch (error) {
    console.error('Seasons API error:', error)
    res.status(500).json({ error: 'Failed to fetch seasons' })
  }
}