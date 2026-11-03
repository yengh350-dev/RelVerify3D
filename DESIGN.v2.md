---
name: RelVerify3D v2
description: A porcelain observation desk for traceable spatial verification and embodied missions.
colors:
  bg: "#f2f5f3"
  panel: "#fbfcfb"
  ink: "#243a40"
  muted: "#5d7073"
  line: "#d9e2de"
  green: "#116b58"
  green-dark: "#095342"
  green-pale: "#e4efe9"
  blue: "#426a86"
  amber: "#9e6227"
  amber-pale: "#f7eddf"
  red: "#a14035"
  stage: "#e9eef0"
  white: "#ffffff"
  field-line: "#c7d7cf"
  mission-stage: "#eaf0ed"
  route-green: "#276749"
  trace-amber: "#bb8641"
  validation-amber: "#ad792e"
  device-ink: "#2b4d43"
typography:
  headline:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "28px"
    fontWeight: 580
    letterSpacing: "-0.7px"
  title:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "18px"
    fontWeight: 620
    letterSpacing: "-0.4px"
  body:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  field-label:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "14px"
    fontWeight: 550
  technical:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "12px"
    fontWeight: 400
  mission-headline:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "22px"
    fontWeight: 580
    lineHeight: 1.35
    letterSpacing: "-0.6px"
  mission-measure:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "18px"
    fontWeight: 530
  learning-headline:
    fontFamily: "LabSans, -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif"
    fontSize: "24px"
    fontWeight: 560
    letterSpacing: "-0.6px"
  code:
    fontFamily: "ui-monospace, SFMono-Regular, monospace"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  tiny: "3px"
  tag: "4px"
  compact: "5px"
  control: "6px"
  container: "7px"
  alert: "8px"
spacing:
  "4": "4px"
  "8": "8px"
  "12": "12px"
  "16": "16px"
  "20": "20px"
  "22": "22px"
  "24": "24px"
  "28": "28px"
components:
  button-primary:
    backgroundColor: "{colors.green}"
    textColor: "{colors.white}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-primary-hover:
    backgroundColor: "{colors.green-dark}"
    textColor: "{colors.white}"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "10px 15px"
  button-secondary-hover:
    backgroundColor: "{colors.green-pale}"
  button-icon:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    width: "36px"
    height: "36px"
  button-text:
    backgroundColor: "transparent"
    textColor: "{colors.green}"
    padding: "4px 0"
  input:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "9px 11px"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.muted}"
    padding: "0 12px"
  nav-item-active:
    textColor: "{colors.green}"
  tag-green:
    backgroundColor: "{colors.green-pale}"
    textColor: "{colors.green}"
    rounded: "{rounded.tag}"
    padding: "3px 7px"
  observation-frame:
    backgroundColor: "{colors.white}"
    textColor: "{colors.ink}"
    rounded: "{rounded.compact}"
    width: "110px"
  object-label-target:
    backgroundColor: "{colors.green}"
    textColor: "{colors.white}"
    rounded: "{rounded.tag}"
    padding: "4px 7px"
  workcell-goal-label:
    backgroundColor: "#fbfcfbea"
    textColor: "#205439"
    rounded: "{rounded.tiny}"
    padding: "4px 7px"
  device-label:
    backgroundColor: "{colors.device-ink}"
    textColor: "{colors.white}"
    rounded: "{rounded.tiny}"
    padding: "4px 7px"
  learning-metric-emphasis:
    backgroundColor: "{colors.green-pale}"
    textColor: "{colors.green}"
    padding: "15px 12px"
---

# Design System: RelVerify3D v2

## Overview

**Creative North Star: "Aviation chart and observation desk"**

RelVerify3D presents research work as an operable observation desk: porcelain side panels frame an actual three-dimensional room, with fine rules, coordinates, observation identifiers, and restrained SVG notation. Forest green marks the main action and newly supported evidence; amber identifies environmental change and outcomes that still require interpretation. The interface is calm and dense enough to keep the query, scene, and evidence connected.

