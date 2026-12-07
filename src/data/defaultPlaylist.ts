import type { Channel, EpgProgram } from '../types/iptv';

export const DEFAULT_PLAYLIST_URL = '';

export const DEFAULT_CHANNELS: Channel[] = [
  {
    id: 'ch-us-cnn-fhd',
    number: 101,
    name: 'US| CNN FHD',
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    logo: 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=120&auto=format&fit=crop&q=80',
    group: 'US| NEWS',
    tvgId: 'us.cnn.fhd',
    tvgName: 'US| CNN FHD',
    format: 'hls',
  },
  {
    id: 'ch-us-cnn-hd',
    number: 102,
    name: 'US| CNN HD',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logo: 'https://images.unsplash.com/photo-1585829365295-ab7cd400c167?w=120&auto=format&fit=crop&q=80',
    group: 'US| NEWS',
    tvgId: 'us.cnn.hd',
    tvgName: 'US| CNN HD',
    format: 'hls',
  },
  {
    id: 'ch-us-espn2-hd',
    number: 103,
    name: 'US| ESPN 2 HD',
    url: 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
    logo: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=120&auto=format&fit=crop&q=80',
    group: 'US| SPORTS',
    tvgId: 'us.espn2.hd',
    tvgName: 'US| ESPN 2 HD',
    format: 'hls',
  },
  {
    id: 'ch-us-espn-hd',
    number: 104,
    name: 'US| ESPN HD',
    url: 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
    logo: 'https://images.unsplash.com/photo-1508098682722-e99c43a406b2?w=120&auto=format&fit=crop&q=80',
    group: 'US| SPORTS',
    tvgId: 'us.espn.hd',
    tvgName: 'US| ESPN HD',
    format: 'hls',
  },
  {
    id: 'ch-us-espn-news',
    number: 105,
    name: 'US| ESPN NEWS HD',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logo: 'https://images.unsplash.com/photo-1461896836934-ffe607ba8211?w=120&auto=format&fit=crop&q=80',
    group: 'US| SPORTS',
    tvgId: 'us.espn.news',
    tvgName: 'US| ESPN NEWS HD',
    format: 'hls',
  },
  {
    id: 'ch-us-espn-u',
    number: 106,
    name: 'US| ESPN U',
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8',
    logo: 'https://images.unsplash.com/photo-1546519638-68e109498ffc?w=120&auto=format&fit=crop&q=80',
    group: 'US| SPORTS',
    tvgId: 'us.espn.u',
    tvgName: 'US| ESPN U',
    format: 'hls',
  },
  {
    id: 'ch-us-bally-ohio',
    number: 107,
    name: 'US| BALLY SPORTS OHIO HD',
    url: 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
    logo: 'https://images.unsplash.com/photo-1517649763962-0c623266ddc0?w=120&auto=format&fit=crop&q=80',
    group: 'US| SPORTS',
    tvgId: 'us.bally.ohio',
    tvgName: 'US| BALLY SPORTS OHIO HD',
    format: 'hls',
  },
  {
    id: 'ch-uk-bbc-world',
    number: 108,
    name: 'UK| BBC WORLD NEWS HD',
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    logo: 'https://images.unsplash.com/photo-1504711434969-e33886168f5c?w=120&auto=format&fit=crop&q=80',
    group: 'US| NEWS',
    tvgId: 'uk.bbc.world',
    tvgName: 'UK| BBC WORLD NEWS HD',
    format: 'hls',
  },
  {
    id: 'ch-us-hbo-sig',
    number: 201,
    name: 'US| HBO SIGNATURE HD',
    url: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8',
    logo: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?w=120&auto=format&fit=crop&q=80',
    group: 'US| ENTERTAINMENT',
    tvgId: 'us.hbo.sig',
    tvgName: 'US| HBO SIGNATURE HD',
    format: 'hls',
  },
  {
    id: 'ch-us-amc',
    number: 202,
    name: 'US| AMC PREMIERE',
    url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
    logo: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?w=120&auto=format&fit=crop&q=80',
    group: 'US| ENTERTAINMENT',
    tvgId: 'us.amc.prem',
    tvgName: 'US| AMC PREMIERE',
    format: 'hls',
  },
  {
    id: 'ch-us-comedy',
    number: 203,
    name: 'US| COMEDY CENTRAL',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logo: 'https://images.unsplash.com/photo-1514306191717-452ec28c7814?w=120&auto=format&fit=crop&q=80',
    group: 'US| ENTERTAINMENT',
    tvgId: 'us.comedy.central',
    tvgName: 'US| COMEDY CENTRAL',
    format: 'hls',
  },
  {
    id: 'ch-us-discovery',
    number: 204,
    name: 'US| DISCOVERY CHANNEL',
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8',
    logo: 'https://images.unsplash.com/photo-1451187580459-43490279c0fa?w=120&auto=format&fit=crop&q=80',
    group: 'US| ENTERTAINMENT',
    tvgId: 'us.discovery',
    tvgName: 'US| DISCOVERY CHANNEL',
    format: 'hls',
  },
  {
    id: 'ch-us-cartoon',
    number: 205,
    name: 'US| CARTOON NETWORK HD',
    url: 'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8',
    logo: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=120&auto=format&fit=crop&q=80',
    group: 'CA| KIDS',
    tvgId: 'us.cartoon.net',
    tvgName: 'US| CARTOON NETWORK HD',
    format: 'hls',
  },
  {
    id: 'ch-ca-english',
    number: 301,
    name: 'CA| CTV NEWS LIVE',
    url: 'https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8',
    logo: 'https://images.unsplash.com/photo-1526470608268-f674ce90ebd4?w=120&auto=format&fit=crop&q=80',
    group: 'CA| ENGLISH',
    tvgId: 'ca.ctv.news',
    tvgName: 'CA| CTV NEWS LIVE',
    format: 'hls',
  },
  {
    id: 'ch-ca-sport',
    number: 302,
    name: 'CA| TSN 1 SPORTS HD',
    url: 'https://cph-p2p-msl.akamaized.net/hls/live/2000341/test/master.m3u8',
    logo: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?w=120&auto=format&fit=crop&q=80',
    group: 'CA| SPORT',
    tvgId: 'ca.tsn.sport',
    tvgName: 'CA| TSN 1 SPORTS HD',
    format: 'hls',
  },
  {
    id: 'ch-vod-action',
    number: 401,
    name: '24/7 MOVIES: BLOCKBUSTERS',
    url: 'https://bitdash-a.akamaihd.net/content/sintel/hls/playlist.m3u8',
    logo: 'https://images.unsplash.com/photo-1478720568477-152d9b164e26?w=120&auto=format&fit=crop&q=80',
    group: '24/7 MOVIES',
    tvgId: 'vod.action.401',
    tvgName: '24/7 MOVIES: BLOCKBUSTERS',
    format: 'hls',
  },
  {
    id: 'ch-vod-scifi',
    number: 402,
    name: '24/7 MOVIES: SCI-FI CINEMA',
    url: 'https://demo.unified-streaming.com/k8s/features/stable/video/tears-of-steel/tears-of-steel.ism/.m3u8',
    logo: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=120&auto=format&fit=crop&q=80',
    group: '24/7 MOVIES',
    tvgId: 'vod.scifi.402',
    tvgName: '24/7 MOVIES: SCI-FI CINEMA',
    format: 'hls',
  },
];

