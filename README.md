# BenchCraft — Automated Makerspace Content Curation & Ad Monetization Platform

BenchCraft is a full-stack, ad-supported makerspace publishing and monetization platform covering **Woodworking, 3D Printing, Crafting & DIY, CNC & Laser Cutting, Electronics & Robotics, Metal & Leathercraft** — plus **any custom makerspace topic** you add dynamically.

## Core Automated Systems

1. **Multi-Format Automated Content Curation (`server/services/contentCurator.ts`)**
   - **YouTube Videos**: Ingests live YouTube channel Atom/RSS feeds (zero API key required) plus optional YouTube Data API v3 search, rendering privacy-enhanced `youtube-nocookie.com` embeds.
   - **News Articles**: Queries live Google News RSS feeds per topic.
   - **Book Excerpts**: Queries Google Books & Open Library APIs for real book titles, authors, ISBN-13s, covers, and preview excerpts.
   - **Magazine Articles**: Parses live RSS/Atom feeds from maker publications (Popular Woodworking, Woodsmith, All3DP, Make: Magazine, Hackaday).
2. **Automated Tool, Material & ISBN Entity Extraction (`server/services/keywordExtractor.ts`)**
   - Extracts makerspace tools, consumables, brands, techniques, and book ISBNs from every curated item.
3. **Automated Affiliate Creation Factory (`server/services/affiliateEngine.ts`)**
   - Automatically mints **content-specific** affiliate offers (matched to detected tools, materials, or ISBN books) and **topic-general** workshop bundles.
   - Generates cloaked tracking links (`/go/:slug`) with your network tags (Amazon Associates, Bookshop.org, Woodcraft, Rockler, MatterHackers, Impact) and UTM attribution. Updating affiliate IDs in Settings dynamically rewrites every link in SQLite.
4. **Automated Contextual Ad Placement & Multi-Armed Bandit Optimizer (`server/services/adManager.ts`)**
   - Scores and pairs both **specific-to-content affiliate ads** and **topic-general / third-party display & native ads** (Google AdSense, Carbon/Mediavine-style native, Direct Sponsors).
   - Tracks real viewport impressions (`IntersectionObserver`) and outbound clicks (`/go/:slug`), then automatically adjusts serving weights by live eRPM & CTR and pauses low-performing or budget-capped creatives.
5. **Hands-Free Background Scheduler (`server/services/scheduler.ts`)**
   - Runs the 5-stage pipeline on a configurable interval, on demand, or immediately whenever a new makerspace topic is launched.

## Quick Start

```bash
npm install
npm run dev
```

- **Frontend Editorial Hub & Automation Studio**: `http://localhost:5173`
- **Backend REST API & `/go/:slug` Affiliate Redirector**: `http://127.0.0.1:4100`

### Production Build & Run

```bash
npm run build
npm start
```

### Run One Automation Cycle via CLI

```bash
npm run automation:run
```
