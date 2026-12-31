import { mkdirSync, writeFileSync } from "node:fs";

const USERNAME = "Saransh240705";
const LAT = 28.6139;
const LON = 77.209;

const esc = (str = "") =>
  String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const truncate = (str = "", max = 38) => {
  const chars = [...String(str)];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : chars.join("");
};

const formatCount = (n) => Number(n || 0).toLocaleString("en-US");

function timeAgo(isoDate) {
  const sec = Math.max(1, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (sec < 3600) return `${Math.max(1, Math.floor(sec / 60))}m`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h`;
  if (sec < 2592000) return `${Math.floor(sec / 86400)}d`;
  return `${Math.floor(sec / 2592000)}mo`;
}

const LANG_COLORS = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572A5",
  CSS: "#8b5cf6",
  HTML: "#e34c26",
  Go: "#00ADD8",
  Rust: "#dea584",
  Shell: "#89e051",
  C: "#555555",
  "C++": "#f34b7d",
  Java: "#b07219",
};

function ghHeaders() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "saransh-readme-engine",
  };
  const token = process.env.GH_STATS_TOKEN || process.env.GITHUB_TOKEN;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

// 1. Live GitHub profile, repos, languages, recent commits & PRs
async function fetchGitHubData() {
  const headers = ghHeaders();
  const fallback = {
    followers: 5,
    publicRepos: 42,
    totalStars: 3,
    totalPRs: 39,
    languages: [
      { name: "JavaScript", color: "#f1e05a", count: 11 },
      { name: "TypeScript", color: "#3178c6", count: 7 },
      { name: "CSS", color: "#8b5cf6", count: 9 },
      { name: "HTML", color: "#e34c26", count: 7 },
      { name: "Python", color: "#3572A5", count: 2 },
    ],
    commits: [
      { sha: "offline", repo: "github-api", msg: "waiting for next sync...", ago: "now" },
    ],
  };

  try {
    const [userRes, reposRes, prRes] = await Promise.all([
      fetch(`https://api.github.com/users/${USERNAME}`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }),
      fetch(`https://api.github.com/users/${USERNAME}/repos?sort=pushed&per_page=100&type=owner`, {
        headers,
        signal: AbortSignal.timeout(7000),
      }),
      fetch(`https://api.github.com/search/issues?q=type:pr+author:${USERNAME}`, {
        headers,
        signal: AbortSignal.timeout(6000),
      }),
    ]);

    const user = userRes.ok ? await userRes.json() : null;
    const repos = reposRes.ok ? await reposRes.json() : [];
    const prData = prRes.ok ? await prRes.json() : null;

    const totalStars = Array.isArray(repos)
      ? repos.reduce((sum, r) => sum + (r.stargazers_count || 0), 0)
      : fallback.totalStars;

    // Language tally for shelf books (non-fork owned repos)
    const langMap = new Map();
    if (Array.isArray(repos)) {
      for (const r of repos) {
        if (r.fork || !r.language) continue;
        langMap.set(r.language, (langMap.get(r.language) || 0) + 1);
      }
    }
    const languages =
      langMap.size > 0
        ? [...langMap.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 6)
            .map(([name, count]) => ({
              name,
              count,
              color: LANG_COLORS[name] || "#38bdf8",
            }))
        : fallback.languages;

    // Recent public commits across top 5 recently pushed original repos
    let commits = fallback.commits;
    if (Array.isArray(repos) && repos.length > 0) {
      const targets = repos
        .filter((r) => !r.fork && r.name.toLowerCase() !== USERNAME.toLowerCase())
        .slice(0, 5);

      const lists = await Promise.all(
        targets.map(async (repo) => {
          try {
            const cRes = await fetch(
              `https://api.github.com/repos/${USERNAME}/${repo.name}/commits?per_page=3`,
              { headers, signal: AbortSignal.timeout(5000) }
            );
            if (!cRes.ok) return [];
            const list = await cRes.json();
            return list
              .filter((c) => !c.commit?.author?.name?.includes("[bot]"))
              .map((c) => ({
                sha: c.sha.slice(0, 7),
                repo: truncate(repo.name, 11),
                msg: truncate(c.commit.message.split("\n")[0].trim(), 34),
                date: c.commit.author?.date || c.commit.committer?.date || new Date().toISOString(),
              }));
          } catch {
            return [];
          }
        })
      );

      const merged = lists
        .flat()
        .sort((a, b) => new Date(b.date) - new Date(a.date))
        .slice(0, 7)
        .map((c) => ({ ...c, ago: timeAgo(c.date) }));

      if (merged.length > 0) commits = merged;
    }

    // Optional GH_STATS_TOKEN gives full PR count including private repos
    let totalPRs =
      typeof prData?.total_count === "number" ? prData.total_count : fallback.totalPRs;
    if (process.env.GH_STATS_TOKEN) {
      try {
        const gRes = await fetch("https://api.github.com/graphql", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({
            query: `{ user(login: "${USERNAME}") { pullRequests(states: [OPEN, CLOSED, MERGED]) { totalCount } } }`,
          }),
          signal: AbortSignal.timeout(6000),
        });
        if (gRes.ok) {
          const g = await gRes.json();
          const cnt = g?.data?.user?.pullRequests?.totalCount;
          if (typeof cnt === "number") totalPRs = cnt;
        }
      } catch {
        // fall back to public PR search count
      }
    }

    return {
      followers: user?.followers ?? fallback.followers,
      publicRepos: user?.public_repos ?? fallback.publicRepos,
      totalStars,
      totalPRs,
      languages,
      commits,
    };
  } catch (err) {
    console.warn("GitHub data fetch fallback:", err.message);
    return fallback;
  }
}

