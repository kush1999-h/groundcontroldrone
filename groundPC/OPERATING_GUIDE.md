# Field Station 2.0 — operator quick guide

Copy this complete folder to Windows, preserve private `config.json`, run `run.cmd`
and reload the browser. Setup remains Python-only. Connection shows Ground2.0.1
and the Pi version; update both together. No sensor/ESC calibration, firmware flash
or aircraft parameter changes are part of this software update.

## Mission demonstration

1. Upload and verify mission/fence in Mission Planner. While disarmed, connect the
   web app and Read aircraft mission.
2. Start AUTO through Mission Planner/RC, then Enable detection Hold in the web app.
3. Confirmed human detection requests BRAKE. Verify the aircraft reports BRAKE;
   the gimbal keeps tracking independently of aircraft position holding.
4. Human visible: remain held. Human absent on healthy video: start10seconds.
   Confirmed reappearance resets the countdown; a candidate temporarily blocks
   Resume while being confirmed. Camera failure never counts as absence.
5. After10continuous seconds of healthy absence, one verified Resume requests AUTO.
   If blocked, the aircraft stays held and the UI displays the reason.
6. Disengage / Hold cancels automatic Resume and remains held. Manual Resume is
   explicit. Follow requires your approval; Follow loss holds for your decision.
7. Disable detection cancels monitoring-driven control without changing mode.
   Stop an explicitly engaged Follow with Disengage / Hold.

RTL/Land, takeover and failsafes cancel automatic Resume and drop schedules.
Resume after those events belongs to Mission Planner/RC. Software confirmation
cannot establish physical position/altitude performance.

## Pocket accessories

Flight sticks and existing CH6 flight-mode switch remain unchanged. Suggested
spare channels:9=unused three-position APP/PAN/TILT selector,10=S1 dial,
11=unused latching release-enable switch,12=SE momentary release.

RC accessories remain disabled until verified while landed/disarmed in the
Pocket & ownership panel. Check all four controls against displayed live channels;
selector APP, release enable OFF, SE released. Existing flight/arming channels
remain reserved. This configures channel mapping, not aircraft calibration.

Confirm APP ownership after enabling or restarting. PAN/TILT gives Pocket accessory
control and cancels automatic tracking/Resume/drop schedules. An app-owned flight
requests Hold; use the existing flight-mode switch for pilot flight. Center S1
before movement after every axis change; it commands selected-axis rate and the
other axis holds. Stale RC data stops movement. Return selector to APP and confirm
ownership in the web app before restoring automatic tracking. Detection and cancelled
drop schedules must be explicitly re-enabled.

## Payload

PCA9685 outputs remain pan0, tilt1, payload2. All release sources share one payload
preparation. APP operation permits web manual release, or an ordinary selected
waypoint schedule in AUTO. Hold/Follow suspend that schedule; only an unpassed
waypoint remains eligible after a valid Resume. No late release or added mission
stop occurs.

RC takeover cancels the schedule and blocks web release. With a prepared payload,
first observe release enable OFF and SE released, then enable release and press SE
freshly. RTL/LAND/failsafe block release. Browser connection is not required for
RC accessory control, but fresh RC/aircraft telemetry and the Pi are required.

Payload preparation/reset stays on the ground. The installed channel2 configuration
uses operator-tested positions: 20° closed and 180° open, with 1000–2000us pulses.
Restart the Pi service while disarmed to load the settings, then prepare each newly
loaded payload before flight. A standalone servo test does not mark it ready. Released status confirms a command, not delivery.
Fire controls only the LED and is independent of payload release.

## Layout and recovery

Collapse the full-width mission map to concentrate on the camera. Camera is left,
controls are right with their own desktop scroll area; Hold/Resume/RTL/Land stay
accessible. Panels remember open/closed preferences only.

The Pi's `drone/CONTROL_UPDATE.md` contains complete setup, configuration and
backup/rollback instructions. Replace/restart software only while landed/disarmed.
Keep the existing source backup and never restore an old payload journal as ready.

