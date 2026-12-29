// Single source of truth for /charts navigation (#268) — the landing page's
// favorites row and category cards, /charts/all's searchable catalog, and
// /charts/category/[slug] all read from this one list instead of each
// hand-rolling their own subset.
//
// Categories mirror the day-entry taxonomy, keeping vocabulary consistent
// across the app. Some categories (entertainment) may not have chart types
// yet but are included in the official taxonomy.
//
// `life` is the one category with no day-entry counterpart, and that's the
// point of it: every other chart here aggregates `days` rows, while the
// life timeline (#310) is sourced from the profile tables — declared
// intervals about the person, not logged days.
export type ChartCategory =
  | "sleep"
  | "technology"
  | "health"
  | "happiness"
  | "work"
  | "subs"
  | "places"
  | "people"
  | "entertainment"
  | "life";

export const CHART_CATEGORIES: Record<ChartCategory, { label: string; description: string }> = {
  sleep: {
    label: "Sleep",
    description: "Nightly duration, timing, and where you slept.",
  },
  technology: {
    label: "Technology",
    description: "Screen time and social media usage.",
  },
  health: {
    label: "Health",
    description: "Body weight, training volume, fitness, and wellness.",
  },
  happiness: {
    label: "Happiness",
    description: "Mood, journal reasons, and day types.",
  },
  work: {
    label: "Work",
    description: "Hours, productivity, where you worked and how it felt.",
  },
  subs: {
    label: "Subs",
    description: "Personal wellness metrics.",
  },
  places: {
    label: "Places",
    description: "Where your days happen, by place and geography.",
  },
  people: {
    label: "People",
    description: "Who you log your days with.",
  },
  entertainment: {
    label: "Entertainment",
    description: "Movies, shows, books, games, and music.",
  },
  life: {
    label: "Life",
    description: "Jobs, homes and relationships, as spans of time.",
  },
};

// Rendered in this order on the landing page's category grid.
export const CHART_CATEGORY_ORDER: ChartCategory[] = [
  "sleep",
  "technology",
  "health",
  "happiness",
  "work",
  "subs",
  "places",
  "people",
  "entertainment",
  "life",
];

export interface ChartEntry {
  href: string;
  title: string;
  description: string;
  categories: ChartCategory[];
}