// 2. Live contribution calendar & streaks (includes private contributions shown on profile)
async function fetchContributions() {
  const fallback = {
    totalContributions: 0,
    currentStreak: 0,
    bestStreak: 0,
    days: [],
  };

  try {
    const res = await fetch(`https://github.com/users/${USERNAME}/contributions`, {
      headers: { "User-Agent": "saransh-readme-engine" },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) throw new Error(`Contributions HTTP ${res.status}`);
    const html = await res.text();

    const totalMatch = html.match(/([\d,]+)\s+contributions?\s+in\s+the\s+last\s+year/i);
    const totalContributions = totalMatch
      ? parseInt(totalMatch[1].replace(/,/g, ""), 10)
      : 0;

    const days = [];
    const cellRegex = /<td[^>]*class="ContributionCalendar-day"[^>]*>/g;
    let m;
    while ((m = cellRegex.exec(html)) !== null) {
      const tag = m[0];
      const dateMatch = tag.match(/data-date="(\d{4}-\d{2}-\d{2})"/);
      const levelMatch = tag.match(/data-level="([0-4])"/);
      if (dateMatch && levelMatch) {
        days.push({
          date: dateMatch[1],
          level: parseInt(levelMatch[1], 10),
        });
      }
    }

    days.sort((a, b) => a.date.localeCompare(b.date));

    // Compute streaks
    let bestStreak = 0;
    let run = 0;
    for (const d of days) {
      if (d.level > 0) {
        run += 1;
        if (run > bestStreak) bestStreak = run;
      } else {
        run = 0;
      }
    }

    // Current streak: allow today to be 0 if yesterday was active
    let currentStreak = 0;
    if (days.length > 0) {
      let idx = days.length - 1;
      if (days[idx].level === 0 && idx > 0 && days[idx - 1].level > 0) {
        idx -= 1;
      }
      while (idx >= 0 && days[idx].level > 0) {
        currentStreak += 1;
        idx -= 1;
      }
    }

    return { totalContributions, currentStreak, bestStreak, days };
  } catch (err) {
    console.warn("Contributions fetch fallback:", err.message);
    return fallback;
  }
}

// 3. Live Delhi Weather + AQI + IST Time
async function fetchDelhiEnvironment() {
  const istNow = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  const hour = istNow.getHours();
  const minute = istNow.getMinutes();
  const timeStr = istNow.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  let phase = "night";
  if (hour >= 6 && hour < 17) phase = "day";
  else if ((hour >= 17 && hour < 19) || hour === 5) phase = "golden";

  let temp = 24;
  let weatherCode = 0;
  let aqi = 150;

  try {
    const [wRes, aRes] = await Promise.all([
      fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}&current=temperature_2m,weather_code&timezone=Asia%2FKolkata`,
        { signal: AbortSignal.timeout(5000) }
      ),
      fetch(
        `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LAT}&longitude=${LON}&current=us_aqi&timezone=Asia%2FKolkata`,
        { signal: AbortSignal.timeout(5000) }
      ),
    ]);

    if (wRes.ok) {
      const w = await wRes.json();
      temp = Math.round(w.current?.temperature_2m ?? temp);
      weatherCode = w.current?.weather_code ?? 0;
    }
    if (aRes.ok) {
      const a = await aRes.json();
      aqi = Math.round(a.current?.us_aqi ?? aqi);
    }
  } catch (err) {
    console.warn("Weather/AQI fetch fallback:", err.message);
  }

  const isRain =
    (weatherCode >= 51 && weatherCode <= 67) ||
    (weatherCode >= 80 && weatherCode <= 99);
  const isSmog = !isRain && (aqi >= 150 || weatherCode === 45 || weatherCode === 48);

  return { phase, hour, minute, temp, aqi, isRain, isSmog, timeStr };
}

// 4. Live Service Health Pings
async function pingService(name, url) {
  const start = Date.now();
  try {
    const res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(5000),
    });
    const ms = Date.now() - start;
    return { name, ok: res.status < 500, code: res.status, ms };
  } catch {
    return { name, ok: false, code: "ERR", ms: 0 };
  }
}

const MONO_FONT = `'SF Mono', 'Fira Code', 'JetBrains Mono', ui-monospace, Menlo, Consolas, monospace`;
const SANS_FONT = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif`;

// ==================== FRAME 0: PURE RETRO PIXEL STUDIO ROOM (960×360) ====================
function renderDeskSvg({ commits, languages, env }) {
  const palettes = {
    night: {
      skyTop: "#090f20",
      skyMid: "#131d38",
      skyBot: "#1f2a4a",
      celestial: "#f8fafc",
      celestialGlow: "#93c5fd",
      cityFar: "#141f36",
      cityMid: "#0f172a",
      cityNear: "#090f1d",
      winLight1: "#fde047",
      winLight2: "#fb923c",
    },
    golden: {
      skyTop: "#221238",
      skyMid: "#7c2d52",
      skyBot: "#f59e0b",
      celestial: "#fef08a",
      celestialGlow: "#fb923c",
      cityFar: "#3b1d3e",
      cityMid: "#27142e",
      cityNear: "#170c1e",
      winLight1: "#fef08a",
      winLight2: "#fdba74",
    },
    day: {
      skyTop: "#1d4ed8",
      skyMid: "#3b82f6",
      skyBot: "#93c5fd",
      celestial: "#fef9c3",
      celestialGlow: "#fde047",
      cityFar: "#335c85",
      cityMid: "#1e3a5f",
      cityNear: "#152945",
      winLight1: "#e0f2fe",
      winLight2: "#bae6fd",
    },
  };

  const p = palettes[env.phase];
  const aqiColor = env.aqi >= 300 ? "#ef4444" : env.aqi >= 150 ? "#f59e0b" : "#22c55e";

  // Subtle vertical wood-panel wallpaper stripes
  const wallStripes = Array.from({ length: 20 }, (_, i) => {
    const fill = i % 2 === 0 ? "#121b2e" : "#162138";
    return `<rect x="${i * 48}" y="0" width="48" height="296" fill="${fill}"/>`;
  }).join("");

  // Hardwood floor plank seams
  const floorSeams = Array.from({ length: 12 }, (_, i) => {
    const x = 40 + i * 82;
    return `<rect x="${x}" y="302" width="2" height="58" fill="#231712" opacity="0.55"/>`;
  }).join("");

  // Seamless scrolling commit lines
  const rowHeight = 16;
  const feedRows = [...commits, ...commits]
    .map((c, i) => {
      const y = i * rowHeight;
      const maxMsg = Math.max(16, 40 - [...c.repo].length);
      return `<g transform="translate(0, ${y})">
        <text x="0" y="11" class="term-msg"><tspan class="term-repo">${esc(c.repo)}:</tspan> ${esc(truncate(c.msg, maxMsg))}</text>
      </g>`;
    })
    .join("");
  const scrollDistance = commits.length * rowHeight;

  // Dynamic language books on upper shelf (x=742..888, shelf top at y=152)
  const shelfBooks = languages.slice(0, 6).map((lang, i) => {
    const widths = [18, 16, 20, 16, 18, 16];
    const heights = [46, 38, 50, 34, 42, 36];
    const w = widths[i % widths.length];
    const h = Math.max(28, Math.min(52, heights[i % heights.length] + Math.round(lang.count / 3)));
    const x = 744 + i * 22;
    const y = 152 - h;
    return `
      <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${esc(lang.color)}"/>
      <rect x="${x + 2}" y="${y}" width="3" height="${h}" fill="#ffffff" fill-opacity="0.24"/>
      <rect x="${x + w - 3}" y="${y}" width="3" height="${h}" fill="#000000" fill-opacity="0.22"/>
      <rect x="${x + 3}" y="${y + 8}" width="${w - 6}" height="3" fill="#0f172a" fill-opacity="0.35"/>
      <rect x="${x + 3}" y="${y + h - 10}" width="${w - 6}" height="2" fill="#ffffff" fill-opacity="0.45"/>
    `;
  }).join("");

  // Live analog clock hands (Delhi IST)
  const cx = 814;
  const cy = 78;
  const hourAngle = (((env.hour % 12) + env.minute / 60) * 30 - 90) * (Math.PI / 180);
  const minAngle = (env.minute * 6 - 90) * (Math.PI / 180);
  const hx = (cx + Math.cos(hourAngle) * 12).toFixed(1);
  const hy = (cy + Math.sin(hourAngle) * 12).toFixed(1);
  const mx = (cx + Math.cos(minAngle) * 19).toFixed(1);
  const my = (cy + Math.sin(minAngle) * 19).toFixed(1);

  const stars =
    env.phase === "night"
      ? [
          [66, 86],
          [94, 102],
          [124, 84],
          [156, 98],
          [194, 92],
          [82, 120],
          [142, 114],
          [110, 130],
        ]
          .map(
            ([x, y], i) =>
              `<rect x="${x}" y="${y}" width="3" height="3" fill="#f8fafc" class="twinkle" style="animation-delay:${(i * 0.4).toFixed(1)}s"/>`
          )
          .join("")
      : "";

  const rainDrops = env.isRain
    ? Array.from({ length: 14 }, (_, i) => {
        const x = 60 + i * 12;
        const delay = ((i % 5) * 0.2).toFixed(1);
        return `<rect x="${x}" y="76" width="2" height="9" fill="#93c5fd" opacity="0.7" class="rain" style="animation-delay:${delay}s"/>`;
      }).join("")
    : "";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 360" width="960" height="360" role="img" aria-label="Saransh Verma — live retro pixel studio desk">
  <defs>
    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.skyTop}"/>
      <stop offset="55%" stop-color="${p.skyMid}"/>
      <stop offset="100%" stop-color="${p.skyBot}"/>
    </linearGradient>

    <linearGradient id="smogGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d97706" stop-opacity="0"/>
      <stop offset="100%" stop-color="#b45309" stop-opacity="0.34"/>
    </linearGradient>

    <radialGradient id="monitorGlow" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.18"/>
      <stop offset="65%" stop-color="#6366f1" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#141e33" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="lampCone" cx="48%" cy="8%" r="82%">
      <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.34"/>
      <stop offset="55%" stop-color="#f59e0b" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${p.celestialGlow}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${p.celestialGlow}" stop-opacity="0"/>
    </radialGradient>

    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#000000" fill-opacity="0.16"/>
    </pattern>

    <clipPath id="outerClip">
      <rect width="960" height="360" rx="12"/>
    </clipPath>

    <clipPath id="winClip">
      <rect x="54" y="76" width="166" height="126"/>
    </clipPath>

    <clipPath id="termClip">
      <rect x="348" y="106" width="264" height="96"/>
    </clipPath>
  </defs>

  <style>
    .px { shape-rendering: crispEdges; }
    .sign-text { font: 800 22px ${MONO_FONT}; fill: #141923; letter-spacing: 5px; }
    .term-repo { font: 700 9.5px ${MONO_FONT}; fill: #4ade80; }
    .term-msg { font: 500 9.5px ${MONO_FONT}; fill: #e2e8f0; }
    .term-prompt { font: 700 9px ${MONO_FONT}; fill: #38bdf8; }
    .hud { font: 700 8.5px ${MONO_FONT}; fill: #e2e8f0; }

    @keyframes scrollFeed {
      0% { transform: translateY(0px); }
      100% { transform: translateY(-${scrollDistance}px); }
    }
    .feed { animation: scrollFeed ${Math.max(14, commits.length * 2.8)}s linear infinite; }

    @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    .cursor { animation: blink 1s steps(1) infinite; }

    @keyframes catBlink { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
    .cat-eye { transform-origin: 794px 306px; animation: catBlink 4.2s infinite; }

    @keyframes tailSway {
      0%, 100% { transform: rotate(0deg); }
      50% { transform: rotate(12deg); }
    }
    .cat-tail { transform-origin: 856px 318px; animation: tailSway 3s ease-in-out infinite; }

    @keyframes steamRise {
      0% { transform: translateY(0px); opacity: 0.7; }
      100% { transform: translateY(-15px); opacity: 0; }
    }
    .steam { animation: steamRise 2.4s ease-out infinite; }

    @keyframes rainFall {
      0% { transform: translate(0, 0); opacity: 0; }
      20% { opacity: 0.85; }
      100% { transform: translate(-18px, 118px); opacity: 0; }
    }
    .rain { animation: rainFall 1.05s linear infinite; }

    @keyframes twinkle { 0%, 100% { opacity: 0.2; } 50% { opacity: 1; } }
    .twinkle { animation: twinkle 2.8s ease-in-out infinite; }

    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
    .pulse { animation: pulse 2s ease-in-out infinite; }
  </style>

  <g clip-path="url(#outerClip)">
    <!-- Cozy Striped Wall -->
    <g class="px">${wallStripes}</g>

    <!-- Warm Hardwood Floor & Baseboard -->
    <g class="px">
      <rect x="0" y="294" width="960" height="8" fill="#1b1410"/>
      <rect x="0" y="294" width="960" height="2" fill="#2d2018"/>
      <rect x="0" y="302" width="960" height="58" fill="#3a271f"/>
      <rect x="0" y="302" width="960" height="4" fill="#4b3328"/>
      <rect x="0" y="328" width="960" height="2" fill="#261913" opacity="0.6"/>
      ${floorSeams}
    </g>

    <!-- Subtle Ambient Monitor Glow -->
    <ellipse cx="480" cy="176" rx="220" ry="118" fill="url(#monitorGlow)"/>

    <!-- ================= FRAMED NAMEPLATE (TOP CENTER) ================= -->
    <g class="px">
      <rect x="378" y="30" width="208" height="46" fill="#090d16" opacity="0.45"/>
      <rect x="376" y="26" width="208" height="46" fill="#2a3242"/>
      <rect x="380" y="30" width="200" height="38" fill="#141923"/>
      <rect x="384" y="34" width="192" height="30" fill="#efe9dc"/>
      <!-- Corner Pins -->
      <rect x="387" y="37" width="3" height="3" fill="#94a3b8"/>
      <rect x="570" y="37" width="3" height="3" fill="#94a3b8"/>
      <rect x="387" y="58" width="3" height="3" fill="#94a3b8"/>
      <rect x="570" y="58" width="3" height="3" fill="#94a3b8"/>
      <text x="480" y="56.5" text-anchor="middle" class="sign-text">SARANSH</text>
    </g>

    <!-- ================= LIVE DELHI WINDOW (LEFT WALL) ================= -->
    <g class="px">
      <rect x="46" y="68" width="182" height="142" fill="#0a0f1c" opacity="0.5"/>
      <rect x="46" y="68" width="182" height="142" fill="#263147"/>
      <rect x="50" y="72" width="174" height="134" fill="#131c2e"/>
    </g>
    <g clip-path="url(#winClip)" class="px">
      <rect x="54" y="76" width="166" height="126" fill="url(#skyGrad)"/>
      ${stars}

      <!-- Moon / Sun -->
      <circle cx="182" cy="100" r="24" fill="url(#moonGlow)"/>
      ${
        env.phase === "night"
          ? `<rect x="174" y="88" width="12" height="3" fill="${p.celestial}"/>
             <rect x="171" y="91" width="9" height="3" fill="${p.celestial}"/>
             <rect x="171" y="94" width="6" height="9" fill="${p.celestial}"/>
             <rect x="171" y="103" width="9" height="3" fill="${p.celestial}"/>
             <rect x="174" y="106" width="12" height="3" fill="${p.celestial}"/>
             <rect x="180" y="103" width="6" height="3" fill="${p.celestial}"/>
             <rect x="180" y="91" width="6" height="3" fill="${p.celestial}"/>`
          : `<rect x="172" y="90" width="18" height="18" fill="${p.celestial}"/>`
      }

      <!-- Far Skyline + Radio Tower -->
      <rect x="54" y="144" width="24" height="58" fill="${p.cityFar}"/>
      <rect x="82" y="132" width="28" height="70" fill="${p.cityFar}"/>
      <rect x="116" y="138" width="24" height="64" fill="${p.cityFar}"/>
      <rect x="144" y="128" width="34" height="74" fill="${p.cityFar}"/>
      <rect x="182" y="138" width="38" height="64" fill="${p.cityFar}"/>
      <rect x="159" y="112" width="2" height="16" fill="${p.cityFar}"/>
      <rect x="158" y="110" width="4" height="4" fill="#ef4444" class="pulse"/>

      <!-- Mid & Near Skyline -->
      <rect x="64" y="154" width="32" height="48" fill="${p.cityMid}"/>
      <rect x="104" y="148" width="34" height="54" fill="${p.cityMid}"/>
      <rect x="150" y="152" width="38" height="50" fill="${p.cityMid}"/>
      <rect x="192" y="156" width="28" height="46" fill="${p.cityMid}"/>
      <rect x="54" y="166" width="44" height="36" fill="${p.cityNear}"/>
      <rect x="122" y="162" width="48" height="40" fill="${p.cityNear}"/>
      <rect x="178" y="168" width="42" height="34" fill="${p.cityNear}"/>

      <!-- Warm Apartment Lights -->
      <rect x="72" y="160" width="4" height="4" fill="${p.winLight1}"/>
      <rect x="84" y="168" width="4" height="4" fill="${p.winLight2}"/>
      <rect x="112" y="156" width="4" height="4" fill="${p.winLight1}"/>
      <rect x="122" y="156" width="4" height="4" fill="${p.winLight2}"/>
      <rect x="160" y="158" width="4" height="4" fill="${p.winLight1}"/>
      <rect x="172" y="164" width="4" height="4" fill="${p.winLight2}"/>
      <rect x="200" y="164" width="4" height="4" fill="${p.winLight1}"/>

      ${env.isSmog ? `<rect x="54" y="122" width="166" height="80" fill="url(#smogGrad)"/>` : ""}
      ${rainDrops}

      <!-- Glass Reflection -->
      <polygon points="54,76 98,76 54,148" fill="#ffffff" opacity="0.04"/>

      <!-- Window Mullions -->
      <rect x="135" y="76" width="4" height="126" fill="#263147"/>
      <rect x="54" y="138" width="166" height="4" fill="#263147"/>

      <!-- Subtle Delhi Telemetry Pill -->
      <rect x="54" y="182" width="166" height="20" fill="#070b14" fill-opacity="0.88"/>
      <text x="61" y="195" class="hud">DEL ${esc(env.timeStr)} · ${env.temp}°C</text>
      <rect x="165" y="189.5" width="5" height="5" fill="${aqiColor}"/>
      <text x="173" y="195" class="hud">${env.aqi}</text>
    </g>
    <!-- Wooden Sill -->
    <rect x="40" y="208" width="194" height="8" fill="#47332a" class="px"/>
    <rect x="40" y="208" width="194" height="2" fill="#63483b" class="px"/>

    <!-- ================= POTTED PIXEL PLANT (LEFT FLOOR) ================= -->
    <g class="px">
      <!-- Shadow -->
      <ellipse cx="137" cy="322" rx="30" ry="6" fill="#18100c" opacity="0.5"/>
      <!-- Stepped Pixel Leaves -->
      <rect x="133" y="236" width="8" height="48" fill="#15803d"/>
      <rect x="129" y="226" width="16" height="10" fill="#22c55e"/>
      <rect x="108" y="242" width="25" height="10" fill="#16a34a"/>
      <rect x="102" y="246" width="12" height="6" fill="#22c55e"/>
      <rect x="141" y="248" width="26" height="10" fill="#22c55e"/>
      <rect x="158" y="252" width="10" height="6" fill="#4ade80"/>
      <rect x="112" y="262" width="21" height="9" fill="#22c55e"/>
      <rect x="141" y="266" width="20" height="8" fill="#16a34a"/>
      <!-- Terracotta Pot -->
      <rect x="114" y="284" width="46" height="8" fill="#c26d35"/>
      <rect x="114" y="284" width="46" height="2" fill="#da884d"/>
      <rect x="118" y="292" width="38" height="28" fill="#9a4e24"/>
      <rect x="120" y="292" width="8" height="28" fill="#b45d2c"/>
      <rect x="148" y="292" width="8" height="28" fill="#7c3b18"/>
    </g>

    <!-- Warm Lamp Light Cone -->
    <polygon points="282,190 232,262 342,262 312,190" fill="url(#lampCone)"/>

    <!-- ================= CENTER WOODEN DESK ================= -->
    <g class="px">
      <!-- Legs -->
      <rect x="262" y="262" width="18" height="62" fill="#3b281f"/>
      <rect x="262" y="262" width="4" height="62" fill="#4e362a"/>
      <rect x="678" y="262" width="18" height="62" fill="#3b281f"/>
      <rect x="678" y="262" width="4" height="62" fill="#4e362a"/>
      <!-- Under-desk cross beam shadow -->
      <rect x="280" y="262" width="398" height="8" fill="#261812"/>
      <!-- Tabletop -->
      <rect x="246" y="246" width="468" height="16" fill="#6b4b38"/>
      <rect x="246" y="246" width="468" height="3" fill="#856048"/>
      <rect x="246" y="259" width="468" height="3" fill="#4a3326"/>
    </g>

    <!-- Desk Lamp (Left of Desk) -->
    <g class="px">
      <rect x="268" y="240" width="30" height="6" fill="#2f3a4f"/>
      <rect x="279" y="210" width="6" height="30" fill="#475569"/>
      <rect x="282" y="190" width="6" height="24" fill="#475569" transform="rotate(28 285 210)"/>
      <polygon points="284,182 312,182 318,194 278,194" fill="#1e293b"/>
      <rect x="286" y="194" width="24" height="3" fill="#fde047"/>
    </g>

    <!-- ================= MAIN RETRO TERMINAL MONITOR ================= -->
    <g class="px">
      <!-- Stand -->
      <rect x="462" y="226" width="36" height="18" fill="#1f293b"/>
      <rect x="434" y="240" width="92" height="6" fill="#334155"/>
      <!-- Bezel -->
      <rect x="330" y="92" width="300" height="136" fill="#1f293b"/>
      <rect x="330" y="92" width="300" height="3" fill="#334155"/>
      <!-- Screen -->
      <rect x="340" y="100" width="280" height="120" fill="#070b12"/>
      <!-- Power LED -->
      <rect x="614" y="223" width="6" height="3" fill="#22c55e" class="pulse"/>
    </g>

    <!-- Scrolling Real Commits -->
    <g clip-path="url(#termClip)">
      <g transform="translate(348, 108)">
        <g class="feed">
          ${feedRows}
        </g>
      </g>
    </g>

    <!-- Subtle Bottom Prompt Inside Monitor -->
    <rect x="340" y="202" width="280" height="18" fill="#0a101c"/>
    <text x="348" y="214" class="term-prompt">$ git log --oneline</text>
    <rect x="460" y="206" width="5" height="9" fill="#4ade80" class="cursor px"/>

    <!-- CRT Scanlines -->
    <rect x="340" y="100" width="280" height="120" fill="url(#scanlines)" pointer-events="none"/>

    <!-- Keyboard on Desk -->
    <g class="px">
      <rect x="410" y="242" width="110" height="4" fill="#334155"/>
      <rect x="416" y="241" width="98" height="2" fill="#475569"/>
      <rect x="536" y="243" width="16" height="3" fill="#334155"/>
    </g>

    <!-- Steaming Ceramic Mug (Right of Desk) -->
    <g class="px">
      <rect x="646" y="224" width="22" height="22" fill="#e7e5e4"/>
      <rect x="646" y="224" width="22" height="4" fill="#cbd5e1"/>
      <rect x="668" y="229" width="7" height="11" fill="none" stroke="#e7e5e4" stroke-width="3"/>
      <rect x="651" y="213" width="3" height="6" fill="#cbd5e1" class="steam"/>
      <rect x="657" y="208" width="3" height="7" fill="#cbd5e1" class="steam" style="animation-delay:0.8s"/>
      <rect x="663" y="214" width="3" height="5" fill="#cbd5e1" class="steam" style="animation-delay:1.5s"/>
    </g>

    <!-- Office Chair Backrest (tucked neatly below monitor so text stays unobstructed) -->
    <g class="px">
      <rect x="476" y="302" width="8" height="26" fill="#1e293b"/>
      <rect x="448" y="326" width="64" height="6" fill="#1e293b"/>
      <rect x="438" y="294" width="84" height="10" fill="#253147"/>
      <rect x="446" y="236" width="68" height="58" fill="#1a2438"/>
      <rect x="446" y="236" width="68" height="3" fill="#2e3e5c"/>
      <rect x="452" y="244" width="56" height="44" fill="#141c2c"/>
    </g>

    <!-- ================= LIVE IST ANALOG CLOCK (TOP RIGHT) ================= -->
    <g>
      <circle cx="${cx}" cy="${cy + 3}" r="31" fill="#090d16" opacity="0.4"/>
      <circle cx="${cx}" cy="${cy}" r="31" fill="#2a3242"/>
      <circle cx="${cx}" cy="${cy}" r="26" fill="#efe9dc"/>
      <!-- 12 / 3 / 6 / 9 ticks -->
      <rect x="${cx - 1.5}" y="${cy - 23}" width="3" height="6" fill="#141923"/>
      <rect x="${cx - 1.5}" y="${cy + 17}" width="3" height="6" fill="#141923"/>
      <rect x="${cx - 23}" y="${cy - 1.5}" width="6" height="3" fill="#141923"/>
      <rect x="${cx + 17}" y="${cy - 1.5}" width="6" height="3" fill="#141923"/>
      <!-- Live IST Hands -->
      <line x1="${cx}" y1="${cy}" x2="${hx}" y2="${hy}" stroke="#141923" stroke-width="3.2" stroke-linecap="square"/>
      <line x1="${cx}" y1="${cy}" x2="${mx}" y2="${my}" stroke="#334155" stroke-width="2" stroke-linecap="square"/>
      <circle cx="${cx}" cy="${cy}" r="3" fill="#ef4444"/>
    </g>

    <!-- ================= FLOATING SHELVES (LANGUAGE BOOKS) ================= -->
    <g class="px">
      <!-- Upper Shelf (dynamic language books) -->
      <rect x="734" y="152" width="160" height="8" fill="#5e4232"/>
      <rect x="734" y="152" width="160" height="2" fill="#7a5743"/>
      <rect x="748" y="160" width="8" height="8" fill="#3a281f"/>
      <rect x="872" y="160" width="8" height="8" fill="#3a281f"/>
      ${shelfBooks}

      <!-- Lower Shelf (trophy + mini pixel art + trailing plant) -->
      <rect x="734" y="216" width="160" height="8" fill="#5e4232"/>
      <rect x="734" y="216" width="160" height="2" fill="#7a5743"/>
      <rect x="748" y="224" width="8" height="8" fill="#3a281f"/>
      <rect x="872" y="224" width="8" height="8" fill="#3a281f"/>

      <!-- Hackathon Trophy -->
      <rect x="756" y="208" width="18" height="8" fill="#334155"/>
      <rect x="762" y="202" width="6" height="6" fill="#eab308"/>
      <rect x="757" y="188" width="16" height="14" fill="#facc15"/>
      <rect x="753" y="191" width="4" height="6" fill="#eab308"/>
      <rect x="773" y="191" width="4" height="6" fill="#eab308"/>

      <!-- Mini Framed Sunset Pixel Art -->
      <rect x="794" y="184" width="38" height="32" fill="#1e293b"/>
      <rect x="798" y="188" width="30" height="24" fill="#0f172a"/>
      <rect x="798" y="202" width="30" height="10" fill="#38bdf8" opacity="0.55"/>
      <rect x="808" y="193" width="8" height="8" fill="#fde047"/>

      <!-- Trailing Mini Succulent -->
      <rect x="854" y="200" width="22" height="16" fill="#475569"/>
      <rect x="856" y="192" width="18" height="8" fill="#16a34a"/>
      <rect x="860" y="186" width="8" height="6" fill="#22c55e"/>
      <rect x="868" y="216" width="5" height="14" fill="#15803d"/>
      <rect x="873" y="226" width="5" height="12" fill="#22c55e"/>
      <rect x="862" y="222" width="5" height="10" fill="#16a34a"/>
    </g>

    <!-- ================= SLEEPING ORANGE PIXEL CAT (RIGHT FLOOR) ================= -->
    <g class="px">
      <ellipse cx="816" cy="326" rx="44" ry="5" fill="#18100c" opacity="0.5"/>
      <g class="cat-tail">
        <rect x="852" y="308" width="10" height="18" fill="#e68a3e"/>
        <rect x="860" y="302" width="8" height="8" fill="#f5a25b"/>
      </g>
      <!-- Body -->
      <rect x="796" y="308" width="58" height="18" fill="#e68a3e"/>
      <rect x="808" y="308" width="10" height="7" fill="#c26323"/>
      <rect x="826" y="308" width="10" height="7" fill="#c26323"/>
      <rect x="842" y="313" width="8" height="7" fill="#c26323"/>
      <!-- Head -->
      <rect x="774" y="298" width="28" height="22" fill="#e68a3e"/>
      <rect x="774" y="290" width="8" height="8" fill="#e68a3e"/>
      <rect x="776" y="292" width="4" height="5" fill="#fda4af"/>
      <rect x="794" y="290" width="8" height="8" fill="#e68a3e"/>
      <rect x="796" y="292" width="4" height="5" fill="#fda4af"/>
      <g class="cat-eye">
        <rect x="780" y="306" width="4" height="4" fill="#141923"/>
        <rect x="794" y="306" width="4" height="4" fill="#141923"/>
      </g>
      <rect x="788" y="311" width="4" height="3" fill="#fda4af"/>
      <!-- Paws -->
      <rect x="778" y="320" width="12" height="6" fill="#ffedd5"/>
      <rect x="796" y="320" width="12" height="6" fill="#ffedd5"/>
    </g>
  </g>

  <!-- Crisp Outer Border -->
  <rect x="0.5" y="0.5" width="959" height="359" rx="12" fill="none" stroke="#1e293b" stroke-width="1"/>
</svg>`;
}

// ==================== FRAME 1: > ABOUT + STATS STRIP (960×268) ====================
function renderAboutSvg({ gh, contribs, env }) {
  // Crisp retro monochrome + accent pixel developer portrait (16×16 centered cleanly)
  const avatarGrid = [
    "...HHHHHHHHHH...",
    "..HHHHHHHHHHHH..",
    ".HHKKKKKKKKKKHH.",
    ".HHKSSSSSSSSKHH.",
    ".HKSGGGGGGGGSKH.",
    ".HKSG.GSGG.GSKH.",
    ".HKSGGGGGGGGSKH.",
    "..KSSSSSSSSSSK..",
    "..KSSSSMMSSSSK..",
    "...KSSSSSSSSK...",
    "....KKDDDDKK....",
    "..HHDDDDDDDDHH..",
    ".HHDDSSDDSSDDHH.",
    ".HHDDDDDDDDDDHH.",
    ".HHDD..DD..DDHH.",
    ".HHDD..DD..DDHH.",
  ];
  const colorMap = {
    H: "#1e293b",
    K: "#334155",
    S: "#f8fafc",
    G: "#0f172a",
    M: "#64748b",
    D: "#334155",
  };
  const cell = 6;
  const pixelAvatar = avatarGrid
    .map((row, r) =>
      [...row]
        .map((ch, c) =>
          colorMap[ch]
            ? `<rect x="${c * cell}" y="${r * cell}" width="${cell}" height="${cell}" fill="${colorMap[ch]}"/>`
            : ""
        )
        .join("")
    )
    .join("");

  const stats = [
    { value: formatCount(contribs.totalContributions), label: "CONTRIBUTIONS" },
    { value: formatCount(gh.totalPRs), label: "PULL REQS" },
    { value: formatCount(gh.publicRepos), label: "REPOSITORIES" },
    { value: `${contribs.bestStreak}D`, label: "BEST STREAK" },
  ];

  const statCols = stats
    .map((s, i) => {
      const cx = 120 + i * 240;
      const divider =
        i > 0 ? `<rect x="${i * 240}" y="206" width="1" height="46" fill="#1e293b"/>` : "";
      return `
        ${divider}
        <text x="${cx}" y="230" text-anchor="middle" class="stat-val">${esc(s.value)}</text>
        <text x="${cx}" y="248" text-anchor="middle" class="stat-lbl">${esc(s.label)}</text>
      `;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 268" width="960" height="268" role="img" aria-label="About Saransh Verma and live GitHub stats">
  <style>
    .eyebrow { font: 700 13px ${MONO_FONT}; fill: #4ade80; letter-spacing: 1.5px; }
    .eyebrow-dim { font: 600 10.5px ${MONO_FONT}; fill: #64748b; letter-spacing: 0.6px; }
    .name { font: 800 30px ${SANS_FONT}; fill: #f8fafc; letter-spacing: -0.5px; }
    .role { font: 600 14px ${SANS_FONT}; fill: #cbd5e1; }
    .bio { font: 400 13px ${SANS_FONT}; fill: #94a3b8; }
    .meta { font: 500 11px ${MONO_FONT}; fill: #64748b; }
    .stat-val { font: 800 28px ${MONO_FONT}; fill: #f8fafc; letter-spacing: 0.5px; }
    .stat-lbl { font: 600 10.5px ${MONO_FONT}; fill: #64748b; letter-spacing: 1.6px; }
    .px { shape-rendering: crispEdges; }
  </style>

  <!-- Outer Card -->
  <rect x="0.5" y="0.5" width="959" height="267" rx="12" fill="#0d1117" stroke="#1e293b" stroke-width="1"/>

  <!-- Eyebrow -->
  <text x="32" y="34" class="eyebrow">&gt; ABOUT</text>
  <text x="928" y="33" text-anchor="end" class="eyebrow-dim">NEW DELHI · ${esc(env.timeStr)} IST</text>

  <!-- Intro Copy -->
  <text x="32" y="76" class="name">Saransh Verma</text>
  <text x="32" y="102" class="role">Full-Stack &amp; AI Engineer · B.Tech ICE @ NSUT &apos;28 · VP, The Debugging Society</text>
  <text x="32" y="128" class="bio">Building shipped apps &amp; AI systems people actually use — Attendr (1,250+ students) &amp; DSABuddy (1,000+ users).</text>
  <text x="32" y="148" class="bio">Stack: Node.js · PostgreSQL · Redis · GraphQL · TypeScript · LangChain &amp; RAG</text>
  <text x="32" y="176" class="meta">India · ${esc(gh.followers)} followers · ${esc(gh.publicRepos)} repos · ${esc(gh.totalStars)} stars · SIH &apos;25 · Adobe Express Finalist</text>

  <!-- Framed Pixel Portrait (Right) -->
  <g class="px">
    <rect x="794" y="46" width="132" height="132" fill="#efe9dc"/>
    <rect x="798" y="50" width="124" height="124" fill="#141923"/>
    <rect x="802" y="54" width="116" height="116" fill="#e2e8f0"/>
    <g transform="translate(812, 64)">
      ${pixelAvatar}
    </g>
    <!-- Crisp inner frame -->
    <rect x="802" y="54" width="116" height="116" fill="none" stroke="#94a3b8" stroke-width="2"/>
  </g>

  <!-- Divider + 4-Column Stats Bar -->
  <rect x="0" y="194" width="960" height="1" fill="#1e293b"/>
  ${statCols}
</svg>`;
}

// ==================== FRAME 2: > PROJECTS (960×294) ====================
function renderProjectsSvg({ attendr, dsabuddy }) {
  const cards = [
    {
      x: 28,
      y: 52,
      name: "Attendr",
      line1: "Student app for NSUT: attendance, timetables,",
      line2: "academic calendar & notices hosted on AWS.",
      leftTag: "1,250+ users",
      leftDot: "#38bdf8",
      rightTag: attendr.ok ? `attendr.dev · ${attendr.code} · ${attendr.ms}ms` : "attendr.dev · offline",
      rightColor: attendr.ok ? "#4ade80" : "#ef4444",
      tileBg: "#17253a",
      tileBorder: "#38bdf8",
      icon: `
        <rect x="10" y="12" width="36" height="34" fill="#38bdf8"/>
        <rect x="14" y="20" width="28" height="22" fill="#0f172a"/>
        <rect x="16" y="7" width="6" height="8" fill="#7dd3fc"/>
        <rect x="34" y="7" width="6" height="8" fill="#7dd3fc"/>
        <rect x="18" y="24" width="6" height="6" fill="#fde047"/>
        <rect x="27" y="24" width="6" height="6" fill="#38bdf8"/>
        <rect x="36" y="24" width="4" height="6" fill="#475569"/>
        <rect x="18" y="33" width="6" height="6" fill="#4ade80"/>
        <rect x="27" y="33" width="13" height="6" fill="#475569"/>
      `,
    },
    {
      x: 488,
      y: 52,
      name: "DSABuddy",
      line1: "CP platform with GraphQL scoring, PostgreSQL",
      line2: "& Redis sorted-set live leaderboard rankings.",
      leftTag: "1,000+ users",
      leftDot: "#818cf8",
      rightTag: dsabuddy.ok ? `dsabuddy.com · ${dsabuddy.code} · ${dsabuddy.ms}ms` : "dsabuddy.com · offline",
      rightColor: dsabuddy.ok ? "#4ade80" : "#ef4444",
      tileBg: "#1a1f3d",
      tileBorder: "#818cf8",
      icon: `
        <rect x="12" y="30" width="9" height="16" fill="#6366f1"/>
        <rect x="24" y="16" width="9" height="30" fill="#fde047"/>
        <rect x="36" y="24" width="9" height="22" fill="#38bdf8"/>
        <rect x="25" y="10" width="7" height="5" fill="#facc15"/>
        <rect x="8" y="46" width="40" height="3" fill="#334155"/>
      `,
    },
    {
      x: 28,
      y: 156,
      name: "Wajah",
      line1: "AI agent for Delhi pollution hotspots: detects",
      line2: "spikes, explains causes & verifies each fix.",
      leftTag: "AWS · Hackathon",
      leftDot: "#f59e0b",
      rightTag: "TypeScript",
      rightDot: "#3178c6",
      rightColor: "#94a3b8",
      tileBg: "#261f14",
      tileBorder: "#f59e0b",
      icon: `
        <rect x="12" y="18" width="22" height="5" fill="#fbbf24"/>
        <rect x="36" y="18" width="8" height="5" fill="#f59e0b"/>
        <rect x="16" y="27" width="28" height="5" fill="#f59e0b"/>
        <rect x="10" y="36" width="16" height="5" fill="#4ade80"/>
        <rect x="28" y="36" width="16" height="5" fill="#22c55e"/>
        <rect x="22" y="10" width="5" height="5" fill="#ef4444"/>
      `,
    },
    {
      x: 488,
      y: 156,
      name: "PrepStack",
      line1: "Turns PDF, DOCX & images into question papers",
      line2: "and answer keys using Gemini, BullMQ & Socket.io.",
      leftTag: "BullMQ · Gemini",
      leftDot: "#a78bfa",
      rightTag: "TypeScript",
      rightDot: "#3178c6",
      rightColor: "#94a3b8",
      tileBg: "#1e1a36",
      tileBorder: "#a78bfa",
      icon: `
        <rect x="13" y="10" width="26" height="36" fill="#e2e8f0"/>
        <rect x="17" y="16" width="18" height="3" fill="#475569"/>
        <rect x="17" y="22" width="14" height="3" fill="#64748b"/>
        <rect x="17" y="28" width="18" height="3" fill="#64748b"/>
        <rect x="17" y="34" width="11" height="3" fill="#64748b"/>
        <rect x="34" y="30" width="12" height="12" fill="#a78bfa"/>
        <rect x="38" y="26" width="4" height="20" fill="#c4b5fd"/>
        <rect x="30" y="34" width="20" height="4" fill="#c4b5fd"/>
      `,
    },
  ];

  const cardMarkup = cards
    .map(
      (c) => `
    <g>
      <rect x="${c.x}" y="${c.y}" width="444" height="90" rx="8" fill="#111827" stroke="#1e293b" stroke-width="1"/>
      <!-- Pixel Icon Tile -->
      <g class="px" transform="translate(${c.x + 14}, ${c.y + 17})">
        <rect width="56" height="56" rx="6" fill="${c.tileBg}" stroke="${c.tileBorder}" stroke-opacity="0.45" stroke-width="1"/>
        ${c.icon}
      </g>
      <!-- Copy -->
      <text x="${c.x + 84}" y="${c.y + 26}" class="card-title">${esc(c.name)}</text>
      <text x="${c.x + 84}" y="${c.y + 44}" class="card-desc">${esc(c.line1)}</text>
      <text x="${c.x + 84}" y="${c.y + 59}" class="card-desc">${esc(c.line2)}</text>
      <!-- Meta Row -->
      <rect x="${c.x + 84}" y="${c.y + 70}" width="6" height="6" rx="1" fill="${c.leftDot}" class="px"/>
      <text x="${c.x + 95}" y="${c.y + 76.5}" class="card-meta">${esc(c.leftTag)}</text>
      ${
        c.rightDot
          ? `<rect x="${c.x + 361}" y="${c.y + 70}" width="7" height="7" rx="1" fill="${c.rightDot}" class="px"/>`
          : ""
      }
      <text x="${c.x + 428}" y="${c.y + 76.5}" text-anchor="end" font-family="${MONO_FONT}" font-size="9.5" font-weight="600" fill="${c.rightColor}">${esc(c.rightTag)}</text>
    </g>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 294" width="960" height="294" role="img" aria-label="Featured projects: Attendr, DSABuddy, Wajah, PrepStack, Epsilon, SafenGo">
  <style>
    .eyebrow { font: 700 13px ${MONO_FONT}; fill: #4ade80; letter-spacing: 1.5px; }
    .eyebrow-dim { font: 600 10.5px ${MONO_FONT}; fill: #64748b; letter-spacing: 0.6px; }
    .card-title { font: 700 14.5px ${SANS_FONT}; fill: #f8fafc; }
    .card-desc { font: 400 11px ${SANS_FONT}; fill: #94a3b8; }
    .card-meta { font: 600 10px ${MONO_FONT}; fill: #cbd5e1; }
    .footer-dim { font: 500 11px ${MONO_FONT}; fill: #64748b; }
    .footer-hi { font: 700 11px ${MONO_FONT}; fill: #cbd5e1; }
    .px { shape-rendering: crispEdges; }
  </style>

  <!-- Outer Card -->
  <rect x="0.5" y="0.5" width="959" height="293" rx="12" fill="#0d1117" stroke="#1e293b" stroke-width="1"/>

  <!-- Eyebrow -->
  <text x="32" y="34" class="eyebrow">&gt; PROJECTS</text>
  <text x="928" y="33" text-anchor="end" class="eyebrow-dim">SHIPPED &amp; LIVE</text>

  ${cardMarkup}

  <!-- Subtle Additional Shipped Highlights -->
  <rect x="28" y="258" width="904" height="1" fill="#1e293b"/>
  <text x="32" y="278" class="footer-dim">Also shipped:  <tspan class="footer-hi">Epsilon</tspan> (Adobe Express Add-on Grand Finalist)  ·  <tspan class="footer-hi">SafenGo</tspan> (Smart India Hackathon 2025 Semifinalist)</text>
</svg>`;
}

// ==================== FRAME 3: > ACTIVITY HEATMAP + STREAKS (960×214) ====================
function renderActivitySvg({ contribs }) {
  const palette = ["#141d2e", "#0e4429", "#006d32", "#26a641", "#39d353"];
  const WEEKS_TO_SHOW = 36;
  const CELL = 14;
  const GAP = 4;
  const PITCH = CELL + GAP;

  // Group days into Sunday-start weeks
  const weeks = [];
  let currentWeek = new Array(7).fill(null);
  for (const d of contribs.days) {
    const dow = new Date(`${d.date}T00:00:00Z`).getUTCDay();
    if (dow === 0 && currentWeek.some((x) => x !== null)) {
      weeks.push(currentWeek);
      currentWeek = new Array(7).fill(null);
    }
    currentWeek[dow] = d;
  }
  if (currentWeek.some((x) => x !== null)) weeks.push(currentWeek);

  const visibleWeeks = weeks.slice(-WEEKS_TO_SHOW);
  // Pad left if fewer than 36 weeks available (e.g. offline fallback)
  while (visibleWeeks.length < WEEKS_TO_SHOW) {
    visibleWeeks.unshift(new Array(7).fill({ level: 0 }));
  }

  const gridCells = visibleWeeks
    .map((week, col) =>
      week
        .map((day, row) => {
          if (!day) return "";
          const x = 32 + col * PITCH;
          const y = 54 + row * PITCH;
          const fill = palette[Math.min(4, Math.max(0, day.level || 0))];
          return `<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" rx="2" fill="${fill}"/>`;
        })
        .join("")
    )
    .join("");

  const legend = palette
    .map(
      (fill, i) =>
        `<rect x="${580 + i * 14}" y="189" width="10" height="10" rx="1.5" fill="${fill}"/>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 214" width="960" height="214" role="img" aria-label="GitHub contribution activity heatmap and streaks">
  <style>
    .eyebrow { font: 700 13px ${MONO_FONT}; fill: #4ade80; letter-spacing: 1.5px; }
    .eyebrow-dim { font: 600 10.5px ${MONO_FONT}; fill: #64748b; letter-spacing: 0.6px; }
    .legend { font: 500 9.5px ${MONO_FONT}; fill: #64748b; }
    .m-lbl { font: 600 10px ${MONO_FONT}; fill: #64748b; letter-spacing: 1.4px; }
    .m-val { font: 800 22px ${MONO_FONT}; fill: #f8fafc; }
    .m-val-hi { font: 800 24px ${MONO_FONT}; fill: #4ade80; }
    .px { shape-rendering: crispEdges; }
  </style>

  <!-- Outer Card -->
  <rect x="0.5" y="0.5" width="959" height="213" rx="12" fill="#0d1117" stroke="#1e293b" stroke-width="1"/>

  <!-- Eyebrow -->
  <text x="32" y="34" class="eyebrow">&gt; ACTIVITY</text>
  <text x="928" y="33" text-anchor="end" class="eyebrow-dim">LAST 36 WEEKS · LIVE</text>

  <!-- Pixel Contribution Grid -->
  <g class="px">
    ${gridCells}
  </g>

  <!-- Legend -->
  <text x="572" y="197.5" text-anchor="end" class="legend">Less</text>
  <g class="px">${legend}</g>
  <text x="676" y="197.5" text-anchor="end" class="legend">More</text>

  <!-- Vertical Divider -->
  <rect x="716" y="54" width="1" height="124" fill="#1e293b"/>

  <!-- Stacked Streak Metrics -->
  <text x="748" y="68" class="m-lbl">CURRENT STREAK</text>
  <text x="748" y="92" class="m-val">${esc(contribs.currentStreak)} days</text>

  <text x="748" y="118" class="m-lbl">BEST STREAK</text>
  <text x="748" y="142" class="m-val">${esc(contribs.bestStreak)} days</text>

  <text x="748" y="168" class="m-lbl">THIS YEAR</text>
  <text x="748" y="194" class="m-val-hi">${esc(formatCount(contribs.totalContributions))}</text>
</svg>`;
}

async function main() {
  const [gh, contribs, env, attendr, dsabuddy] = await Promise.all([
    fetchGitHubData(),
    fetchContributions(),
    fetchDelhiEnvironment(),
    pingService("attendr.dev", "https://attendr.dev"),
    pingService("dsabuddy.com", "https://dsabuddy.com"),
  ]);

  mkdirSync("dist", { recursive: true });
  writeFileSync("dist/desk.svg", renderDeskSvg({ commits: gh.commits, languages: gh.languages, env }), "utf8");
  writeFileSync("dist/about.svg", renderAboutSvg({ gh, contribs, env }), "utf8");
  writeFileSync("dist/projects.svg", renderProjectsSvg({ attendr, dsabuddy }), "utf8");
  writeFileSync("dist/activity.svg", renderActivitySvg({ contribs }), "utf8");

  console.log("Generated 4 SVG frames in dist/", {
    commits: gh.commits.map((c) => `${c.repo}: ${c.msg}`),
    languages: gh.languages.map((l) => `${l.name} (${l.count})`),
    contribs: {
      total: contribs.totalContributions,
      currentStreak: contribs.currentStreak,
      bestStreak: contribs.bestStreak,
      days: contribs.days.length,
    },
    env: { phase: env.phase, timeStr: env.timeStr, temp: env.temp, aqi: env.aqi },
    services: [attendr, dsabuddy],
  });
}

main();
