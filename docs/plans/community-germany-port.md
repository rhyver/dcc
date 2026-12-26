# Community Germany fork port plan

Updated: 2026-10-25

Status: Code integrated from the October 20 snapshot. Automated validation and browser setup
smoke checks are recorded below; live DCS and packaged-desktop acceptance remain outstanding.
Checked work items mean implementation is present, not that every release acceptance check passed.

## Objective

Port selected gameplay additions from Samuelblew's Germany fork into DCC in independently
reviewable stages: Germany/Fulda Gap, IADS/GCI/escalation, career/planning features, campaign
operations/HQ systems, and an optional live DCS bubble.
Preserve upstream fixes, DCC branding, and the existing release workflow. Track the fork's
ground-war balance effects separately; keep the existing supply model available for older campaigns.

## Comparison baseline

- Source: <https://github.com/Samuelblew/DCC-Project-Germany->
- Source snapshot: [`508d2041cac5c26adc6c5455a460c8234b96030f`](https://github.com/Samuelblew/DCC-Project-Germany-/commit/508d2041cac5c26adc6c5455a460c8234b96030f)
  (2026-10-20), verified against the source repository's `main` on 2026-10-25.
- Previous source snapshot: `4281245eb939b8703e6bee376fb3f9f7471bd81b` (2026-10-04).
  The original feature commit is `3e7a5f0`; two substantive commits have landed since then.
- DCC target snapshot: `53f4a41539eb974a2e78ce66aeebfc12ee70d360` (`main`, 2026-10-19).
- Shared ancestor: `1fd50eb6da72856f25d9306ff12bd1a6984a234e` (2026-09-27).
- Fork delta from the shared ancestor: 356 files changed; 175 added, 180 modified, and one
  deleted, with 117,458 insertions and 2,163 deletions. Generated Germany airfield data accounts
  for much of the size.
- Since the previous source snapshot: 232 files changed; 73 added and 159 modified, with
  20,697 insertions and 1,647 deletions.
- There are 96 files changed on both sides since the shared ancestor. Running
  `git merge-tree --write-tree --name-only <target> <source>` reports 56 conflicting files.
  It did not modify the working tree or index.

Refresh the comparison against the target branch before implementation. These counts describe
the snapshots above, not future revisions of either repository. Fork-only file counts are not a
remaining-work estimate: some features have already been adapted into DCC independently.

### Updates since the previous plan baseline

- [`4020b7b` (2026-10-15)](https://github.com/Samuelblew/DCC-Project-Germany-/commit/4020b7b1a3cdd06bdca067e198686381924d3b0e):
  live sortie synchronization and dynamic bubble placement; persistent IADS losses; authored
  Fulda objective connections, offensive axes, logistics interdiction and road cuts; expanded
  ATO/posture/escalation behavior; immersion, parking selection, and structure map icons.
- [`508d204` (2026-10-20)](https://github.com/Samuelblew/DCC-Project-Germany-/commit/508d2041cac5c26adc6c5455a460c8234b96030f):
  HQ priorities, intelligence/fog of war, finite airframe stocks and reinforcements, morale,
  mission ratings, logbook/rank/medals, force history, campaign weather and briefings, and
  AH-64D/AH-6J/MH-6J profile support with installed-mod filtering for the community helicopters.

These additions are now integrated into DCC. The comparison counts above remain the historical
pre-merge baseline, so they can be reproduced against the pinned commits.

### Integration record (2026-10-25)

- Resolved all 56 Git conflicts and retained DCC branding, release/update configuration,
  Supercarrier support, exact deployment slots, Ground Attack targeting, and persistent GCI radars.
- Connected convoy result settlement to final mission import. Exported sorties and live bubble
  catalogues now carry a unique sortie ID. Stale exports and repeated imports are rejected before
  applying cargo losses, career settlement, ratings, or awards.
  Both mission-screen and desktop-menu exports persist the new identity before generation;
  world settings, GCI, culling radii, and wingman settings request autosave when changed.
- Confirmed DCC's existing convention: red-side scenarios are mirrored in campaign state, but
  player entities still map to DCS blue. That mapping is retained for live positions and convoys.
  Fulda explicitly enables side selection instead of relying on the fork's permissive default.
- Campaign ticks halt for won, lost, and stalemate states. Manual flights now honor finite stock,
  and escalation and career purchases retain installed-mod filtering. Export reports missing mods.
- Existing campaigns retain virtual supply, their previous visibility, fixed weather, and unlimited
  aircraft when the new state is absent. New campaigns enable weather, fog of war, and aircraft
  inventories; new Germany campaigns use convoys. Physical logistics can be selected in the World
  menu. Corridor culling remains the default and keeps its existing enabled-by-default behavior.
- The opt-in bubble uses persistent reserve radars, preserves enemy skill overrides, and registers
  and removes dynamic hostile SAMs with Skynet. GCI radar anchors are shared without a circular
  dependency. Germany IADS can operate with native GCI disabled.
- The Germany offline map is cached locally at
  `apps/frontend/public/maps/germany-cold-war/germany-cold-war.pmtiles` (1,042,261,316 bytes),
  excluded from Git and copied into frontend builds. Setup commands are documented in `README.md`.
  Superseded 2026-12-26: a zoom 10 archive without undrawn landuse (96 MB) is committed instead.
  Frontend build caching is disabled to avoid storing another copy of the large terrain archives
  in Turbo's task cache on every frontend change.
- Mixed Apache launchers are not refunded from ambiguous aggregate ammunition counts. This is
  deliberate: the same reported missile/rocket must not refund multiple different launcher types.
- Retained regression suites from both projects; the core test suite is now included in the
  normal workspace test command. Static module/profile checks are not live DCS validation.

### Verification and remaining acceptance

- Workspace tests: 925 tests across campaign, frontend, mission generation, and core, including
  sortie identity, repeated convoy settlement for both player sides, legacy defaults, mod filtering,
  radar persistence, carrier behavior, and mission options.
- Repository type checking, lint, and production builds pass. Lua syntax checks pass for the
  bubble, IADS adapter, EWR, immersion, and state-export scripts.
- Ground-only simulations: two Fulda seeds reached 48 campaign hours without errors. Two
  Red Bullet seeds completed within a 24-hour limit (one victory and one defeat). These runs do
  not simulate air packages or flown DCS missions and are not a final balance assessment.
- Browser smoke harness: Fulda selection, red-side selection, era controls, and career selection
  render and update. Electron IPC, campaign export through the desktop UI, and packaged desktop
  workflows still require a desktop session.
- Outstanding: both-side DCS flight/import round trips, live bubble boundary/Skynet/performance
  checks, module/mod payload verification in DCS, packaged Windows smoke testing, Linux packaging,
  and longer combined air/ground balance runs. Keep the bubble experimental until those pass.

## Effort estimate

The original estimates below describe the October 4 feature scope for one developer familiar
with DCC, using AI assistance. They include integration and validation and depend on access to
DCS and its Germany terrain for live checks. They are historical planning context, not an
estimate of remaining work after the October 15/20 additions.

| Completed scope                                            | Estimated effort  |
| ---------------------------------------------------------- | ----------------- |
| First buildable integration of the original feature commit | 0.5-1 working day |
| Stage 1: Germany theatre, Fulda Gap, factions, and maps    | 1-2 working days  |
| Stages 1-2: add Germany IADS, GCI, and escalation          | 3-5 working days  |
| Stages 1-3: original gameplay scope validated for release  | 5-10 working days |

Re-estimate the remaining stages after a focused integration spike. The new campaign systems
and live bubble are separate milestones and are excluded from those ranges; the refreshed
comparison had 56 conflicting files rather than the original six. The combined build now passes;
live DCS missions remain untested. A buildable integration alone is not a release milestone.

## Integration approach

- Extract coherent feature sets from the three substantive commits and adapt shared files to the
  current upstream implementation. Keep each stage buildable and reviewable.
- Preserve upstream Ground Attack waypoint logic, target-flight planning, dependency updates,
  persistence fixes, and Windows/Linux packaging changes.
- Extend existing domain modules described in `CONTEXT.md`: Ground Deployment, Combat
  Viability, IADS Network, Replacement Pool, and mission generation. Avoid introducing parallel
  ownership of persistent units, placement, or recovery rules.
- Keep schemas backward compatible. Optional features must have defaults that allow existing
  campaigns and custom factions to load and continue.
- Separate theatre data, new gameplay, visual changes, and global balance changes so their
  effects can be evaluated independently.
- Integrate reusable aircraft and UI additions independently. Establish Stage 1 geography and
  Stage 2 persistence before Fulda-specific Stage 4 operations. Introduce HQ systems in small
  slices with explicit save migrations. Keep Stage 5 opt-in and dependent on verified live-state
  authority and loss accounting; earlier stages must remain releasable without it.

### Known conflicts and reconciliation areas

The following groups summarize the 56 conflicting files from the refreshed dry run; they are
not a complete per-file listing. Automatically merged files also require behavioral review.

| File or area                                                                                          | Required reconciliation                                                                                                                                                                       |
| ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONTEXT.md`, `README.md`, `.gitignore`, `bun.lock`                                                   | Preserve DCC domain ownership, setup/release conventions, and current dependencies; regenerate the lockfile with the current toolchain when needed.                                           |
| Campaign creation, side-mirroring modules/tests, shell start screens                                  | Combine escalation/career/mod filtering with supported red-side mirroring and existing scenario restrictions.                                                                                 |
| Campaign schemas, contracts, aircraft/scenario/theatre schemas                                        | Add optional state, task and terrain definitions with explicit defaults and terminal-state handling.                                                                                          |
| Campaign tick, goal handling, ground spawning, supply tests                                           | Preserve exact units, locks, replacement pools, naval campaign rules, and chosen logistics policy while adding the new systems.                                                               |
| Manual flight spawning and flight-creation tests                                                      | Preserve Ground Attack and directed-target workflows while adding career, stock, weather, and new task constraints.                                                                           |
| Map, layer controls, mission view/import tests, active/UI stores                                      | Preserve current visibility defaults and synchronization while adding intel, immersion, HQ, and live-sortie state.                                                                            |
| Factions, aircraft data, GCI station data, data exports                                               | Retain already-ported German factions and full-fidelity MiG-29A, plus current carrier-capable rosters.                                                                                        |
| Mission assembly, flight/ground/naval generation, GCI/IADS, AI skill, options, kneeboards, EWR script | Retain persistent reserve radars, coalition mapping, Supercarriers, current assists, magnetic variation, and mission import identity while adding profiles, weather, culling, and the bubble. |

Review automatically merged files as well, particularly campaign ticks, supply updates, map
interaction, mission result import, flight waypoints, and kneeboards. A clean textual merge does
not establish compatible behavior.

## Stage 1: Germany theatre and Fulda Gap

### Work

- [x] Import Germany theatre registration, airfields, parking data, objectives, targets, authored
      ground deployment sites, weather, and coordinate conversion.
- [x] Add the Fulda Gap scenario with NATO's Leipzig objective and the Pact's Frankfurt
      objective, initial ownership, authored structures, and briefings.
- [x] Import East/West Germany 1985 and US/Soviet Germany 1955/1967 factions and templates.
      Available through the existing faction picker; German mission countries are registered.
      Keep aircraft rosters and ground templates from the source snapshot, omitting its unsupported
      Training task. Germany terrain and Fulda Gap remain separate work.
- [x] Add supported blue/red player selection and scenario mirroring, preserving scenarios that
      restrict player-side selection.
- [x] Add Germany map caching, offline renderer support, and kneeboard map lookup. Keep the
      roughly 1 GB PMTiles download outside Git and define its packaging behavior.
- [x] Integrate the minimal ground-deployment and capture behavior required by Fulda Gap.
      Include the authored objective connection graph and offshore industry objectives from the
      newer snapshots. Reuse legal site/slot placement and shared objective routing; keep broader
      global balance changes separate and defer operational pacing to Stage 4.
- [x] Extend setup documentation using DCC's current prerequisites and build commands.

### Acceptance

- Germany campaigns can be created on either supported side and saved/reloaded.
- Ownership, briefing, and win/loss objectives match the selected side.
- Map positions and mission spawn positions agree at representative airfields and objectives;
  ground units use legal deployment slots.
- A generated Germany mission opens in DCS, spawns correctly, and imports results into DCC.
- Existing Caucasus, Persian Gulf, Syria, and South Atlantic campaigns still load and generate.
- The app handles absent Germany offline tiles predictably and packaged builds resolve tiles
  when present.

## Stage 2: IADS, GCI, and escalation

### Work

- [x] Import the authored Germany SAM, EWR, headquarters, AAA, and support-site network.
- [x] Integrate site ownership, targeting, threat analysis, mission generation, and Skynet
      command centers with existing IADS state.
- [x] Persist exact Germany SAM losses and define EWR continuity through the IADS Network.
      Include the newer live radar-death/import handling. Mission generation, bubble catalogues,
      and stale state-file updates must not recreate destroyed radar sites unintentionally.
- [x] Add native MiG-29 KRU GCI networks, compatible radar linking, and fallback radar rules.
      Ported from `4281245` for supported theatres using owned airfields and separate coalition
      channels. Reserve radars use persistent EWR state and are saved before campaign export;
      destroyed radars remain absent. Native flights receive kneeboard WAVE guidance and skip
      scripted EWR picture calls. Live DCS validation remains pending.
- [x] Review newer GCI radar compatibility/fallback changes and culling anchors against DCC's
      persistent reserve radars. Any additional fallback radar must have persistent identity and
      loss state; preserve separate coalition channels and cover early escalation eras.
- [x] Integrate F10 GCI reporting for other aircraft, including unit selection, magnetic
      variation, picture limits, and suppression of repeated messages.
- [x] Add optional Korea -> Vietnam -> Late Cold War -> Modern escalation, configurable era
      durations, roster/equipment changes, history, and clock progress display.
- [x] Define how era upgrades interact with destroyed sites and territorial ownership.
      Replacing equipment must be deliberate; unchanged equipment must retain its losses.

### Acceptance

- Both sides receive the intended GCI network; the MiG-29 HUD link and other aircraft's F10
  reporting work in DCS without duplicate picture systems.
- Destroyed SAM units remain absent across generation, result import, and save/reload.
- EWR continuity follows the existing IADS domain rules.
- Era transitions select the correct air/ground/IADS equipment and respect player-side choice.
- Non-escalating campaigns retain their behavior. Era upgrades preserve territory and compatible
  persistent state; player-owned aircraft remain usable when Stage 3 is present.

## Stage 3: Career mode and planning controls

### Work

- [x] Add classic/career campaign selection, career state, owned aircraft, hired wingmen, money,
      inventory, and transaction history.
- [x] Import the 15 aircraft profiles and career entries, separating module capabilities from
      economy data; verify declared weapons, stations, radios, failures, and waypoint limits.
      The full-fidelity MiG-29A Fulcrum aircraft definition and eight task loadouts are ported from
      source snapshot `4281245`, registered independently of the Flaming Cliffs MiG-29A, and
      available in the Russia 1984 roster. Mission generation programs the R-862 presets and
      kneeboards use cockpit channel labels 0-3. Career profiles and route limits remain part of
      the pending profile integration.
- [x] Add the newer AH-64D profile/loadouts and optional AH-6J/MH-6J community aircraft,
      profiles, and career entries. Detect installed mods without executing their Lua; filter
      campaign creation, aircraft selection, career acquisition, and escalation consistently.
      Handle a missing/removed mod and empty task roster before mission generation. Verify
      declared helicopter tasks against actual module capabilities, especially transport/rescue.
- [x] Add aircraft purchases/sales, used condition, hidden defects, repairs, overhauls, delivery
      delays, persistent basing, and Fidelity/Arcade acquisition rules.
- [x] Add hangar, arsenal, operations, loadout-preset, radio-plan, and career-sidebar interfaces
      using the existing DCC appearance.
- [x] Integrate sortie constraints and settlement: aircraft/pilot losses, damage, landing
      locations, returned stores, role/task rewards, and replacement-aircraft recovery.
- [x] Add backward-compatible campaign/task schemas and migration of any imported legacy
      single-aircraft career saves.
- [x] Implement Fighter Sweep and Training missions and reconcile directed map attacks with
      the existing target-flight workflow.
- [x] Add editable map waypoints: drag, insert, and remove navigation waypoints for player
      flights before takeoff. Ported 2026-10-07 without the Germany coordinate fit (Stage 1).
- [x] Add map-layer controls for airfields, towns/objectives, flights, ground/naval forces,
      structures, SAMs, radars, downed pilots, frontline, and SAM threat ranges. Preserve selected
      routes and briefing objectives, with a reset to current visibility defaults.
- [x] Add mission footprints and separate ground, aircraft, and long-range SAM loading radii.
      This static route-culling work is independent of the optional moving bubble in Stage 5.
- [x] Add configurable enemy AI skill: Default, Average, Good, High, Excellent, and Random.
      Save the override with the campaign; apply it to opposing aircraft, AWACS, ground units,
      SAMs, EWRs, and ships while preserving friendly AI and client aircraft. Existing campaigns
      retain per-unit defaults. Live DCS difficulty checks remain outstanding.
- [x] Add optional DCS assists: unlimited fuel, unlimited ammunition, invulnerability, Mini HUD,
      and unit labels (Off/Dots/Abbreviated/Full). Mini HUD supplies flight cues for Flaming Cliffs
      aircraft. Save per campaign and write generated mission options;
      existing campaigns keep all assists off. Live DCS checks remain outstanding.
- [x] Review newer mission `forcedOptions` handling for assists and civilian traffic. Explicit
      campaign selections must take effect in DCS; confirm behavior for unset options and old saves.
- [x] Add configurable immersion: ground crew, base life, civilian road traffic, and ambient
      military/civilian flights, with deterministic placement and appropriate faction/era equipment.
      Keep carrier decks clear and convoy simulation separate from ambient scenery.
- [x] Add player parking selection/reservation and structure map silhouettes using current
      coalition colors. Reconcile any unmerged work from earlier threads before porting again.
- [x] Add configurable air activity and faster campaign time controls with explicit defaults.
- [x] Integrate profile-aware radio programming, navigation aids, kneeboard units, mission
      failures, and remaining-ammunition reporting.

### Acceptance

- Purchases, deliveries, sales, repairs, inventory, and ledger balances survive save/reload.
- Career aircraft availability and basing constrain sorties; Arcade aircraft remain on the
  player's coalition without unintentionally expanding the AI faction roster.
- Mission settlement runs once, refunds only reported unused stores, distinguishes post-landing
  despawn from destruction, and records damage and relocation correctly.
- Profiles with different radio/navigation capabilities generate valid missions and kneeboards.
- Optional mod aircraft appear only when installed; campaigns remain loadable when a mod is
  removed and do not export unavailable aircraft. Test default and nonstandard DCS paths.
- Parking reservations survive generation order; ramp scenery avoids occupied stands and
  carrier decks. Explicit assists and traffic selections survive a DCS Mission Editor round trip.
- Existing Ground Attack and target-flight workflows remain functional.
- Culling retains player flights, required targets, nearby relevant threats, and aircraft that
  can enter the mission area; omitted groups are not treated as losses on result import.
- Classic campaigns and older saves continue without career or escalation state.

## Stage 4: Campaign operations and HQ systems

Deliver the following slices independently. The source mixes reusable features with Germany
balance and era doctrine; retain theatre/scenario policy where behavior is specific to Fulda.

### 4A: Ground operations, industry, and logistics

- [x] Integrate adjacent-objective marches, offensive axes, ownership-driven commander posture,
      garrison retention, and replacement delays through Ground Deployment and Combat Viability.
      Geography must remain era-independent; escalation may change equipment/doctrine, not roads.
- [x] Add Fulda's opening preparation phase, later ground offensive, and strategic-industry
      phase, with authored industry and production bonuses. Scope the source's 2-hour/8-hour timing
      and one-hour formation replacement delay to an explicit scenario policy.
- [x] Integrate infrastructure interdiction, temporary road cuts, route repair, blocked launches,
      retreat routing, and capture effects with the existing supply graph and local replacement pools.
- [x] Add actual supply convoys: dispatch cargo from the hub, follow owned road connections,
      move it through campaign time, and deliver only on arrival. Define disconnected-route and
      airlift behavior without teleporting cargo or bypassing contested territory.
- [x] Connect convoy generation, map visibility, live positions, truck/cargo losses, route
      disruption, and final import settlement. Complete the missing `applyConvoyMissionState`
      integration and use player-side-aware coalition mapping. Advance omitted convoys exactly once;
      do not advance DCS-owned convoys in both simulations.
- [ ] Evaluate hourly production, launch floors, route capacity/repair, convoy cadence, and
      movement/attrition tuning separately under the balance work below.

### 4B: Air tasking and sortie operations

- [x] Adapt graph-aware BARCAP/BAI, offensive counter-air/runway attacks, intercept scrambles,
      posture-driven fighter sweeps, campaign AWACS, and era-appropriate equipment availability.
- [x] Integrate coordinated strike/SEAD/DEAD/CAP time-on-target offsets, threat gating, on-call
      CAS, rescue CAP, low-altitude ambush CAP, optional ECM, and package-support briefing.
      Empty aircraft task lists must not create aircraft or missions the faction cannot support.
- [x] Add airfield recovery, relocation/ferry missions, and per-base/type turnaround. Keep
      carrier/FARP basing, career airframes, and existing recovery/replacement rules coherent.
- [x] Add finite coalition airframe stock, availability constraints, exact loss deduction, and
      gradual reinforcements. Prevent duplicate allocation across flights and separate career-owned
      airframes from coalition stock. Define stock migration and escalation replacement policy.

### 4C: HQ, intelligence, weather, and campaign records

- [x] Add HQ/manual mission and target priorities with clear suppression/weight behavior.
      Apply player choices only to the player's coalition; preserve AI defaults and support budgets.
- [x] Add sensor-based intelligence and fog of war, last-known contacts, expiry, and
      intelligence-based targeting for map/manual/automatic planning. Decide old-save defaults;
      distinguish observed information in Intel/force-history screens from omniscient debug data.
- [x] Add persistent campaign weather, forecast transitions, mission/briefing weather, and
      low-ceiling planning constraints. Validate cloud presets, wind direction, pressure units,
      seasonal temperature, and save/reload behavior for every supported theatre.
- [x] Add mission ratings, morale and its combat effects, campaign deadlines/stalemates,
      logbook/ranks/medals, and force-history/war-status displays. Keep the logbook independent of
      career finances and settle ratings, awards, and losses once per sortie.
      Mission ratings, morale, and the logbook were removed again on 2026-12-26.
- [x] Define terminal-state behavior and migrations for existing/no-deadline and escalation
      campaigns. Preserve completed campaigns and make newly enabled policies explicit.

### Acceptance

- Ground routes and mission routes follow the same legal connections. No capture, retreat,
  reconstitution, or industry bonus duplicates assets or bypasses established domain ownership.
- Convoy dispatch/departure/arrival conserves cargo; partial/total losses, destination capture,
  road cuts, interrupted sorties, and repeated imports produce consistent supply and positions.
- Tasking honors stock, supply, basing, turnaround, threats, intel, priorities, and era limits;
  supported no-graph theatres retain a valid planning path. Campaign AWACS is not duplicated by
  mission generation. Both player sides work, including carrier missions.
- Contacts expire as intended and hidden enemy positions do not leak through player-facing
  planning. Saved weather/forecasts and the exported mission/briefing agree.
- Stock, morale, records, priorities, and history survive save/reload and escalation without
  duplicate settlement. Won/lost/stalemate states follow the intended terminal behavior.
- Long-running Fulda and existing-theatre simulations pass before changing global defaults.

## Stage 5: Optional live DCS bubble

This is a separate experimental milestone. Preserve static route/corridor culling as the default
and fallback. The source's implementation is evidence to evaluate, not a completed DCC port.

### Work

- [x] First integrate live sortie state readback: poll `dcc_state.json`, reject stale
      or mismatched sortie data, advance outside-mission entities from DCS time, and overlay reported
      positions. Use correct coalition mapping for both player sides.
- [x] Establish one simulation authority per entity. Freeze campaign movement/combat for
      DCS-owned entities and hand back their latest position/route at release. Prevent double ticks,
      catch-up replay, double losses, or duplicate final settlement after live synchronization.
- [x] Add explicit corridor/bubble selection and catalogue generation with stable unit identity,
      surviving composition, remaining routes, enter/leave hysteresis, and task-aware radii.
      Adopt ground/SAM first; validate aircraft, naval groups, structures, and convoys separately.
- [x] Integrate `bubble.lua` and `dcc_bubble.lua` refresh with complete file replacement, last-good
      catalogue recovery, and predictable behavior when DCC closes or state reads fail. Use the
      existing file-persistence seam; TCP hooks and extra DCS sandbox changes are separate work.
- [x] Distinguish omitted, active, released, and destroyed entities in live and final manifests.
      `Group.destroy()` for bubble release must never count as a casualty or restore a dead unit.
- [x] Keep player flights, launch carriers/FARPs, required targets, GCI radar links, AWACS,
      and required IADS infrastructure available. Dynamic SAMs must join and leave the intended
      Skynet network; do not assume generation-time registration handles them.
- [ ] Preserve targets beyond the immediate ground radius for sensors and weapons. Validate
      engagement retention, moving routes, airborne/ramp activation, exact naval state, and carrier
      recovery before expanding the supported entity set. Multiplayer and dual-clock simulation
      remain separate work.

### Acceptance

- Repeated boundary crossings preserve exact survivors and latest position without phantom
  kills, resurrections, duplicated groups, supplies, captures, or aircraft losses.
- Live and final state agree for blue/red sorties, early exit, missing/stale/partial files, DCC
  restart, and repeated import. Corridor mode still works when bubble mode is disabled.
- DCS playtests confirm target visibility, GCI/IADS operation, aircraft tasks, carrier launches
  and recovery, and acceptable frame rate/spawn timing with representative Fulda force sizes.
- Expand entity support only after its authority, loss, and recovery paths pass those checks.

## Separate balance and platform work

Evaluate the following fork changes before adopting their global defaults:

- Faster ground movement, slower attrition, field engagements, garrison retention, formation
  limits, rear-force consolidation, capture rules, and retreat fallback.
- Hourly supply production/transport, minute-based route repair, higher airfield replenishment,
  and the fork's minimum airfield supply floor.
- Culling changing to opt-in, increased simulation speed, and AI activity limits.
- Fog of war defaults, airframe replacement rates, morale combat multipliers, and deadlines.

Compare long-running Germany and existing-theatre simulations. Pay particular attention to
Falklands naval operations, exact unit continuity, CASEVAC, troop extraction, local replacement
pools, carrier operations, and mission battle locks. Use scenario/theatre policy where justified
instead of applying Germany-specific tuning everywhere.

Retain DCC branding, textures, icons, and release/update feeds. Adapt useful Windows source
installation helpers to current packaging. The fork's removal of update feeds should apply only
to an explicit local-build path, if adopted. Preserve existing Linux build/release support.

## Validation and completion

- [x] Run focused tests for each changed domain, including meaningful regression coverage for
      existing saves, Ground Attack, and South Atlantic behavior.
- [x] Run repository type checks, lint, tests, and production builds using the current toolchain.
- [ ] Check the campaign creation, map, planning, career, and debrief interfaces at supported
      window sizes and in a packaged desktop build.
- [ ] Perform live DCS generation/play/import round trips for both Germany sides, representative
      full-fidelity and Flaming Cliffs profiles, persistent SAM damage, and an era transition.
- [ ] Validate each adopted Stage 4 slice with supply/stock conservation, side mapping, save
      migrations, terminal states, and repeat-import checks. Inspect generated mission options,
      weather, tasks, and triggers, including Mission Editor save/reload behavior.
- [ ] Validate Stage 5 separately with live authority handoff, catalogue/file failure recovery,
      repeated bubble crossings, persistent losses, and corridor-mode regression checks.
- [ ] Smoke-test an existing theatre and Falklands with their established campaign behavior.
- [ ] Verify Windows packaging and the existing Linux build path; confirm official update-feed
      behavior and external map availability.
- [x] Update user documentation, record upstream source attribution, and document intentional
      deviations from the fork.

Release acceptance requires the staged acceptance criteria and validation above. Any live DCS checks
that cannot be performed must be recorded as outstanding, rather than reported as passed.
