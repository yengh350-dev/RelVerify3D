---
name: "RelVerify3D v4"
description: "Local spatial research console with dimensional scenes and inspectable evidence"
colors:
  blue: "#285fbb"
  blue-hover: "#214f9c"
  nav: "#172730"
  nav-active: "#314c62"
  nav-hover: "#283f4d"
  nav-text: "#bdcbd6"
  work-frame: "#203545"
  work-frame-text: "#e0ebf2"
  page: "#f5f7f9"
  panel: "#fff"
  panel-soft: "#fafcfd"
  context: "#f0f4f7"
  ink: "#233340"
  muted: "#5d6e7c"
  inspection-text: "#4f6b80"
  control-note: "#506b80"
  placeholder: "#596b7a"
  secondary-action: "#314656"
  line: "#dce3e8"
  field-line: "#cbd6de"
  completed: "#226347"
  completed-bg: "#edf6ef"
  progress: "#23589c"
  progress-bg: "#edf3fd"
  error: "#9b333b"
  error-bg: "#fff1f1"
  paused: "#825b26"
  paused-bg: "#fbf3e8"
  danger: "#a43839"
  route: "#5994dd"
  trace: "#f0a35b"
  measurement: "#825823"
  measurement-bg: "#fff5e5"
  evidence-bg: "#edf3f7"
  evidence-text: "#526d80"
  industrial-options: "#263e4b"
  industrial-options-line: "#52636b"
  industrial-options-hover: "#405b69"
typography:
  headline:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "28px"
    fontWeight: 650
    lineHeight: 1.4
    letterSpacing: "-0.035em"
  title:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "19px"
    fontWeight: 650
    letterSpacing: "-0.02em"
  section:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "16px"
    fontWeight: 650
  body:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.75
  label:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "12px"
    fontWeight: 550
  control:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "13px"
    fontWeight: 550
  navigation:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "13px"
    fontWeight: 400
  status:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.2
  quantity:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "19px"
    fontWeight: 550
  mono:
    fontFamily: "ui-monospace, SFMono-Regular, monospace"
    fontSize: "12px"
  industrial-count:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.5
  narrow-viewport-caption:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "10px"
rounded:
  flush: "0"
  annotation: "3px"
  status: "4px"
  coordinate: "5px"
  control: "6px"
  compact-panel: "7px"
  panel: "8px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "16px"
  content: "20px"
  section: "24px"
  outer: "32px"
components:
  button-primary:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
    padding: "0 10px"
  button-primary-hover:
    backgroundColor: "{colors.blue-hover}"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.secondary-action}"
    rounded: "{rounded.control}"
    padding: "0 10px"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "9px 11px"
  navigation:
    backgroundColor: "{colors.nav}"
    textColor: "{colors.nav-text}"
    rounded: "{rounded.control}"
    padding: "11px 14px"
    typography: "{typography.navigation}"
  badge-completed:
    backgroundColor: "{colors.completed-bg}"
    textColor: "{colors.completed}"
    rounded: "{rounded.status}"
    padding: "5px 7px"
    typography: "{typography.status}"
  form-panel:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.panel}"
    padding: "24px"
  coordinate-readout:
    backgroundColor: "{colors.panel}"
    textColor: "#365e7b"
    rounded: "{rounded.coordinate}"
    padding: "12px 0"
  world-toolbar:
    backgroundColor: "{colors.work-frame}"
    textColor: "{colors.work-frame-text}"
    rounded: "{rounded.flush}"
    padding: "0 13px"
    height: "44px"
  industrial-options:
    backgroundColor: "{colors.industrial-options}"
    textColor: "#ecf0ee"
    rounded: "{rounded.flush}"
    padding: "9px 14px"
  evidence-ledger:
    backgroundColor: "{colors.panel}"
    textColor: "#425c6d"
    rounded: "{rounded.compact-panel}"
  boundary-note:
    backgroundColor: "{colors.evidence-bg}"
    textColor: "{colors.evidence-text}"
    rounded: "{rounded.control}"
    padding: "19px 22px"
---
# Design System: RelVerify3D v4

## Overview

**Creative North Star: "Professional research control room"**

RelVerify3D connects metric scenes, mission configuration and inspectable evidence in a local research console. Dark ink navigation and dark three-dimensional work framing make orientation immediate; cool light pages keep projects, records and model evidence readable. The dimensional world supplies the main visual character, while fine rules, modest corners and tabular measurements organize the surrounding interface.

Blue carries actions and focus. Warm orange distinguishes actual motion from a blue planned route; green belongs to explicit completed or supported states. Images contribute context: the research-space cover is labeled generated concept art, and the six catalogue images are native captures of the software's synthetic scenes. Restrained motion supports browsing; configuration, execution and evidence are not staged through page-load choreography.