interface ScheduleSeed {
  title: string;
  durationMin: number;
  category: string;
  description: string;
}

const CHANNEL_SCHEDULES: Record<string, ScheduleSeed[]> = {
  'us.cnn.fhd': [
    { title: 'New Day Weekend with Christi Paul and Boris Sanchez', durationMin: 60, category: 'News', description: 'Live weekend edition covering top national headlines, breaking news, analysis, and on-the-ground reports.' },
    { title: 'CNN Newsroom Live with Fredricka Whitfield', durationMin: 60, category: 'News', description: 'Comprehensive coverage of developing domestic and international stories.' },
    { title: 'The Situation Room Weekend', durationMin: 60, category: 'Politics', description: 'In-depth political analysis, interviews with lawmakers, and global strategy debriefs.' },
    { title: 'CNN Special Report: World in Motion', durationMin: 120, category: 'Documentary', description: 'Investigative documentary exploring key global infrastructure and policy shifts.' },
  ],
  'us.cnn.hd': [
    { title: 'New Day Weekend with Christi Paul and Boris Sanchez', durationMin: 60, category: 'News', description: 'Simulcast in standard high definition with real-time news alerts and live weather.' },
    { title: 'CNN Newsroom Live', durationMin: 60, category: 'News', description: 'Fast-paced rolling news coverage with live correspondents across Washington and New York.' },
    { title: 'Inside Politics Sunday', durationMin: 60, category: 'Politics', description: 'Weekly roundup of the most critical White House, Congressional, and electoral developments.' },
  ],
  'us.espn2.hd': [
    { title: 'SC Reports: College GameDay Preview', durationMin: 30, category: 'Sports', description: 'Morning breakdown of key matchups, injury updates, and analyst predictions.' },
    { title: 'SportsCenter: Morning Edition', durationMin: 60, category: 'Sports', description: 'Highlights, scores, and expert commentary from yesterday’s games across the nation.' },
    { title: 'UFC 253: Adesanya vs. Costa - Fight Flashback', durationMin: 90, category: 'MMA', description: 'Relive the historic middleweight championship title fight with corner audio and slow-motion replays.' },
    { title: 'NCAA Baseball Championship Super Regionals', durationMin: 150, category: 'Baseball', description: 'Live collegiate tournament action with Omaha College World Series berths on the line.' },
  ],
  'us.espn.hd': [
    { title: 'SportsCenter Live', durationMin: 60, category: 'Sports', description: 'Flagship live sports broadcast with breaking updates, top 10 plays, and expert breakdown.' },
    { title: 'UEFA Euro Live Matchday Studio', durationMin: 90, category: 'Soccer', description: 'Tactical analysis, pitchside interviews, and studio coverage for the European tournament.' },
    { title: 'NBA Countdown Special', durationMin: 60, category: 'Basketball', description: 'Playoff storylines, matchups, and trade rumors with the ESPN NBA crew.' },
    { title: 'Baseball Tonight Live', durationMin: 90, category: 'Baseball', description: 'Complete look at today’s MLB action, stat cast analytics, and manager press conferences.' },
  ],
  'us.espn.news': [
    { title: 'UFC 253: Adesanya vs. Costa - Countdown', durationMin: 60, category: 'Combat', description: 'Fight camp access, weigh-ins, and tactical previews for the championship clash.' },
    { title: 'SportsCenter News Wire', durationMin: 60, category: 'Sports', description: 'Continuous updates, press conferences, and breaking transactions.' },
    { title: 'NFL Live Rewind', durationMin: 60, category: 'Football', description: 'Film study, quarterback breakdowns, and training camp reports.' },
  ],
  'us.espn.u': [
    { title: 'NCAA Baseball Tournament: Regional Elimination', durationMin: 180, category: 'College Sports', description: 'Do-or-die college baseball action featuring high-octane offenses and ace pitching duels.' },
    { title: 'College Football Live', durationMin: 60, category: 'Football', description: 'Recruiting rankings, spring game takeaways, and conference realignment.' },
  ],
  'us.bally.ohio': [
    { title: 'Bally Sports Live: Reds & Guardians Pre-Game', durationMin: 60, category: 'Baseball', description: 'Live batting practice reports, projected lineups, and regional sports insights.' },
    { title: 'Ohio High School Football Showcase', durationMin: 120, category: 'High School', description: 'Top regional high school rivalry game with state playoff implications.' },
    { title: 'Blue Jackets Hockey Weekly', durationMin: 60, category: 'Hockey', description: 'Columbus Blue Jackets season review, prospect spotlight, and NHL draft preview.' },
  ],
  'uk.bbc.world': [
    { title: 'BBC World News: Global Edition', durationMin: 60, category: 'News', description: 'Live international reporting from BBC bureaus around the globe.' },
    { title: 'World Questions: Europe in Focus', durationMin: 60, category: 'Current Affairs', description: 'Panel debates with prominent political and academic leaders on continental challenges.' },
    { title: 'Click: The Global Tech Show', durationMin: 30, category: 'Technology', description: 'Innovative tech, artificial intelligence in medicine, and clean energy breakthroughs.' },
  ],
  'us.hbo.sig': [
    { title: 'Dune: Part Two (Encore Presentation)', durationMin: 165, category: 'Sci-Fi', description: 'Paul Atreides unites with Chani and the Fremen while seeking revenge against the conspirators who destroyed his family.' },
    { title: 'Succession: The Final Boardroom', durationMin: 75, category: 'Drama', description: 'The Roy siblings face their ultimate test as the fate of Waystar Royco is decided.' },
  ],
  'us.amc.prem': [
    { title: 'Breaking Bad: Ozymandias (Remastered)', durationMin: 60, category: 'Drama', description: 'Everyone copes with the cataclysmic fallout of events in the desert.' },
    { title: 'The Walking Dead: The Ones Who Live', durationMin: 60, category: 'Action', description: 'Rick and Michonne fight to find each other in a world transformed.' },
  ],
  'us.comedy.central': [
    { title: 'South Park: Classic Marathons', durationMin: 60, category: 'Animation', description: 'Stan, Kyle, Cartman, and Kenny navigate outrageous town phenomena.' },
    { title: 'The Daily Show Highlights', durationMin: 30, category: 'Comedy', description: 'Satirical takes on current politics, pop culture, and social trends.' },
  ],
  'us.discovery': [
    { title: 'Deadliest Catch: Giant Swells', durationMin: 60, category: 'Documentary', description: 'Bering Sea crab fishermen brave freezing gales and massive Arctic waves.' },
    { title: 'MythBusters: High-Speed Experiments', durationMin: 60, category: 'Science', description: 'Testing urban legends with industrial equipment and slow-motion cameras.' },
  ],
  'us.cartoon.net': [
    { title: 'Adventure Time: Stakes Miniseries', durationMin: 60, category: 'Kids', description: 'Marceline faces ancient vampires in a quest to regain her mortality.' },
    { title: 'Teen Titans Go! Special Edition', durationMin: 30, category: 'Kids', description: 'The Titans embark on a comedic culinary competition at the tower.' },
  ],
  'ca.ctv.news': [
    { title: 'CTV National News with Omar Sachedina', durationMin: 60, category: 'News', description: 'Canada’s leading national newscast covering domestic policy, health, and world affairs.' },
    { title: 'Question Period: Parliament Hill Live', durationMin: 60, category: 'Politics', description: 'Lawmakers and cabinet ministers debate federal legislation.' },
  ],
  'ca.tsn.sport': [
    { title: 'SportsCentre Live Canada', durationMin: 60, category: 'Sports', description: 'NHL, CFL, NBA, and international soccer highlights and analysis.' },
    { title: 'CFL GameDay Live: Grey Cup Classic', durationMin: 180, category: 'Football', description: 'High-scoring Canadian football action with wide field play.' },
  ],
  'vod.action.401': [
    { title: 'John Wick: Chapter 4 (Full Feature)', durationMin: 170, category: 'Action', description: 'John Wick uncovers a path to defeating The High Table while facing lethal adversaries across the globe.' },
    { title: 'Mission: Impossible - Dead Reckoning', durationMin: 160, category: 'Action', description: 'Ethan Hunt and the IMF team track down a terrifying new weapon.' },
  ],
  'vod.scifi.402': [
    { title: 'Interstellar: 10th Anniversary Presentation', durationMin: 170, category: 'Sci-Fi', description: 'A team of explorers travel through a wormhole in space in an attempt to ensure humanity’s survival.' },
    { title: 'Blade Runner 2049', durationMin: 160, category: 'Sci-Fi', description: 'A young blade runner discovers a long-buried secret that leads him to former blade runner Rick Deckard.' },
  ],
};

export function buildDefaultEpgPrograms(nowMs: number = Date.now()): EpgProgram[] {
  const halfHourMs = 30 * 60 * 1000;
  const currentBoundary = Math.floor(nowMs / halfHourMs) * halfHourMs;
  const baseStart = currentBoundary - 2 * halfHourMs;

  const programs: EpgProgram[] = [];
  for (const ch of DEFAULT_CHANNELS) {
    const tvgId = ch.tvgId || ch.id;
    const seeds = CHANNEL_SCHEDULES[tvgId] || CHANNEL_SCHEDULES['us.cnn.fhd'];
    let cursor = baseStart;
    for (let loop = 0; loop < 2; loop++) {
      for (let i = 0; i < seeds.length; i++) {
        const seed = seeds[i];
        const durationMs = seed.durationMin * 60 * 1000;
        programs.push({
          id: `${tvgId}-${loop}-${i}`,
          channelId: tvgId,
          title: seed.title,
          description: seed.description,
          category: seed.category,
          start: cursor,
          end: cursor + durationMs,
        });
        cursor += durationMs;
      }
    }
  }
  return programs;
}