The built surface is code-led, following direction seed `5eba1636`. Its viewport uses a pale blue-gray field and muted dark ink; the direction contract's navy viewport trim did not become a saturated navy frame. The rendered room supplies dimensional depth and material color, while the surrounding interface remains flat and precise. Chinese is the primary interface language. The smaller scene annotations identify state and the limits of synthetic observations.

v2 extends this same identity to embodied missions and data inspection. The metric WebGL world remains the subject; configuration, execution measurements, and source records stay directly beside it. The original spatial laboratory, strategy experiment, asset inspection, and research pages retain their inherited design vocabulary.

Documentation evidence is `dist/style.css`, `dist/missions.css`, `dist/index.html`, `dist/app.js`, `dist/view.js`, `dist/missions.js`, `dist/mission-view.js`, and `PRODUCT.md`. The supplied final screenshots read for this merge are `.impeccable/review/desktop.png`, `mobile.png`, `learning.png`, `mobile-learning.png`, `arm.png`, `mobile-arm.png`, and `campus-follow.png`. Effective declarations at the end of `style.css`, followed by the later `missions.css`, take precedence over earlier declarations. This pass scans source and existing screenshots; it is not a full accessibility or contrast audit, and no QUALITY BAR card was supplied. No approved visual comp or image-generated raster was used. Room views, mission views, and timeline thumbnails are actual browser/WebGL output; training curves read the bundled training record. The genuine Sheen Chair GLB and locally bundled Manrope font are attributed in `THIRD_PARTY.md` and the asset license files.

**Key Characteristics:**

- Porcelain panels and a blue-gray working viewport.
- Forest green actions and fresh evidence, with amber change notation.
- A compact sans-serif hierarchy and aligned tabular measurements.
- Fine borders, softly squared controls, and sparse structural shadows.
- A working 3D surface with selectable labels and replayable observations.
- Metric mission worlds, traceable execution curves, and source-linked training tables.
- Explicit text for unmodelled or inapplicable measurements.

## Colors

The palette pairs desaturated neutral surfaces with functional accents; the frontmatter preserves the shipped CSS values.

### Primary

- **Observation Forest** (`green`): the verify action, links, selected controls, fresh evidence, focus outlines, and complete evidence bars.
- **Deep Observation Forest** (`green-dark`): primary-button hover.
- **Forest Wash** (`green-pale`): hover, selected scenarios/devices, fresh/verified tags, selected object rows, and the emphasized trained-model table row.

### Secondary

- **Navigation Slate Blue** (`blue`): old-map and asset-format tags. It distinguishes another representation or workspace rather than completion.
- **Change Amber** (`amber`) and **Amber Wash** (`amber-pale`): discovered changes, changed-scene tags, and non-stale unresolved result statuses. Mission blocked/timeout badges use this same amber treatment.
- **Route Forest** (`route-green`): the mission route key, mission path geometry, completed mission steps, and the training series in the training/validation curve.
- **Trajectory Amber** (`trace-amber`): the actual mission trajectory and its legend key.
- **Validation Ochre** (`validation-amber`): the validation series and its legend key. It denotes the second dataset split, not a warning state.

### Tertiary

- **Error Brick** (`red`): invalid-query parsing and rendering errors. Error text accompanies the color.

### Neutral

- **Cool Desk** (`bg`): page background.
- **Porcelain** (`panel`): header, side panels, timeline, footer, and dialog.
- **Chart Ink** (`ink`): principal text and controls.
- **Quiet Slate** (`muted`): explanatory text, inactive navigation, metadata, and empty states.
- **Fine Rule** (`line`): pane boundaries and container dividers.
- **Viewport Mist** (`stage`): the inherited laboratory visual pane and WebGL scene background.
- **Mission Mist** (`mission-stage`): the mission viewport, renderer background/fog, and document theme color.
- **Device Ink** (`device-ink`): the moving device label, paired with white text to separate the device from pale task labels.
- **White** (`white`): editable fields, observation frames, active map segments, and primary text on green.
- **Field Rule** (`field-line`): input borders at rest.

**The Evidence Color Rule.** Green, amber, and blue indicate the implemented evidence or representation state; pair them with text or notation so color never carries the meaning alone.

