/**
 * Beat the line — shared data format, version 1 ("btl/1").
 *
 * One format for every league. The NFL engine and the college engine keep
 * their own math, but both write files shaped like LeagueFile, so the app
 * never needs league-specific code to draw a game, a prop or a result.
 *
 * Conventions (read these first):
 *  - spread   = the HOME team's line, as a sportsbook shows it. Negative = home favored.
 *               (CHI -3 at home → spread -3.)
 *  - margin   = the model's projected HOME margin. Positive = home wins by that much.
 *               (Model has CHI by 4.6 → margin +4.6.)
 *  - Chances are percents, 0–100, one decimal.
 *  - Times are ISO 8601 in UTC ("2027-01-01T18:00:00Z"); the app shows them in the viewer's zone.
 *  - Team codes are the keys of LeagueFile.teams. NFL uses standard abbreviations
 *    (LA = Rams, WAS = Washington); college uses short codes (UGA, ND) or name slugs.
 */

export type League = 'nfl' | 'cfb';
export type Status = 'Out' | 'Doubtful' | 'Questionable';
export type Grade = 'W' | 'L' | 'P';
export type Rating = 'Strong' | 'Solid' | 'Lean' | 'Pass';

export interface LeagueFile {
  schema: 'btl/1';
  league: League;
  season: number;
  /** What this slate is, for headings: "Week 17", "Bowls & Playoff". */
  label: string;
  /** When the data was refreshed (ISO). */
  updated: string;
  /** Where the lines and news came from, one or two plain sentences. */
  sources: string;
  teams: Record<string, Team>;
  /** Games not yet final (upcoming or live), in kickoff order. */
  games: Game[];
  props: Prop[];
  /** Graded games, newest last. */
  results: Result[];
  /** Title odds and similar, keyed by team code (college playoff). */
  futures?: Record<string, Futures>;
}

export interface Team {
  code: string;
  name: string;          // "Chicago Bears", "Georgia"
  short: string;         // "Bears", "Georgia" — used on cards
  abbr?: string;         // 2–5 letters for tight spots ("OKLA", "NDSU"); NFL uses the code
  record?: string;       // "11-4"
  conf?: string;         // "NFC", "SEC"
  seed?: number | null;  // playoff seed
  rank?: number | null;  // poll rank (college)
  rating?: number;       // engine power rating, points vs average
  eliminated?: boolean;
  qb?: string;           // starting QB note
  coach?: string;
}

export interface Availability {
  player: string;
  pos?: string;
  status: Status;
  /** Engine's point cost if the player misses the game. */
  cost: number;
  side?: 'off' | 'def';
  note?: string;
}

export interface Weather {
  dome: boolean;
  tempF?: number;
  windMph?: number;
  precipPct?: number;
  precipType?: 'rain' | 'snow';
  text?: string;
}

export interface Lines {
  spread: number;            // home view, negative = home favored
  total: number;
  spreadOpen?: number;
  totalOpen?: number;
  /** Lookahead line posted before the opener (NFL). */
  spreadEarly?: number;
  /** Plain-language note on where and when the line was checked. */
  source?: string;
}

export interface SidePick {
  team: string;      // team code
  line: number;      // that team's line (−6.5, +3)
  chance: number;    // % it covers
}
export interface TotalPick {
  side: 'over' | 'under';
  line: number;
  chance: number;
}

export interface Model {
  margin: number;        // projected home margin (+ = home wins)
  total: number;         // projected points
  coverHome: number;     // % home covers the current spread
  over: number;          // % the game goes over the current total
  spreadPick: SidePick;
  totalPick: TotalPick;
  /** Points between the model and the market on the spread. */
  gap?: number;
  /** Short explanation tied to the news (injuries, QB, weather). */
  note?: string;
}

export interface Game {
  id: string;            // "nfl-2026-w17-bal-cin", "cfb-2026-cotton"
  league: League;
  event: string;         // "Week 17", "Cotton Bowl"
  round?: string;        // "Quarterfinal"
  kickoff: string;
  venue?: string;
  tv?: string;
  away: string;
  home: string;
  neutral: boolean;
  lines: Lines;
  model: Model;
  weather?: Weather;
  rest?: { away?: number; home?: number };   // days since last game
  availability?: { away: Availability[]; home: Availability[] };
  /** 2–4 sentence storyline: stakes, QBs, absences. Facts, not advice. */
  story?: string;
  /** What the line move most likely means. */
  moveRead?: string;
  /** Betting-split notes ("70% of spread money on Virginia"). */
  betting?: string;
  /** Starting QBs, one line ("Jayden Daniels vs Trevor Lawrence"). */
  qbs?: string;
  /** Bracket note: where the winner goes. */
  next?: string;
}

export type PropMarket = 'passing_yards' | 'rushing_yards' | 'receiving_yards' | 'receptions';

export interface Prop {
  id: string;
  league: League;
  gameId?: string;
  player: string;
  team: string;
  market: PropMarket;
  line: number;
  projection: number;
  pick: 'over' | 'under';
  chance: number;          // % the pick hits
  gap: number;             // projection − line
  /** Share of the projection moved by weather, % (NFL engine). */
  weatherAdj?: number;
  gamesUsed?: number;
  note?: string;
}

export interface Result {
  id: string;
  league: League;
  event: string;
  round?: string;
  kickoff?: string;
  away: string;
  home: string;
  awayScore: number;
  homeScore: number;
  lines: { spread: number; total?: number };
  model: {
    margin?: number;
    total?: number;
    spreadPick: SidePick;
    totalPick?: TotalPick;
  };
  grade: { spread: Grade; total?: Grade };
}

export interface Futures {
  semi?: number;
  final?: number;
  champ?: number;
}
