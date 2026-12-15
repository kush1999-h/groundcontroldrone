> **Field Station 2.0:** See [updated controls, Pocket mapping, human-loss Resume and rollback](OPERATING_GUIDE.md) for current behavior. The updated detection toggle explicitly opts into automatic Resume after 10 seconds of healthy human absence. Legacy `watch` remains manual-Resume only.

# Field Station — Windows ground app

This entire folder is portable. Copy **groundPC** to the Windows PC. No files
from the Pi's `drone` folder are needed on Windows. Python 3.11 or newer is the
only prerequisite; the app uses the standard library, not Node/npm or cloud APIs.

## Windows setup

1. Install Python from python.org with the Python launcher enabled.
2. Double-click **setup.cmd** once. It creates a local `.venv`; no packages are downloaded.
3. Double-click **run.cmd**. The browser opens `http://127.0.0.1:8080`.
4. Keep the terminal open. Closing it stops the ground server.
5. Connect Windows and Pi to the **same phone hotspot**. On the Pi run `hostname -I`.
6. In the connection form enter `http://PI-IP:8765` and the token from the Pi's
   `drone/flight_config.json`. Press **Connect to Pi**. The token is held in server
   memory, not saved in browser storage.

Optional: copy `config.example.json` to `config.json` and fill in the Pi URL/token
for automatic pairing on startup. Keep that file private. Avoid copying it when
sharing this folder. If port 8080 is busy, run `.venv\Scripts\python app.py --port 8081`.

Phone hotspots sometimes isolate connected clients. If the Pi cannot be reached,
check client/AP isolation and Windows VPN routing, or use a router/hotspot that
allows peer communication. No Windows inbound firewall rule is normally needed:
the browser server binds only to localhost and it makes outgoing connections to Pi.
Hotspot IPs can change on reconnection. Internet is not needed for the planner.

## Mission Planner owns the mission

Plan and configure the aircraft in Mission Planner. This app cannot upload, edit,
or clear a mission/fence, change parameters, arm or take off. Its map is a
read-only offline coordinate grid, not satellite imagery. Navigation item
altitudes retain their MAVLink frame: 0/5 absolute, 3/6 above home, 10/11 terrain.
The line between displayed navigation items is illustrative, not a full rendering
of every Mission Planner command or actual flight path.

1. Upload your mission and fence in Mission Planner. While disarmed, press **Read aircraft mission**.
2. Take off/start the mission in Mission Planner or using RC.
3. Press **Enable detection Hold** to permit the Pi to pause the running mission
   on sustained person detection. The camera/gimbal already tracks independently.
4. Detection requests BRAKE (Hold) and notifies you. Verify the person in the camera.
5. Press **Engage follow · 1.83 m** only when ready. It requires a calibrated gimbal,
   stable centered LiDAR range, a supported ArduCopter build, suitable settings and a supported Mission Planner fence.
6. **Disengage / Hold** stops following. It does not automatically resume.
7. **Resume aircraft mission** requires MIS_RESTART=0 and explicitly returns to AUTO to resume the stored mission without resetting
   the mission item. Detection Hold re-arms after the scene has been clear of
   people for two seconds; no new detection Hold occurs during that interval.

Follow holds the altitude measured at engagement. It does not descend from a
high survey altitude toward a person. Its speed is capped to conservative ArduCopter
and downloaded mission limits. It is not obstacle avoidance or terrain following.
Only one convex inclusion polygon is supported for follow; unsupported fences
block follow and remain unchanged on Pixhawk. Do not edit the mission/fence or
parameters during a tracking flight.

Pixhawk retains failsafes and motor control. RC/ArduCopter mode changes cancel the Pi's
control; it will not automatically re-engage. Mission Planner mission altitude/speed settings
do not automatically constrain GUIDED: the Pi applies additional limits. See
`drone/FLIGHT_SETUP.md` on the Pi for exact checks and remaining limitations.
Web Fire controls the BCM17 LED; see the LED and Payload section below.

## Mission Planner connection

The web app does not forward MAVLink. The Pi now includes `drone/qgc_bridge.py`
and a local MAVLink Router. On Pi run `python drone/qgc_bridge.py configure
--qgc-ip YOUR-WINDOWS-IP` (one line), then `python drone/qgc_bridge.py run`.
Use `ipconfig` on Windows to find that Wi-Fi address. Configure again whenever it
changes, or use `run --qgc-ip NEW-IP` temporarily. In Mission Planner select **UDP**, click **CONNECT**, and enter **14550**.
Close QGroundControl first so it does not occupy the same listening port.
Full instructions: `drone/QGC_BRIDGE.md` on Pi. Do not open USB from two programs.
Windows Firewall may need permission for Mission Planner UDP (separate from this localhost web
server). Verify both Mission Planner and Pi telemetry before use.

