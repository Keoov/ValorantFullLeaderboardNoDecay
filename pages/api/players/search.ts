import type { NextApiRequest, NextApiResponse } from 'next'
import { searchPlayers } from '@/lib/ranking/engine'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  const { q, region, limit } = req.query

  if (!q || typeof q !== 'string') {
    return res.status(400).json({ error: 'Query parameter "q" is required' })
  }

  try {
    const players = await searchPlayers(
      q,
      region as string | undefined,
      limit ? parseInt(limit as string) : 20
    )

    res.status(200).json({ players, total: players.length })
  } catch (error) {
    console.error('Player search API error:', error)
    res.status(500).json({ error: 'Failed to search players' })
  }
}