**Key Characteristics:**
- Dark workspace navigation and dimensional work framing around light reading pages.
- Local Manrope with Chinese platform fallbacks and tabular metric values.
- Project → scene → simulation → persistent experiment → replay/export continuity.
- Actual native scene imagery, explicit provenance and local/synthetic research boundaries.
- Visible content under reduced motion, with an optional static gallery.

This is a fresh post-build scan of `web/src/style.css`, `web/src/App.tsx`, the shipped React Bits adaptations and final v4 screenshots. Visual authority is the user's confirmed professional research-console direction, recorded as assigned direction 7, FORM seed `8b273420`, in `.impeccable/direction-v4.md` and the `web/index.html` contract. The implementation is code-led; no approved pixel-exact comp was supplied. This v4 record supersedes the existing v3 token, seed and layout record while retaining the confirmed local font, dimensional inspection, source disclosure and keyboard/reduced-motion commitments. The stale v3 text in PRODUCT's earlier sections is context, not the v4 implementation specification; its authorized v4 addendum constrains this record.

Scope is local, CPU-first research. The build contains metric synthetic worlds, licensed CAD/material assets, saved experiments and replay, actual BARN CPU training and actual ordering benchmarks. It does not establish hardware validation, GPU training, VLM inference, public deployment, accepted/funded research, adoption or scientific novelty. These boundaries constrain how images, states and metrics are presented.

## Colors

The palette combines cool paper and ink with an ultramarine action voice; warm motion and semantic result tones remain task-specific. Frontmatter values are the normative extraction of recurring v4 roles. The CSS currently combines custom properties and literal component colors rather than a complete generated token library. The sidecar's eight-step OKLCH strips are synthesized palette previews, not additional production CSS tokens.

### Primary
- **Action Blue** (`blue`) controls execution, links and focus. **Action Blue Hover** (`blue-hover`) darkens primary buttons on hover.
- **Planned Route Blue** (`route`) is the route legend's line; it is distinct from the primary button fill.

### Secondary
- **Motion Orange** (`trace`) identifies actual simulated traces against the blue route.
- **Measurement Amber** (`measurement`, `measurement-bg`) belongs to the two-point measurement readout. **Paused Amber** (`paused`, `paused-bg`) marks paused/interrupted status; measurement and paused state are not interchangeable.

### Tertiary
- **Completed Green** (`completed`, `completed-bg`) marks explicit completed or installed/trained states. Green never establishes physical safety or scientific validity.
- **Progress Blue** (`progress`, `progress-bg`) marks queued/running states. **Failure Red** (`error`, `error-bg`) marks failed/blocked/timeout; **Destructive Red** (`danger`) is the deliberate destructive confirmation action.

### Neutral
- **Navigation Ink** (`nav`) surrounds workspace identity, navigation and user context. **Active Navigation Slate**, **Hover Navigation Slate** and **Navigation Text** describe the active, hover and resting link roles.
- **Work Frame** and **Work Frame Text** frame viewport tools and the live-world legend. The actual scene's ground/material colors remain renderer content.
- **Cool Page**, **White Panel**, **Soft Panel** and **Project Context** describe reading surfaces, configuration panes and the current-project strip.
- **Reading Ink**, **Muted Text**, **Inspection Text**, **Control Note** and **Placeholder** describe body and operational secondary copy. The corrected placeholder/white, control-note/soft-panel and verification-count/white pairs were checked above 4.5:1 in the final fix evidence; this is a targeted check, not a comprehensive accessibility certification.
- **Fine Rule** and **Field Line** divide information and bound fields. **Evidence Ground** and **Evidence Text** group method/source caveats without making them look like failures.
- **Industrial Options**, **Industrial Options Line** and **Industrial Options Hover** extend the dark work frame for the scene/camera row in `industrial-scene.css`. The hover fill is `#405b69`, not a border color. The surrounding professional-console palette is unchanged.

**The Semantic Color Rule.** Keep actions, planned routes, actual traces, measurements and result states tied to their implemented meanings. A completed server job is not evidence that every simulated task succeeded.

The CSS declarations `--orange` and `--panel` survive as aliases, but the former is not the actual trace/measurement role and the latter is not used via `var()` in the current sheet. Their existence does not override the colors visibly used by those components.

## Typography

**Display and Body Font:** locally supplied Manrope, exposed as `LabSans`, with the exact platform fallback stack in frontmatter. The variable face is declared for weights 200–800 with `font-display: swap` and `font-synthesis: none`. Font source is `dist/assets/lab-sans.woff2`; its SIL Open Font License is retained in `dist/assets/font-LICENSE.txt`.

**Label/Mono Font:** metric values use the main sans with tabular figures. Code and keyboard hints use `ui-monospace, SFMono-Regular, monospace`; operational timestamps/identifiers also use compact mono or tabular figures. The font fallback is not a replacement display identity.

**Character:** restrained, rounded Latin forms meet practical Chinese sans text. Heading weight and tight tracking establish hierarchy; tabular numerals keep changing distances, coordinates and clocks stable.