Mission green status badges identify ready, running, paused, or completed execution; their wording carries that state and does not establish safety or relation verification. Task/start labels, curve grids, and dataset header fills retain source-defined local variants.

Furniture materials, scene-highlight colors, and render lighting are separate from the UI palette. Preserve their source-defined roles when extending the 3D renderer rather than treating every scene color as a reusable interface token.

## Typography

**Headline and Body Font:** locally served Manrope, registered as `LabSans`; Apple system, PingFang SC, Microsoft YaHei, and sans-serif provide fallbacks. The bundled face is Latin; Chinese normally uses the system fallback. The font uses `font-display: swap` and supports variable weights (100–900).

**Code Font:** UI monospace / SFMono-Regular / monospace, limited to code and protocol examples. Coordinates are sans-serif with tabular figures, not monospace.

**Character:** compact sans-serif typography gives the working controls and technical evidence the same visual voice. Moderate weight changes and tight heading tracking establish hierarchy without oversized display type.

### Hierarchy

- **Headline:** document pages use the frontmatter headline role; mobile reduces it to (25px). Method-section headings use (22px, weight 550), then (20px) on mobile.
- **Title:** panel headings use the frontmatter title role; evidence headings are (17px). The task heading becomes (20px) on mobile. Subsection headings use (14px, weight 600).
- **Result:** the verified object or conclusion is (26px, weight 560, line-height 1.25, tracking −0.7px); at the intermediate desktop breakpoint it is (23px), returning to (26px) on mobile. Waiting text is (20px) and muted.
- **Body:** the final cascade sets the base to the frontmatter body role. The query textarea is (15px, line-height 1.65), and method prose is (15px, line-height 1.9), reduced to (14px) on mobile.
- **Field label:** the frontmatter label role marks editable controls; button weight is generally (550).
- **Technical:** recurring descriptions, object labels, tags, and evidence notes use the frontmatter technical role. Scene state captions reduce to (11px) on mobile; footer text is (11px). Secondary metadata and identifiers retain compact source-defined variants.
- **Mission headline:** the mission title uses the frontmatter mission-headline role: (25px) above the wide breakpoint, (19px) at compact desktop, (22px) below 960px, then (20px, line-height 1.45) below 600px. The progress conclusion uses (23px, weight 580, tracking −0.5px).
- **Mission measure:** execution measurements use the frontmatter mission-measure role, reducing to (16px) at compact desktop and (15px) below 600px. Units remain (11px); event times and compact telemetry annotations use (10–11px). These measurements retain tabular figures.
- **Learning headline:** the model summary uses the frontmatter learning-headline role, reducing to (23px) below 600px. Training/protocol/dataset headings are (19px, weight 600). Main learning-page headings use (28px) below 960px and (26px, line-height 1.4) below 600px. Table text is (13–14px); mobile dataset rows are (12px) and supporting notes are (11px).

**The Tabular Numbers Rule.** Keep coordinates, budgets, experiment values, and renderer statistics aligned with `font-variant-numeric: tabular-nums`; do not switch the whole interface to monospace.

## Layout

The desktop shell has a header (78px), a footer (39px), and a working grid between them. The inherited spatial-laboratory workspace columns are (282px / minmax(340px, 1fr) / 282px): tasks at left, the dominant room and observation strip in the middle, evidence at right. The workspace height is `calc(100dvh - 117px)`, bounded by (690px) minimum and (1180px) maximum. Side panels scroll independently; the room's minimum stage height is (440px). Panel sections are separated by fine horizontal rules with roughly (20–22px) vertical spacing.

The scene toolbar sits above the canvas (61px); map-mode segments stay alongside the room name. State captions are at the upper left, camera buttons at the upper right, orientation at the lower left, and renderer statistics at the lower right. The observation strip stays below the room, horizontally scrolls, and gives each frame a fixed compact width. Desktop panel insets are about (20–21px); scene and timeline insets are about (19–20px).

