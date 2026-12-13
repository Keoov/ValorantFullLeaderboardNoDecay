import { useState, useEffect } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import styles from '@/styles/dashboard.module.css'

const REGIONS = ['EU', 'NA', 'AP', 'KR', 'BR', 'LATAM'] as const
type Region = typeof REGIONS[number]

interface Season {
  id: string
  short: string
  displayName: string
  startDate: string
  endDate: string
  isActive: boolean
}

interface LeaderboardData {
  date: string
  region: string
  seasonId: string
  rankings: Array<{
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
    lastSeenOnLeaderboard: string | null
    lastMatchPlayedAt: string | null
    recordedAt: string
    isInactive: boolean
    daysSinceLastSeen: number | null
  }>
  totalPlayers: number
  activePlayers: number
  inactivePlayers: number
}

interface InactiveData {
  region: string
  seasonId: string
  date: string
  players: Array<{
    puuid: string
    gameName: string
    tagLine: string
    lastRecordedRr: number
    lastKnownRank: number | null
    lastSeenOnLeaderboard: string | null
    daysSinceLastSeen: number
  }>
  total: number
}

interface DashboardStats {
  totalTracked: number
  activePlayers: number
  inactivePlayers: number
  lastUpdate: string | null
}

export default function Dashboard() {
  const [selectedRegion, setSelectedRegion] = useState<Region>('EU')
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('')
  const [selectedDate, setSelectedDate] = useState<string>(new Date().toISOString().split('T')[0])
  const [viewMode, setViewMode] = useState<'leaderboard' | 'inactive'>('leaderboard')
  const [seasons, setSeasons] = useState<Season[]>([])
  const [leaderboard, setLeaderboard] = useState<LeaderboardData | null>(null)
  const [inactivePlayers, setInactivePlayers] = useState<InactiveData | null>(null)
  const [stats, setStats] = useState<DashboardStats>({
    totalTracked: 0,
    activePlayers: 0,
    inactivePlayers: 0,
    lastUpdate: null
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

  // Fetch seasons on mount
  useEffect(() => {
    fetchSeasons()
  }, [])

  // Fetch leaderboard when region/season/date changes
  useEffect(() => {
    if (selectedSeasonId) {
      fetchLeaderboard()
      fetchInactivePlayers()
    }
  }, [selectedRegion, selectedSeasonId, selectedDate, viewMode])

  const fetchSeasons = async () => {
    try {
      const res = await fetch('/api/seasons')
      const data = await res.json()
      if (data.seasons) {
        setSeasons(data.seasons)
        if (data.activeSeason && !selectedSeasonId) {
          setSelectedSeasonId(data.activeSeason.id)
        } else if (data.seasons.length > 0 && !selectedSeasonId) {
          setSelectedSeasonId(data.seasons[0].id)
        }
      }
    } catch (error) {
      console.error('Failed to fetch seasons:', error)
    }
  }

  const fetchLeaderboard = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        seasonId: selectedSeasonId,
        date: selectedDate
      })
      const res = await fetch(`/api/leaderboard/${selectedRegion}?${params}`)
      const data = await res.json()
      if (data.rankings) {
        setLeaderboard(data)
        setStats({
          totalTracked: data.totalPlayers,
          activePlayers: data.activePlayers,
          inactivePlayers: data.inactivePlayers,
          lastUpdate: data.date
        })
      }
    } catch (error) {
      console.error('Failed to fetch leaderboard:', error)
    } finally {
      setLoading(false)
    }
  }

  const fetchInactivePlayers = async () => {
    try {
      const params = new URLSearchParams({
        seasonId: selectedSeasonId,
        date: selectedDate
      })
      const res = await fetch(`/api/inactive/${selectedRegion}?${params}`)
      const data = await res.json()
      if (data.players) {
        setInactivePlayers(data)
      }
    } catch (error) {
      console.error('Failed to fetch inactive players:', error)
    }
  }

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!searchQuery.trim()) return

    try {
      const params = new URLSearchParams({
        q: searchQuery,
        limit: '10'
      })
      if (selectedRegion) {
        params.append('region', selectedRegion)
      }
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

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr)
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    })
  }

  const formatRankChange = (change: number | null) => {
    if (change === null || change === 0) return <span className={styles.rankNeutral}>—</span>
    if (change > 0) return <span className={styles.rankUp}>▲ {change}</span>
    return <span className={styles.rankDown}>▼ {Math.abs(change)}</span>
  }

  const getTierClass = (tier: string) => {
    return tier === 'RADIANT' ? styles.tierRadiant : styles.tierImmortal
  }

  const currentData = viewMode === 'leaderboard' ? leaderboard : inactivePlayers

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

        {/* Controls */}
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

          <div className={styles.controlGroup}>
            <label htmlFor="season" className={styles.label}>Season</label>
            <select
              id="season"
              value={selectedSeasonId}
              onChange={(e) => setSelectedSeasonId(e.target.value)}
              className={styles.select}
            >
              {seasons.map(season => (
                <option key={season.id} value={season.id}>
                  {season.displayName} ({season.short})
                  {season.isActive && ' • Active'}
                </option>
              ))}
            </select>
          </div>

          <div className={styles.controlGroup}>
            <label htmlFor="date" className={styles.label}>Historical Date</label>
            <input
              type="date"
              id="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              max={new Date().toISOString().split('T')[0]}
              className={styles.dateInput}
            />
          </div>

          <div className={styles.controlGroup}>
            <label className={styles.label}>View</label>
            <div className={styles.viewToggle}>
              <button
                className={`${styles.viewButton} ${viewMode === 'leaderboard' ? styles.active : ''}`}
                onClick={() => setViewMode('leaderboard')}
              >
                Leaderboard
              </button>
              <button
                className={`${styles.viewButton} ${viewMode === 'inactive' ? styles.active : ''}`}
                onClick={() => setViewMode('inactive')}
              >
                Inactive Players
              </button>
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
            <span className={styles.statLabel}>Inactive</span>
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
                <h3>Search Results for "{searchQuery}"</h3>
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
                              {player.gameName}#{player.tagLine}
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

        {/* Main Table */}
        <div className={styles.tableContainer}>
          {loading ? (
            <div className={styles.loading}>Loading leaderboard...</div>
          ) : currentData ? (
            viewMode === 'leaderboard' ? (
              <LeaderboardTable
                data={currentData as LeaderboardData}
                formatDate={formatDate}
                formatRankChange={formatRankChange}
                getTierClass={getTierClass}
              />
            ) : (
              <InactiveTable
                data={currentData as InactiveData}
                formatDate={formatDate}
                getTierClass={getTierClass}
              />
            )
          ) : (
            <div className={styles.emptyState}>
              No data available for this region/season/date combination.
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className={styles.footer}>
          <p>
            Data sourced from HenrikDev API • Collector disabled pending authorization
          </p>
          <p className={styles.disclaimer}>
            This is an independent historical tracker. Inactive players' RR reflects their last recorded value,
            not confirmed live RR. Rankings are calculated independently.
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
  getTierClass
}: {
  data: LeaderboardData
  formatDate: (date: string) => string
  formatRankChange: (change: number | null) => React.ReactNode
  getTierClass: (tier: string) => string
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
          <th>Last Seen</th>
          <th>Recorded</th>
        </tr>
      </thead>
      <tbody>
        {data.rankings.map((player, index) => (
          <tr key={player.puuid} className={player.isInactive ? styles.inactiveRow : ''}>
            <td className={styles.rankCell}>#{player.calculatedRank}</td>
            <td className={styles.changeCell}>{formatRankChange(player.rankChange)}</td>
            <td>
              <a href={`/player/${player.puuid}`} className={styles.playerLink}>
                {player.gameName}#{player.tagLine}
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
                {player.isInactive ? 'Inactive' : 'Active'}
              </span>
            </td>
            <td className={styles.dateCell}>
              {player.lastSeenOnLeaderboard ? formatDate(player.lastSeenOnLeaderboard) : 'Never'}
            </td>
            <td className={styles.dateCell}>{formatDate(player.recordedAt)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function InactiveTable({
  data,
  formatDate,
  getTierClass
}: {
  data: InactiveData
  formatDate: (date: string) => string
  getTierClass: (tier: string) => string
}) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Last Rank</th>
          <th>Player</th>
          <th>Last RR</th>
          <th>Last Seen on Leaderboard</th>
          <th>Days Inactive</th>
        </tr>
      </thead>
      <tbody>
        {data.players.map((player, index) => (
          <tr key={player.puuid}>
            <td className={styles.rankCell}>{player.lastKnownRank ? `#${player.lastKnownRank}` : '—'}</td>
            <td>
              <a href={`/player/${player.puuid}`} className={styles.playerLink}>
                {player.gameName}#{player.tagLine}
              </a>
            </td>
            <td className={styles.rrCell}>{player.lastRecordedRr.toLocaleString()}</td>
            <td className={styles.dateCell}>
              {player.lastSeenOnLeaderboard ? formatDate(player.lastSeenOnLeaderboard) : 'Unknown'}
            </td>
            <td className={styles.daysInactiveCell}>{player.daysSinceLastSeen} days</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}