### Hierarchy
- **Headline:** the global page heading role (28px, weight 650, line-height 1.4, tracking −0.035em); page headings reduce to 24px below 800px. The simulation heading has its own 22px base, 20px compact-desktop/tablet, and 22px narrow-mobile treatment.
- **Title / Section:** recurring section headings use the frontmatter title (19px) and section (16px) roles. Dense workbench pane headings use 12px rather than the page hierarchy.
- **Body:** root size is 14px; normal paragraph line-height is 1.75. The body role describes that reading baseline, not an assertion that every paragraph in the current build is 14px. Page explanations are 13px/12px and catalogue/support descriptions commonly remain 11–13px.
- **Label / Control:** form labels and corrected operational hints use 12px; simulation fields, config tabs, playback actions/selects, simulation toolbar actions and verification action copy use 13px. Field controls retain context-specific heights. Native general buttons inherit the root 14px; linked `.button` controls use 13px.
- **Status:** badges use 12px, weight 500 and line-height 1.2. **Quantity:** desktop telemetry uses 19px/550; compact desktop uses 16px and narrow mobile 17px. Coordinates, clocks and other numerical readouts retain their local hierarchy and units.
- **Industrial count / narrow viewport caption:** 11px applies only to the secondary obstacle/task-count line. The 10px role applies only to the small viewport title at the 650px breakpoint, where the toolbar also carries icon controls. These local density exceptions do not reduce form labels, action copy or the recommended reading scale.
- The overview cover and auth artwork use a larger editorial heading in their image composition. Those one-surface sizes are not a new universal display scale. The optional gallery draws graphic captions with its custom sans canvas font; no font CDN is required by the app's chosen default.

**The Reading Hierarchy Rule.** Lead with the heading, then explanation and relevant metadata. Project domains belong in the card footer; local-workspace context belongs below the auth heading and explanation. Breadcrumbs and navigation group labels remain functional wayfinding.

**The Visible Content Rule.** Essential scene cards are visible before an animation effect runs. Reduced motion or an absent effect must leave their images and entry actions available.

Remaining catalogue chips, table headers, projected geometry labels and small legal/source captions include 8–11px text. Record their existence honestly, but do not canonize them as a recommended reading scale for future screens. The final operating overrides at the bottom of the stylesheet take precedence over older smaller declarations higher in the cascade.

## Layout

The desktop shell has a fixed left navigation (224px), a white topbar (66px), a current-project strip (minimum 42px), and a flexible light content area. Pages are centered inside a maximum 1500px width, with 30px top, 34px side and 42px bottom padding at the base desktop size. The source uses recurring 6/12/16/20/24/32px intervals alongside contextual values; these are observed literals, not an existing `--spacing-*` registry. The page heading and action cluster precede the surface content.

The overview pairs a wide contextual image with a practical continuation action, then a project/scene/simulation/evidence strip, recent-run ledger and project ledger. Its wide desktop ledger columns use a 1.7:1 relationship; compact desktop uses 1.5:1. Project and scene catalogues use three image-led columns, then two at 1080px and one at 560px. Project card content starts with the project title; domain, run count and asset count follow in its ruled footer. The current project is explicit in the shell and retained across pages.

The simulation workbench is adjacent configuration, flexible native world and metric inspector. Its base columns are 226px / minmax(320px, 1fr) / 236px, with height `calc(100dvh - 219px)`, a 620px minimum and 1100px maximum. This is a scrolling research document on shorter displays, not a guarantee of an entirely visible one-screen tool. At 1700px the side panes expand to 246px and 260px; at 1280px they compress to 200px and 207px around a 285px minimum world. Desktop configuration and inspector panes can scroll internally. The scene toolbar, route/trace legend, playback and telemetry remain attached to the world.

### Responsive behavior
- **1280px:** navigation becomes 204px, page side gutters 25px, controls/panes compact, and the canvas-toolbar label is hidden while named icon controls remain.
- **1080px:** the inspector moves below the world/configuration row into two evidence columns; workbench height becomes automatic and its inherited maximum height is removed (`max-height: none`). All stacked panes participate in document layout, so the footer follows their content. Catalogue grids become two columns, assets and training sections become single-column, and the overview project ledger is omitted while project navigation remains available.
- **800px:** navigation becomes a 224px off-canvas drawer over a scrim; the shell drops its left margin, the topbar becomes 58px, and page gutters become 20px. Search becomes a compact icon trigger. Relation configuration compresses from 244px to 210px beside the world.
- **760px:** simulation configuration/inspection have no maximum height or internal overflow; the legend wraps. These panes therefore remain full-height parts of the document on mobile.
- **560px:** page gutters become 16px and heading actions wrap below the title. Simulation becomes world/playback/telemetry first, configuration second, inspector third. The world canvas is 365px high; the world-pane minimum is 575px. Scene-entry controls are at least 42px high, mobile playback controls 41px, and configuration fields 42px. Auth artwork is hidden and a local-brand form occupies the width. Relation world precedes its controls, with a 355px canvas. The gallery has a separate 72px instruction rail; desktop uses 48px.