export const CHARTS: ChartEntry[] = [
  {
    href: "/charts/happiness-hist",
    title: "Happiness Histogram",
    description: "The distribution of happiness ratings, splittable by work day or weekend.",
    categories: ["happiness"],
  },
  {
    href: "/charts/happiness-trend",
    title: "Happiness Trend",
    description: "Trend in happiness over time, aggregated by period.",
    categories: ["happiness"],
  },
  {
    href: "/charts/happiness-daily",
    title: "Daily Happiness",
    description: "A detailed, day-by-day look at happiness ratings.",
    categories: ["happiness"],
  },
  {
    href: "/charts/happiness-calendar",
    title: "Happiness Calendar",
    description: "A year-by-year heatmap of daily happiness.",
    categories: ["happiness"],
  },
  {
    href: "/charts/day-types",
    title: "Day Types Calendar",
    description: "Work, days off, vacation and travel across the years.",
    categories: ["happiness"],
  },
  {
    href: "/charts/weight",
    title: "Daily Weight",
    description: "A day-by-day look at weight, body fat %, and muscle mass.",
    categories: ["health"],
  },
  {
    href: "/charts/coffee-trend",
    title: "Coffee Trend",
    description: "Trend in coffee over time, aggregated by period.",
    categories: ["health"],
  },
  {
    href: "/charts/coffee-calendar",
    title: "Coffee Calendar",
    description: "A year-by-year heatmap of cups per day.",
    categories: ["health"],
  },
  {
    href: "/charts/distance-trend",
    title: "Distance Walked Trend",
    description: "Trend in distance walked over time, aggregated by period.",
    categories: ["health"],
  },
  {
    href: "/charts/distance-daily",
    title: "Daily Distance Walked",
    description: "A day-by-day look at distance walked.",
    categories: ["health"],
  },
  {
    href: "/charts/training-volume",
    title: "Exercise Trend",
    description: "Trend in training hours over time, aggregated by period.",
    categories: ["health"],
  },
  {
    href: "/charts/sleep",
    title: "Sleep Calendar",
    description: "A year-by-year heatmap of nightly sleep duration.",
    categories: ["sleep"],
  },
  {
    href: "/charts/sleep-hist",
    title: "Sleep Histogram",
    description: "The distribution of nightly sleep, splittable by work day or weekend.",
    categories: ["sleep"],
  },
  {
    href: "/charts/sleep-trend",
    title: "Sleep Trend",
    description: "Trend in sleep duration over time, aggregated by period.",
    categories: ["sleep"],
  },
  {
    href: "/charts/sleep-daily",
    title: "Nightly Sleep",
    description: "A night-by-night look at sleep duration.",
    categories: ["sleep"],
  },
  {
    href: "/charts/sleep-hours",
    title: "Sleep Hours",
    description: "When I slept each night — a bar from falling asleep to waking, against the clock.",
    categories: ["sleep"],
  },
  {
    href: "/charts/sleep-times-trend",
    title: "Sleep Times Trend",
    description: "Average bedtime and wake time over time, aggregated by period, filterable to work or non-work days.",
    categories: ["sleep"],
  },
  {
    href: "/charts/sleep-locations",
    title: "Sleep Locations",
    description: "Where you slept, as a share of nights over time.",
    categories: ["sleep"],
  },
  {
    href: "/charts/gym",
    title: "Weight and Training Volume",
    description: "My weight against total weightlifting hours each month, to see whether time at the gym is helping build muscle.",
    categories: ["health"],
  },
  {
    href: "/charts/exercise-mix",
    title: "Exercise Mix",
    description: "A breakdown of how I exercised, aggregated by period.",
    categories: ["health"],
  },
  {
    href: "/charts/screen-time",
    title: "Screen Time Mix",
    description: "A breakdown of phone vs. laptop usage, aggregated by period.",
    categories: ["technology"],
  },
  {
    href: "/charts/screen-time-trend",
    title: "Screen Time Trend",
    description: "Average daily phone, laptop, and total screen time, by period.",
    categories: ["technology"],
  },
  {
    href: "/charts/screen-time-daily",
    title: "Daily Screen Time",
    description: "A day-by-day look at phone, laptop, and Instagram usage.",
    categories: ["technology"],
  },
  {
    href: "/charts/screen-time-calendar",
    title: "Screen Time Calendar",
    description: "Both devices on one grid, coloured by which dominated.",
    categories: ["technology"],
  },
  {
    href: "/charts/instagram",
    title: "Instagram Followers",
    description: "A day-by-day look at Instagram followers.",
    categories: ["technology"],
  },
  {
    href: "/charts/subs-trend",
    title: "Subs Trend",
    description: "Trend in each sub over time, aggregated by period.",
    categories: ["subs"],
  },
  {
    href: "/charts/subs-daily",
    title: "Daily Subs",
    description: "A day-by-day look at each sub's score.",
    categories: ["subs"],
  },
  {
    href: "/charts/subs-calendar",
    title: "Subs Calendar",
    description: "A year-by-year heatmap, each day coloured by its mix of subs.",
    categories: ["subs"],
  },
  {
    href: "/charts/places",
    title: "Place Leaderboard",
    description: "A leaderboard of my most mentioned places, regions, metros and categories.",
    categories: ["places"],
  },
  {
    href: "/charts/place-hierarchy",
    title: "Place Sunburst",
    description: "A zoomable donut chart that lets you explore where I spent my time.",
    categories: ["places"],
  },
  {
    href: "/charts/place-history",
    title: "Location Mix",
    description: "A breakdown of which countries you spent your time in, aggregated by period.",
    categories: ["places"],
  },
  {
    href: "/charts/people",
    title: "People Network",
    description: "A network graph showing the relationship between people who get logged on the same days often.",
    categories: ["people"],
  },
  {
    href: "/charts/people-over-time",
    title: "People Impact Trend",
    description: "How much each person mattered over time — the top thirty, whole groups, or anyone picked by name.",
    categories: ["people"],
  },
  {
    href: "/charts/people-table",
    title: "People Leaderboard",
    description: "A leaderboard of the people and tags I've logged the most, by mentions or impact.",
    categories: ["people"],
  },
  {
    href: "/charts/people-calendar",
    title: "People Calendar",
    description: "A year-by-year heatmap of how many people you logged each day.",
    categories: ["people"],
  },
  {
    href: "/charts/people-impact",
    title: "People Impact",
    description: "Who contributed most to how your days went, week by week.",
    categories: ["people"],
  },
  {
    href: "/charts/people-treemap",
    title: "People Treemap",
    description: "Everyone I've logged, sized by the days they were in, and grouped by how I know them.",
    categories: ["people"],
  },
  {
    href: "/charts/people-race",
    title: "People Race",
    description: "An animated ranking of who impacted me the most.",
    categories: ["people"],
  },
  {
    href: "/charts/location-centre",
    title: "Centre of Gravity",
    description: "Where my days were centred each year, and how that moved around the world.",
    categories: ["places"],
  },
  {
    href: "/charts/world",
    title: "World Heatmap",
    description: "A heatmap of the world describing which countries I have visited and spent time in.",
    categories: ["places"],
  },
  {
    href: "/charts/us-states",
    title: "US Heatmap",
    description: "A heatmap of the US describing where I have visited and spent time in.",
    categories: ["places"],
  },
  {
    href: "/charts/city-heatmap",
    title: "City Heatmap",
    description: "A heatmap of the neighborhoods of Atlanta, DC, Dubai, NYC, and Istanbul describing where I have visited and spent time in.",
    categories: ["places"],
  },
  {
    href: "/charts/exercise-leaderboard",
    title: "Exercise Leaderboard",
    description: "A leaderboard of the exercises, focuses and categories I've spent the most time training.",
    categories: ["health"],
  },
  {
    href: "/charts/music-leaderboard",
    title: "Music Leaderboard",
    description: "A leaderboard of the artists, albums, songs and genres I've listened to most.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/music-race",
    title: "Music Race",
    description: "An animated ranking of the artists I've listened to most, month by month.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/ranking-ribbon",
    title: "Ranking Ribbon",
    description: "How my top 10 films and books shifted from year to year.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/podcast-leaderboard",
    title: "Podcast Leaderboard",
    description: "A leaderboard of the podcasts and podcast categories I've listened to most.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/entertainment-leaderboard",
    title: "Entertainment Leaderboard",
    description: "A leaderboard of time spent by entertainment type, title and location.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/music-trend",
    title: "Music Trend",
    description: "Time spent listening to music by artist or genre group, aggregated by period.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/entertainment-trend",
    title: "Entertainment Trend",
    description: "Trend in time spent on movies, TV, books, sports and games, aggregated by period.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/entertainment-mix",
    title: "Entertainment Mix",
    description: "Average daily time on movies, TV, books, sports and games, stacked over time.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/tv-backlog",
    title: "TV Backlog",
    description: "Aired episodes of the shows I follow that were still unwatched, each day, by show.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/chess-elo",
    title: "Chess Elo",
    description: "My chess.com rating over time in bullet, blitz, rapid and daily, with each peak marked.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/sports-leaderboard",
    title: "Sports Leaderboard",
    description: "A leaderboard of the sports, leagues, conferences and teams I've watched most.",
    categories: ["entertainment"],
  },
  {
    href: "/charts/work-trend",
    title: "Work Trend",
    description: "Trend in hours worked, productivity and productive hours, aggregated by period.",
    categories: ["work"],
  },
  {
    href: "/charts/work-daily",
    title: "Daily Work",
    description: "A day-by-day look at hours worked, productivity and productive hours.",
    categories: ["work"],
  },
  {
    href: "/charts/work-calendar",
    title: "Work Calendar",
    description: "A year-by-year heatmap of hours worked, productivity or productive hours.",
    categories: ["work"],
  },
  {
    href: "/charts/work-location-calendar",
    title: "Work Location Calendar",
    description: "Where each working day happened, or how you commuted there.",
    categories: ["work"],
  },
  {
    href: "/charts/job-leaderboard",
    title: "Job Leaderboard",
    description: "A leaderboard of jobs, companies, roles, work locations and commutes by time worked.",
    categories: ["work"],
  },
  {
    href: "/charts/work-happiness",
    title: "Work vs. Happiness",
    description: "Average happiness by hours worked, productivity, work location or day type.",
    categories: ["work", "happiness"],
  },
  {
    href: "/charts/life-timeline",
    title: "Life Timeline",
    description: "An interactive timeline of my various occupations, residences and relationships.",
    categories: ["life"],
  },
] as const satisfies ChartEntry[];

// Hand-picked, not usage-derived (#268 triage decision) — a short, stable
// list of the charts checked most often. Edit directly to change what
// shows up in the landing page's favorites row. Shown in catalog order, not
// the order here. Updated in #502 (six, so the three-column grid fills).
export const FAVORITE_CHART_HREFS: readonly string[] = [
  "/charts/happiness-daily",
  "/charts/subs-daily",
  "/charts/place-hierarchy",
  "/charts/us-states",
  "/charts/people-table",
  "/charts/people-calendar",
];

export function chartsByCategory(category: ChartCategory): ChartEntry[] {
  return CHARTS.filter((chart) => chart.categories.includes(category));
}