- At **1600px and above**, side columns expand to (310px), the center minimum to (450px), and panel/scene insets to (26px).
- At **1190px and below**, side columns become (253px) and (246px), the center minimum becomes (290px), controls tighten, and local-computation text hides. Experiment results switch from two columns to one.
- At **960px and below**, the task and scene form a two-column row (250px / remaining width). Evidence moves below, spanning both columns and using an internal two-column arrangement. Side-panel overflow becomes visible. Save/help header icon buttons hide; footer content wraps.
- At **700px and below**, the inherited laboratory uses a wrapped header and navigation row. The v2 six-button header treatment below overrides its earlier navigation sizing. The effective final laboratory order is **task introduction → query/actions → 3D stage and timeline → evidence → strategy and environment controls side by side → object/display controls → footer**. This order is implemented with a two-column grid and `display: contents` on the task wrapper. The object list has two columns; scenario buttons stack; evidence becomes a single vertical flow, with dependency rows still arranged in two columns. The scene minimum is (390px), camera tools move downward to clear captions, and timeline frames use (97px) width.

The asset workspace retains a separate mobile flow: import/sample panel → visual preview → asset inspection. Document pages use a centered maximum width (1260px), desktop padding (34px 36px 52px), and mobile horizontal insets (17px). Experiment configuration becomes a two-column mobile form with a full-width run action. Method navigation changes from a sticky left rail to wrapping in-page links.

The v2 mission workspace has its own three-column grid: configuration (270px) → dominant scene (`minmax(380px, 1fr)`) → evidence (254px). Height is `calc(100dvh - 117px)`, bounded by (730px) minimum and (1240px) maximum. Both side panels scroll independently with (23px 19px) insets. The stage stacks a title/status line (minimum 91px), viewport (minimum 410px), and an execution curve/position strip (minimum 169px). The telemetry strip divides into a flexible curve and a (142px) position/speed column separated by a fine rule.

- At **1600px and above**, mission columns become (292px / minmax(480px, 1fr) / 285px), and side insets become (26px 24px).
- At **1200px and below**, mission columns become (244px / minmax(310px, 1fr) / 226px), with narrower (20px 15px) side insets. The header compresses its six navigation buttons and export action.
- At **960px and below**, missions use a vertical flow and the native task-configuration disclosure starts closed. The collapsed summary precedes the title and visible execute/pause/reset controls; the world and telemetry precede the evidence report. Expanded configuration uses a two-column layout, with the device switch in four columns. The viewport has a fixed (440px) height; evidence measurements arrange in two columns. Configuration opens automatically again above this breakpoint.
- At **600px and below**, expanded configuration becomes a single column and devices return to two columns. The viewport is (365px) high. Camera tools move to (41px) from its top to clear the map key; mission page insets are about (17px). Execute, pause, and reset remain directly above the world while configuration is collapsed.

The learning page uses a centered (1440px) maximum width and the shared document insets. Its summary pairs explanatory text with a right-hand metrics table (`1fr / minmax(340px, .78fr)`, gap 58px). The curve/protocol row uses (`1fr / 320px`, gap 45px), and fine horizontal rules separate the summary, curve, and resource sections. The protocol has a left rule with (30px) inset. Below 1200px its rail becomes (285px); below 960px it moves under the curve with a top rule. Below 600px the summary stacks, the dataset filter occupies its own row, and the dataset table keeps a (735px) minimum width inside a horizontal scroller. The chart recomputes its SVG width from the available container; axes and units stay within the chart.

All six workspace controls remain in the DOM. Below 960px the header places them on a full-width horizontal navigation row (minimum 44px), with overflow scrolling where needed; smaller widths do not remove the research-section entry.

The spacing entries in frontmatter are observed recurring distances, not a rigid mathematical scale. Preserve the distinctions between narrow control gaps, readable section spacing, and large document insets.

## Elevation & Depth

Most interface surfaces are flat. Color, borders, and placement separate panes; the actual 3D room contributes soft rendered shadows and perspective. Small ambient shadows lift map selections and scene labels from their backgrounds. Toasts and dialogs receive more depth because they float above the workspace.

### Shadow Vocabulary