## 2.0.1: stationary Resume and flight payload

Resume confirms entry into AUTO; it does not prove horizontal travel. Aircraft
actions now shows mission state, current item/command, ground speed and distance
to that item's coordinates. LOITER UNLIMITED intentionally stays in place; LOITER
TIME has a dwell. Do not skip/restart a command just because speed is zero.
If Resume remains stationary, note AUTO versus BRAKE, then expand Diagnostics &
Activity and **Save latest status report**. The download includes the time of the
last status poll, events, permissions and mission coordinates, without the pairing
token. Keep it private. The operator's physical Resume issue is not yet diagnosed:
the reported mode was not checked, and the real Pi service was unavailable during
investigation. No parameter/mission rewrites were added to force continuation.

Restart Pi flight_service.py only while landed/disarmed to load channel2's
operator-tested20° closed /180° open settings. While grounded, load and
**Prepare / Reset payload**, then check `ready` and physical closure. A ground
release consumes preparation; reload/prepare afterwards. For airborne web release,
retain APP ownership and click **Drop payload — manual** in permitted AUTO/BRAKE/
GUIDED after readiness passes. Detection need not be enabled. For automatic drop,
read the mission, prepare, select a normal waypoint and **Arm automatic drop**
before takeoff. Each preparation permits one release total across all sources.

## Pocket mixes: preserve the working flight controls

Keep both flight sticks/CH1–CH4, reservedCH5 and existing flight-modeCH6 unchanged.
In the current EdgeTX model's MIXES page add only:

| Channel | Source | Intended received values |
| --- | --- | --- |
|9|Unused SB or SC three-position switch, excluding the CH6 switch|1000 APP /1500 PAN /2000 TILT |
|10|S1 potentiometer|1000–2000, center1500 holds |
|11|Unused SA or SD latching switch|1000 release guard OFF /2000 ON |
|12|SE momentary button|1000 released /2000 pressed |

Use weight+100%, offset0, no gating switch. If direction is reversed, reverse only
that new mix. Verify received channel values in Mission Planner and the web app;
transmitter mixes alone do not establish that the receiver delivers channels9–12.
The last inspected flight log had RC9–RC12_OPTION=0, but confirm the current model
has no conflicting function before enabling. No aircraft SERVO/RC parameters or
calibration are changed by the app. Radio channel numbers differ from PCA9685
pan0/tilt1/payload2 output numbers.

With propellers removed and aircraft landed/disarmed: select APP, center S1,
guard OFF, release SE. In **Pocket & ownership** verify each control changes only
its intended live channel. Keep mapping9/10/11/12, click **Verify & enable RC
accessories**, then **Confirm APP ownership**. Leave this feature disabled if
those channels are missing or not independently responding.

APP permits automatic gimbal tracking and web/waypoint release. PAN/TILT selection
gives RC accessory ownership and cancels detection Resume/drop scheduling; from
app-controlled AUTO/GUIDED it can request BRAKE. Use the existingCH6 switch for
pilot flight; selecting PAN/TILT alone does not make BRAKE accept stick commands.
Center S1 after every axis change, then turn it for motion; the other axis holds.
For Pocket drop, first observe guard OFF and SE released, then guard ON and a
fresh SE press. It uses the ground-prepared one-shot payload, even without a browser.

For return to APP: use your existing flight-mode procedure to select a supported
AUTO/BRAKE/GUIDED mode, selector APP, guard OFF and SE released, then **Confirm APP
ownership**. Re-enable detection explicitly. MovingCH6 revokes ownership, including
arming in a pilot mode before AUTO; check APP ownership again after mission start.
Cancelled automatic drops do not re-arm and cannot be armed airborne. RTL/LAND/
failsafe block release. Flight sticks and CH6 are always reserved.

EdgeTX reference: https://manual.edgetx.org/bw-radios/model-select/inputs-mixes-and-outputs/mixes