Wide research tables keep `overflow: auto` on their own bounded container; tabs can scroll locally. The 810px dataset table and 490px narrow overview ledger do not redefine document width. Paint containment bounds the cover/orbit, flexible grid children have `min-width: 0`, and the document clips horizontal overflow without suppressing table scrolling. Final targeted geometry inspection measured root width 1269 ≤ 1280 and 379 ≤ 390 after the readability corrections.

The relationship canvas explicitly displays at 100% width and height of its container; labels project in that same CSS coordinate field. DPR affects the backing store only. Final QA used temporary DPR fixtures: at 1280px the DPR-2 fixture produced backing dimensions 1384 × 810 (engine cap 1.8) with a displayed extent 769 × 450; the resized narrow capture displayed 345 × 355. The fixture restored the browser's native devicePixelRatio after renderer initialization, so final captures retain native widths (1269px desktop, 379px mobile) without image resampling. This proves fixture-rendered alignment and sizing, not a change to the operating system's display settings.

**The Connected Evidence Rule.** Keep the current project, configuration, run status, metric inspector and exported evidence connected. A browser preview becomes a persistent experiment only when the user submits the server run.

Navigation has two functional groups: Research Workspace (overview, projects, scenes/tasks, simulation, relation verification) and Data & Evidence (experiments, assets, data/models), with settings and method/help in the bottom group. Deep links select a domain or saved scenario, enter a persisted run's replay, and open an experiment detail. Search is a modal project/page chooser opened by the trigger or Cmd/Ctrl+K, closed with Escape, with a focus trap and restored prior focus.

### Industrial operations layout (4.3)

**The Persistent Configuration Rule.** The scene/task heading and three tabs—任务配置, 任务点 and 工况与校核—stay sticky inside the configuration pane. Keep the existing compact desktop width: longer tab labels may wrap to two lines while remaining fully readable. Revealing a preflight report scrolls it into view below the retained tabs without animation. Mobile retains the world/playback/telemetry-first stack, followed by full-height configuration and inspection; rule rows gain touch space at 650px rather than widening the document.

## Elevation & Depth

Three.js geometry, imported CAD, Gaussian assets, lighting, PBR maps and the actual synthetic world provide scene depth. Reading panels are flat at rest; tonal fields and fine borders separate content. Primary buttons have a small ambient lift, a hovered project card has a soft separation shadow, projected labels have minimal separation, and search/toast overlays use stronger ambient elevation. No hard offset shadow is established as the house style.

### Shadow Vocabulary
- **Primary action:** `0 2px 3px #173c6d12`; hover `0 3px 7px #173c6d1c`.
- **Project-card hover:** `0 7px 22px #28475913`.
- **Active configuration segment:** `0 1px 3px #193e5912`.
- **Projected mission label:** `0 2px 4px #192d3b14`.
- **Search overlay:** `0 16px 60px #071c344d`; **toast:** `0 8px 30px #14263326`.

**The Viewport Depth Rule.** Let native geometry, CAD, materials and lighting carry physical depth. Keep reading and configuration panels flat, using fine borders and tonal separation.

State transitions are short: native buttons use 160ms background/border/shadow transitions, project cards 200ms border/shadow, and the drawer 200ms ease-out. Scene-card entry is a 12px, 300ms `power3.out` translation with no opacity animation. `AnimatedContent` has no hidden default, scopes its effect with GSAP matchMedia, kills triggers/timelines and reverts on cleanup/preference changes. The overview's lone decorative orbit uses a slow 55s linear turn and is checked against reduced motion at mount; it is hidden below 800px. The optional gallery uses drag/wheel/arrow-key movement with interpolation rather than driving task execution. Its preference branch is evaluated at render/effect initialization and uses a horizontally scrollable static figure list under reduced motion.

Reduced-motion CSS removes transitions/animations and smooth scrolling. Simulated motion remains user-controlled research evidence. The final reduced-motion QA loaded production bundles through a temporary pre-initialization matchMedia fixture; it showed six visible cards with loaded native images and six static gallery figures. This is a simulated browser preference test, not proof of an OS preference change. Fixtures are temporary and excluded from delivery.

## Shapes

Corners are quiet and compact: annotations use 3px, status tags 4px, coordinate groups 5px, buttons/fields and caveat strips 6px, compact table/mobile-pane containers 7px, and main form/catalogue/workbench surfaces 8px. The main world frame is rectangular and flush inside its containing panel. Line icons use Lucide SVG strokes; circles appear where they have meaning (avatars, status dots, workflow steps, orientation geometry), not as substitute glyph icons.

Geometric planning envelopes, rendered object bounds and scientific chart lines belong to the evidence vocabulary. A circle/sphere is not a decorative badge when it represents a clearance proxy. Material finishes and individual object colors remain content assets rather than universal shape/color rules.

## Components