- **Selected map segment:** `0 1px 4px #203f3020`.
- **Scene label:** `0 2px 8px #22362e0d`.
- **Selected label ring:** `0 0 0 2px #c9a46a35` with an amber border.
- **Mission label:** `0 2px 7px #29463c16`, separating small pale labels from the mission geometry.
- **Mission camera tray:** `0 5px 14px #334a4111`, lifting the compact floating camera controls.
- **Active observation frame:** `inset 0 0 0 1px var(--green)`; this is a selection edge, not a lifted card.
- **Toast:** `0 5px 22px #1c33252a`.
- **Dialog:** `0 18px 65px #12332425`, over a translucent backdrop (`#16333270`).

**The Flat Panel Rule.** Keep resting workspace panels flush with the grid; reserve shadow for scene annotations, selected segments, and genuinely floating feedback.

## Shapes

The system uses softly squared rectangles. Small labels and chips use the tag radius; scenario buttons, observation frames, and map controls use the compact radius; standard fields and buttons use the control radius. Larger document containers and toasts use the container radius. Status dots are circular, object-list swatches are small squares, and scene bounds use fine wireframe boxes and rings. Mission scene labels use the tiny radius; task/device selector buttons use the compact radius, and mission progress steps use the tag radius. The dialog's larger rounding (11px) is a modal-specific value, not a universal card radius.

Borders are generally (1px). Dashed edges communicate old-memory labels, timeline placeholders, and the import drop target. Solid green edges identify active scenarios and observations. Icons are actual inline SVG strokes, generally (18px, stroke width 1.65), with smaller or larger source-defined variants.

## Components

### Buttons

Direct and readable controls support the next research operation.

- **Primary:** green with white text, control-radius corners, frontmatter padding, minimum height (42px), and an icon/text gap (9px). The verify action spans the query panel. Hover uses the dark-green variant.
- **Secondary:** porcelain with a fine border. Hover changes to forest wash and a stronger green-gray edge. Compact variants use minimum height (36px), padding (7px 11px), and text (13px).
- **Icon:** square, transparent at rest, forest-wash hover, with a subtle border on hover. Camera controls use a slightly smaller square variant.
- **Text:** green, transparent, lightly padded; hover adds an underline.
- **States:** shared button transitions last (180ms) for background, text, border, and shadow. Enabled buttons move down (1px) while pressed. Disabled buttons use opacity (.48) and a not-allowed cursor. Focus-visible uses a green outline (2px) with offset (3px).
- **Run behavior:** query errors and an active run disable verify/step. Pause is enabled while running. Used viewpoints disable; next viewpoints receive a green border and heavier text. Do not imply available actions through styling when their state disables them.
- **Mission behavior:** execute becomes continue when paused; execute disables for completed, blocked, timed-out, or running missions. Pause enables only during execution, and the configuration's single-step action enables when ready or paused. Reset remains available. Scenario/device/coordinate settings disable during running or paused missions; unavailable devices keep a disabled affordance. The smaller mobile execution row mirrors execute/pause/reset state. Changing workspace pauses execution.

### Inputs / Fields

White editable fields sit clearly within porcelain surfaces.

- Fine field borders, control-radius corners, frontmatter padding, and minimum height (40px).
- Hover strengthens the edge; focus changes it to green with the shared visible outline. The caret is green.
- Query textarea resizes vertically and has a minimum height (91px), reduced to (70px) on mobile. Invalid-query text turns brick red beneath the field and disables query execution; the field itself has no separate invented error fill.
- Numeric inspector fields form an X/Z pair. Budget range and checkboxes use native controls with green accent coloring. Experiment fields disable during calculation.
- Mission coordinates form an X/Y/Z row with small (11px) labels and (12px) inputs; ground-device Y is disabled. Applying coordinates reports infeasibility in text. Speed, spacing, and dynamic-obstacle controls remain native; arm spacing and task ordering, plus scenario-inapplicable dynamic obstacles or learned sorting, are disabled. The dataset filter has a persistent associated label.

### Chips / Tags

Query chips are small actionable suggestions; status tags are informational.

