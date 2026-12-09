# Oʻahu species · Firefly maps from GBIF

A static page (GitHub Pages) that draws a Firefly-style map of where a species has been recorded on Oʻahu.
Pick one of the pre-built species from the menu, or choose "Another species" to search GBIF and build the map
live in the browser. Every map can be downloaded as a 3000 × 1875 px PNG.

- **Glow:** the poster series' kernels (`build/glow.py`): five log classes of records per site since 2000, each an aura,
  halo and core, tone-mapped and screened onto the moonlit relief. Pre-2000-only sites are dim dots.
- **Record rules:** GBIF occurrence search in the Oʻahu window, with coordinates, no geospatial issue, status present.
  Records blurred by more than 1 km are left off and counted in the key. A site is every record at one point
  (0.0001°).
- **Layout:** after the California Firefly poster (v5/v6). Panels go in the open water nearest their anchors, found by
  an obstacle grid (Oʻahu, dense glow, labels and panels are hard; Molokaʻi is not). The title and story run in rows
  shaped to the coast. Callouts go where they cover the least glow, and their leaders never cross other ink.
- **Type:** Noto Sans and EB Garamond, with a white core and black outline on the map. Signed "Author: Karen Lee".

Rebuild the data (`data/`) from the shared GBIF store with `build/build_site.py` in the oahu-species project.
Data: GBIF.org occurrence search (dates on each map); USGS 3DEP 1/3″ DEM; NOAA NCEI Coastal Relief Model vol. 10.
Photos are CC0 or CC BY, credited on each map. Firefly style after John Nelson (Esri).
