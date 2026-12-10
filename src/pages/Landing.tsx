"use client"

import TealTreasuryLanding from "../components/ui/teal-treasury-landing"
import type { TtlPaletteInput } from "../components/ui/teal-treasury-landing"

// Zigrus dark theme — one palette shared with the dashboard (src/index.css).
// Maps the treasury component's CSS variables onto the Zigrus design system:
// flat dark surfaces, brand-green accent, Manrope type.
const ZIGrusPalette: TtlPaletteInput = {
  page: "#131209",
  paper: "#181818",
  ink: "#ffffff",
  muted: "#9b9b9b",
  rule: "#313131",
  deep: "#0a0a07",
  deepInk: "#ffffff",
  deepMuted: "#9b9b9b",
  gold: "#4cc38a",
  lilac: "#1f1f1f",
  lilacInk: "#ffffff",
  accent: "#4cc38a",
  accentInk: "#06240f",
  good: "#3aa874",
  chart: ["#4cc38a", "#e8b14f", "#5aa9e6"],
  glow: ["#4cc38a", "#e8b14f", "#5aa9e6"],
}

// Zigrus landing — same component, same format as the demo files: everything
// is a prop. Theme the treasury component for Zomato restaurant analytics on
// Hive, with the nav and CTA pointing at the app tab SPA.
export default function Landing() {
  return (
    <TealTreasuryLanding
      brand="Zigrus"
      fund="Zomato Restaurant Master Dataset"
      palette={ZIGrusPalette}
      hero={{
        title: "Every restaurant signal,\n*one* quiet ledger",
        text: "Zigrus runs Zomato restaurant analytics over Apache Hive — ratings, cuisines, pricing, ordering preferences and location trends — queried in HiveQL and rendered as one live dashboard.",
        primary: { label: "Open the dashboard", href: "app.html" },
        secondary: { label: "Run a query", href: "app.html" },
      }}
      nav={{
        products: [
          { label: "Analytics", text: "Trends, comparisons and preferences across the dataset.", href: "app.html" },
          { label: "Query console", text: "Write and run HiveQL against the warehouse.", href: "app.html" },
          { label: "Restaurant data", text: "Browse and filter the loaded restaurant records.", href: "app.html" },
        ],
        links: [
          { label: "Pricing", href: "#pricing" },
          { label: "Resources", href: "#resources" },
        ],
        login: { label: "Sign in", href: "app.html" },
        cta: { label: "Get started", href: "#get-started" },
      }}
      accounts={[
        { id: "ratings", name: "Ratings", kind: "7,105 restaurants · avg 3.48", balance: 7105 },
        { id: "cuisines", name: "Cuisines", kind: "106 cuisines · North Indian leads", balance: 106 },
        { id: "areas", name: "Areas", kind: "30 localities · Byresandra top", balance: 30 },
      ]}
      activity={[
        { id: "a1", date: "Loaded", text: "Zomato dataset into Hive", account: "Ratings", amount: 7105, status: "Settled" as const },
        { id: "a2", date: "Built", text: "Cuisine explode + stats mart", account: "Cuisines", amount: 106, status: "Settled" as const },
        { id: "a3", date: "Indexed", text: "Area breakdown for 30 localities", account: "Areas", amount: 30, status: "Settled" as const },
      ]}
      benefits={{
        label: "What Zigrus tracks",
        text: "Restaurant ratings, cuisine spread, pricing bands and ordering preferences across the full Zomato dataset — every figure computed in HiveQL and ready for comparison.",
        stats: [
          { value: 7105, label: "Restaurants in the dataset" },
          { value: 106, label: "Cuisines indexed" },
          { value: 30, label: "Localities covered" },
        ],
      }}
      features={{
        label: "How Zigrus works",
        items: [
          { title: "Load once, query often", text: "The Zomato CSV is loaded into a Hive warehouse with a denormalized cuisine table and a pre-aggregated stats mart. Analytics queries stay join-free and fast, whether they run on the in-process engine or a real Hive cluster." },
          { title: "HiveQL console", text: "Run any HiveQL statement against the warehouse from the built-in console. Templates cover the common analyses — top cuisines, best-rated areas, cost bands and ordering modes — and the same strings run unchanged on a real Hive cluster." },
          { title: "Unified reporting", text: "One dashboard pulls every panel from the same HQL templates. KPIs, chart panels and the raw data table all read from the warehouse, so the numbers on screen and the numbers in the query log always agree." },
        ],
      }}
      coverage={{
        title: "What the dataset covers",
        limit: 7105,
        perBank: 30,
        items: [
          { title: "Ratings", text: "Out-of-5 scores with rating counts" },
          { title: "Cuisines", text: "Exploded into a per-cuisine dimension" },
          { title: "Pricing", text: "Average cost for two, banded" },
          { title: "Ordering", text: "Online order and table booking flags" },
        ],
      }}
      pricing={{
        label: "Self-hosted",
        price: "₹0",
        unit: "/ open source",
        intro: "Run the full analytics stack on your own Docker Hive cluster.",
        items: [
          "Apache Hive warehouse with HDFS storage",
          "HiveQL query console with pre-built templates",
          "Recharts analytics dashboard with eight panels",
          "Docker Compose Hadoop + Hive orchestration",
        ],
        addon: { title: "Production Hive cluster", text: "Spin up Hadoop 3.4.1 + Hive 4.0.0 with docker compose and point Zigrus at your HiveServer2." },
        note: "MIT-licensed. Run it anywhere.",
        annual: null,
      }}
      faq={{
        label: "Questions",
        title: "How Zigrus works",
        items: [
          { q: "What data does Zigrus analyze?", a: "The full Zomato restaurant dataset — 7,105 restaurants with ratings, cuisines, pricing, ordering preferences and locality. The data is loaded into a Hive warehouse with a denormalized cuisine table and a pre-aggregated stats mart." },
          { q: "How are queries executed?", a: "In local mode, an in-process HQL engine parses and evaluates HiveQL against an in-memory table store. In hive mode, the same HQL strings run against a real HiveServer2 cluster via beekeeper. The API, templates and migrations are identical in both modes." },
          { q: "Can I run my own HiveQL?", a: "Yes. The query console lets you run any HiveQL statement against the warehouse and inspect the result set. Pre-built templates cover the common analyses — top cuisines, best-rated areas, cost bands and ordering modes." },
          { q: "What charts does the dashboard show?", a: "Eight panels: top cuisines, best-rated cuisines, restaurants by area, restaurant type share, rating bands, cost bands, ordering modes and top-rated restaurants. All are powered by the same HQL templates the console uses." },
          { q: "How is the data modeled?", a: "Three tables: restaurants (master data), restaurant_cuisines (one row per restaurant × cuisine) and cuisine_stats (pre-aggregated per-cuisine metrics). Schema changes go through numbered migration files tracked in a ledger table." },
          { q: "How do I deploy to a real cluster?", a: "Run docker compose up to start Hadoop and Hive, set HIVE_MODE=hive and point HIVE_BEEKEPER_URI at your HiveServer2, and Zigrus runs the same queries against the cluster. No code changes needed." },
        ],
        contact: "Open a GitHub issue",
      }}
      cta={{
        title: "Start analyzing Zomato data on Hive",
        text: "The dashboard is live with the full dataset loaded. Jump in and run your first HiveQL query.",
        button: "Open the dashboard",
        secondary: { label: "Read the docs", href: "#resources" },
      }}
      operating={{
        title: "Local or cluster",
        text: "Zigrus runs on an in-process HQL engine for development and a real Hive cluster for production. Same queries, same schema, same dashboard.",
        link: { label: "View architecture", href: "#features" },
      }}
      resources={{
        title: "Resources",
        items: [
          { title: "Analytics dashboard", tag: "Dashboard", art: "dashboard" as const, href: "app.html" },
          { title: "HiveQL console", tag: "Query", art: "report" as const, href: "app.html" },
          { title: "Restaurant records", tag: "Data", art: "line" as const, href: "app.html" },
          { title: "Schema migrations", tag: "Schema", art: "multi" as const, href: "#resources" },
        ],
      }}
      footer={{
        columns: [
          { title: "Product", links: [
            { label: "Dashboard", href: "app.html" },
            { label: "Query console", href: "app.html" },
            { label: "Restaurant data", href: "app.html" },
          ]},
          { title: "Stack", links: [
            { label: "Apache Hive", href: "#" },
            { label: "HiveQL", href: "#" },
            { label: "Docker", href: "#" },
          ]},
          { title: "Docs", links: [
            { label: "README", href: "#" },
            { label: "Architecture", href: "#features" },
            { label: "API", href: "#" },
          ]},
        ],
        legal: "Zigrus — Zomato Restaurant Data Analysis using Apache Hive. Built with Vite, React, TypeScript, Tailwind, Recharts and Hive.",
      }}
    />
  );
}
