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

const truncate = (str, max = 38) =>
  str.length > max ? `${str.slice(0, max - 1)}…` : str;

function timeAgo(isoDate) {
  const sec = Math.max(1, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (sec < 3600) return `${Math.max(1, Math.floor(sec / 60))}m`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h`;
  if (sec < 2592000) return `${Math.floor(sec / 86400)}d`;
  return `${Math.floor(sec / 2592000)}mo`;
}

// 1. Live GitHub Commits (pulls real commits directly from your recently pushed public repos)
async function fetchRecentCommits() {
  const headers = {
    Accept: "application/vnd.github+json",
    "User-Agent": "saransh-readme-engine",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  try {
    const reposRes = await fetch(
      `https://api.github.com/users/${USERNAME}/repos?sort=pushed&per_page=8&type=owner`,
      { headers, signal: AbortSignal.timeout(6000) }
    );
    if (!reposRes.ok) throw new Error(`Repos HTTP ${reposRes.status}`);
    const repos = await reposRes.json();

    const targets = repos
      .filter((r) => !r.fork && r.name.toLowerCase() !== USERNAME.toLowerCase())
      .slice(0, 5);

    const commitLists = await Promise.all(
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
              repo: truncate(repo.name, 16),
              msg: truncate(c.commit.message.split("\n")[0].trim(), 38),
              date: c.commit.author?.date || c.commit.committer?.date || new Date().toISOString(),
            }));
        } catch {
          return [];
        }
      })
    );

    const merged = commitLists
      .flat()
      .sort((a, b) => new Date(b.date) - new Date(a.date))
      .slice(0, 6)
      .map((c) => ({ ...c, ago: timeAgo(c.date) }));

    if (merged.length > 0) return merged;
  } catch (err) {
    console.warn("GitHub commit fetch error:", err.message);
  }

  return [
    { sha: "offline", repo: "github-api", msg: "waiting for next sync...", ago: "now" },
  ];
}

// 2. Live Delhi Weather + AQI (IST)
async function fetchDelhiEnvironment() {
  const istNow = new Date(
    new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  );
  const hour = istNow.getHours();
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

  return { phase, temp, aqi, isRain, isSmog, timeStr };
}

// 3. Live Service Health Pings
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

