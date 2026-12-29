# ScopeOut

ScopeOut is a phone and laptop web app (PWA) for tracking open items on hotel renovation go-back work. Items are organized by property → sequence → unit → room. It works offline on site and syncs across devices.

Built with React + Vite. Supabase handles sign-in, cloud sync and document storage, and the app is hosted on Netlify.

## Features

**Properties, sequences and units**
- Property cards show unit count, open items and sequence count.
- Sequence cards show status (complete, in progress, upcoming, coordinate) and dates.
- The unit grid shows progress per unit, with a flag on units that have notes.

**Unit checklist**
- **Punch** at the top: a compact one-line list with room codes (KIT, LIV, MBD…), a check, a status pill and delete.
- **Scope** grouped by room, in walk-through order (Entry, Laundry, Kitchen, Dining, Living Room, Primary Bedroom, Primary Bath, Guest Bedroom, Guest Bath).
- **Existing conditions** at the bottom: a text record of existing damage. It isn't counted in open items or progress. Each item has **Move to scope** (for change orders) and **Delete**.
- Statuses cycle Open → In progress → Waiting → Deferred, plus a check for Done. Deferred items aren't counted.
- Each item can have underlined links that open a drawing or spec at the exact page.

**Add item**
- Types: Scope, Punch, Existing.
- Pick one or more rooms.
- Applies to this unit, selected units, or the whole sequence (one item per unit per room).

**Docs**
- Upload PDFs per property, grouped as Drawings, Specs, Scope, Install guides and Other.
- Built-in PDF viewer with zoom, drag, page thumbnails and a page counter.
- Opened documents are cached for offline use.

**Sync and offline**
- Data is saved on the device per account, and uploaded to Supabase when online.
- A sync button shows status (synced, saving, offline, not saved).
- Sign-in uses email and password. Accounts are created by the admin; sign-ups are off.

**Import**
- **Import data** loads a full ScopeOut data file, which replaces all data after confirming.
- It also accepts a links file, which adds doc links and notes to matching items without touching statuses.

## Project setup

```bash
npm install
npm run dev
```

Create a `.env.local` file in the project folder (it's git-ignored, so never commit it):

```
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-publishable-key
```

## Build and publish

Netlify builds are stopped to save credits, so publishing is manual:

```bash
npm run build
```

Then drag the `dist` folder onto the Netlify deploys page.

## Data privacy

Project data files, drawings and specs are **not** stored in this repo. Data lives in each user's Supabase account, and documents live in a private storage bucket where each user can only reach their own folder.

## To do

- Send list: open items per sequence, shared by text, email or copy
- Email documents
- Delete documents
- Add doc links from inside the app
- Add rooms to a unit, selected units or a whole sequence
- Photos for punch and existing-condition items
- Deliveries tab: expected deliveries, with damage and shortage logs
- AI import of scope sheets
- Split `App.jsx` into component files
