# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Bioscience researchers (Hailey and the friends she shares with) who keep their experiments here: they write up what they did and found, plan plates and westerns, analyze qPCR and dose-response data, and make figures. Inferred from the codebase and the owner's description; not interviewed.

## Product Purpose
A personal lab notebook that keeps notes, data, analysis and figures for each experiment in one place, so a write-up, its numbers and its figures never drift apart. Success: she reaches for it instead of a paper notebook plus Excel plus Fiji plus Prism.

## Positioning
The analysis lives inside the notebook entry: plate maps, qPCR ΔΔCt, densitometry, curve fits, statistics and (new) fluorescence channel merges all attach to the experiment they came from, and can be shared read-only with friends.

## Operating Context
Used at a desk after bench work and imaging sessions. Inputs are things a wet lab actually produces: Ct exports, plate layouts, blot scans, microscope channel images (often 16-bit TIFF from Fiji/ImageJ or a scope), BCA concentrations. Outputs are figures and methods text for slides and papers.

## Capabilities and Constraints
- Next.js (App Router) on Vercel, Supabase for auth, Postgres (row-level security) and private storage.
- Database changes ship as SQL files in `supabase/migrations/` that the owner pastes into the Supabase SQL editor; nothing applies them automatically.
- Sections: Notebook entries (methods, results, notes, sharing), Ideas, Protocols, Calendar, Friends.
- Entry tools: data tables with graphs and statistics, curve fitting, plate maps, qPCR analysis, westerns, fluorescence channel merge.

## Brand Commitments
Name: "Lab Notebook". Owner-approved direction for this redesign: the site should feel like looking through a fluorescence microscope (see `.impeccable/surfaces/`).

## Evidence on Hand
No real user images or data ship with the repo. Any demonstration imagery (for example the home page cell field) is generated and must be labeled as simulated.

## Product Principles
- Science first: color, glow and motion carry meaning about data, never decoration.
- Honest figures: tools default to choices that keep figures truthful (auto-contrast, saturation warnings, real scale bars, colorblind-safe options).
- Plain words for a new scientist: label actions by what they do.
- Everything attaches to an experiment.

## Accessibility & Inclusion
Red/green color blindness is common and journals ask for magenta/green figures; data colors must offer a colorblind-safe mapping. WCAG AA contrast for text in both themes.
