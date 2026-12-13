import { useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import Head from 'next/head'
import Link from 'next/link'
import styles from '@/styles/player.module.css'

interface PlayerProfile {
  player: {
    id: string
    puuid: string
    gameName: string
    tagLine: string
    region: string
    platform: string
    firstSeenAt: string
    lastSeenOnLeaderboard: string | null
    lastMatchPlayedAt: string | null
  }
  latestSnapshot: {
    rr: number
    tier: string
    officialRank: number | null
    calculatedRank: number | null
    recordedAt: string
    rankChange: number | null
  } | null
  highestRr: number
  highestRank: number | null
  rrHistory: Array<{
    date: string
    rr: number
    tier: string
    officialRank: number | null
    calculatedRank: number | null
    rankChange: number | null
  }>
  rankHistory: Array<{
    date: string
    rank: number
    change: number | null
  }>
  dailySnapshots: Array<{
    date: string
    rr: number
    tier: string
    officialRank: number | null
    calculatedRank: number | null
  }>
}

export default function PlayerProfilePage() {
  const router = useRouter()
  const { puuid } = router.query
  const [profile, setProfile] = useState<PlayerProfile | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('')
  const [seasons, setSeasons] = useState<Array<{ id: string; displayName: string; short: string; isActive: boolean }>>([])

  useEffect(() => {
    if (puuid) {
      fetchSeasons()
      fetchProfile()
    }
  }, [puuid])

  const fetchSeasons = async () => {
    try {
      const res = await fetch('/api/seasons')
      const data = await res.json()
      if (data.seasons) {
        setSeasons(data.seasons)
      }
    } catch (err) {
      console.error('Failed to fetch seasons:', err)
    }
  }

  const fetchProfile = async () => {
    if (!puuid) return

    setLoading(true)
    setError(null)

    try {
      const params = new URLSearchParams()
      if (selectedSeasonId) params.append('seasonId', selectedSeasonId)

      const res = await fetch(`/api/players/${puuid}?${params}`)
      if (!res.ok) {
        if (res.status === 404) throw new Error('Player not found')
        throw new Error('Failed to fetch profile')
      }
      const data = await res.json()
      setProfile(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error')
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <>
        <Head>
          <title>Loading... | VALORANT Historical Leaderboard</title>
        </Head>
        <div className={styles.loadingContainer}>
          <div className={styles.spinner}></div>
          <p>Loading player profile...</p>
        </div>
      </>
    )
  }

  if (error || !profile) {
    return (
      <>
        <Head>
          <title>Player Not Found | VALORANT Historical Leaderboard</title>
        </Head>
        <div className={styles.errorContainer}>
          <h1>Player Not Found</h1>
          <p>{error || 'No profile data available'}</p>
          <Link href="/" className={styles.backLink}>← Back to Leaderboard</Link>
        </div>
      </>
    )
  }

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr)
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    })
  }

  const formatDateTime = (dateStr: string) => {
    const date = new Date(dateStr)
    return date.toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getTierClass = (tier: string) => {
    return tier === 'RADIANT' ? styles.tierRadiant : styles.tierImmortal
  }

  const formatRankChange = (change: number | null) => {
    if (change === null || change === 0) return <span className={styles.rankNeutral}>—</span>
    if (change > 0) return <span className={styles.rankUp}>▲ {change}</span>
    return <span className={styles.rankDown}>▼ {Math.abs(change)}</span>
  }

  return (
    <>
      <Head>
        <title>{profile.player.gameName}#{profile.player.tagLine} | VALORANT Historical Leaderboard</title>
        <meta name="description" content={`Historical RR and rank tracking for ${profile.player.gameName}#{profile.player.tagLine}`} />
      </Head>

      <div className={styles.container}>
        {/* Header */}
        <header className={styles.header}>
          <Link href="/" className={styles.backButton}>← Back</Link>
          <div className={styles.headerCenter}>
            <h1 className={styles.playerName}>
              {profile.player.gameName}#{profile.player.tagLine}
            </h1>
            <div className={styles.playerMeta}>
              <span className={`${styles.regionBadge} ${styles[profile.player.region.toLowerCase()]}`}>
                {profile.player.region}
              </span>
              <span className={styles.puuid}>PUUID: {profile.player.puuid.slice(0, 8)}...</span>
            </div>
          </div>
          <div className={styles.headerRight}>
            {seasons.length > 0 && (
              <select
                value={selectedSeasonId}
                onChange={(e) => setSelectedSeasonId(e.target.value)}
                className={styles.seasonSelect}
              >
                {seasons.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.displayName} ({s.short}){s.isActive && ' • Active'}
                  </option>
                ))}
              </select>
            )}
          </div>
        </header>

        {/* Current Stats Cards */}
        <div className={styles.statsGrid}>
          <StatCard
            label="Current RR"
            value={profile.latestSnapshot ? profile.latestSnapshot.rr.toLocaleString() : '—'}
            sublabel={profile.latestSnapshot ? `Recorded ${formatDate(profile.latestSnapshot.recordedAt)}` : 'No data'}
            icon="rr"
          />
          <StatCard
            label="Current Rank"
            value={profile.latestSnapshot?.calculatedRank ? `#${profile.latestSnapshot.calculatedRank}` : '—'}
            sublabel={profile.latestSnapshot ? (
              <>
                {formatRankChange(profile.latestSnapshot.rankChange)}
                {' vs previous day'}
              </>
            ) : 'No data'}
            icon="rank"
          />
          <StatCard
            label="Tier"
            value={profile.latestSnapshot ? (profile.latestSnapshot.tier === 'RADIANT' ? 'Radiant' : 'Immortal 3') : '—'}
            sublabel={profile.latestSnapshot?.officialRank ? `Official: #${profile.latestSnapshot.officialRank}` : 'Not on official leaderboard'}
            icon="tier"
            tier={profile.latestSnapshot?.tier}
          />
          <StatCard
            label="Highest RR"
            value={profile.highestRr.toLocaleString()}
            sublabel="All-time peak"
            icon="peak"
          />
        </div>

        {/* Player Info */}
        <div className={styles.infoGrid}>
          <InfoCard title="Player Information">
            <dl className={styles.infoList}>
              <div className={styles.infoRow}>
                <dt>Riot ID</dt>
                <dd>{profile.player.gameName}#{profile.player.tagLine}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>PUUID</dt>
                <dd className={styles.puuidFull}>{profile.player.puuid}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Region</dt>
                <dd>
                  <span className={`${styles.regionBadge} ${styles[profile.player.region.toLowerCase()]}`}>
                    {profile.player.region}
                  </span>
                </dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Platform</dt>
                <dd>{profile.player.platform.toUpperCase()}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>First Tracked</dt>
                <dd>{formatDateTime(profile.player.firstSeenAt)}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Last on Official Leaderboard</dt>
                <dd>
                  {profile.player.lastSeenOnLeaderboard ? (
                    <>
                      {formatDateTime(profile.player.lastSeenOnLeaderboard)}
                      <span className={styles.inactiveLabel}> (Inactive)</span>
                    </>
                  ) : (
                    <span className={styles.neverTracked}>Never tracked</span>
                  )}
                </dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Last Match Played</dt>
                <dd>
                  {profile.player.lastMatchPlayedAt ? formatDateTime(profile.player.lastMatchPlayedAt) : 'Unknown'}
                </dd>
              </div>
            </dl>
          </InfoCard>

          <InfoCard title="Season Summary">
            <dl className={styles.infoList}>
              <div className={styles.infoRow}>
                <dt>Total Snapshots</dt>
                <dd>{profile.rrHistory.length}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Highest Rank Achieved</dt>
                <dd>{profile.highestRank ? `#${profile.highestRank}` : '—'}</dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Current Status</dt>
                <dd>
                  {profile.latestSnapshot ? (
                    <>
                      <span className={`${styles.statusBadge} ${profile.latestSnapshot.officialRank ? styles.statusActive : styles.statusInactive}`}>
                        {profile.latestSnapshot.officialRank ? 'Active on Leaderboard' : 'Inactive'}
                      </span>
                    </>
                  ) : (
                    'No data'
                  )}
                </dd>
              </div>
              <div className={styles.infoRow}>
                <dt>Days Tracked</dt>
                <dd>{Math.ceil((Date.now() - new Date(profile.player.firstSeenAt).getTime()) / (1000 * 60 * 60 * 24))}</dd>
              </div>
            </dl>
          </InfoCard>
        </div>

        {/* Charts Section */}
        <div className={styles.chartsSection}>
          <div className={styles.chartCard}>
            <h2 className={styles.chartTitle}>RR Progression</h2>
            <div className={styles.chartContainer}>
              <RRChart data={profile.rrHistory} />
            </div>
          </div>

          <div className={styles.chartCard}>
            <h2 className={styles.chartTitle}>Rank Progression</h2>
            <div className={styles.chartContainer}>
              <RankChart data={profile.rankHistory} />
            </div>
          </div>
        </div>

        {/* Daily Snapshots Table */}
        <div className={styles.snapshotsSection}>
          <h2 className={styles.sectionTitle}>Daily Snapshots</h2>
          <div className={styles.tableWrapper}>
            <table className={styles.snapshotsTable}>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>RR</th>
                  <th>Tier</th>
                  <th>Official Rank</th>
                  <th>Calculated Rank</th>
                  <th>Daily Change</th>
                </tr>
              </thead>
              <tbody>
                {profile.dailySnapshots.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={styles.noData}>No snapshot data available</td>
                  </tr>
                ) : (
                  [...profile.dailySnapshots].reverse().map((snapshot, index) => (
                    <tr key={snapshot.date}>
                      <td>{formatDate(snapshot.date)}</td>
                      <td className={styles.rrCell}>{snapshot.rr.toLocaleString()}</td>
                      <td>
                        <span className={`${styles.tierBadge} ${getTierClass(snapshot.tier)}`}>
                          {snapshot.tier === 'RADIANT' ? 'Radiant' : 'Immortal 3'}
                        </span>
                      </td>
                      <td>{snapshot.officialRank ? `#${snapshot.officialRank}` : <span className={styles.notRanked}>Not ranked</span>}</td>
                      <td>{snapshot.calculatedRank ? `#${snapshot.calculatedRank}` : '—'}</td>
                      <td>{index < profile.dailySnapshots.length - 1 ? (
                        formatRankChange(snapshot.rr - profile.dailySnapshots[profile.dailySnapshots.length - 2 - index]?.rr)
                      ) : (
                        <span className={styles.rankNeutral}>—</span>
                      )}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </>
  )
}

// Stat Card Component
function StatCard({
  label,
  value,
  sublabel,
  icon,
  tier
}: {
  label: string
  value: string
  sublabel: React.ReactNode
  icon: string
  tier?: string
}) {
  return (
    <div className={`${styles.statCard} ${tier === 'RADIANT' ? styles.statCardRadiant : ''} ${tier === 'IMMORTAL_3' ? styles.statCardImmortal : ''}`}>
      <div className={styles.statIcon}>{icon}</div>
      <div className={styles.statContent}>
        <div className={styles.statLabel}>{label}</div>
        <div className={styles.statValue}>{value}</div>
        <div className={styles.statSublabel}>{sublabel}</div>
      </div>
    </div>
  )
}

// Info Card Component
function InfoCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={styles.infoCard}>
      <h3 className={styles.infoCardTitle}>{title}</h3>
      {children}
    </div>
  )
}

