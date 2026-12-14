# VALORANT Historical Leaderboard Tracker

An independent VALORANT leaderboard website that tracks Immortal 3 and Radiant players' RR (Rank Rating) over time, including players who disappear from Riot Games' official leaderboard due to inactivity.

## 🎯 The Problem

Riot's official leaderboard only displays players who have played at least one competitive game within the previous 7 days. This creates an inaccurate representation of the actual highest-ranked players:

- Player A has 700 RR and appears at Radiant #200
- Player B has 800 RR but hasn't played for 8 days
- Player B disappears from Riot's leaderboard
- Player A appears to be #200, despite Player B having more RR

Our tracker retains Player B's last recorded RR and independently calculates rankings.

## ✨ Features

- **All 6 VALORANT Regions**: EU, NA, AP, KR, BR, LATAM
- **Immortal 3 & Radiant Tracking**: Focus on top-tier competitive players
- **Historical Rankings**: Independent ranking calculation using last recorded RR
- **Inactive Player Retention**: Players never disappear from our leaderboard
- **Auto Current Season**: Automatically displays the active competitive season
- **Player Profiles**: Detailed RR progression graphs, rank history, daily snapshots
- **Search**: Find players by Riot ID (Name#Tag)
- **Dark Theme**: Professional VALORANT-inspired interface

## 🏗 Architecture

| Component | Technology |
|-----------|------------|
| Frontend | Next.js 16 (Pages Router) |
| Language | TypeScript |
| Backend | Next.js API Routes |
| Database | PostgreSQL (Neon) |
| ORM | Prisma |
| Hosting | Vercel |
| Scheduled Collection | GitHub Actions |

## 📊 Database Schema

### Players
- `id` - Unique identifier
- `puuid` - Primary player identifier (unique)
- `region` - VALORANT region (EU, NA, AP, KR, BR, LATAM)
- `platform` - Platform (pc)
- `gameName` - Riot ID game name
- `tagLine` - Riot ID tag line
- `firstSeenAt` - When we first tracked this player
- `lastSeenOnLeaderboard` - Last time on official leaderboard
- `lastMatchPlayedAt` - Last match timestamp from API

### RR Snapshots (Daily)
- `id` - Unique identifier
- `playerId` - Reference to player
- `seasonId` - Reference to competitive season
- `recordedAt` - When snapshot was taken
- `rr` - Rank Rating at time of snapshot
- `tier` - IMMORTAL_3 or RADIANT
- `officialRank` - Rank on Riot's leaderboard (null if inactive)
- `sourceUpdatedAt` - When API data was last updated
- `calculatedRank` - Our independent historical rank
- `rankChange` - Change from previous day

### Seasons
- `id` - Unique identifier
- `short` - Short code (e.g., "2025_s1")
- `displayName` - Human readable name
- `startDate` / `endDate` - Season boundaries
- `isActive` - Currently active season

### Collection Runs (Audit Log)
- `id` - Unique identifier
- `startedAt` / `finishedAt` - Collection timing
- `region` - Region collected
- `status` - SUCCESS, PARTIAL, FAILED
- `pagesRead` - API pages consumed
- `playersSeen` - Players processed
- `error` - Error message if failed

## 🚀 Getting Started

### Prerequisites

- Node.js 20+ LTS
- PostgreSQL database (Neon recommended)
- HenrikDev API key (Basic tier minimum)

### Installation

```bash
# Clone and navigate
cd valorant-tracker

# Install dependencies
npm install

# Copy environment template
cp .env.example .env
```

### Configuration

Edit `.env` with your values:

```env
# Database - Your Neon connection string
DATABASE_URL="postgresql://user:password@ep-xxx.us-east-1.aws.neon.tech/neondb"

# HenrikDev API - Get from https://henrikdev.xyz/
HENRIKDEV_API_KEY="your_api_key_here"

# App
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

### Database Setup

```bash
# Generate Prisma client
npm run prisma:generate

# Push schema to database
npm run prisma:push

# Or run migrations (production)
npm run prisma:migrate
```

### Neon Database Setup

1. Create a Neon project at [neon.tech](https://neon.tech)
2. Get connection string from Project Settings → Connection Details
3. The connection string uses pooled connections by default (works with Vercel)
4. Run migrations: `npm run prisma:migrate deploy`

### Development

```bash
# Start development server
npm run dev

# Open http://localhost:3000
```

## 🔌 API Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/leaderboard/[region]` | Historical leaderboard for region |
| `GET /api/inactive/[region]` | Inactive players for region |
| `GET /api/players/search` | Search players by Riot ID |
| `GET /api/players/[puuid]` | Player profile with history |
| `GET /api/seasons` | List all seasons |

### Query Parameters

**Leaderboard & Inactive:**
- `seasonId` - Season ID (optional, defaults to active season)

**Search:**
- `q` - Riot ID (Name#Tag or just Name)
- `region` - Filter by region (optional)
- `limit` - Max results (default 20)

## 📈 Ranking Algorithm

1. **Collect** daily RR snapshots from HenrikDev API for all regions
2. **Retain** all players ever seen, even after they disappear from official leaderboard
3. **Calculate** independent rankings by sorting all tracked players by latest RR (descending)
4. **Compare** with previous day to determine rank changes
5. **Store** immutable historical snapshots for each day

### Inactive Player Handling

- Players inactive >7 days marked as "Inactive"
- Their last recorded RR preserved indefinitely within season
- Still included in historical rankings
- Clearly labeled in UI (never represented as live RR)

## ⚠️ Collector Status: DISABLED

The daily collector script (`scripts/collect.ts`) is **disabled by default** and requires:

1. **Explicit permission from HenrikDev** for historical leaderboard tracking
2. **Environment variable** `ENABLE_COLLECTOR=true`
3. **Valid HenrikDev API key** with appropriate tier

### Why Disabled?

- HenrikDev Basic tier: 30 requests/minute
- Provider restrictions on large-scale analytics
- Player data privacy concerns
- Must respect API terms of service

### To Enable (After Permission)

```bash
# Set in GitHub Actions secrets or local .env
ENABLE_COLLECTOR=true
HENRIKDEV_API_KEY=your_key
DATABASE_URL=your_db_url
SEASON_SHORT=2025_s1
```

Then trigger manually or wait for scheduled GitHub Action (daily 03:00 UTC).

## 🌐 Deployment

### Vercel (Frontend)

1. Connect repository to Vercel
2. Add environment variables:
   - `DATABASE_URL`
   - `HENRIKDEV_API_KEY`
   - `NEXT_PUBLIC_APP_URL`
3. Deploy

### Neon (Database)

1. Create Neon project at [neon.tech](https://neon.tech)
2. Get connection string from Project Settings → Connection Details
3. Run migrations: `npm run prisma:migrate deploy`
4. Neon uses connection pooling by default (works with serverless/Vercel)

### GitHub Actions (Collector)

1. Add repository secrets:
   - `ENABLE_COLLECTOR` (true/false)
   - `HENRIKDEV_API_KEY`
   - `DATABASE_URL`
   - `SEASON_SHORT`
2. Workflow runs daily at 03:00 UTC
3. Manual trigger available in Actions tab

## 📁 Project Structure

```
valorant-tracker/
├── .github/workflows/       # GitHub Actions
├── lib/
│   ├── prisma.ts           # Prisma client singleton
│   ├── providers/
│   │   └── henrikdev.ts    # HenrikDev API adapter (DISABLED)
│   └── ranking/
│       └── engine.ts       # Core ranking algorithm
├── pages/
│   ├── api/
│   │   ├── leaderboard/    # Leaderboard API
│   │   ├── inactive/       # Inactive players API
│   │   ├── players/        # Player search & profiles
│   │   └── seasons.ts      # Seasons API
│   ├── index.tsx           # Main dashboard
│   └── player/[puuid].tsx  # Player profile page
├── prisma/
│   └── schema.prisma       # Database schema
├── scripts/
│   └── collect.ts          # Daily collection script
├── styles/
│   ├── globals.css         # Global styles + theme
│   ├── dashboard.module.css
│   └── player.module.css
├── .env.example
├── .env
├── package.json
├── tsconfig.json
└── next.config.ts
```

## 🔐 Security

- API keys stored in environment variables only
- `.env` in `.gitignore` - never commit secrets
- GitHub Actions secrets for CI/CD
- No client-side exposure of API keys

## 🤝 Contributing

1. Fork the repository
2. Create feature branch
3. Make changes
4. Submit PR with description

## 📄 License

MIT License - see LICENSE file

## ⚖️ Disclaimer

This is an independent project not affiliated with Riot Games or HenrikDev.
- Player data sourced from public HenrikDev API
- Historical rankings are calculated independently
- Inactive players' RR reflects last recorded value, not live RR
- Respect all API provider terms of service

## 🙏 Acknowledgments

- [HenrikDev](https://henrikdev.xyz/) for the VALORANT API
- [Riot Games](https://riotgames.com/) for VALORANT
- VALORANT community for inspiration