### Buttons
Compact and deliberate. Native buttons have a 38px minimum height, 6px corners, horizontal padding of 10px and weight 550; linked `.button` actions use a 40px minimum, 8px/15px padding and 13px text. Primary is Action Blue/white; secondary is a bordered white field with Secondary Action text. Primary hover darkens, secondary hover tints and changes its border, and active native buttons press by 1px. Keyboard focus uses a 2px blue outline with 3px offset. Disabled buttons use 0.5 opacity and a non-action cursor. Context-specific larger touch dimensions are documented in Layout.

Destructive actions start as quiet red text, then expand to an inline warning with explicit confirm/cancel. UI gating improves clarity; server authorization remains authoritative. The inherited generic hover on the solid danger confirmation is not canonized as a safe destructive-hover pattern.

### Inputs / Fields
Labels are attached to bordered white controls with 6px corners, 9px/11px base padding and a 40px minimum height. Fields carry explicit names, axis/unit hints, input restrictions and validation errors. The same blue keyboard outline applies to inputs/selects/textareas; placeholders use the corrected secondary color. Running/paused browser simulation locks dependent configuration until reset. Server-side schema/geometric validation remains separate from client hints.

### Navigation / Search
Navigation links combine a Lucide icon and readable Chinese label, at 13px within a 42px minimum row. Active slate and white text establish location; hover deepens the local field. Group labels, breadcrumb and current-project selector are wayfinding. Mobile drawer opening/closing and route changes retain the shell's context. Search is a white, softly elevated, keyboard-accessible modal; it searches accessible project names and named pages, not experiment content or semantic vectors.

### Badges / Progress / Feedback
Status tags are compact rectangular fields with a tiny dot and a literal state label: ready, queued, running, paused, completed, blocked, timeout, failed, cancelled and interrupted. Progress/complete/failure/paused families have distinct foreground/background/border treatment. Color is accompanied by text. Job states and internal simulated outcomes are independent. Loading uses a labeled status region; inline errors use an alert region and actionable copy; empty states give the next usable action. Toasts are dismissible status messages and expire after six seconds. Upload, auth, persistence and run actions visibly gate busy/disabled states instead of fabricating immediate results.

### Cards / Containers / Evidence Ledgers
Project cards use actual engine thumbnails, title/description, then a ruled metadata footer. Scene cards use native images, scene title, physical extent, task intent, supported-device tags, provenance class and an entry action; filter tabs preserve the six available domains. Generic form/data panels are white with fine borders and 8px corners. Table containers are locally scrollable with compact headers, tabular values, hover rows and meaningful result tags; experiment details provide configuration, metrics, event/trajectory plots, download/export and replay links. Quantities come from loaded records, never decorative summary counts.

### Dimensional Workbench / Metric Inspector
The world toolbar uses dark framing and named icon actions for camera/world inspection, focus, measure, clear and snapshot. The light playback strip provides execute/pause, single step, reset, display-speed selection and simulated time. Telemetry distinguishes traveled distance, speed, completed tasks and modeled planning clearance. The inspector names its selected entity/reference, gives X/Y/Z in metres, renders bounds/source/orientation, controls visible layers and shows the event log. Arm joint readouts, kinematic FK/IK and two-point measurement remain actual data; arm contact and true dynamics are unmodelled. Planned-route/actual-trace colors retain their legend.

**The Reference Point Rule.** Name the selected entity and its coordinate reference before displaying dimensions or orientation. Render bounds, planning envelopes, surface measurements and observed relation coverage remain separate quantities.

### Industrial Scene / Inspection Controls (4.2)
The scene/camera row stays between the existing toolbar and canvas. It names the current layout, reports the actual planning-obstacle/task counts, and exposes **现场视角** and **建筑剖切**. Its dark fill and light text belong to the work frame; they do not introduce another application theme. Below 650px the row wraps and its button/checkbox label have 40px minimum height. Native fullscreen expands the entire world pane to `100dvh`, with the flexible canvas above the retained playback and telemetry. Escape uses the browser's fullscreen behavior; ordinary page navigation remains outside this mode.

The industrial overview uses an oblique view from the +Z side, with camera-facing walls and roof cut away so routes and equipment remain legible. **现场视角** restores the complete hall and uses an eye height of 1.8m, or 1.65m in the arm cell. Canvas-focused WASD/arrow keys translate the inspection camera; Shift takes a larger step. Camera translation is bounded by the navigation rectangle and modeled obstacle envelopes. This is a viewing control, not a walking-agent or physical collision model. Orbit, zoom, top view and overview remain available; returning to overview/top view restores cutaway.

Overview and narrow canvases use T1–T5 task IDs; selecting a task keeps its full name, and the task list remains the reading source. In onsite inspection, extent/origin labels and task labels behind modeled obstacle boxes are hidden to avoid reading through equipment. Rendering coordinates continue to use CSS canvas dimensions. Meter extents, object coordinates, dimensions, source labels and route/trace colors retain their existing meaning.