// 4. Expanded 960x440 Lo-Fi Retro Room + Integrated Intro SVG
function renderDeskSvg({ commits, env, services }) {
  const palettes = {
    night: {
      skyTop: "#080d1a",
      skyMid: "#131d36",
      skyBot: "#1f2947",
      celestial: "#f1f5f9",
      celestialGlow: "#93c5fd",
      cityFar: "#141e33",
      cityMid: "#0f172a",
      cityNear: "#090f1d",
      winLight1: "#fde047",
      winLight2: "#fb923c",
    },
    golden: {
      skyTop: "#1f1235",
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
  const aqiColor =
    env.aqi >= 300 ? "#ef4444" : env.aqi >= 150 ? "#f59e0b" : "#22c55e";

  // Seamless commit loop
  const rowHeight = 29;
  const feed = [...commits, ...commits];
  const feedRows = feed
    .map((c, i) => {
      const y = i * rowHeight;
      return `
        <g transform="translate(0, ${y})">
          <text x="0" y="10" class="term-prompt">$</text>
          <text x="11" y="10" class="term-repo">${esc(c.repo)}</text>
          <text x="140" y="10" class="term-sha">${esc(c.sha)}</text>
          <text x="336" y="10" text-anchor="end" class="term-ago">${esc(c.ago)}</text>
          <text x="0" y="23" class="term-msg">› ${esc(c.msg)}</text>
        </g>`;
    })
    .join("");

  const scrollDistance = commits.length * rowHeight;

  const stars =
    env.phase === "night"
      ? [
          [48, 138],
          [74, 152],
          [108, 136],
          [144, 146],
          [178, 140],
          [238, 154],
          [62, 168],
          [160, 164],
          [124, 158],
        ]
          .map(
            ([x, y], i) =>
              `<rect x="${x}" y="${y}" width="2" height="2" fill="#f8fafc" class="twinkle" style="animation-delay:${i * 0.4}s"/>`
          )
          .join("")
      : "";

  const rainDrops = env.isRain
    ? Array.from({ length: 18 }, (_, i) => {
        const x = 42 + i * 12;
        const delay = (i % 6) * 0.18;
        return `<rect x="${x}" y="128" width="1.5" height="9" fill="#93c5fd" opacity="0.75" class="rain" style="animation-delay:${delay}s"/>`;
      }).join("")
    : "";

  const serviceRows = services
    .map((s, i) => {
      const y = 196 + i * 24;
      const dot = s.ok ? "#22c55e" : "#ef4444";
      const label = s.ok ? `${s.code} · ${s.ms}ms` : "OFFLINE";
      return `
        <rect x="702" y="${y - 7}" width="5" height="5" fill="${dot}" class="pulse px"/>
        <text x="713" y="${y - 2}" class="side-name">${esc(s.name)}</text>
        <text x="898" y="${y - 2}" text-anchor="end" class="side-meta">${esc(label)}</text>
      `;
    })
    .join("");

  // 65% Mechanical keyboard keycap rows
  const keyRow1 = Array.from({ length: 15 }, (_, i) => {
    const fill = i === 0 ? "#f97316" : "#334155";
    return `<rect x="${342 + i * 14.5}" y="368" width="11.5" height="6.5" rx="1" fill="${fill}"/>`;
  }).join("");
  const keyRow2 = Array.from({ length: 14 }, (_, i) => {
    const fill = i === 13 ? "#38bdf8" : "#293548";
    return `<rect x="${346 + i * 14.5}" y="377" width="11.5" height="6.5" rx="1" fill="${fill}"/>`;
  }).join("");
  const keyRow3 = Array.from({ length: 13 }, (_, i) => {
    return `<rect x="${350 + i * 14.5}" y="386" width="11.5" height="6.5" rx="1" fill="#293548"/>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 440" width="960" height="440" role="img" aria-label="Saransh Verma — Full-Stack &amp; AI Engineer live retro desk">
  <defs>
    <linearGradient id="wallGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#111827"/>
      <stop offset="100%" stop-color="#0b101b"/>
    </linearGradient>

    <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.skyTop}"/>
      <stop offset="55%" stop-color="${p.skyMid}"/>
      <stop offset="100%" stop-color="${p.skyBot}"/>
    </linearGradient>

    <linearGradient id="smogGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d97706" stop-opacity="0"/>
      <stop offset="100%" stop-color="#b45309" stop-opacity="0.34"/>
    </linearGradient>

    <linearGradient id="accentLine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="55%" stop-color="#818cf8" stop-opacity="0.6"/>
      <stop offset="100%" stop-color="#818cf8" stop-opacity="0"/>
    </linearGradient>

    <radialGradient id="monitorGlow" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.22"/>
      <stop offset="60%" stop-color="#6366f1" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#0b101b" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="lampCone" cx="35%" cy="12%" r="78%">
      <stop offset="0%" stop-color="#fbbf24" stop-opacity="0.36"/>
      <stop offset="55%" stop-color="#f59e0b" stop-opacity="0.1"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="moonGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${p.celestialGlow}" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="${p.celestialGlow}" stop-opacity="0"/>
    </radialGradient>

    <pattern id="scanlines" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#000000" fill-opacity="0.14"/>
    </pattern>

    <clipPath id="winClip">
      <rect x="36" y="128" width="222" height="154"/>
    </clipPath>

    <clipPath id="termClip">
      <rect x="306" y="162" width="346" height="146"/>
    </clipPath>
  </defs>

  <style>
    .px { shape-rendering: crispEdges; }
    .intro-name { font: 800 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif; fill: #f8fafc; letter-spacing: -0.4px; }
    .intro-pill { font: 700 9.5px 'Fira Code', 'JetBrains Mono', monospace; fill: #7dd3fc; letter-spacing: 0.7px; }
    .intro-sub { font: 500 12.5px -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, sans-serif; fill: #94a3b8; }
    .intro-stack { font: 600 10.5px 'Fira Code', 'JetBrains Mono', monospace; fill: #64748b; }
    .intro-hl { fill: #cbd5e1; }

    .term-hdr { font: 700 10px 'Fira Code', 'JetBrains Mono', monospace; fill: #7dd3fc; }
    .term-branch { font: 600 9px 'Fira Code', monospace; fill: #64748b; }
    .term-prompt { font: 700 9.5px 'Fira Code', monospace; fill: #38bdf8; }
    .term-repo { font: 700 9.5px 'Fira Code', monospace; fill: #4ade80; }
    .term-sha { font: 600 9px 'Fira Code', monospace; fill: #fbbf24; }
    .term-ago { font: 600 8.5px 'Fira Code', monospace; fill: #64748b; }
    .term-msg { font: 500 9.5px 'Fira Code', monospace; fill: #e2e8f0; }

    .hud { font: 700 9px 'Fira Code', monospace; fill: #e2e8f0; }
    .side-hdr { font: 700 8.5px 'Fira Code', monospace; fill: #64748b; letter-spacing: 0.8px; }
    .side-name { font: 700 9.5px 'Fira Code', monospace; fill: #e2e8f0; }
    .side-meta { font: 600 8.5px 'Fira Code', monospace; fill: #94a3b8; }
    .side-val { font: 700 10.5px 'Fira Code', monospace; fill: #f8fafc; }

    @keyframes scrollFeed {
      0% { transform: translateY(0px); }
      100% { transform: translateY(-${scrollDistance}px); }
    }
    .feed { animation: scrollFeed ${Math.max(15, commits.length * 3.2)}s linear infinite; }

    @keyframes blink { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0; } }
    .cursor { animation: blink 1s steps(1) infinite; }

    @keyframes catBlink { 0%, 92%, 100% { transform: scaleY(1); } 95% { transform: scaleY(0.1); } }
    .cat-eye { transform-origin: 170px 330px; animation: catBlink 4.2s infinite; }

    @keyframes tailSway {
      0%, 100% { transform: rotate(0deg); }
      50% { transform: rotate(10deg); }
    }
    .cat-tail { transform-origin: 216px 340px; animation: tailSway 3s ease-in-out infinite; }

    @keyframes steamRise {
      0% { transform: translateY(0px); opacity: 0.65; }
      100% { transform: translateY(-16px); opacity: 0; }
    }
    .steam { animation: steamRise 2.6s ease-out infinite; }

    @keyframes rainFall {
      0% { transform: translate(0, 0); opacity: 0; }
      20% { opacity: 0.85; }
      100% { transform: translate(-20px, 140px); opacity: 0; }
    }
    .rain { animation: rainFall 1.05s linear infinite; }

    @keyframes twinkle { 0%, 100% { opacity: 0.2; } 50% { opacity: 1; } }
    .twinkle { animation: twinkle 2.8s ease-in-out infinite; }

    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
    .pulse { animation: pulse 2s ease-in-out infinite; }
  </style>

  <!-- Outer GitHub-Dark Frame -->
  <rect width="960" height="440" rx="14" fill="#0d1117" stroke="#1e293b" stroke-width="1"/>

  <!-- Room Wall Background + Subtle Architectural Seams -->
  <rect x="12" y="12" width="936" height="336" rx="8" fill="url(#wallGrad)"/>
  <g opacity="0.22" class="px">
    <rect x="278" y="108" width="2" height="240" fill="#1e293b"/>
    <rect x="676" y="108" width="2" height="240" fill="#1e293b"/>
    <rect x="12" y="106" width="936" height="1" fill="#1e293b"/>
  </g>

  <!-- ================= INTEGRATED WALL INTRO HEADER (TOP LEFT) ================= -->
  <g>
    <text x="32" y="48" class="intro-name">Saransh Verma</text>
    <rect x="220" y="31" width="176" height="20" rx="10" fill="#0c4a6e" fill-opacity="0.45" stroke="#38bdf8" stroke-opacity="0.4" stroke-width="1"/>
    <circle cx="233" cy="41" r="3" fill="#38bdf8" class="pulse"/>
    <text x="242" y="44" class="intro-pill">FULL-STACK &amp; AI ENG</text>

    <text x="32" y="70" class="intro-sub">B.Tech ICE @ NSUT '28  ·  VP, The Debugging Society  ·  I build things people actually use</text>
    <text x="32" y="90" class="intro-stack">
      <tspan class="intro-hl">Backend &amp; AI:</tspan> Node.js · PostgreSQL · Redis · GraphQL · TypeScript · LangChain &amp; RAG
    </text>
    <rect x="32" y="102" width="460" height="2" fill="url(#accentLine)"/>
  </g>

  <!-- ================= FLOATING WALL SHELF (TOP RIGHT) ================= -->
  <g class="px">
    <rect x="668" y="84" width="248" height="7" fill="#3b2f2f"/>
    <rect x="668" y="84" width="248" height="2" fill="#524141"/>
    <!-- Subtle Under-Shelf LED Glow -->
    <rect x="674" y="91" width="236" height="2" fill="#38bdf8" opacity="0.25"/>

    <!-- Pixel Books -->
    <rect x="680" y="60" width="9" height="24" fill="#6366f1"/>
    <rect x="690" y="64" width="8" height="20" fill="#e11d48"/>
    <rect x="699" y="56" width="10" height="28" fill="#0ea5e9"/>
    <rect x="710" y="66" width="8" height="18" fill="#f59e0b"/>
    <rect x="720" y="62" width="9" height="22" fill="#10b981"/>

    <!-- Mini Framed Pixel Art -->
    <rect x="752" y="52" width="32" height="28" fill="#1e293b"/>
    <rect x="756" y="56" width="24" height="20" fill="#0f172a"/>
    <rect x="760" y="68" width="16" height="8" fill="#38bdf8" opacity="0.5"/>
    <rect x="768" y="60" width="6" height="6" fill="#fde047"/>

    <!-- Mini Hackathon Trophy -->
    <rect x="808" y="78" width="14" height="6" fill="#334155"/>
    <rect x="813" y="74" width="4" height="4" fill="#fbbf24"/>
    <rect x="809" y="64" width="12" height="10" fill="#facc15"/>

    <!-- Hanging Shelf Plant -->
    <rect x="872" y="68" width="18" height="16" fill="#475569"/>
    <rect x="874" y="61" width="14" height="7" fill="#16a34a"/>
    <rect x="878" y="56" width="6" height="5" fill="#22c55e"/>
    <rect x="886" y="84" width="4" height="16" fill="#15803d"/>
    <rect x="890" y="94" width="4" height="14" fill="#22c55e"/>
    <rect x="880" y="91" width="4" height="12" fill="#16a34a"/>
    <rect x="886" y="106" width="4" height="10" fill="#15803d"/>
  </g>

  <!-- Ambient Monitor Backlight Glow -->
  <ellipse cx="480" cy="228" rx="250" ry="125" fill="url(#monitorGlow)"/>

  <!-- Warm Desk Lamp Light Cone (cast onto wall & desk) -->
  <polygon points="82,300 22,386 244,386 126,300" fill="url(#lampCone)"/>

  <!-- ================= PANORAMIC WINDOW (LIVE DELHI SKYLINE) ================= -->
  <rect x="28" y="120" width="238" height="170" rx="3" fill="#1e293b"/>
  <rect x="32" y="124" width="230" height="162" fill="#0f172a" class="px"/>

  <g clip-path="url(#winClip)" class="px">
    <rect x="36" y="128" width="222" height="154" fill="url(#skyGrad)"/>
    ${stars}

    <!-- Moon / Sun + Glow -->
    <circle cx="216" cy="150" r="26" fill="url(#moonGlow)"/>
    <rect x="208" y="142" width="16" height="16" fill="${p.celestial}"/>
    ${env.phase === "night" ? `<rect x="214" y="142" width="10" height="10" fill="${p.skyTop}"/>` : ""}

    <!-- Far Skyline -->
    <rect x="36" y="206" width="28" height="76" fill="${p.cityFar}"/>
    <rect x="70" y="192" width="32" height="90" fill="${p.cityFar}"/>
    <rect x="110" y="200" width="26" height="82" fill="${p.cityFar}"/>
    <rect x="144" y="186" width="38" height="96" fill="${p.cityFar}"/>
    <rect x="192" y="196" width="66" height="86" fill="${p.cityFar}"/>

    <!-- Radio Tower + Blinking Aviation LED -->
    <rect x="162" y="166" width="2" height="20" fill="${p.cityFar}"/>
    <rect x="161" y="164" width="4" height="4" fill="#ef4444" class="pulse"/>

    <!-- Mid Skyline -->
    <rect x="44" y="218" width="36" height="64" fill="${p.cityMid}"/>
    <rect x="88" y="210" width="42" height="72" fill="${p.cityMid}"/>
    <rect x="138" y="222" width="34" height="60" fill="${p.cityMid}"/>
    <rect x="180" y="212" width="44" height="70" fill="${p.cityMid}"/>
    <rect x="228" y="220" width="30" height="62" fill="${p.cityMid}"/>

    <!-- Foreground Silhouette -->
    <rect x="36" y="240" width="48" height="42" fill="${p.cityNear}"/>
    <rect x="104" y="234" width="54" height="48" fill="${p.cityNear}"/>
    <rect x="174" y="238" width="84" height="44" fill="${p.cityNear}"/>

    <!-- Warm Glowing Apartment Windows -->
    <rect x="52" y="226" width="4" height="4" fill="${p.winLight1}"/>
    <rect x="64" y="234" width="4" height="4" fill="${p.winLight2}"/>
    <rect x="98" y="220" width="4" height="4" fill="${p.winLight1}"/>
    <rect x="108" y="220" width="4" height="4" fill="${p.winLight1}"/>
    <rect x="116" y="242" width="4" height="4" fill="${p.winLight2}"/>
    <rect x="130" y="248" width="4" height="4" fill="${p.winLight1}"/>
    <rect x="190" y="222" width="4" height="4" fill="${p.winLight2}"/>
    <rect x="204" y="230" width="4" height="4" fill="${p.winLight1}"/>
    <rect x="236" y="230" width="4" height="4" fill="${p.winLight1}"/>

    ${env.isSmog ? `<rect x="36" y="172" width="222" height="110" fill="url(#smogGrad)"/>` : ""}
    ${rainDrops}

    <!-- Subtle Glass Reflection -->
    <polygon points="36,128 90,128 36,216" fill="#ffffff" opacity="0.04"/>
    <polygon points="108,128 128,128 36,272 36,244" fill="#ffffff" opacity="0.03"/>

    <!-- Window Mullions -->
    <rect x="145" y="128" width="4" height="154" fill="#1e293b"/>
    <rect x="36" y="200" width="222" height="4" fill="#1e293b"/>

    <!-- Integrated Delhi Telemetry HUD -->
    <rect x="36" y="261" width="222" height="21" fill="#090d16" fill-opacity="0.86"/>
    <text x="45" y="275" class="hud">DEL ${env.timeStr} IST · ${env.temp}°C</text>
    <rect x="192" y="269" width="5" height="5" fill="${aqiColor}"/>
    <text x="201" y="275" class="hud">AQI ${env.aqi}</text>
  </g>

  <!-- Windowsill + Tiny Succulent -->
  <rect x="22" y="288" width="250" height="8" rx="1" fill="#334155"/>
  <rect x="22" y="288" width="250" height="2" fill="#475569"/>
  <g class="px">
    <rect x="230" y="278" width="14" height="10" fill="#b45309"/>
    <rect x="228" y="276" width="18" height="3" fill="#d97706"/>
    <rect x="234" y="268" width="6" height="8" fill="#15803d"/>
    <rect x="231" y="271" width="4" height="5" fill="#22c55e"/>
    <rect x="239" y="270" width="4" height="6" fill="#22c55e"/>
  </g>

  <!-- ================= MAIN WIDE TERMINAL MONITOR ================= -->
  <rect x="292" y="126" width="374" height="198" rx="6" fill="#1e293b" stroke="#334155" stroke-width="1"/>
  <rect x="300" y="134" width="358" height="176" rx="3" fill="#070b12"/>

  <!-- Top Terminal Bar -->
  <rect x="300" y="134" width="358" height="20" rx="3" fill="#111827"/>
  <rect x="300" y="146" width="358" height="8" fill="#111827"/>
  <circle cx="312" cy="144" r="3" fill="#ef4444"/>
  <circle cx="322" cy="144" r="3" fill="#f59e0b"/>
  <circle cx="332" cy="144" r="3" fill="#22c55e"/>
  <text x="345" y="147" class="term-hdr">saransh@nsut:~/git-log</text>
  <text x="648" y="147" text-anchor="end" class="term-branch">live · public</text>

  <!-- Scrolling Real Commits -->
  <g clip-path="url(#termClip)">
    <g transform="translate(312, 168)">
      <g class="feed">
        ${feedRows}
      </g>
    </g>
  </g>

  <!-- Subtle CRT Scanlines -->
  <rect x="300" y="154" width="358" height="156" fill="url(#scanlines)" pointer-events="none"/>

  <!-- Power LED & Stand -->
  <rect x="644" y="315" width="8" height="3" rx="1" fill="#22c55e" class="pulse"/>
  <rect x="464" y="324" width="30" height="24" fill="#1e293b" class="px"/>
  <rect x="432" y="344" width="94" height="6" rx="2" fill="#334155"/>

  <!-- ================= SECONDARY OPS MONITOR ================= -->
  <rect x="688" y="150" width="228" height="174" rx="6" fill="#1e293b" stroke="#334155" stroke-width="1"/>
  <rect x="694" y="156" width="216" height="158" rx="3" fill="#090e18"/>

  <text x="702" y="173" class="side-hdr">SYSTEM HEALTH</text>
  <rect x="702" y="179" width="198" height="1" fill="#1e293b"/>
  ${serviceRows}

  <rect x="702" y="234" width="198" height="1" fill="#1e293b"/>
  <text x="702" y="250" class="side-hdr">SHIPPED REACH</text>
  <text x="702" y="266" class="side-val">2,100+ active users</text>
  <text x="702" y="279" class="side-meta">Attendr · DSABuddy</text>

  <rect x="702" y="288" width="198" height="1" fill="#1e293b"/>
  <text x="702" y="305" class="term-repo">● shipping</text>
  <rect x="772" y="297" width="5" height="9" fill="#4ade80" class="cursor px"/>

  <rect x="793" y="324" width="18" height="24" fill="#1e293b" class="px"/>
  <rect x="772" y="344" width="60" height="6" rx="2" fill="#334155"/>

  <!-- ================= FULL-WIDTH DESK SURFACE ================= -->
  <rect x="12" y="348" width="936" height="14" fill="#3f302a" class="px"/>
  <rect x="12" y="348" width="936" height="2" fill="#57443c" class="px"/>
  <rect x="12" y="362" width="936" height="66" rx="6" fill="#211917"/>
  <rect x="12" y="362" width="936" height="3" fill="#16100f" class="px"/>

  <!-- Desk Mat -->
  <rect x="316" y="358" width="326" height="52" rx="5" fill="#141923" stroke="#1e293b" stroke-width="1"/>

  <!-- 65% Mechanical Keyboard -->
  <rect x="334" y="363" width="234" height="40" rx="4" fill="#1e293b"/>
  ${keyRow1}
  ${keyRow2}
  ${keyRow3}
  <rect x="346" y="394" width="26" height="6" rx="1" fill="#293548"/>
  <rect x="376" y="394" width="112" height="6" rx="1" fill="#334155"/>
  <rect x="492" y="394" width="58" height="6" rx="1" fill="#293548"/>

  <!-- Wireless Mouse -->
  <rect x="594" y="369" width="24" height="28" rx="9" fill="#1e293b" stroke="#334155" stroke-width="1"/>
  <rect x="605" y="374" width="2" height="7" rx="1" fill="#38bdf8"/>

  <!-- ================= ARTICULATED DESK LAMP (LEFT) ================= -->
  <g class="px">
    <rect x="52" y="346" width="34" height="6" fill="#334155"/>
    <rect x="65" y="320" width="4" height="26" fill="#475569"/>
    <rect x="67" y="302" width="4" height="22" fill="#475569" transform="rotate(24 69 320)"/>
    <polygon points="75,292 103,292 111,304 69,304" fill="#1e293b"/>
    <rect x="77" y="304" width="26" height="3" fill="#fde047"/>
  </g>

  <!-- ================= COZY PIXEL CAT (UNDER WARM LAMP) ================= -->
  <g class="px">
    <g class="cat-tail">
      <rect x="212" y="332" width="6" height="16" fill="#f97316"/>
      <rect x="216" y="328" width="6" height="6" fill="#fb923c"/>
    </g>
    <rect x="168" y="334" width="46" height="18" fill="#f97316"/>
    <rect x="178" y="334" width="8" height="6" fill="#c2410c"/>
    <rect x="192" y="334" width="8" height="6" fill="#c2410c"/>
    <rect x="204" y="338" width="6" height="6" fill="#c2410c"/>
    <rect x="156" y="324" width="22" height="18" fill="#f97316"/>
    <rect x="156" y="318" width="6" height="6" fill="#f97316"/>
    <rect x="158" y="320" width="2" height="4" fill="#fda4af"/>
    <rect x="172" y="318" width="6" height="6" fill="#f97316"/>
    <rect x="174" y="320" width="2" height="4" fill="#fda4af"/>
    <g class="cat-eye">
      <rect x="160" y="330" width="3" height="3" fill="#0f172a"/>
      <rect x="171" y="330" width="3" height="3" fill="#0f172a"/>
    </g>
    <rect x="166" y="334" width="3" height="2" fill="#fda4af"/>
    <rect x="160" y="348" width="8" height="4" fill="#ffedd5"/>
    <rect x="172" y="348" width="8" height="4" fill="#ffedd5"/>
  </g>

  <!-- ================= CERAMIC MUG + STEAM ================= -->
  <g class="px">
    <rect x="664" y="332" width="20" height="20" fill="#e2e8f0"/>
    <rect x="664" y="332" width="20" height="3" fill="#94a3b8"/>
    <rect x="684" y="336" width="6" height="10" fill="none" stroke="#e2e8f0" stroke-width="2.5"/>
    <rect x="669" y="322" width="2.5" height="6" fill="#cbd5e1" class="steam"/>
    <rect x="675" y="318" width="2.5" height="6" fill="#cbd5e1" class="steam" style="animation-delay:0.8s"/>
    <rect x="680" y="323" width="2.5" height="5" fill="#cbd5e1" class="steam" style="animation-delay:1.5s"/>
  </g>

  <!-- ================= MINI DESK STUDIO SPEAKER (RIGHT) ================= -->
  <g class="px">
    <rect x="886" y="326" width="30" height="26" rx="2" fill="#1e293b"/>
    <rect x="890" y="330" width="22" height="18" fill="#0f172a"/>
    <circle cx="901" cy="340" r="6" fill="#334155" stroke="#475569" stroke-width="1"/>
    <circle cx="901" cy="340" r="2" fill="#fbbf24"/>
    <rect x="899" y="331" width="4" height="2" fill="#38bdf8"/>
  </g>
</svg>`;
}

async function main() {
  const [commits, env, attendr, dsabuddy] = await Promise.all([
    fetchRecentCommits(),
    fetchDelhiEnvironment(),
    pingService("attendr.dev", "https://attendr.dev"),
    pingService("dsabuddy.com", "https://dsabuddy.com"),
  ]);

  const svg = renderDeskSvg({
    commits,
    env,
    services: [attendr, dsabuddy],
  });

  mkdirSync("dist", { recursive: true });
  writeFileSync("dist/desk.svg", svg, "utf8");
  console.log("Generated dist/desk.svg", {
    commits: commits.map((c) => `${c.repo}@${c.sha} (${c.ago}): ${c.msg}`),
    env,
    services: [attendr, dsabuddy],
  });
}

main();