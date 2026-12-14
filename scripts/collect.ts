#!/usr/bin/env tsx
/**
 * Daily Collection Script
 *
 * This script collects leaderboard data from HenrikDev API for all regions
 * and stores daily snapshots in the database.
 *
 * IMPORTANT: This collector is DISABLED by default. It requires explicit
 * permission from HenrikDev before enabling bulk collection.
 *
 * To enable: Set ENABLE_COLLECTOR=true in environment AND confirm
 * you have received written permission from HenrikDev.
 */

import { PrismaClient } from '@prisma/client'
import { createHenrikDevProvider, REGION_MAP, ALL_REGIONS, mapTierToEnum } from '@/lib/providers/henrikdev'
import { LeaderboardEntry } from '@/lib/providers/henrikdev'

const prisma = new PrismaClient()

interface CollectionConfig {
  enabled: boolean
  henrikDevApiKey: string
  regions: string[]
  seasonShort?: string
  pageSize: number
  maxPagesPerRegion: number
}

async function getConfig(): Promise<CollectionConfig> {
  const enabled = process.env.ENABLE_COLLECTOR === 'true'
  const apiKey = process.env.HENRIKDEV_API_KEY

  if (!apiKey) {
    throw new Error('HENRIKDEV_API_KEY environment variable is required')
  }

  if (!enabled) {
    throw new Error(
      'COLLECTOR DISABLED: Set ENABLE_COLLECTOR=true to enable. ' +
      'IMPORTANT: Only enable after receiving explicit written permission from HenrikDev ' +
      'for this historical leaderboard project.'
    )
  }

  return {
    enabled: true,
    henrikDevApiKey: apiKey,
    regions: process.env.REGIONS ? process.env.REGIONS.split(',').map(r => r.trim()) : ALL_REGIONS,
    seasonShort: process.env.SEASON_SHORT,
    pageSize: parseInt(process.env.PAGE_SIZE || '100'),
    maxPagesPerRegion: parseInt(process.env.MAX_PAGES_PER_REGION || '10')
  }
}

async function getOrCreateSeason(seasonShort: string | undefined, provider: ReturnType<typeof createHenrikDevProvider>) {
  // If seasonShort is provided, use it
  if (seasonShort) {
    let season = await prisma.season.findUnique({
      where: { short: seasonShort }
    })

    if (season) return season

    // Create new season with estimated dates
    const seasonData = {
      short: seasonShort,
      displayName: `Season ${seasonShort}`,
      startDate: new Date(),
      endDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000), // ~60 days
      isActive: true
    }

    // Deactivate other seasons
    await prisma.season.updateMany({
      where: { isActive: true },
      data: { isActive: false }
    })

    season = await prisma.season.create({ data: seasonData })
    console.log(`Created new season: ${seasonShort}`)
    return season
  }

  // Auto-detect: fetch first page of EU leaderboard to get season_id from API
  console.log('Auto-detecting current season from API...')
  const response = await provider.getLeaderboard('eu', 'pc', 1, 1)

  const entries = Array.isArray(response.data) ? response.data : []
  let detectedSeasonShort = 'current_season' // fallback

  if (entries.length > 0 && entries[0].season_id) {
    detectedSeasonShort = entries[0].season_id
    console.log(`Detected season from API: ${detectedSeasonShort}`)
  } else {
    console.warn('Could not detect season from API, using fallback')
  }

  // Now find or create with detected season
  let season = await prisma.season.findUnique({
    where: { short: detectedSeasonShort }
  })

  if (season) return season

  const seasonData = {
    short: detectedSeasonShort,
    displayName: `Season ${detectedSeasonShort}`,
    startDate: new Date(),
    endDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000), // ~60 days
    isActive: true
  }

  await prisma.season.updateMany({
    where: { isActive: true },
    data: { isActive: false }
  })

  season = await prisma.season.create({ data: seasonData })
  console.log(`Created new season: ${detectedSeasonShort}`)
  return season
}

