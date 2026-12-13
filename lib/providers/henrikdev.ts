/**
 * HenrikDev API Provider Adapter
 *
 * This module provides a clean interface to the HenrikDev VALORANT API.
 * The collector remains DISABLED by default pending explicit permission.
 */

export interface HenrikDevConfig {
  apiKey: string
  baseUrl?: string
  rateLimit?: number // requests per minute
}

export interface LeaderboardEntry {
  puuid: string
  gameName: string
  tagLine: string
  rank: number
  rr: number
  tier: string // "Radiant" or "Immortal"
  region: string
  platform: string
  seasonId: string
  numberOfGames: number
  wins: number
  losses: number
  winRate: number
  lastPlayedAt: string // ISO timestamp
}

export interface LeaderboardResponse {
  status: number
  data: LeaderboardEntry[]
  meta?: {
    page: number
    size: number
    total: number
  }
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
   * NOTE: This method is DISABLED by default. Enable only after confirming
   * permission with HenrikDev for historical leaderboard tracking.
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
    // COLLECTOR DISABLED - Requires explicit permission from HenrikDev
    throw new Error('COLLECTOR DISABLED: Leaderboard collection requires explicit permission from HenrikDev. Contact them to authorize this historical leaderboard project before enabling.')

    /*
    const params = new URLSearchParams({
      page: page.toString(),
      size: size.toString()
    })
    if (seasonShort) params.append('season_short', seasonShort)

    return this.fetchWithRetry<LeaderboardResponse>(
      `/valorant/v3/leaderboard/${region}/${platform}?${params.toString()}`
    )
    */
  }

  /**
   * Get player by PUUID
   */
  async getPlayerByPuuid(puuid: string): Promise<PlayerResponse> {
    // COLLECTOR DISABLED - Requires explicit permission from HenrikDev
    throw new Error('COLLECTOR DISABLED: Player lookup requires explicit permission from HenrikDev.')

    /*
    return this.fetchWithRetry<PlayerResponse>(
      `/valorant/v3/by-puuid/${puuid}`
    )
    */
  }

  /**
   * Get player by name and tag
   */
  async getPlayerByName(gameName: string, tagLine: string): Promise<PlayerResponse> {
    // COLLECTOR DISABLED - Requires explicit permission from HenrikDev
    throw new Error('COLLECTOR DISABLED: Player lookup requires explicit permission from HenrikDev.')

    /*
    return this.fetchWithRetry<PlayerResponse>(
      `/valorant/v3/account/${encodeURIComponent(gameName)}/${encodeURIComponent(tagLine)}`
    )
    */
  }

  /**
   * Get current season info
   */
  async getCurrentSeason(): Promise<{ short: string; displayName: string; startDate: Date; endDate: Date }> {
    // This could be implemented from a static mapping or another endpoint
    // For now, return a placeholder
    return {
      short: '2025_s1',
      displayName: '2025 Episode 2 Act 1',
      startDate: new Date('2025-01-07'),
      endDate: new Date('2025-03-18')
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
 */
export function mapTierToEnum(tier: string): 'IMMORTAL_3' | 'RADIANT' {
  const normalized = tier.toLowerCase()
  if (normalized.includes('radiant')) return 'RADIANT'
  if (normalized.includes('immortal')) return 'IMMORTAL_3'
  return 'IMMORTAL_3' // Default fallback
}