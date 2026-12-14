import type { NextApiRequest, NextApiResponse } from 'next'
import { prisma } from '@/lib/prisma'

export interface LeaderboardEntry {
  puuid: string
  gameName: string
  tagLine: string
  region: string
  rr: number
  tier: string
  officialRank: number | null
  calculatedRank: number
  rankChange: number | null
  lastSeenOnLeaderboard: Date | null
  lastMatchPlayedAt: Date | null
  isInactive: boolean
  daysSinceLastSeen: number | null
}

export interface LeaderboardResponse {
  region: string
  seasonId: string
  seasonShort: string
  date: Date
  rankings: LeaderboardEntry[]
  totalPlayers: number
  activePlayers: number
  inactivePlayers: number
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<LeaderboardResponse | { error: string }>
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

    // Get all players in this region who have snapshots for the active season
    // We need their LATEST snapshot on or before today
    const playersWithSnapshots = await prisma.player.findMany({
      where: {
        region: upperRegion as any,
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
          orderBy: {
            recordedAt: 'desc'
          },
          take: 1
        }
      }
    })

    // Build ranking entries from latest snapshots
    const rankingEntries = playersWithSnapshots
      .map(player => {
        const latestSnapshot = player.rrSnapshots[0]
        if (!latestSnapshot) return null

        const daysSinceLastSeen = player.lastSeenOnLeaderboard
          ? Math.floor((targetDate.getTime() - player.lastSeenOnLeaderboard.getTime()) / (1000 * 60 * 60 * 24))
          : null

        const isInactive = !player.lastSeenOnLeaderboard ||
          player.lastSeenOnLeaderboard < new Date(targetDate.getTime() - 7 * 24 * 60 * 60 * 1000)

        return {
          playerId: player.id,
          puuid: player.puuid,
          gameName: player.gameName,
          tagLine: player.tagLine,
          region: player.region,
          rr: latestSnapshot.rr,
          tier: latestSnapshot.tier,
          officialRank: latestSnapshot.officialRank,
          recordedAt: latestSnapshot.recordedAt,
          lastSeenOnLeaderboard: player.lastSeenOnLeaderboard,
          lastMatchPlayedAt: player.lastMatchPlayedAt,
          isInactive,
          daysSinceLastSeen
        }
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

    // Sort by RR descending (highest RR first)
    rankingEntries.sort((a, b) => b.rr - a.rr)

    // Assign calculated ranks
    const rankings: LeaderboardEntry[] = rankingEntries.map((entry, index) => ({
      puuid: entry.puuid,
      gameName: entry.gameName,
      tagLine: entry.tagLine,
      region: entry.region,
      rr: entry.rr,
      tier: entry.tier,
      officialRank: entry.officialRank,
      calculatedRank: index + 1,
      rankChange: null, // Will be calculated below
      lastSeenOnLeaderboard: entry.lastSeenOnLeaderboard,
      lastMatchPlayedAt: entry.lastMatchPlayedAt,
      isInactive: entry.isInactive,
      daysSinceLastSeen: entry.daysSinceLastSeen
    }))

    // Calculate rank changes by comparing with previous day
    const previousDay = new Date(targetDate.getTime() - 24 * 60 * 60 * 1000)

    const previousPlayersWithSnapshots = await prisma.player.findMany({
      where: {
        region: upperRegion as any,
        rrSnapshots: {
          some: {
            seasonId: activeSeason.id,
            recordedAt: {
              lte: previousDay
            }
          }
        }
      },
      include: {
        rrSnapshots: {
          where: {
            seasonId: activeSeason.id,
            recordedAt: {
              lte: previousDay
            }
          },
          orderBy: {
            recordedAt: 'desc'
          },
          take: 1
        }
      }
    })

    const previousEntries = previousPlayersWithSnapshots
      .map(player => {
        const snapshot = player.rrSnapshots[0]
        if (!snapshot) return null
        return { puuid: player.puuid, rr: snapshot.rr }
      })
      .filter((e): e is { puuid: string; rr: number } => e !== null)

    previousEntries.sort((a, b) => b.rr - a.rr)

    const previousRankMap = new Map(previousEntries.map((entry, index) => [entry.puuid, index + 1]))

    rankings.forEach(ranking => {
      const prevRank = previousRankMap.get(ranking.puuid)
      if (prevRank !== undefined) {
        ranking.rankChange = prevRank - ranking.calculatedRank // Positive = moved up
      }
    })

    const activePlayers = rankings.filter(r => !r.isInactive).length
    const inactivePlayers = rankings.filter(r => r.isInactive).length

    res.status(200).json({
      region: upperRegion,
      seasonId: activeSeason.id,
      seasonShort: activeSeason.short,
      date: targetDate,
      rankings,
      totalPlayers: rankings.length,
      activePlayers,
      inactivePlayers
    })
  } catch (error) {
    console.error('Leaderboard API error:', error)
    res.status(500).json({ error: 'Failed to fetch leaderboard' })
  }
}