## Demo

On Pi: `python drone/flight_service.py --demo` in the root environment.
Connect this app, read the synthetic Mission Planner mission, click **Demo: start Mission Planner mission**,
then **Enable detection Hold**, and **Demo: toggle person**. This exercises the UI
and state machine only; it is not ArduCopter simulation or flight validation.

The portable package uses no cloud/CDN assets and stores no pairing token in
browser storage. Real Windows deployment and real flight still require testing.

The firmware identity/release and action permissions come from the Pi. The installed4.8.0-dev revision6743a335 is supported alongside official4.7.2;
other development revisions stay telemetry-only. The UI displays the revision
and support state, and does not hide the development label. Disabled controls show the
server's reason on hover. Follow uses GUIDED; Hold uses BRAKE; Mission uses AUTO.
BRAKE needs position health; use an RC mode switch to regain stick control.
GUID_TIMEOUT stops Guided velocity control but does not itself request RTL.

The bridge filename `qgc_bridge.py` and `--qgc-ip` option are retained for
compatibility; use the Mission Planner PC's IPv4 address. Existing saved settings
and pairing tokens remain valid. Native Mission Planner integration still needs
a connection test on your Windows PC.

Current follow target:6ft (1.8288m) LiDAR slant range. Current installed Follow altitude:1.3–3m
above home, holding the altitude measured at engagement. Set mission altitude
separately in Mission Planner. Geometry checks may block this close range without
automatic descent; range is measured from the sensor to the detected surface.

The installed firmware can be retained; no firmware flash or ESC recalibration
is required by this adapter update. Firmware support does not bypass battery,
GCS-loss, fence, gimbal, position or operator-permission checks.

## Engage / Disengage diagnostics

The flight-control panel shows each Engage, Disengage and Resume permission with
its current blocking reason. A disabled Engage can indicate missing polygon,
invalid/uncentered range, gimbal limits or unsuitable flight state; it is not a
confirmation that following started. Look for phase `FOLLOW` and a confirmed
`GUIDED` heartbeat. Gimbal tracking runs independently of aircraft following.

Disengage remains available during a pending Engage/Resume if aircraft authority
permits it. The Pi cancels the pending activation, stops its velocity lease and
serializes the BRAKE request after any mode transaction already in progress.
This is not an instantaneous hardware stop; retain RC takeover. A manual Hold of
a previously downloaded AUTO mission now saves progress even before detection
monitoring was enabled. Repeated Hold does not reset that progress.

GUIDED following holds measured engagement altitude. BRAKE uses Pixhawk's own
position/altitude controller. Resume follows the active mission's altitude
commands, including takeoff/landing. RTL uses Pixhawk's RTL configuration and can
climb or descend independently of mission altitude; this app does not write RTL
parameters. The panel displays which altitude policy applies.

## LED and Payload

Copy the updated folder or extract the new portable archive, preserve your existing
private `config.json`, restart `run.cmd` and refresh the browser. Restart the Pi
flight service only while landed/disarmed so it loads the new hardware settings.
No extra Windows packages are needed.

**Fire** toggles continuous LED light after detection Hold is enabled and a fresh
person is detected. Target loss, camera failure, cancelled authority, RTL/LAND,
lost ground lease or shutdown switch it off. OFF remains available during flight
transactions. The status reports a commanded output, not measured light.

**Payload** uses channel2 on the same PCA9685. The current Pi configuration is
enabled with the operator-tested 20° closed / 180° open positions. Restart the Pi
service while disarmed to load it. Prepare each newly loaded payload on the ground;
a standalone servo test does not prepare it. A different installation still needs
its own mechanism positions verified. See `drone/ACCESSORIES.md` on Pi.

- While landed/disarmed, **Prepare / Reset payload** closes the mechanism and marks
  a newly loaded payload ready after confirmation.
- **Manual Drop** releases once and cancels automatic drop; ground use is explicitly
  labelled **Ground release test — remove propellers**.
- For automatic release, read the aircraft mission while disarmed, prepare, select
  one ordinary navigation waypoint and confirm **Arm automatic drop**. Fly the
  existing mission normally. Fresh arrival at that waypoint in AUTO commands release
  once, without adding a stop or changing flight mode/mission altitude.
- Hold/Follow suspend the schedule; explicit Resume can retain it only before its
  waypoint is passed. No late release after a missed event. Lost ground/aircraft
  link, takeover, failsafe, RTL/LAND, mission changes or restart cancel the schedule.
- Release remains open. Reset/reload only on the ground. An uncertain result requires
  inspection. No sensor verifies physical delivery, and startup never closes the servo.

Demo adds **Demo: reach selected drop waypoint** with simulated hardware only.
Do not change the mission/fence after arming an automatic release.
