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
interface ApiLeaderboardEntry {
  puuid: string | null
  gameName: string
  tagLine: string
  rank: number
  rr: number
  tier: string | number
  region: string
  platform: string
  seasonId: string
  numberOfGames: number
  wins: number
  losses: number
  winRate: number
  lastPlayed: string | null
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

    // Handle both response formats: data as array or data.players array
    let rawEntries: ApiLeaderboardEntry[] = []
    if (Array.isArray(response.data)) {
      rawEntries = response.data as unknown as ApiLeaderboardEntry[]
    } else if (response.data && 'players' in response.data) {
      rawEntries = (response.data as LeaderboardData).players || []
    }

    // Transform camelCase API response to snake_case expected by collector
    const entries: LeaderboardEntry[] = rawEntries
      .filter(e => e.puuid !== null && e.puuid !== undefined) // Filter out null puuids
      .map(e => ({
        puuid: e.puuid!,
        game_name: e.gameName || 'Unknown',
        tag_line: e.tagLine || 'UNK',
        rank: e.rank,
        rr: e.rr,
        tier: String(e.tier),
        region: e.region,
        platform: e.platform || 'pc',
        season_id: e.seasonId,
        number_of_games: e.numberOfGames,
        wins: e.wins,
        losses: e.losses,
        win_rate: e.winRate,
        last_played_at: e.lastPlayed || new Date().toISOString() // Fallback to now if missing
      }))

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