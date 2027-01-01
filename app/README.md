# Beat the line — app (v2, in progress)

The new app for phones and desktop: React + Vite + TypeScript, to be hosted on Cloudflare Pages.
Done so far: **step 1**, the shared data format and the design system (open `#/design`), and **step 2**, the Today, NFL and College screens.
The current site (the HTML pages one folder up) keeps running unchanged until the new app replaces it.

```
npm install
npm run adapt      # convert the current data files (..) into public/data/*.json, then validate
npm run dev        # local preview of the design system page
npm run build      # production build in dist/
```

## Data format (`btl/1`)

One file per league, `public/data/nfl.json` and `public/data/cfb.json`, with the same shape:
`teams`, `games`, `props`, `results` and (college) `futures`.

- **The definition is `src/types.ts`.** `schema/btl-v1.schema.json` is generated from it (`npm run schema`); never edit the schema by hand.
- `npm run validate` checks both files against the schema plus rules a schema can't express: every team code exists, the pick's chance agrees with the home cover chance, ids are unique.
- `tools/adapt.mjs` builds these files from today's data (index.html's `T`/`G`/`R`, board-today.json, board.json, bowls.json, cfp.json). In step 5 the refresh tasks will write `btl/1` directly and the adapter goes away.

Conventions that matter:

| Field | Meaning |
|---|---|
| `lines.spread` | The **home** team's line as a sportsbook shows it. Negative = home favored. |
| `model.margin` | Projected **home** margin. Positive = home wins by that much. So the model's fair spread is `−margin`. |
| chances | Percent, 0–100, one decimal. |
| times | ISO 8601 UTC. |

## Design system

- **Tokens** (`src/theme/tokens.css`): every color, font size, space and radius, with light and dark values side by side. Components use only these variables.
- **Components** (`src/components`): `GameCard`, `PropRow`, `ResultRow`, and the small parts they share (`LeagueBadge`, `RatingTag`, `ChanceBar`, `LineMove`, `WeatherChip`, `AvailabilityList`, `StatTile`). NFL and college use the same ones; the league badge is the only visual difference.
- **Ratings** (`src/lib/format.ts`): one scale for every bet, set by the chance the pick hits — Strong 60%+, Solid 57%+, Lean 55%+, otherwise Pass (break-even at −110 is 52.4%). Change `RATING_CUTOFFS` and every screen follows.
- **Type**: Barlow Condensed for headings and numbers, Inter for reading, both bundled with the app so it works offline.

## Screens (step 2)

- **Today** (`#/today`): every game on the Eastern calendar day, NFL and college together, strongest pick first. Games with no 55% pick and games already started fold away underneath. If nothing is left today it shows the next day with games.
- **NFL** (`#/nfl`) and **College** (`#/cfb`): one page fed by either league file — Games (sort by best pick or kickoff), Props, Line moves (biggest first, with the read), Playoff title odds (college), Results.
- **Live** and **Record** link to the current site's pages until they are rebuilt here.