Industrial warehouses and production halls are authored meter-scale geometry. The warehouse is 42 × 30m with 18 planning obstacles and five tasks; the factory is 44 × 32m with 16 planning obstacles and five tasks. Steel columns/baseplates, corrugated enclosure, clerestory windows, roller doors, roof trusses, skylights, light housings, cable trays, dock areas, painted work zones, floor joints and drainage give the space industrial scale. Detailed racks, pallets, cartons, drums/totes, CNC doors/windows/control panels, conveyors and packing/electrical stations are organized by task layout. Repeated construction uses instanced geometry rather than one draw per visible part.

The lighting/material vocabulary is neutral gray concrete, differentiated metal/paint/cardboard/wood/rubber, warm sun and restrained emissive fixtures. Existing CC0 concrete textures remain the floor source; the renderer reduces their coarse color variation and normal strength. Material microstructure and procedural signs are content-level assets, not UI palette tokens. Actual WebGL captures replace the warehouse/factory/workcell catalogue previews and keep adjacent provenance JSON; no generated photograph is presented as a live scene.

The industrial AMR uses its declared 0.34m planning radius and readable wheel/sensor/light detail; PPE personnel use a 0.42m radius and 1.8m height, with limb phases driven by mission time. Equipment details stay inside their conservative planning AABBs. Perimeter architecture and dock context sit outside the navigation rectangle, and roof services above the declared flight ceiling. Zones and floor markings do not pretend to block paths. In the 6 × 5m arm cell, the perforated bench, fixture markings, air/electrical services, tool cabinet, HMI/e-stop and mesh guarding are visual context; arm contact and collision remain explicitly unmodeled. The cell's 4.6m eave and 3.2m upper clearance are architectural dimensions, not a validated robot safety envelope.

**The Industrial Evidence Rule.** Greater visible detail must not silently change a saved experiment or imply physical validation. New warehouse/factory configurations explicitly choose `industrial-v1`; a saved configuration without a layout field stays `legacy`. Geometry, task positions, planning obstacles and displayed source/boundary descriptions must remain consistent. Parameterized scenes are not calibrated site scans, real sensor observations or high-fidelity factory physics.

### Industrial Operations / Preflight / Service (4.3)

The 工况与校核 tab extends the existing light control pane, using ruled rows, tabular metric values and the incumbent blue/amber/red/green meanings. Its three profiles are **几何基线** (`baseline`, geometry without zone speed limits or service dwell), **日常作业** (`shift`, slow zones and timed task service), and **局部检修** (`maintenance`, those rules plus a full-height closed area). Non-baseline profiles apply to authored `industrial-v1` warehouse/factory scenes. Profile controls follow the execution/replay lock; unsupported layouts retain a disabled profile selector and explanatory copy. The summary distinguishes physical obstacles from keepout zones, reports selected-task service time, and names the authored personnel route's speed when enabled.

**The Operational Evidence Rule.** Preflight is a separate worker calculation for the current configuration. Show the text-bearing static verdict, individual checks, JSON export and model boundaries together. Changing configuration cancels the pending request and clears its report; busy, locked, missing-world and read-only states disable new audits. A passing static report does not prove dynamic execution, optimal ordering or real-world safety.

The report checks the configured start/target clearance margin and each target's static path from the start, with dynamic obstacles excluded from planning. The authored personnel route is sampled at 201 points over one cycle against static envelopes and the navigation boundary; this is a sample check, not a continuous collision guarantee. Car reports explicitly defer turning feasibility to execution; arm reports use inverse kinematics without link-collision validation. Rule counts, service seconds and omitted physics remain visible. Worker concurrency and timeout failures surface as errors; they do not produce a passing report.

**The Operational Layer Rule.** A rule row focuses its authored scene region; the inspector names its ground-center reference, X/Y/Z range, full-height policy and source. Speed rules use the device reference point's ground projection. Keep floor paint, optional planning-volume outline and physical cones/barricade distinct: hiding operation paint leaves the keepout cones/barricade visible and does not change planning constraints. Two-point measurement remains a surface-distance tool. The orientation row explicitly reads 设备航向 even when a rule is selected.

**The Service State Rule.** Show remaining service seconds in both the live execution strip and active task annotation; completed tasks receive an explicit 已完成 label and a completed marker color. Compact task labels retain the status suffix. During service, separate overlapping device/task labels in screen space while preserving their world anchors; keep device/clearance labels distinct too. The live strip also reports current speed limit, accumulated service/wait time and any recorded violations. Color supports these text states and never establishes physical safety.

### Relation Verification
The adjacent configuration/world surface separates current belief, hidden world and stale memory modes. Projected object labels carry fresh/target/selected/memory styling while sharing the canvas's CSS projection dimensions. Observation budget, strategy, reproducible seed and deterministic Chinese/English keyword query parsing configure the round. The outcome displays observation coverage and the next evidence-gathering view, followed by evidence rows and saved rounds. The server reruns and saves the complete round; browser observations are not silently written as a persisted experiment. There is no connected VLM, real perception system or probabilistic hardware guarantee.

