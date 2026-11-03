## verdict

1. **Reduced motion — resolved.** The exact replaced `fixes/scenes-reduced.jpg` displays all six loaded cards and entry controls; `fixes/gallery-reduced.jpg` shows the static figure strip. `AnimatedContent` is visible by default and scopes its GSAP effect to no-preference. This verifies the explicitly disclosed preference fixture and source behavior, not the macOS preference UI.
2. **Relationship canvas — resolved.** Native-scale DPR1 and DPR2 captures show equivalent desktop room framing and aligned entity labels; the resized mobile capture preserves label/entity alignment. The CSS canvas display dimensions now match the container while the recorded DPR2 backing store remains 1384×810 for a 769×450 display.
3. **Eyebrows — resolved.** Desktop/mobile project cards place domain context in their footer. Desktop/mobile setup places local-workspace context after the heading and explanatory sentence; the shared auth source applies that hierarchy to login as well.
4. **Operational readability — resolved.** Desktop/mobile captures and the final cascade show 12px labels/hints and 13px control copy. Recalculated contrast is 5.51:1 for placeholders, 5.43:1 for control notes and 5.60:1 for verification counts. The exact replacement `fixes/simulation-mobile.jpg`, inspected at original resolution, now places the footer after the final inspector/event pane; all configuration fields remain in document flow, and the playback multiplier/clock fit within their frame. The stacked workbench now clears its maximum height at <=1080px, resolving the batch regression.
5. **Gallery rail — resolved.** Animated and static gallery captures separate the scene titles from the 48px instruction rail; the observed overlap is gone.
6. **Persistence — resolved.** Inspected the actual persisted project `DESIGN.md` and `.impeccable/design.json`, and verified both are byte-identical copies of the fresh documenter's originals. The Markdown supersedes v3 with direction 7, seed `8b273420`, the current palette/local Manrope, 12px labels and 13px controls, visible-by-default reduced motion, DPR fixture provenance, full-flow stacked panes with `max-height:none` at <=1080px, image/dependency provenance, roles/persistence behavior and local/synthetic scientific limits. The sidecar parses as schemaVersion 2, identifies RelVerify3D v4, and carries the matching metadata, breakpoints, motion and ten component snippets. The 252 old detector findings are disclosed as pre-refresh v3 drift rather than claimed independently cleared; no detector rerun is claimed.

## remaining

clear

No additional regressions from the fix batch were identified. This ship verdict covers the scored fixes, not the whole surface.

disposition: ship
