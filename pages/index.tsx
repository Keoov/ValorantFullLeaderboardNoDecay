import { useState, useEffect, useCallback } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import styles from '@/styles/dashboard.module.css'

const REGIONS = ['EU', 'NA', 'AP', 'KR', 'BR', 'LATAM'] as const
type Region = typeof REGIONS[number]

interface LeaderboardEntry {
  puuid: string
  gameName: string
  tagLine: string
  region: string
  rr: number
  tier: string
  officialRank: number | null
  calculatedRank: number
  rankChange: number | null
  lastSeenOnLeaderboard: string | null
  lastMatchPlayedAt: string | null
  isInactive: boolean
  daysSinceLastSeen: number | null
}

interface LeaderboardData {
  region: string
  seasonId: string
  seasonShort: string
  date: string
  rankings: LeaderboardEntry[]
  totalPlayers: number
  activePlayers: number
  inactivePlayers: number
}

interface DashboardStats {
  totalTracked: number
  activePlayers: number
  inactivePlayers: number
  lastUpdate: string | null
  seasonShort: string
}

export default function Dashboard() {
  const [selectedRegion, setSelectedRegion] = useState<Region>('EU')
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null)
  const [stats, setStats] = useState<DashboardStats>({
    totalTracked: 0,
    activePlayers: 0,
    inactivePlayers: 0,
    lastUpdate: null,
    seasonShort: ''
  })
  const [loading, setLoading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [showSearchResults, setShowSearchResults] = useState(false)
  const [searchResults, setSearchResults] = useState<Array<{
    id: string
    puuid: string
    gameName: string
    tagLine: string
    region: string
    latestRr: number
    latestTier: string
    latestCalculatedRank: number | null
  }>>([])

  const fetchLeaderboard = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/leaderboard/${selectedRegion}`)
      const data = await res.json()
      if (data.rankings) {
        setLeaderboard(data)
        setStats({
          totalTracked: data.totalPlayers,
          activePlayers: data.activePlayers,
          inactivePlayers: data.inactivePlayers,
          lastUpdate: data.date,
          seasonShort: data.seasonShort
        })
      }
    } catch (error) {
      console.error('Failed to fetch leaderboard:', error)
    } finally {
      setLoading(false)
    }
  }, [selectedRegion])

  // Fetch leaderboard when region changes
  useEffect(() => {
    fetchLeaderboard()
  }, [fetchLeaderboard])

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchQuery.trim()) return

    try {
      const params = new URLSearchParams({
        q: searchQuery,
        limit: '10'
      })
      params.append('region', selectedRegion)
      const res = await fetch(`/api/players/search?${params}`)
      const data = await res.json()
      if (data.players) {
        setSearchResults(data.players)
        setShowSearchResults(true)
      }
    } catch (error) {
      console.error('Search failed:', error)
    }
  }

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return 'Never'
    const date = new Date(dateStr)
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    })
  }

  // Helper to format player name with fallback for Unknown/UNK
  const formatPlayerName = (gameName: string, tagLine: string, puuid: string) => {
    const isUnknown = gameName === 'Unknown' || tagLine === 'UNK'
    if (isUnknown) {
      return <span className={styles.unknownPlayer}>Unknown Player ({puuid.slice(0, 8)}...)</span>
    }
    return <>{gameName}#{tagLine}</>
  }

  const formatRankChange = (change: number | null) => {
    if (change === null || change === 0) return <span className={styles.rankNeutral}>—</span>
    if (change > 0) return <span className={styles.rankUp}>▲ {change}</span>
    return <span className={styles.rankDown}>▼ {Math.abs(change)}</span>
  }

  const getTierClass = (tier: string) => {
    return tier === 'RADIANT' ? styles.tierRadiant : styles.tierImmortal
  }

  return (
    <>
      <Head>
        <title>VALORANT Historical Leaderboard Tracker</title>
        <meta name="description" content="Track VALORANT Immortal 3 and Radiant players across all regions with historical RR data" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <div className={styles.container}>
        {/* Header */}
        <header className={styles.header}>
          <div className={styles.headerLeft}>
            <h1 className={styles.title}>VALORANT Historical Leaderboard</h1>
            <span className={styles.subtitle}>Independent RR Tracking • Inactive Player Retention</span>
          </div>
          <div className={styles.headerRight}>
            <form onSubmit={handleSearch} className={styles.searchForm}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by Riot ID (Name#Tag)"
                className={styles.searchInput}
              />
              <button type="submit" className={styles.searchButton} disabled={!searchQuery.trim()}>
                Search
              </button>
            </form>
          </div>
        </header>

        {/* Region Selector */}
        <div className={styles.controls}>
          <div className={styles.controlGroup}>
            <label htmlFor="region" className={styles.label}>Region</label>
            <select
              id="region"
              value={selectedRegion}
              onChange={(e) => setSelectedRegion(e.target.value as Region)}
              className={styles.select}
            >
              {REGIONS.map(region => (
                <option key={region} value={region}>{region}</option>
              ))}
            </select>
          </div>

          {/* Current Season Display */}
          <div className={styles.controlGroup}>
            <label className={styles.label}>Current Season</label>
            <div className={styles.seasonDisplay}>
              {stats.seasonShort || 'Loading...'}
            </div>
          </div>
        </div>

        {/* Stats Bar */}
        <div className={styles.statsBar}>
          <div className={styles.stat}>
            <span className={styles.statValue}>{stats.totalTracked.toLocaleString()}</span>
            <span className={styles.statLabel}>Total Tracked</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statValue}>{stats.activePlayers.toLocaleString()}</span>
            <span className={styles.statLabel}>Active</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statValue}>{stats.inactivePlayers.toLocaleString()}</span>
            <span className={styles.statLabel}>Inactive / Hidden</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statValue}>{stats.lastUpdate ? formatDate(stats.lastUpdate) : '—'}</span>
            <span className={styles.statLabel}>Last Update</span>
          </div>
        </div>

        {/* Search Results Modal */}
        {showSearchResults && (
          <div className={styles.modalOverlay} onClick={() => setShowSearchResults(false)}>
            <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
              <div className={styles.modalHeader}>
                <h3>Search Results for &ldquo;{searchQuery}&rdquo;</h3>
                <button className={styles.closeButton} onClick={() => setShowSearchResults(false)}>×</button>
              </div>
              <div className={styles.modalContent}>
                {searchResults.length === 0 ? (
                  <p className={styles.noResults}>No players found</p>
                ) : (
                  <table className={styles.resultsTable}>
                    <thead>
                      <tr>
                        <th>Player</th>
                        <th>Region</th>
                        <th>Current RR</th>
                        <th>Tier</th>
                        <th>Rank</th>
                      </tr>
                    </thead>
                    <tbody>
                      {searchResults.map(player => (
                        <tr key={player.puuid}>
                          <td>
                            <Link href={`/player/${player.puuid}`} className={styles.playerLink}>
                              {formatPlayerName(player.gameName, player.tagLine, player.puuid)}
                            </Link>
                          </td>
                          <td>{player.region}</td>
                          <td>{player.latestRr.toLocaleString()}</td>
                          <td><span className={`${styles.tierBadge} ${getTierClass(player.latestTier)}`}>{player.latestTier}</span></td>
                          <td>{player.latestCalculatedRank ? `#${player.latestCalculatedRank}` : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Main Leaderboard Table */}
        <div className={styles.tableContainer}>
          {loading ? (
            <div className={styles.loading}>Loading leaderboard...</div>
          ) : leaderboard ? (
            <LeaderboardTable
              data={leaderboard}
              formatDate={formatDate}
              formatRankChange={formatRankChange}
              getTierClass={getTierClass}
              formatPlayerName={formatPlayerName}
            />
          ) : (
            <div className={styles.emptyState}>
              No data available for this region.
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className={styles.footer}>
          <p>
            Data sourced from HenrikDev API • Independent historical tracking
          </p>
          <p className={styles.disclaimer}>
            This is an independent historical tracker. Inactive players&apos; RR reflects their last recorded value,
            not confirmed live RR. Rankings are calculated independently. Players inactive for 7+ days are shown
            with their last known RR and rank.
          </p>
        </footer>
      </div>
    </>
  )
}


function LeaderboardTable({
  data,
  formatDate,
  formatRankChange,
  getTierClass,
  formatPlayerName
}: {
  data: LeaderboardData
  formatDate: (date: string | null) => string
  formatRankChange: (change: number | null) => React.ReactNode
  getTierClass: (tier: string) => string
  formatPlayerName: (gameName: string, tagLine: string, puuid: string) => React.ReactNode
}) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Rank</th>
          <th>Change</th>
          <th>Player</th>
          <th>RR</th>
          <th>Tier</th>
          <th>Official Rank</th>
          <th>Status</th>
          <th>Last Seen on Leaderboard</th>
          <th>Last Match</th>
        </tr>
      </thead>
      <tbody>
        {data.rankings.map((player) => (
          <tr key={player.puuid} className={player.isInactive ? styles.inactiveRow : ''}>
            <td className={styles.rankCell}>#{player.calculatedRank}</td>
            <td className={styles.changeCell}>{formatRankChange(player.rankChange)}</td>
            <td>
              <a href={`/player/${player.puuid}`} className={styles.playerLink}>
                {formatPlayerName(player.gameName, player.tagLine, player.puuid)}
              </a>
            </td>
            <td className={styles.rrCell}>{player.rr.toLocaleString()}</td>
            <td>
              <span className={`${styles.tierBadge} ${getTierClass(player.tier)}`}>
                {player.tier === 'RADIANT' ? 'Radiant' : 'Immortal 3'}
              </span>
            </td>
            <td className={styles.officialRankCell}>
              {player.officialRank ? `#${player.officialRank}` : <span className={styles.notRanked}>Not ranked</span>}
            </td>
            <td>
              <span className={`${styles.statusBadge} ${player.isInactive ? styles.statusInactive : styles.statusActive}`}>
                {player.isInactive ? 'Inactive / Hidden' : 'Active'}
              </span>
            </td>
            <td className={styles.dateCell}>
              {player.lastSeenOnLeaderboard ? formatDate(player.lastSeenOnLeaderboard) : 'Never'}
            </td>
            <td className={styles.dateCell}>{formatDate(player.lastMatchPlayedAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}