async function collectRegion(
  provider: ReturnType<typeof createHenrikDevProvider>,
  region: string,
  seasonId: string,
  pageSize: number,
  maxPages: number
) {
  const internalRegion = REGION_MAP[region]
  let totalPlayersSeen = 0
  let pagesRead = 0

  console.log(`\n[${internalRegion}] Starting collection...`)

  for (let page = 1; page <= maxPages; page++) {
    try {
      const response = await provider.getLeaderboard(region, 'pc', page, pageSize, process.env.SEASON_SHORT)

      const entries = Array.isArray(response.data) ? response.data : []
      if (entries.length === 0) {
        console.log(`[${internalRegion}] Page ${page}: No more data`)
        break
      }

      pagesRead++

      for (const entry of entries) {
        // Track all tiers - no filtering
        const tier = mapTierToEnum(entry.tier)

        // Parse last_played_at safely
        let lastMatchPlayedAt: Date
        try {
          lastMatchPlayedAt = new Date(entry.last_played_at)
          if (isNaN(lastMatchPlayedAt.getTime())) {
            lastMatchPlayedAt = new Date()
          }
        } catch {
          lastMatchPlayedAt = new Date()
        }

        // Prepare update data - update name when API returns a real name (not 'Unknown'/'UNK')
        // This fixes the issue where players created with 'Unknown' never get their real names
        const updateData: {
          region: typeof internalRegion
          platform: string
          lastSeenOnLeaderboard: Date
          lastMatchPlayedAt: Date
          updatedAt: Date
          gameName?: string
          tagLine?: string
        } = {
          region: internalRegion,
          platform: entry.platform,
          lastSeenOnLeaderboard: new Date(),
          lastMatchPlayedAt: lastMatchPlayedAt,
          updatedAt: new Date()
        }

        // Always update name if API provides a real one (not 'Unknown'/'UNK')
        // This allows fixing previously 'Unknown' entries
        if (entry.game_name && entry.game_name !== 'Unknown') {
          updateData.gameName = entry.game_name
        }
        if (entry.tag_line && entry.tag_line !== 'UNK') {
          updateData.tagLine = entry.tag_line
        }

        // Upsert player
        const player = await prisma.player.upsert({
          where: { puuid: entry.puuid },
          update: updateData,
          create: {
            puuid: entry.puuid,
            gameName: entry.game_name || 'Unknown',
            tagLine: entry.tag_line || 'UNK',
            region: internalRegion,
            platform: entry.platform,
            lastSeenOnLeaderboard: new Date(),
            lastMatchPlayedAt: lastMatchPlayedAt
          }
        })

        // Create RR snapshot
        await prisma.rRSnapshot.create({
          data: {
            playerId: player.id,
            seasonId,
            rr: entry.rr,
            tier,
            officialRank: entry.rank,
            sourceUpdatedAt: new Date(),
            recordedAt: new Date()
          }
        })

        totalPlayersSeen++
      }

      console.log(`[${internalRegion}] Page ${page}: ${entries.length} entries, ${totalPlayersSeen} total players`)

      // Small delay between pages
      await new Promise(resolve => setTimeout(resolve, 500))

    } catch (error) {
      console.error(`[${internalRegion}] Page ${page} error:`, error)
      if (error instanceof Error && error.message.includes('COLLECTOR DISABLED')) {
        throw error
      }
      // Continue to next page on non-critical errors
    }
  }

  return { pagesRead, playersSeen: totalPlayersSeen }
}

