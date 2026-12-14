/**
 * HenrikDev API Provider Adapter
 *
 * This module provides a clean interface to the HenrikDev VALORANT API.
 * Permission granted by HenrikDev for historical leaderboard tracking.
 */

export interface HenrikDevConfig {
  apiKey: string
  baseUrl?: string
  rateLimit?: number // requests per minute
}

// Internal interface matching the actual API response (camelCase)
// HenrikDev v3 leaderboard returns fields in various formats
interface ApiLeaderboardEntry {
  puuid: string | null
  // Name fields - API may return these in different formats
  gameName?: string
  tagLine?: string
  game_name?: string
  tag_line?: string
  name?: string
  tag?: string
  // Player info nested object (some API versions)
  player?: {
    gameName: string
    tagLine: string
    puuid: string
  }
  // v3 API format uses leaderboard_rank
  leaderboard_rank?: number
  rank: number
  rr: number
  rankedRating?: number
  tier: string | number
  competitiveTier?: number | string
  region: string
  platform: string
  seasonId: string
  season_id?: string
  actId?: string
  numberOfGames: number
  number_of_wins?: number
  numberOfWins?: number
  wins: number
  losses: number
  winRate: number
  lastPlayed: string | null
  last_played_at?: string
  last_played?: string
  updated_at?: string
}

export interface LeaderboardEntry {
  puuid: string
  game_name: string
  tag_line: string
  rank: number
  rr: number
  tier: string // "Radiant" or "Immortal"
  region: string
  platform: string
  season_id: string
  number_of_games: number
  wins: number
  losses: number
  win_rate: number
  last_played_at: string // ISO timestamp
}

export interface LeaderboardResponse {
  status: number
  data: LeaderboardEntry[] | LeaderboardData
  meta?: {
    page: number
    size: number
    total: number
  }
}

// Some API versions return data as an object with 'players' array
export interface LeaderboardData {
  players?: LeaderboardEntry[]
  total?: number
  page?: number
  size?: number
}

export interface PlayerResponse {
  status: number
  data: {
    puuid: string
    gameName: string
    tagLine: string
    region: string
    platform: string
    mmr: {
      current: {
        tier: string
        rank: number
        rr: number
        elo: number
      }
      highest: {
        tier: string
        rank: number
        rr: number
        elo: number
      }
    }
    lastPlayed: string
  }
}

export class HenrikDevProvider {
  private config: HenrikDevConfig
  private lastRequestTime: number = 0
  private requestCount: number = 0
  private windowStart: number = Date.now()

  constructor(config: HenrikDevConfig) {
    this.config = {
      baseUrl: 'https://api.henrikdev.xyz',
      rateLimit: 30, // Basic tier: 30 requests/minute
      ...config
    }
  }

  /**
   * Rate limiting helper - ensures we don't exceed 30 req/min
   */
  private async respectRateLimit(): Promise<void> {
    const now = Date.now()

    // Reset window if 60 seconds have passed
    if (now - this.windowStart >= 60000) {
      this.windowStart = now
      this.requestCount = 0
    }

    if (this.requestCount >= this.config.rateLimit!) {
      const waitTime = 60000 - (now - this.windowStart)
      if (waitTime > 0) {
        await new Promise(resolve => setTimeout(resolve, waitTime))
      }
      this.windowStart = Date.now()
      this.requestCount = 0
    }

    // Minimum spacing between requests
    const timeSinceLastRequest = now - this.lastRequestTime
    if (timeSinceLastRequest < 200) {
      await new Promise(resolve => setTimeout(resolve, 200 - timeSinceLastRequest))
    }

    this.lastRequestTime = Date.now()
    this.requestCount++
  }

  private async fetchWithRetry<T>(
    url: string,
    options: RequestInit = {},
    retries = 3
  ): Promise<T> {
    await this.respectRateLimit()

    const headers = {
      'Authorization': this.config.apiKey,
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      ...options.headers
    }

    try {
      const response = await fetch(`${this.config.baseUrl}${url}`, {
        ...options,
        headers
      })

      if (response.status === 429) {
        // Rate limited - wait and retry
        const retryAfter = response.headers.get('Retry-After')
        const waitTime = retryAfter ? parseInt(retryAfter) * 1000 : 60000
        await new Promise(resolve => setTimeout(resolve, waitTime))
        if (retries > 0) {
          return this.fetchWithRetry<T>(url, options, retries - 1)
        }
      }

      if (!response.ok) {
        const errorText = await response.text()
        throw new Error(`HenrikDev API error: ${response.status} - ${errorText}`)
      }

      return await response.json()
    } catch (error) {
      if (retries > 0 && error instanceof Error && !error.message.includes('429')) {
        await new Promise(resolve => setTimeout(resolve, 1000))
        return this.fetchWithRetry<T>(url, options, retries - 1)
      }
      throw error
    }
  }

