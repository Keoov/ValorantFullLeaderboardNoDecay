/**
 * Historical Ranking Engine
 *
 * Core logic for calculating independent historical rankings.
 * This is the heart of the application - it calculates rankings
 * based on last recorded RR, including inactive players.
 */

import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'

export interface RankingResult {
  playerId: string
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
  recordedAt: Date
  isInactive: boolean
  daysSinceLastSeen: number | null
}

export interface DailyLeaderboard {
  date: Date
  region: string
  seasonId: string
  rankings: RankingResult[]
  totalPlayers: number
  activePlayers: number
  inactivePlayers: number
}

export interface PlayerProfile {
  player: {
    id: string
    puuid: string
    gameName: string
    tagLine: string
    region: string
    platform: string
    firstSeenAt: Date
    lastSeenOnLeaderboard: Date | null
    lastMatchPlayedAt: Date | null
  }
  latestSnapshot: {
    rr: number
    tier: string
    officialRank: number | null
    calculatedRank: number | null
    recordedAt: Date
    rankChange: number | null
  } | null
  highestRr: number
  highestRank: number | null
  rrHistory: Array<{
    date: Date
    rr: number
    tier: string
    officialRank: number | null
    calculatedRank: number | null
    rankChange: number | null
  }>
  rankHistory: Array<{
    date: Date
    rank: number
    change: number | null
  }>
  dailySnapshots: Array<{
    date: Date
    rr: number
    tier: string
    officialRank: number | null
    calculatedRank: number | null
  }>
}

/**
 * Calculate historical rankings for a specific date and region
 *
 * This is the core ranking algorithm:
 * 1. Get all players with RR snapshots for the season
 * 2. For each player, get their LATEST snapshot on or before the target date
 * 3. Include ALL players (active AND inactive)
 * 4. Sort by RR descending
 * 5. Assign calculated ranks
 * 6. Compare with previous day to get rank changes
 */
