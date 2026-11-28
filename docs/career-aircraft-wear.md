# Career aircraft wear

Newly exported career sorties track only the owned aircraft crewed for that sortie, including
hired wingmen. The state script samples their velocity, attitude, airborne status and gun
ammunition every 0.2 simulation seconds. Weapon-release and shooting events supplement sampling.
No Export.lua installation is needed. Regular campaigns do not enable the polling timer.

Usage is exported in `dcc_state.json` under `aircraftUsage`, keyed by mission unit name. It is
settled once with the career debrief, after DCS damage is applied. Live polling does not charge
wear. Old mission files without usage telemetry retain their previous damage-only behavior.

G-load is an estimate of normal specific force: differentiate world velocity, add gravity, then
project onto the aircraft's body-up axis. It is not the cockpit accelerometer. Sampling gaps over
one second, respawns, invalid values and acceleration spikes above 30 G are ignored. Landing
severity uses the last airborne vertical speed before touchdown, relative to a moving deck when
the touchdown event supplies one. Sampling can miss very short load peaks and landings.

The following are gameplay tuning defaults, not certified aircraft limits:

| Aircraft role       | Positive G threshold | Negative G threshold | Hard touchdown sink rate |
| ------------------- | -------------------: | -------------------: | -----------------------: |
| Fighter / multirole |                    6 |                   -2 |                    3 m/s |
| Attack              |                    4 |                   -1 |                    3 m/s |
| Helicopter          |                  2.5 |                 -0.5 |                    2 m/s |

Condition loss is additive to DCS damage:

- Flight time: 0.25 percentage points per airborne hour.
- Cycles: 0.025 percentage points per takeoff or landing.
- Released missiles, rockets or bombs: 0.002 percentage points each.
- Gun rounds: 0.00002 percentage points each, counted from ammunition decreases during firing.
- Overstress: 0.02 percentage points per G-second beyond the role's thresholds.
- Hard landing: 0.5 percentage points each. Touchdown events and bounces are deduplicated.

The gun counter ignores ammunition changes outside a firing interval, so rearming and jettison
do not masquerade as gun use. Missing measurements are not replaced with guessed values.

The hangar shows lifetime usage and last-sortie wear by cause. Repairs restore condition and
retain service history. Overhauls still remove used-aircraft defects separately. Wear affects
repair costs and the existing condition-based native DCS failure system; no persistent component
damage model is introduced.

Validation: frontend wear/debrief regression tests, mission export tests, and
`python packages/generate-miz/tools/test_career_telemetry.py` (requires `lupa`, uses Lua 5.1).
Actual DCS flight validation is still required for module-specific event timing and load estimates.