  /**
   * Get leaderboard for a region
   *
   * @param region - Region code (eu, na, ap, kr, br, latam)
   * @param platform - Platform (pc)
   * @param page - Page number
   * @param size - Page size
   * @param seasonShort - Season short code (e.g., "2025_s1")
   */
  async getLeaderboard(
    region: string,
    platform: string = 'pc',
    page: number = 1,
    size: number = 100,
    seasonShort?: string
  ): Promise<LeaderboardResponse> {
    const params = new URLSearchParams({
      page: page.toString(),
      size: size.toString()
    })
    if (seasonShort) params.append('season_short', seasonShort)

    const response = await this.fetchWithRetry<LeaderboardResponse>(
      `/valorant/v3/leaderboard/${region}/${platform}?${params.toString()}`
    )

    // Handle all possible response formats: data as array or data.players array or data.data
    let rawEntries: any[] = []
    if (Array.isArray(response.data)) {
      rawEntries = response.data
    } else if (response.data && Array.isArray((response.data as any).players)) {
      rawEntries = (response.data as any).players
    } else if (response.data && Array.isArray((response.data as any).data)) {
      rawEntries = (response.data as any).data
    } else if (Array.isArray((response as any).players)) {
      rawEntries = (response as any).players
    } else if (Array.isArray(response as any)) {
      rawEntries = response as any
    }

    // Transform API response to standardized format expected by collector
    const entries: LeaderboardEntry[] = rawEntries
      .filter(e => e && (e.puuid !== null && e.puuid !== undefined)) // Filter out null puuids
      .map(e => {
        // Robust extraction across HenrikDev v1, v2, v3, and Riot raw formats
        // v3 API uses: name, tag, leaderboard_rank, rr, tier (numeric), updated_at
        const gameName = e.gameName || e.game_name || e.name || e.player?.gameName || e.player?.name || e.username || e.playerName || 'Unknown'
        const tagLine = e.tagLine || e.tag_line || e.tag || e.player?.tagLine || e.player?.tag || 'UNK'

        // v3 uses leaderboard_rank, older versions use rank
        const rank = typeof e.leaderboard_rank === 'number' ? e.leaderboard_rank : (typeof e.rank === 'number' ? e.rank : 0)
        // v3 uses rr, some versions use rankedRating
        const rr = typeof e.rr === 'number' ? e.rr : (typeof e.rankedRating === 'number' ? e.rankedRating : 0)
        // v3 returns tier as numeric ID (24=Immortal 1, 25=Immortal 2, 26=Immortal 3, 27=Radiant)
        // Other versions may return string
        let tier: string
        if (typeof e.tier === 'number') {
          tier = e.tier >= 26 ? 'RADIANT' : 'IMMORTAL_3'
        } else if (e.tier !== undefined) {
          tier = String(e.tier)
        } else if (e.competitiveTier !== undefined) {
          tier = String(e.competitiveTier)
        } else {
          tier = 'IMMORTAL_3'
        }

        // Handle last_played_at with different possible field names
        const lastPlayed = e.lastPlayed || e.last_played_at || e.last_played || e.updated_at || e.updatedAt || new Date().toISOString()

        return {
          puuid: String(e.puuid),
          game_name: String(gameName),
          tag_line: String(tagLine),
          rank,
          rr,
          tier,
          region: e.region || region.toUpperCase(),
          platform: e.platform || platform || 'pc',
          season_id: e.seasonId || e.season_id || e.actId || '',
          number_of_games: typeof e.numberOfGames === 'number' ? e.numberOfGames : (typeof e.gamesPlayed === 'number' ? e.gamesPlayed : (typeof e.numberOfWins === 'number' ? e.numberOfWins : 0)),
          wins: typeof e.wins === 'number' ? e.wins : (typeof e.numberOfWins === 'number' ? e.numberOfWins : 0),
          losses: typeof e.losses === 'number' ? e.losses : 0,
          win_rate: typeof e.winRate === 'number' ? e.winRate : 0,
          last_played_at: String(lastPlayed)
        }
      })

    return {
      ...response,
      data: entries
    }
  }

  /**
   * Get player by PUUID
   */
  async getPlayerByPuuid(puuid: string): Promise<PlayerResponse> {
    return this.fetchWithRetry<PlayerResponse>(
      `/valorant/v3/by-puuid/${puuid}`
    )
  }

  /**
   * Get player by name and tag
   */
  async getPlayerByName(gameName: string, tagLine: string): Promise<PlayerResponse> {
    return this.fetchWithRetry<PlayerResponse>(
      `/valorant/v3/account/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`
    )
  }

  /**
   * Get current season info
   */
  async getCurrentSeason(): Promise<{ short: string; displayName: string; startDate: Date; endDate: Date }> {
    // This could be implemented from a static mapping or another endpoint
    // For now, return a placeholder
    return {
      short: '2026_s1',
      displayName: '2026 Episode 1 Act 1',
      startDate: new Date('2026-01-01'),
      endDate: new Date('2026-03-01')
    }
  }
}

/**
 * Factory function to create provider instance
 */
export function createHenrikDevProvider(): HenrikDevProvider {
  const apiKey = process.env.HENRIKDEV_API_KEY
  if (!apiKey) {
    throw new Error('HENRIKDEV_API_KEY environment variable is not set')
  }
  return new HenrikDevProvider({ apiKey })
}

/**
 * Region mapping for our internal Region enum
 */
export const REGION_MAP: Record<string, 'EU' | 'NA' | 'AP' | 'KR' | 'BR' | 'LATAM'> = {
  'eu': 'EU',
  'na': 'NA',
  'ap': 'AP',
  'kr': 'KR',
  'br': 'BR',
  'latam': 'LATAM'
}

export const ALL_REGIONS = Object.keys(REGION_MAP) as Array<keyof typeof REGION_MAP>

/**
 * Tier mapping from API response to our enum
 * Handles both string tier names and numeric tier IDs
 */
export function mapTierToEnum(tier: string | number): 'IMMORTAL_3' | 'RADIANT' {
  // Handle numeric tier IDs (VALORANT uses 1-25 for ranks, 26+ for Radiant)
  if (typeof tier === 'number') {
    // Radiant is typically tier 26 or higher
    return tier >= 26 ? 'RADIANT' : 'IMMORTAL_3'
  }

  // Handle string tier names
  const normalized = String(tier).toLowerCase()
  if (normalized.includes('radiant')) return 'RADIANT'
  if (normalized.includes('immortal')) return 'IMMORTAL_3'
  return 'IMMORTAL_3' // Default fallback
}