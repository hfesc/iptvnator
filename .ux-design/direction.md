# IPTVnator TV — Netflix TV Cinema Design Direction

## Visual Identity
- **Aesthetic**: Dark Cinema Streaming (Netflix TV / Living-room 10-foot UI)
- **Canvas**: 1920×1080 viewed from ~3 meters (Samsung QN90B Tizen 6.5)
- **Color Palette**:
  - Background: `#141414` (Netflix deep charcoal)
  - Surface / Cards / Modals: `#1F1F1F`
  - Controls: `#2B2B2B` / Hover `#3A3A3A`
  - Brand Accent / Live / Progress / Active Indicator: `#E50914`
  - Primary Text: `#FFFFFF`, Secondary/Muted Text: `#B3B3B3`
  - TV Focus Ring: `#FFFFFF` (4px solid + subtle elevation glow + `scale(1.08)`)
- **Typography**:
  - Clean geometric/neo-grotesque sans-serif (`'Netflix Sans', 'Helvetica Neue', 'Segoe UI', Arial, sans-serif`) for both display headings and UI controls (serif removed for modern streaming aesthetic).
  - Minimum readable size on 1080p TV: `22px`.

## Spatial Architecture & Navigation
1. **Top Navigation Tabs (`.top-nav`)**:
   - Persistent horizontal tabs on primary browse screens: **Início**, **TV ao Vivo**, **Filmes**, **Séries**.
   - Active tab marked with a `#E50914` bottom indicator bar; focused tab shifts to crisp `#FFFFFF` pill with `#141414` bold text.
   - `data-tv-horizontal` enables seamless Left/Right D-pad gliding.
2. **Collapsible Left Icon Rail (`aside`)**:
   - Collapsed width: `84px` (icons only, maximizing viewport for Hero & poster rails).
   - Expanded width on `:focus-within` / `:hover`: `248px` with dark gradient overlay revealing labels (Início, TV ao Vivo, Filmes, Séries, Calendário, Favoritos, Histórico, Buscar, Fontes, Perfis, Configurações).
   - Active item marked by `#E50914` left bar.
3. **Full-Bleed Hero Billboard**:
   - Edge-to-edge backdrop with double cinematic vignette (bottom fade to `#141414`, left readability scrim).
   - Primary CTA: high-contrast white button (`#FFFFFF` bg / `#141414` text). Secondary CTA: translucent dark glass (`rgba(109, 109, 110, 0.7)`).
4. **Curated Horizontal Rails (Sessões)**:
   - **Home**: Continuar Assistindo (`#E50914` progress bar), Em Alta · Filmes Populares, Novidades em Filmes, Séries Populares, Novidades em Séries, Minha Lista, Canais Favoritos, TV ao Vivo.
   - **Filmes & Séries**: Quick genre/category chips + Curated showcase rails (Populares, Novidades, Lançamentos) above the full virtualized poster grid.
5. **Hardware Compatibility**:
   - Preserves `html.avplay-active` and `.native-player.avplay` full transparency rules required by Samsung Tizen `webapis.avplay`.
