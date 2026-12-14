import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/lib/prisma'

export interface InactivePlayerEntry {
  puuid: string
  gameName: string
  tagLine: string
  region: string
  lastRecordedRr: number
  lastKnownRank: number | null
  lastSeenOnLeaderboard: Date | null
  daysSinceLastSeen: number
}

export interface InactivePlayersResponse {
  region: string
  seasonId: string
  date: Date
  players: InactivePlayerEntry[]
  total: number
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<InactivePlayersResponse | { error: string }>
) {
  const { region } = req.query

  if (!region || typeof region !== 'string') {
    return res.status(400).json({ error: 'Region is required' })
  }

  const validRegions = ['EU', 'NA', 'AP', 'KR', 'BR', 'LATAM']
  const upperRegion = region.toUpperCase()

  if (!validRegions.includes(upperRegion)) {
    return res.status(400).json({ error: 'Invalid region' })
  }

  try {
    // Get the active season
    const activeSeason = await prisma.season.findFirst({
      where: { isActive: true },
      orderBy: { startDate: 'desc' }
    })

    if (!activeSeason) {
      return res.status(404).json({ error: 'No active season found' })
    }

    const targetDate = new Date()

    // Get inactive players (not seen on leaderboard for 7+ days)
    const players = await prisma.player.findMany({
      where: {
        region: upperRegion as any,
        lastSeenOnLeaderboard: {
          lt: new Date(targetDate.getTime() - 7 * 24 * 60 * 60 * 1000),
          not: null
        },
        rrSnapshots: {
          some: {
            seasonId: activeSeason.id,
            recordedAt: {
              lte: targetDate
            }
          }
        }
      },
      include: {
        rrSnapshots: {
          where: {
            seasonId: activeSeason.id,
            recordedAt: {
              lte: targetDate
            }
          },
          orderBy: { recordedAt: 'desc' },
          take: 1
        }
      }
    })

    const inactivePlayers = players
      .map(p => {
        const snapshot = p.rrSnapshots[0]
        if (!snapshot) return null

        const daysSince = p.lastSeenOnLeaderboard
          ? Math.floor((targetDate.getTime() - p.lastSeenOnLeaderboard.getTime()) / (1000 * 60 * 60 * 24))
          : 0

        return {
          puuid: p.puuid,
          gameName: p.gameName,
          tagLine: p.tagLine,
          region: p.region,
          lastRecordedRr: snapshot.rr,
          lastKnownRank: snapshot.calculatedRank,
          lastSeenOnLeaderboard: p.lastSeenOnLeaderboard,
          daysSinceLastSeen: daysSince
        }
      })
      .filter((p): p is NonNullable<typeof p> => p !== null)
      .sort((a, b) => b.lastRecordedRr - a.lastRecordedRr)

    res.status(200).json({
      region: upperRegion,
      seasonId: activeSeason.id,
      date: targetDate,
      players: inactivePlayers,
      total: inactivePlayers.length
    })
  } catch (error) {
    console.error('Inactive players API error:', error)
    res.status(500).json({ error: 'Failed to fetch inactive players' })
  }
}