// RR Chart Component (Simple SVG-based chart)
function RRChart({ data }: { data: Array<{ date: string; rr: number; calculatedRank: number | null }> }) {
  if (data.length === 0) {
    return <div className={styles.emptyChart}>No RR history available</div>
  }

  const width = 600
  const height = 250
  const padding = 40
  const chartWidth = width - padding * 2
  const chartHeight = height - padding * 2

  const rrs = data.map(d => d.rr)
  const minRR = Math.min(...rrs) - 50
  const maxRR = Math.max(...rrs) + 50

  const points = data.map((d, i) => {
    const x = padding + (i / Math.max(data.length - 1, 1)) * chartWidth
    const y = padding + chartHeight - ((d.rr - minRR) / (maxRR - minRR)) * chartHeight
    return { x, y, rr: d.rr, date: d.date }
  })

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')

  return (
    <>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.chartSvg}>
        {/* Grid lines */}
        <defs>
          <linearGradient id="rrGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#ff4655" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#ff4655" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Y-axis grid */}
        {[0, 0.25, 0.5, 0.75, 1].map(frac => (
          <line
            key={frac}
            x1={padding}
            y1={padding + frac * chartHeight}
            x2={width - padding}
            y2={padding + frac * chartHeight}
            stroke="#2a2a3a"
            strokeWidth="1"
          />
        ))}

        {/* Area under curve */}
        <path
          d={`${path} L${points[points.length - 1].x} ${height - padding} L${points[0].x} ${height - padding} Z`}
          fill="url(#rrGradient)"
        />

        {/* Line */}
        <path
          d={path}
          stroke="#ff4655"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Points */}
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={4}
            fill="#ff4655"
            stroke="#0a0a0f"
            strokeWidth="2"
          />
        ))}

        {/* Y-axis labels */}
        {[0, 0.25, 0.5, 0.75, 1].map(frac => (
          <text
            key={frac}
            x={padding - 10}
            y={padding + frac * chartHeight + 4}
            textAnchor="end"
            fill="#7a7a8a"
            fontSize="11"
            fontFamily="monospace"
          >
            {Math.round(maxRR - frac * (maxRR - minRR))}
          </text>
        ))}

        {/* X-axis labels */}
        {data.length <= 10 ? data.map((d, i) => (
          <text
            key={i}
            x={padding + (i / Math.max(data.length - 1, 1)) * chartWidth}
            y={height - padding + 20}
            textAnchor="middle"
            fill="#7a7a8a"
            fontSize="10"
            fontFamily="monospace"
          >
            {new Date(d.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
          </text>
        )) : data.filter((_, i) => i % Math.ceil(data.length / 8) === 0).map((d, i) => (
          <text
            key={i}
            x={padding + (data.indexOf(d) / Math.max(data.length - 1, 1)) * chartWidth}
            y={height - padding + 20}
            textAnchor="middle"
            fill="#7a7a8a"
            fontSize="10"
            fontFamily="monospace"
          >
            {new Date(d.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
          </text>
        ))}
      </svg>
    </>
  )
}

// Rank Chart Component
function RankChart({ data }: { data: Array<{ date: string; rank: number; change: number | null }> }) {
  if (data.length === 0) {
    return <div className={styles.emptyChart}>No rank history available</div>
  }

  const width = 600
  const height = 250
  const padding = 40
  const chartWidth = width - padding * 2
  const chartHeight = height - padding * 2

  const ranks = data.map(d => d.rank)
  const minRank = Math.max(1, Math.min(...ranks) - 10)
  const maxRank = Math.max(...ranks) + 10

  const points = data.map((d, i) => {
    const x = padding + (i / Math.max(data.length - 1, 1)) * chartWidth
    const y = padding + chartHeight - ((d.rank - minRank) / (maxRank - minRank)) * chartHeight
    return { x, y, rank: d.rank, date: d.date }
  })

  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ')

  return (
    <>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={styles.chartSvg}>
        <defs>
          <linearGradient id="rankGradient" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#00d47e" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#00d47e" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Y-axis grid (inverted - lower rank is better) */}
        {[0, 0.25, 0.5, 0.75, 1].map(frac => (
          <line
            key={frac}
            x1={padding}
            y1={padding + frac * chartHeight}
            x2={width - padding}
            y2={padding + frac * chartHeight}
            stroke="#2a2a3a"
            strokeWidth="1"
          />
        ))}

        {/* Area under curve */}
        <path
          d={`${path} L${points[points.length - 1].x} ${height - padding} L${points[0].x} ${height - padding} Z`}
          fill="url(#rankGradient)"
        />

        {/* Line */}
        <path
          d={path}
          stroke="#00d47e"
          strokeWidth="2.5"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Points with color based on change */}
        {points.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={4}
            fill={data[i].change !== null && data[i].change > 0 ? '#00d47e' : data[i].change !== null && data[i].change < 0 ? '#ff4655' : '#00d47e'}
            stroke="#0a0a0f"
            strokeWidth="2"
          />
        ))}

        {/* Y-axis labels (rank - lower is better, so invert) */}
        {[0, 0.25, 0.5, 0.75, 1].map(frac => (
          <text
            key={frac}
            x={padding - 10}
            y={padding + frac * chartHeight + 4}
            textAnchor="end"
            fill="#7a7a8a"
            fontSize="11"
            fontFamily="monospace"
          >
            #{Math.round(minRank + frac * (maxRank - minRank))}
          </text>
        ))}

        {/* X-axis labels */}
        {data.length <= 10 ? data.map((d, i) => (
          <text
            key={i}
            x={padding + (i / Math.max(data.length - 1, 1)) * chartWidth}
            y={height - padding + 20}
            textAnchor="middle"
            fill="#7a7a8a"
            fontSize="10"
            fontFamily="monospace"
          >
            {new Date(d.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
          </text>
        )) : data.filter((_, i) => i % Math.ceil(data.length / 8) === 0).map((d, i) => (
          <text
            key={i}
            x={padding + (data.indexOf(d) / Math.max(data.length - 1, 1)) * chartWidth}
            y={height - padding + 20}
            textAnchor="middle"
            fill="#7a7a8a"
            fontSize="10"
            fontFamily="monospace"
          >
            {new Date(d.date).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
          </text>
        ))}
      </svg>
    </>
  )
}