export async function calculateHistoricalRankings(
  region: string,
  seasonId: string,
  targetDate: Date = new Date()
): Promise<DailyLeaderboard> {
  // Get all players in this region who have snapshots for this season
  const playersWithSnapshots = await prisma.player.findMany({
    where: {
      region: region as any,
      rrSnapshots: {
        some: {
          seasonId,
          recordedAt: {
            lte: targetDate
          }
        }
      }
    },
    include: {
      rrSnapshots: {
        where: {
          seasonId,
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
        isInactive: !player.lastSeenOnLeaderboard ||
          player.lastSeenOnLeaderboard < new Date(targetDate.getTime() - 7 * 24 * 60 * 60 * 1000),
        daysSinceLastSeen
      }
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)

  // Sort by RR descending (highest RR first)
  rankingEntries.sort((a, b) => b.rr - a.rr)

  // Assign calculated ranks
  const rankings: RankingResult[] = rankingEntries.map((entry, index) => ({
    ...entry,
    calculatedRank: index + 1,
    rankChange: null // Will be calculated below
  }))

  // Calculate rank changes by comparing with previous day
  const previousDay = new Date(targetDate.getTime() - 24 * 60 * 60 * 1000)
  const previousRankings = await calculatePreviousDayRanks(region, seasonId, previousDay)

  const previousRankMap = new Map(previousRankings.map(r => [r.puuid, r.calculatedRank]))

  rankings.forEach(ranking => {
    const prevRank = previousRankMap.get(ranking.puuid)
    if (prevRank !== undefined) {
      ranking.rankChange = prevRank - ranking.calculatedRank // Positive = moved up
    }
  })

  const activePlayers = rankings.filter(r => !r.isInactive).length
  const inactivePlayers = rankings.filter(r => r.isInactive).length

  return {
    date: targetDate,
    region,
    seasonId,
    rankings,
    totalPlayers: rankings.length,
    activePlayers,
    inactivePlayers
  }
}

/**
 * Get rankings for previous day (for rank change calculation)
 */
async function calculatePreviousDayRanks(
  region: string,
  seasonId: string,
  targetDate: Date
): Promise<Array<{ puuid: string; calculatedRank: number }>> {
  const playersWithSnapshots = await prisma.player.findMany({
    where: {
      region: region as any,
      rrSnapshots: {
        some: {
          seasonId,
          recordedAt: {
            lte: targetDate
          }
        }
      }
    },
    include: {
      rrSnapshots: {
        where: {
          seasonId,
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

  const entries = playersWithSnapshots
    .map(player => {
      const snapshot = player.rrSnapshots[0]
      if (!snapshot) return null
      return { puuid: player.puuid, rr: snapshot.rr }
    })
    .filter((e): e is { puuid: string; rr: number } => e !== null)

  entries.sort((a, b) => b.rr - a.rr)

  return entries.map((entry, index) => ({
    puuid: entry.puuid,
    calculatedRank: index + 1
  }))
}

/**
 * Get player profile with full history
 */
export async function getPlayerProfile(
  puuid: string,
  seasonId?: string
): Promise<PlayerProfile | null> {
  const player = await prisma.player.findUnique({
    where: { puuid },
    include: {
      rrSnapshots: {
        where: seasonId ? { seasonId } : {},
        orderBy: { recordedAt: 'asc' },
        include: {
          season: true
        }
      }
    }
  })

  if (!player) return null

  const targetSeasonId = seasonId || player.rrSnapshots[0]?.seasonId
  if (!targetSeasonId) {
    return {
      player: {
        id: player.id,
        puuid: player.puuid,
        gameName: player.gameName,
        tagLine: player.tagLine,
        region: player.region,
        platform: player.platform,
        firstSeenAt: player.firstSeenAt,
        lastSeenOnLeaderboard: player.lastSeenOnLeaderboard,
        lastMatchPlayedAt: player.lastMatchPlayedAt
      },
      latestSnapshot: null,
      highestRr: 0,
      highestRank: null,
      rrHistory: [],
      rankHistory: [],
      dailySnapshots: []
    }
  }

  const seasonSnapshots = player.rrSnapshots.filter(s => s.seasonId === targetSeasonId)

  if (seasonSnapshots.length === 0) {
    return {
      player: {
        id: player.id,
        puuid: player.puuid,
        gameName: player.gameName,
        tagLine: player.tagLine,
        region: player.region,
        platform: player.platform,
        firstSeenAt: player.firstSeenAt,
        lastSeenOnLeaderboard: player.lastSeenOnLeaderboard,
        lastMatchPlayedAt: player.lastMatchPlayedAt
      },
      latestSnapshot: null,
      highestRr: 0,
      highestRank: null,
      rrHistory: [],
      rankHistory: [],
      dailySnapshots: []
    }
  }

  const latestSnapshot = seasonSnapshots[seasonSnapshots.length - 1]
  const highestRr = Math.max(...seasonSnapshots.map(s => s.rr))

  // Get historical rankings for each snapshot date to build rank history
  const rankHistory = await buildRankHistory(player.puuid, targetSeasonId, seasonSnapshots)

  const highestRank = rankHistory.length > 0
    ? Math.min(...rankHistory.map(r => r.rank))
    : null

  // Daily snapshots for charting
  const dailySnapshots = seasonSnapshots.map(s => ({
    date: s.recordedAt,
    rr: s.rr,
    tier: s.tier,
    officialRank: s.officialRank,
    calculatedRank: s.calculatedRank
  }))

  return {
    player: {
      id: player.id,
      puuid: player.puuid,
      gameName: player.gameName,
      tagLine: player.tagLine,
      region: player.region,
      platform: player.platform,
      firstSeenAt: player.firstSeenAt,
      lastSeenOnLeaderboard: player.lastSeenOnLeaderboard,
      lastMatchPlayedAt: player.lastMatchPlayedAt
    },
    latestSnapshot: {
      rr: latestSnapshot.rr,
      tier: latestSnapshot.tier,
      officialRank: latestSnapshot.officialRank,
      calculatedRank: latestSnapshot.calculatedRank,
      recordedAt: latestSnapshot.recordedAt,
      rankChange: latestSnapshot.rankChange
    },
    highestRr,
    highestRank,
    rrHistory: seasonSnapshots.map(s => ({
      date: s.recordedAt,
      rr: s.rr,
      tier: s.tier,
      officialRank: s.officialRank,
      calculatedRank: s.calculatedRank,
      rankChange: s.rankChange
    })),
    rankHistory,
    dailySnapshots
  }
}

/**
 * Build rank history by calculating historical rank for each snapshot date
 */
async function buildRankHistory(
  puuid: string,
  seasonId: string,
  snapshots: Array<{ recordedAt: Date; rr: number }>
): Promise<Array<{ date: Date; rank: number; change: number | null }>> {
  const history: Array<{ date: Date; rank: number; change: number | null }> = []

  for (let i = 0; i < snapshots.length; i++) {
    const snapshot = snapshots[i]
    const leaderboard = await calculateHistoricalRankings(
      'EU', // TODO: get player's region
      seasonId,
      snapshot.recordedAt
    )

    const playerRanking = leaderboard.rankings.find(r => r.puuid === puuid)
    if (playerRanking) {
      let change: number | null = null
      if (i > 0) {
        const prevRank = history[i - 1].rank
        change = prevRank - playerRanking.calculatedRank
      }
      history.push({
        date: snapshot.recordedAt,
        rank: playerRanking.calculatedRank,
        change
      })
    }
  }

  return history
}

/**
 * Search players by game name and tag line
 */
export async function searchPlayers(
  query: string,
  region?: string,
  limit: number = 20
): Promise<Array<{
  id: string
  puuid: string
  gameName: string
  tagLine: string
  region: string
  latestRr: number
  latestTier: string
  latestCalculatedRank: number | null
}>> {
  const [gameName, tagLine] = query.includes('#')
    ? query.split('#')
    : [query, '']

  const where: Prisma.PlayerWhereInput = {
    gameName: {
      contains: gameName,
      mode: 'insensitive'
    }
  }

  if (tagLine) {
    where.tagLine = {
      contains: tagLine,
      mode: 'insensitive'
    }
  }

  if (region) {
    where.region = region as any
  }

  const players = await prisma.player.findMany({
    where,
    take: limit,
    include: {
      rrSnapshots: {
        orderBy: { recordedAt: 'desc' },
        take: 1
      }
    }
  })

  return players.map(p => {
    const latest = p.rrSnapshots[0]
    return {
      id: p.id,
      puuid: p.puuid,
      gameName: p.gameName,
      tagLine: p.tagLine,
      region: p.region,
      latestRr: latest?.rr ?? 0,
      latestTier: latest?.tier ?? 'IMMORTAL_3',
      latestCalculatedRank: latest?.calculatedRank ?? null
    }
  })
}

/**
 * Get inactive players for a region/season
 */
export async function getInactivePlayers(
  region: string,
  seasonId: string,
  targetDate: Date = new Date()
): Promise<Array<{
  puuid: string
  gameName: string
  tagLine: string
  lastRecordedRr: number
  lastKnownRank: number | null
  lastSeenOnLeaderboard: Date | null
  daysSinceLastSeen: number
}>> {
  const players = await prisma.player.findMany({
    where: {
      region: region as any,
      lastSeenOnLeaderboard: {
        lt: new Date(targetDate.getTime() - 7 * 24 * 60 * 60 * 1000),
        not: null
      },
      rrSnapshots: {
        some: {
          seasonId,
          recordedAt: {
            lte: targetDate
          }
        }
      }
    },
    include: {
      rrSnapshots: {
        where: {
          seasonId,
          recordedAt: {
            lte: targetDate
          }
        },
        orderBy: { recordedAt: 'desc' },
        take: 1
      }
    }
  })

  return players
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
        lastRecordedRr: snapshot.rr,
        lastKnownRank: snapshot.calculatedRank,
        lastSeenOnLeaderboard: p.lastSeenOnLeaderboard,
        daysSinceLastSeen: daysSince
      }
    })
    .filter((p): p is NonNullable<typeof p> => p !== null)
    .sort((a, b) => b.lastRecordedRr - a.lastRecordedRr)
}

/**
 * Get available seasons
 */
export async function getSeasons() {
  return prisma.season.findMany({
    orderBy: { startDate: 'desc' }
  })
}

/**
 * Get active season
 */
export async function getActiveSeason() {
  return prisma.season.findFirst({
    where: { isActive: true }
  })
}