- Query chips have a muted green-gray fill, tag-radius corners, padding (5px 8px), and text (13px); hover deepens the fill.
- Status tags use padding (3px 7px), text (12px), and a subdued background keyed to the state. Green means fresh/verified, amber means change, blue means memory/asset representation; labels explain the meaning.
- Scenario buttons are a two-column desktop grid; selected scenarios combine a green border, forest-wash fill, and green text. They become a single stack within the mobile environment column.

### Cards / Containers

Containers group work rather than decorate it.

- Main workspace panes are flat and separated by rules. Document forms, chart containers, tables, and empty experiment blocks use white surfaces with fine borders and compact rounding.
- An empty evidence area pairs explanatory text with a restrained line icon. The next-view suggestion uses a light green-gray surface and (12px) inset.
- Upload uses a dashed green-gray border, tinted fill, and a centered icon/label; drag-over strengthens the green edge and fill. Sample buttons disable during asset decoding. The importer shows a textual busy state.
- Tables retain horizontal scrolling when needed; body numbers use tabular figures. Experiment bars are green for the first comparison row and muted slate for other strategies; these are computed results.

### Navigation

The six workspace buttons are **具身仿真 → 数据与训练 → 空间实验室 → 策略实验 → 三维资产 → 研究说明**. Desktop navigation occupies the header height, with (3px) gaps and (12px) horizontal button padding. At 1200px it tightens to (12px) text and (8px) horizontal padding; below 960px it gets a full-width row with (13px) text/padding and horizontal overflow; below 600px it uses (12px) text and (11px) horizontal padding. Inactive buttons are muted; hover adds forest wash. Active navigation is green, heavier, and underlined with a (3px) bottom rule. Active pages expose `aria-current`; map-mode segments expose `aria-pressed`. Method links are a separate quiet text rail that wraps on mobile.

### 3D Scene and Object Labels

The room is the main working surface, rendered with Three.js, a cutaway interior, soft daylight, and subdued grid/geometry overlays. The real chair model is used in-room and can also be inspected as an independent asset. Asset browsing can use genuine meshes, point clouds, or Gaussian rendering; it does not assign semantic evidence automatically.

Selectable labels are translucent white with fine borders and small ambient shadows. A verified target uses solid forest green and white text. Fresh non-target labels gain a green edge and text. Memory labels use dashed borders and a translucent wash; memory geometry is faded to (.58) opacity. Selected labels gain an amber edge/ring. Scene bounds, floor rings, and dashed relation/trajectory lines distinguish targets, anchors, selection, and changes. Their exact renderer colors remain in `dist/view.js`.

Drag rotates the scene and the wheel zooms. Clicking furniture or its label selects it for the numeric editor. The canvas is focusable: arrow keys change view, +/− zoom, and Home resets. Camera buttons provide reset, top view, snapshot, and fullscreen. Captions explicitly identify global display versus simulated sensor observation. Rendering errors use a white alert panel with brick-red text.

### Mission World and Workcell Labels

The mission scene uses the same flat observation-desk frame, with authored metric geometry, a visible device, green planned routes, amber actual trajectories, and a units legend. The viewport names the synthetic environment; overview, top view, follow, and snapshot are explicit SVG camera actions. Drag/zoom uses OrbitControls; Home resets the mission canvas view. This canvas implements Home only, so the laboratory's arrow-key and +/− shortcuts do not apply here.

A dark device label tracks the actor. The start label hides after (0.2m) of travel; ordinary mission labels follow projected scene positions and are non-interactive. Goal geometry can be selected by clicking the task marker. In the arm workcell, goal labels instead form a fixed left rail (18px from the left, first label 64px from the top, 36px between entries), with fine (1px) SVG leaders pointing at the projected target positions. This separates labels from arm/table geometry. The device label is hidden in this arm view. Workcell goal labels have pointer interaction, a button role, descriptive accessible names, and keyboard access: click, Enter, or Space selects the task point, with the shared green focus-visible outline. Leader lines have no pointer events and are hidden with their associated label when that target is out of view.