### Optional Spatial Gallery
The gallery is supplementary scene browsing; entry controls remain in the catalogue below. It uses the actual six scene images in an OGL curved gallery (bend 1.5, white captions, scroll speed 2, interpolation 0.05) with pointer/touch drag and arrow-key navigation. Captions and the instruction sentence occupy separate regions: a dedicated 48px desktop/72px narrow instruction rail avoids the earlier collision. Reduced motion renders a static, horizontally scrollable list of figures with captions and the same instruction rail. The gallery's native canvas font is not promoted into the app's title identity.

### Persistence / Roles / Assets
Project selection alone is stored as `rv.project` in localStorage. Better Auth manages the authenticated local session; its HttpOnly/SameSite cookie is separate from browser preference state. SQLite/WAL stores accounts, projects, scoped viewer/editor membership, scenario configurations, assets, jobs/results, complete relation rounds, settings and audit events. Global roles are administrator, researcher and viewer; project ownership/administration governs member management, project editors can write, and global viewers cannot write. A disabled/hidden client action does not replace server permission checks.

Browser live simulation is a preview. **Save configuration** persists a scenario; **submit server experiment** creates a queued worker job with a frozen configuration and ultimately stores actual metrics, events, telemetry, sampled trajectory and limitations. **Replay** loads that saved result; replay speed affects display only. Restarted unfinished server jobs become interrupted. The interface includes cancellation and export; it does not claim distributed execution, cloud sync or autosave of every local edit.

The imagery record is traceable through `docs/SOURCES.md`, `docs/SOURCES.json` and adjacent asset JSON. `research-hangar-v4.png` is an imagegen concept cover, visibly labeled as non-experiment imagery. The warehouse, campus, solar, factory, workcell and BARN JPGs are native viewport-only captures of the current Three.js synthetic/kinematic scenes, with no retouching declared in their source cards. Metric/CAD scenes use retained Third-Party records for Three.js, Spark, ROBOTIS, URDF/orientation utilities, Poly Haven and Khronos assets. Uploaded GLB/PLY/splat/JSON assets are validated and associated with projects; native asset dimensions remain distinct from calibrated metric simulation.

Manrope is locally hosted under OFL. React Bits AnimatedContent and CircularGallery were adapted from pinned commit `63a008de65732d73010bd219d25d15c47739bb31`; their license is MIT plus Commons Clause, not unrestricted MIT. GSAP uses its Standard No Charge License, animejs MIT, OGL Unlicense and Lucide ISC. Retain the exact source/lockfile/hash/license ledger rather than declaring all dependencies MIT. Carbon, Leva, React Three Fiber, Motion and UIverse are reference-only, not copied whole-site identities. The sidecar supplies ten scoped, framework-free snippets representing built primitives; it does not replace the live renderer, network behavior or permission system.

## Do's and Don'ts

### Do:
- **Do** preserve the dark navigation/light reading/dark work-frame relationship on new surfaces.
- **Do** keep the actual dimensional world, playback controls and metric inspector connected to the current scene.
- **Do** preserve units, tabular values, selected-entity references, source labels and the distinction between job completion and simulated outcome.
- **Do** retain the corrected operational scale: labels and scientific hints at 12px, operational control copy at 13px, and root reading copy at 14px.
- **Do** keep wide tables in their own scroll containers and put the mobile world/playback before full-height configuration and inspection.
- **Do** retain visible-by-default cards, the reduced-motion gallery fallback, keyboard focus, disabled actions and text-bearing status states.
- **Do** keep shipping raster provenance alongside each image and retain the font/component/asset license records.

### Don't:
- **Don't** restore the superseded v3 seed, palette values, pane dimensions or horizontal-navigation model as the v4 system.
- **Don't** place domain or security eyebrows above project/auth headings or promote surviving tiny auxiliary text into a new-screen reading scale.
- **Don't** let a renderer's DPR backing dimensions determine its displayed CSS extent or projected-label coordinate field.
- **Don't** substitute a generated cover or a scene thumbnail for an experiment result, hardware photograph or calibrated physical measurement.
- **Don't** present deterministic keyword parsing as VLM inference, CPU distance regression as validated navigation success, or known synthetic geometry as real-world generalization.
- **Don't** use green, a completed job or a zero counter to imply unmodelled arm contact/collision safety, flight dynamics, public deployment or scientific novelty proof.
- **Don't** turn incidental object/material colors, inherited destructive-hover behavior or isolated illustration dimensions into universal visual tokens.

The existing `.impeccable/review-v4/detector.json` contains 252 pre-refresh advisories produced against the v3 DESIGN record. The different v4 source palette, local/mono font stack, shell and component vocabulary are intentional supersessions documented here. Incidental scene colors, small metadata and context-specific literals are not all promoted to tokens merely to make a detector quiet. No detector was rerun for this documentation pass, no old findings were erased, and this record does not claim 252 independently cleared defects. The fresh reviewer correction batch and its supplied final screenshot record are the finish evidence for the six requested material fixes; this document fulfills the persistence fix.

