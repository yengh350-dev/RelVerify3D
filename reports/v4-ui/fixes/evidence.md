# v4 reviewer fixes — capture record

One focused correction batch, 2026-10-08 Asia/Shanghai. These captures use the real built app and SQLite QA store; no screenshot rewriting, compositing or crops. Figures are full-page browser captures at 1280×720 and 390×844. The app footer follows normal document flow. Mobile workbench max-height was corrected after the first fix capture; final exact capture places it after all content.

- scenes-reduced.jpg, gallery-reduced.jpg: a temporary test HTML entry serves the exact production bundles, simulates `(prefers-reduced-motion)` through a matchMedia fixture before application initialization, and uses the normal scenes route. All six card wrappers have computed visibility `visible`; all six images naturalWidth=701. The gallery renders six static figures. This is a browser rendering of a simulated preference, not a change to macOS preferences or proof of OS setting UI. Source fix is visible-by-default and scoped GSAP matchMedia cleanup on changes.
- relations-dpr1.jpg: temporary HTML initializes app with devicePixelRatio=1; canvas backing 769×450 and CSS display 769×450 at viewport1280.
- relations-dpr2.jpg: identical production bundles with devicePixelRatio=2; native engine caps at1.8: backing1384×810 and display769×450. Same room framing and entity labels.
- relations-dpr2-resized.jpg: DPR2 fixture at390×844; backing621×639, display345×355; root379, no horizontal overflow. The browser's isolated read-only inspection realm reports its native DPR, so the fixture's DPR is established from source and actual backing dimensions.
- simulation-desktop.jpg / simulation-mobile.jpg: labels12px, controls13px, scientific hints12px. Root1269<=1280 and379<=390; models finish loading. Operational contrasts: placeholder #596b7a on white; control-note #506b80 on #fafcfd; verification count #4f6b80 on white. All exceed4.5:1.
- projects-desktop.jpg / projects-mobile.jpg: domain metadata appears in footer below project name and description.
- setup-desktop.jpg / setup-mobile.jpg: local-workspace context below setup heading and explanatory text, same auth layout as login.
- gallery-desktop.jpg: 48px caption rail reserved below interaction canvas (72px narrow). Scene title plane and instruction line do not overlap; reduced-motion gallery uses the same rail.

Temporary HTML test fixtures are deleted before delivery. They contain no credentials. DESIGN.md persistence is being completed by fresh documenter and will be copied by parent after source-grounded review.

DPR fixtures now restore the browser native devicePixelRatio on the first animation frame after renderer canvas insertion. The renderer retains its configured1.8 backing scale, while the browser captures at its native scale. Reduced preference fixture does not override DPR. Direct replacement image widths1269px(desktop) and379px(mobile), with no resampling.

Final mobile layout: workbench bottom2593.72px, footer top2613.72px; playback bar horizontal bounds11–368px, clock309–358px, multiplier229.14–303px. DESIGN.md and schemaVersion2 design.json are persisted.