The evidence pane shows mission state, task progress, metric rows, device or joint parameters, modelling scope, export, and events. Completed steps use green and a check icon; the current step uses amber. For arms, minimum clearance and collision events read **未建模**, while replans and safety-stop steps read **不适用**. These are visible text states rather than numerical zero or successful safety results. The model-scope paragraph also names missing contact, grip, friction, and torque simulation. Waiting non-arm clearance reads **尚未测量**. Execution measurements and events use tabular figures, and the speed curve has seconds and metres-per-second axes plus a descriptive accessible image label.

### Data and Training Evidence

The learning surface keeps report text, comparison metrics, the training/validation curve, and the model protocol in one ruled document flow. The metrics table has a caption identifying the held-out test set, right-aligned numeric values, a forest-wash trained-model row, and a footer with the paired-map improvement interval. The model row's green emphasis is a comparison treatment; the nearby boundary text says distance-regression improvement does not prove navigation or real-robot success.

The curve is an inline SVG generated from the bundled training record, with route-green training and validation-amber validation series, a text legend, grid lines, epoch ticks, and MAE/metre units. The caption identifies the fixed seed, selected epoch, validation selection, and single-run scope. It is not a decorative trend. The browser-check action has its own status text and identifies the smaller geometric-check subset separately from the offline test table.

The resource table has official links, domain, current use state, and application/licence boundary columns. BARN has a green actual-use tag; other resources retain textual retrieval/access states. A labelled domain select filters rows. The wide table scrolls horizontally on mobile rather than shrinking its content; the curve and summary remain within the page width. Data-loading failure supplies textual feedback and a retry action.

### Evidence and Observation Timeline

Evidence is a structured report: status → conclusion/object → geometry and coordinates → completeness bar → target/anchor dependencies → explanatory note. Verified results turn green; unresolved non-stale outcomes turn amber; waiting or stale status stays muted. Completeness is the observed-instance fraction and is labeled as such, not as probability confidence. Candidate matches use text tags; discovered movements use amber notation.

The timeline begins with old memory and appends actual sensor-view thumbnails. Active frames use a green border with an inset edge. Dashed placeholders explain empty, running, incomplete, or completed states. Thumbnails expose descriptive alt text; previous/next and return-to-latest controls support replay. The strip scrolls horizontally rather than shrinking frames.

### Feedback and Dialogs

Toasts are dark green-gray, centered near the bottom, and use a brief opacity/vertical-entry transition (200ms). They announce status through a polite live region and disappear after (3500ms). Mobile places them nearer the bottom edge. Export and help use a native modal dialog with a visible close button, porcelain surface, larger rounding, dim backdrop, and stacked export actions; unavailable exports are disabled.

The stylesheet disables CSS animations, transitions, and smooth scrolling under `prefers-reduced-motion: reduce`. This does not disable the WebGL renderer or OrbitControls damping; do not claim broader motion behavior than is implemented.

## Do's and Don'ts

### Do:

- **Do** use porcelain surfaces, fine borders, and restrained forest green to connect controls with evidence.
- **Do** preserve tabular figures for measurements, budgets, and experiment values.
- **Do** keep the primary verify action directly beneath the query and place the scene/evidence ahead of secondary controls on mobile.
- **Do** pair status color with text, a line icon, or a border treatment.
- **Do** show actual browser-rendered room and sensor output, with source attribution for reused assets.
- **Do** keep visible keyboard focus and disabled-state affordances when adding controls.
- **Do** retain explicit unmodelled/inapplicable text in mission evidence and keep regression metrics beside their scope statement.
- **Do** keep workcell goal labels selectable by pointer and keyboard, with leaders tied to the actual projected target.

### Don't:

- **Don't** turn the flush workspace panes into a collection of elevated decorative cards.
- **Don't** replace traceable 3D output with generated interface imagery or claim asset viewing establishes semantic observations.
- **Don't** promote individual furniture colors or modal-specific measurements into universal UI tokens.
- **Don't** copy superseded stylesheet declarations; the final cascade defines the shipped typography and mobile order.
- **Don't** rely on green alone to imply verification, or label evidence completeness as confidence.
- **Don't** read green mission status or zero-valued unrelated counters as an arm-safety conclusion.
- **Don't** turn the source-defined training/validation colours into additional semantic safety states.