Not canonized: surviving tiny auxiliary/table/catalogue captions, the generic solid-danger hover, unused aliases, obsolete v3 tokens/dimensions/seed, default canvas caption font as a display identity, and individual synthetic scene/material colors are not rules for new surfaces. They are either limited implementation details or remaining craft limitations; source declarations are not proof of comprehensive contrast, accessibility or external quality certification.


## 4.1 研究流程收敛（2026-11-02）

本轮由用户明确授权自主批判、排序和修复，因此没有重复询问视觉风格或下一步优先级。沿用专业科研控制台方向。

- 总览从概念展示改为当前项目的下一步、可继续配置和最近实验。图片仅作背景语境并标明概念场景。
- 仿真区明确区分本机草稿、已保存配置、未保存修改和只读回放；保存、更新、另存和提交各有单一语义。需要项目时就地创建并继续。
- 实验页以任务有效性为前提；结果对照显示条件差异、基准和完整依据，不让失败短路径进入排名。
- 计数使用整数，缺失值不补零，相对路程差写明符号定义。手机总览在同一视口内展示任务结果和查看操作，长名称换行。
- 异步数据按路由取消，后台任务页与总览仅在有活动任务时轮询；页面异常有独立恢复入口。

独立 A 审查提出工作流、证据与恢复问题；独立 B detector 记录 354 项（2 warning、352 advisory），其中包含画廊字体正则误报。它们不是 354 个已证实的功能缺陷。本轮优先修复可复现的用户阻塞与证据误导，保留字号/色彩 token 统一和主包拆分为后续工程工作，不为清空 advisory 改写整个设计系统。

验收边界：81 项自动化检查及 15 项浏览器检查通过。桌面/手机进行两批检查，随后仅定向确认未决定位项和手机表格。记录见 reports/v4.1-validation-summary.json。当前已知几何运动学与合成观察模型的限制须在产品中持续可见。

## 4.2 工业场景细化归档（2026-11-02）

用户要求替换过于简单的工业空间；本轮扩展三维内容与场景操作，沿用已确认的专业科研控制台。以上工业组件记录取自 `dist/industrial-*.js`、`dist/mission-view.js`、`dist/scene-materials.js`、`web/src/industrial-scene.css`、`web/src/App.tsx` 和 `reports/v4.2-ui/round2/` 的实际画面。它不覆盖旧版本记录，也不将 UI、规划包络、建筑背景和机械臂接触模型混为同一层。

一次 detector 输出为六项 advisory，记录保留于 `reports/v4.2-design-detector.json`。11px/10px 的限定用途及工业操作行 hover 色在本文件据实记录；另外三项是渲染材质/设备标牌颜色，不应强行套用界面语义色。没有为清空报告重跑 detector，也没有声称六项都是功能缺陷。独立视觉评审、浏览器及几何执行证据分别见 `reports/v4.2-visual-review.md`、`reports/v4.2-ui/` 和 `reports/v4.2-scene-audit.md`；具体测试结果以各报告为准。


## 4.3 工业工况与校核归档（2026-11-06）

本次仅记录已经实现并复核的工业操作扩展，保留 v4 专业科研控制台、既有 token、CPU-first 和人工米制场景边界；不更换视觉方向或迁移 PRODUCT 结构。依据为 `web/src/App.tsx`、`web/src/components/IndustrialOperationsPanel.tsx`、`web/src/industrial-operations.css`、`dist/industrial-operations-view.js`、`dist/mission-view.js`，工况与校核语义另核对 `dist/industrial-operations.js`、`dist/scene-preflight.js` 和 worker 实现。

`reports/v4.3-design-detector.json` 记录为空数组；它不是全平台质量或可访问性认证。独立终审 `reports/v4.3-visual-review.md` 为 SHIP / PASS，F-01 已在源代码及更新的 `reports/v4.3-ui/round2/service-state.png` 中确认以“设备航向”明确数值归属。同目录最终七态截图覆盖仓储、检修定位、校核报告、到站作业、加工车间、现场视角和手机工作区。文档保留紧凑桌面标签换行及手机长页的既定布局；本轮未因归档而重跑 detector、改写运行代码或扩展实际验证范围。


## 4.4 实验复查与回放定位（2026-11-13）

沿用现有 Operate 控制台。实验页用平面分隔行组织复查建议、折叠任务清单、可筛选事件和 JSON 导出；事件时间是可访问的三维回放链接。回放控制区新增原生 range 和事件 select，操作游标与证据采样帧分开，跳转暂停，避免连续键盘操作被采样间隔吞掉。移动端事件换为两列加整行正文，原导航逻辑保留。检测器的既有 token advisory 留在 reports/v4.4-design-detector.json，不因此改写全站样式。验证见 reports/v4.4-ui/round2。