async function main() {
  console.log('╔══════════════════════════════════════════════════════════════╗')
  console.log('║     VALORANT Historical Leaderboard - Daily Collector        ║')
  console.log('╚══════════════════════════════════════════════════════════════╝')

  const config = await getConfig()

  console.log('\nConfiguration:')
  console.log(`  Regions: ${config.regions.join(', ')}`)
  console.log(`  Page size: ${config.pageSize}`)
  console.log(`  Max pages/region: ${config.maxPagesPerRegion}`)
  console.log(`  Season: ${config.seasonShort || 'auto'}`)

  const provider = createHenrikDevProvider()
  // Don't set a default season_short - let the API return the current active season
  // This avoids format mismatches (e.g., "2026_s1" vs "2026_act6" vs "e10a3")
  const seasonShort = config.seasonShort
  const season = await getOrCreateSeason(seasonShort, provider)

  console.log(`\nUsing season: ${season.displayName} (${season.short})`)

  const collectionRun = await prisma.collectionRun.create({
    data: {
      region: 'EU' as any, // Will update per region
      status: 'SUCCESS',
      startedAt: new Date()
    }
  })

  let totalPlayers = 0
  let totalPages = 0
  let hasErrors = false

  for (const region of config.regions) {
    // Update collection run for this region
    await prisma.collectionRun.update({
      where: { id: collectionRun.id },
      data: { region: REGION_MAP[region] as any }
    })

    try {
      const result = await collectRegion(
        provider,
        region,
        season.id,
        config.pageSize,
        config.maxPagesPerRegion
      )

      totalPages += result.pagesRead
      totalPlayers += result.playersSeen

      console.log(`[${REGION_MAP[region]}] Completed: ${result.pagesRead} pages, ${result.playersSeen} players`)

    } catch (error) {
      hasErrors = true
      console.error(`[${REGION_MAP[region]}] Collection failed:`, error)

      await prisma.collectionRun.create({
        data: {
          region: REGION_MAP[region] as any,
          status: 'FAILED',
          startedAt: new Date(),
          finishedAt: new Date(),
          error: error instanceof Error ? error.message : 'Unknown error'
        }
      })
    }
  }

  // Calculate historical rankings after collection
  console.log('\nCalculating historical rankings...')
  await calculateAllRankings(season.id)

  // Finalize collection run
  await prisma.collectionRun.update({
    where: { id: collectionRun.id },
    data: {
      finishedAt: new Date(),
      pagesRead: totalPages,
      playersSeen: totalPlayers,
      status: hasErrors ? 'PARTIAL' : 'SUCCESS'
    }
  })

  console.log('\n╔══════════════════════════════════════════════════════════════╗')
  console.log('║                      Collection Complete                      ║')
  console.log('╚══════════════════════════════════════════════════════════════╝')
  console.log(`Total regions: ${config.regions.length}`)
  console.log(`Total pages read: ${totalPages}`)
  console.log(`Total players seen: ${totalPlayers}`)
  console.log(`Status: ${hasErrors ? 'PARTIAL (some errors)' : 'SUCCESS'}`)

  await prisma.$disconnect()
}

/**
 * Calculate historical rankings for all players in a season
 * This updates the calculatedRank and rankChange fields on snapshots
 */
async function calculateAllRankings(seasonId: string) {
  const today = new Date()

  for (const region of Object.values(REGION_MAP)) {
    try {
      // Get all players with snapshots for this season/region
      const players = await prisma.player.findMany({
        where: {
          region: region as any,
          rrSnapshots: {
            some: { seasonId }
          }
        },
        include: {
          rrSnapshots: {
            where: { seasonId },
            orderBy: { recordedAt: 'asc' }
          }
        }
      })

      // Group snapshots by date
      const snapshotsByDate = new Map<string, Array<{ playerId: string; puuid: string; rr: number; snapshotId: string }>>()

      for (const player of players) {
        for (const snapshot of player.rrSnapshots) {
          const dateKey = snapshot.recordedAt.toISOString().split('T')[0]
          if (!snapshotsByDate.has(dateKey)) {
            snapshotsByDate.set(dateKey, [])
          }
          snapshotsByDate.get(dateKey)!.push({
            playerId: player.id,
            puuid: player.puuid,
            rr: snapshot.rr,
            snapshotId: snapshot.id
          })
        }
      }

      // Calculate rankings for each date
      let previousDayRanks = new Map<string, number>()

      for (const [dateKey, snapshots] of snapshotsByDate) {
        // Sort by RR descending
        snapshots.sort((a, b) => b.rr - a.rr)

        // Assign ranks
        const currentDayRanks = new Map<string, number>()
        for (let i = 0; i < snapshots.length; i++) {
          const rank = i + 1
          const snapshot = snapshots[i]
          currentDayRanks.set(snapshot.puuid, rank)

          // Calculate rank change
          let rankChange: number | null = null
          const prevRank = previousDayRanks.get(snapshot.puuid)
          if (prevRank !== undefined) {
            rankChange = prevRank - rank
          }

          // Update snapshot
          await prisma.rRSnapshot.update({
            where: { id: snapshot.snapshotId },
            data: {
              calculatedRank: rank,
              rankChange
            }
          })
        }

        previousDayRanks = currentDayRanks
      }

      console.log(`  [${region}] Updated rankings for ${snapshotsByDate.size} days`)

    } catch (error) {
      console.error(`  [${region}] Ranking calculation failed:`, error)
    }
  }
}

// Run if executed directly
if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error)
    process.exit(1)
  })
}