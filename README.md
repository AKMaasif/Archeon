# Archeon

**AI-assisted CAD/BIM design coordination for Gulf infrastructure and energy projects.**
*The AI proposes. Geometry and rules verify. The engineer decides.*

Archeon is a Windows desktop application (Electron) for modelling, clash detection and
clash resolution. It implements **Phase 0** of the proposal (ARC-NVZ-P01, section 11.0):
the viewer, IFC clash detection with the propose → verify → decide loop, quantities and
cost with a sample rate card, and English and Arabic commands. On top of that it has
CAD-style modelling tools so teams can build and edit 3D models in the same app.

> "Archeon" is a working name. To rename the product, change `src/shared/brand.ts`,
> `productName` in `package.json` and `productName`/`appId` in `electron-builder.yml`.

## Install on a PC

**Download:** open the latest run of the **Build** workflow under the repository's
*Actions* tab and download the `Archeon-Windows` artifact. It contains:

- `Archeon-Setup-<version>.exe` (installer with Start-menu and desktop shortcuts)
- `Archeon-<version>-portable.exe` (no install: just run it)

The build is not code-signed yet, so Windows SmartScreen will warn on first run
(*More info → Run anyway*). Signing needs a code-signing certificate (see *Next steps*).

**From source** (Node.js 22+):

```bash
npm install
npm run dev          # desktop app with hot reload
npm run dist:win     # build the Windows installer into release/<version>/
```

If `npm run dev` says Electron failed to install (this can happen after a dropped
download), fetch the Electron runtime again with `node node_modules/electron/install.js`.

### Working in the app

- **Panels:** drag the edge of the project browser, the properties panel or the bottom dock
  to resize; double-click an edge to reset it. Sizes are remembered. *View → Reset panel layout*
  restores all of them.
- **Shortcuts:** press **F1** (or **?**) for the full list. Ctrl+K opens the AI command bar.
- Closing with unsaved changes asks before discarding them.

## What it does

| Area | Features |
|---|---|
| **Modelling** | Walls, slabs, columns, beams, pipes (DN sizes), ducts, cable trays, equipment and generic boxes. Click-to-draw with grid and endpoint snapping, chained runs, Shift for orthogonal, live length/angle readout. Move/rotate/scale gizmo (W/E/R) with snapping, numeric editing of every parameter in the Properties panel, duplicate, delete, undo/redo (100 steps), levels. |
| **Viewer** | Fast three.js viewport (BVH picking, render-on-demand), 3D/top/front/right views, orthographic camera, section box around the selection, X-ray, isolate/hide, project browser by level and category, hover tooltips, measure tool. |
| **Clash detection** | Hard and clearance clashes, per discipline pair (MEP vs Structure, MEP vs MEP …) with editable clearances. BVH triangle intersection, closest-distance for clearances, and containment (an element buried inside another). Connected runs of one system and equipment resting on slabs are not reported. Clashes are grouped by likely cause, so one duct crossing eight pipes is one problem. |
| **Propose → verify → decide** | For each problem, candidates are proposed (raise, lower, lateral shift, local reroute over/under, move the crossing elements instead) by the rule engine or the AI. Every candidate is applied to a copy of the model and re-checked: new clashes, broken clearances, structural/locked elements, moves over 3 m and leaving the storey all fail it, with the reason shown. Passing options are ranked by fewest changed elements, then cost. Nothing changes until the engineer accepts; every acceptance and rejection (with reason) goes into the decision log. Hovering an option previews it in 3D. |
| **Quantities and cost** | Take-off by category, size (pipe outside diameters map to DN) and material; pipe length, wall/duct area, concrete volume, equipment count. Priced as a low–high range from an editable rate card in AED/SAR/QAR; lines the card does not cover are listed as gaps, never guessed. Each fix shows its quantity and cost delta. CSV export (Excel-ready, UTF-8). |
| **AI and languages** | Full English and Arabic interface with right-to-left layout. Command bar (Ctrl+K) in either language, e.g. *“show clashes between drainage and cable trays”* / *«اعرض التعارضات بين التصريف وحوامل الكابلات»*. Commands become a structured, schema-validated command; anything that changes the model is previewed and needs confirmation. Tags (CHW-01) are never translated. Coordination reports in English or Arabic. |
| **Exchange** | IFC import (IFC2x3/IFC4/IFC4.3 via web-ifc) keeping project coordinates for federated models, with storeys, names, tags, GlobalIds and property sets. IFC4 export with swept solids, storeys and an `Archeon_Common` property set (round-trip tested). Native `.archeon` project files include the decision log. |

### AI providers (Settings → AI assistant)

- **Offline (default):** a rule-based bilingual command parser and rule-based fix proposer. No data leaves the PC.
- **Claude API (hosted):** uses `claude-opus-5-5` with structured outputs. The API key is encrypted with the OS keychain (DPAPI on Windows) and stays in the main process. Only the elements around a clash are sent, never the whole model.
- **Ollama (on-premises):** any local open-weight model (e.g. Qwen) through Ollama’s chat API, for clients who cannot send data out.

The model only ever proposes structured edits from a fixed tool set (move, reroute, resize). It never edits geometry; the geometry engine verifies each proposal, and failed checks are sent back to the model for up to three rounds (section 4.0 / 6.0 of the proposal).

## Tests and the Phase 0 exit test

```bash
npm test          # 17 tests: clash, grouping, fixes, quantities, IFC round trip, commands, evaluation
npm run typecheck
```

`tests/eval.test.ts` is the Phase 0 exit test from the proposal: it builds a synthetic clash set by displacing services in a coordinated model and measures the share of clash groups for which at least one proposal passes verification. Current result on the sample model: **34 cases, 34/34 groups solvable (100%), 110 of 143 proposals passed verification**. The set is small and generated from one model, so treat this as a regression check rather than a field result; it should be repeated on the two public sample models named in the exit test.

## Architecture

```
src/
  main/          Electron main process: window, menus, file dialogs, encrypted settings, AI service (Claude / Ollama)
  preload/       Narrow, typed bridge exposed to the UI (window.archeon)
  shared/        Brand config and the main↔UI contract
  renderer/src/
    core/        Pure TypeScript engine, no UI: geometry, clash, grouping, fix (propose/verify), quantities,
                 IFC import/export, bilingual commands, reports, evaluation
    ui/          React workspace: ribbon, options bar, browser, properties, viewport (three.js), docks, dialogs
    store.ts     Application state, history, audit log, command execution
tests/           Vitest suites for the engine
```

Compared with section 8.0 of the proposal, the prototype runs the geometry engine **inside the app** in TypeScript (three.js + three-mesh-bvh + web-ifc) instead of a Python/FastAPI service with IfcOpenShell, so the PC install is a single installer with no server. The engine sits behind a pure module boundary (`core/`), so a Python/OpenCASCADE service can be added in Phase 1 for exact B-rep checks and server-side jobs without changing the UI.

## Next steps (Phase 1 and beyond)

- Code signing certificate for the Windows installer; auto-update.
- BCF 2.1/3.0 export and import of issues.
- A* reroute over a voxel grid with slope and bend constraints (section 5.1); today reroutes are local dog-legs.
- Zone-based loading and incremental checks for million-element federated models (section 5.6); today checks rerun on changed elements only when verifying fixes, and the full model on demand.
- Accounts, roles and permissions, on-premises server, PostgreSQL storage (Phase 1).
- Standards checking with a client rule library, and the scanned P&ID reader (Phase 2).
