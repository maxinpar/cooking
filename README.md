# Cooking every dish in *Dinner*

A live tracker for a personal challenge: cooking every recipe in Nagi Maehashi's cookbook **Dinner** (RecipeTin Eats), one dish at a time, and posting each one to [r/RecipeTinEats](https://www.reddit.com/r/RecipeTinEats/).

**Live site:** [cooking.maxboucoiran.com](https://cooking.maxboucoiran.com)

Visitors can follow progress through the book and vote on what gets cooked next.

## What it does

- **Vote next.** Every uncooked dish, ranked by votes, with a top-3 podium. Each visitor gets 10 votes a day (reset at midnight Sydney time) to spend on one dish or spread around.
- **Cooked.** A photo grid of finished dishes, newest first. Each tile links to its Reddit post; dishes cooked together share one tile.
- **All dishes.** The full book, grouped by chapter, with search by dish or page and a "posted only" filter.
- **Progress bar.** Dishes posted, dishes left and percent complete, always visible at the top.

## How it works

```
Google Sheet (Public tab) ──CSV──►  index.html  ◄──JSON──►  Cloudflare Worker ── D1 (SQLite)
   dish list, status,              static page on           vote counts, daily
   photos, Reddit links            GitHub Pages             budget per visitor
```

- **Front end:** one static `index.html` with no build step, served by GitHub Pages on a custom domain. It reads the dish list straight from a published Google Sheet as CSV (parsed with PapaParse), so updating the sheet updates the site.
- **Votes:** a small Cloudflare Worker ([`worker/`](worker/)) backed by a D1 database. The daily limit is enforced atomically in SQL, so votes can't be double-spent, and visitor IPs are stored only as SHA-256 hashes.
- **Design:** mobile-first, with a sticky vote dock and accessible tab and button labels.

## How AI was used

I built this with **Claude Code** as my engineering pair. I set the product direction and made the calls; Claude wrote and changed the code. Most commits in this repo are co-authored with Claude.

Product decisions I drove along the way:

- **Start small, then iterate.** It began as a single tracker table and grew into a three-tab app as people started voting.
- **Fair voting without accounts.** A daily vote budget per visitor instead of sign-ups, with privacy by default (hashed IPs).
- **Fit the community's rules.** Links point to Reddit rather than Instagram, so the page can be shared in the subreddit.
- **Zero-ops content.** The Google Sheet stays the single source of truth, so posting a dish never needs a code change.

The cook-through itself also runs on AI: a set of Claude skills I wrote takes each dish from recipe photos to a scaled shopping list, a timed cooking plan, a photo carousel and a costed write-up.

## Run it locally

Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server 8000
```

To deploy your own vote backend, see [`worker/README.md`](worker/README.md).

## Credits

Recipes and book © Nagi Maehashi / RecipeTin Eats. This is a fan project and isn't affiliated with RecipeTin Eats.
