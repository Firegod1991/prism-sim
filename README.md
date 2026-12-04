# PRISM lunar rover simulator

Play: https://firegod1991.github.io/prism-sim/

A fun project I built for others to have fun with and to do research in an interactive way: drive a lunar rover on real terrain, explore anywhere on the Moon, and test your own rover design. The built in rover is Prism. Not a NASA product and not a flight tool.

The title screen has two ways in: **Begin the mission** (one PSR trip at Nobile Rim 2, 83.68 S, 57.00 E) or **Explore the Moon** (land the rover anywhere and drive). Both run the same rover, physics, power, thermal and comms.

## The mission: what is real

| Layer | Status | Source |
| --- | --- | --- |
| Ground shape on the drive | Measured | LRO LOLA 5 m DEM, Nobile Rim 2 (Barker et al. 2021), via JMARS |
| Horizon to 21 km | Measured | LOLA 118 m DEM, with lunar curvature |
| Sun, Earth, light time | Computed | JPL DE421, for a PSR trip date or for right now |
| Rocks 4 cm to 4 m | Statistical | Golombek and Rapp size law, abundance measured by Chang'e 3 (Di et al. 2016) |
| Craters 2 to 10 m | Statistical | Lunar equilibrium crater count |

Nothing under about 5 m has been mapped at the site, so rocks and small craters have real sizes and spacing but generated positions. Every rock is solid: wheels climb or stop by contact angle and traction, the walking beams follow the ground, and rocks taller than the 0.175 m clearance strike the belly. Wheels are 200 x 130 mm, stowed height 0.915 m.

## Live time

By default the sky is the real sky at the moment you open the page, on your own clock. Open it at 17:00 and the sun, the Earth, the ground temperature and the lunar local time at the site are where they really are at 17:00 that day; the clock then runs with the sim at the time rate you choose. The mission offers **Now** next to the PSR trip dates, and Explore starts live.

* Sun and Earth: JPL DE421 positions every 6 hours from 2026 to 2030, interpolated to the second, seen from the site with lunar curvature.
* Earth: NASA Blue Marble Next Generation with clouds, turned to the face that is really toward the Moon at that moment and lit by the real sun, so it shows its true phase.
* Ground: 231 K in sunlight at Nobile Rim 2 (the Prism thermal analysis), the radiative balance of the sun's elevation elsewhere (about 390 K at noon on the equator), 100 K in shadow, 86 K in a PSR, about 95 K at night.
* **Full light** (or F): a spot on the night side jumps to the highest sun near now at that spot, with the sun, Earth, ground temperature and power all real for that moment. Near the poles, where the sun never climbs far, it picks the highest the sun gets there between 2026 and 2030. **Real time** (or F again) comes back to your clock.
* N goes back to now. [ and ] move a day, { and } five days.

## Explore the Moon

Fly the globe (LROC WAC imagery, LOLA relief, all 9,087 IAU named features with search, live detail from Lunaserv, and the LROC NAC controlled mosaic around the south pole), put the crosshair anywhere and press **Land**. The globe is lit by the sun as it is right now, with markers where the sun and the Earth are straight overhead; **Sunlight now** toggles it off to see any site in full. The rover is set down on ground built the same way as the mission:

| Layer | Status | Source |
| --- | --- | --- |
| Ground shape and horizon, 42 km across | Measured | LRO global DEM streamed live from Lunaserv (ASU): about 100 m posts (WAC GLD100, LOLA toward the poles), with lunar curvature |
| Detail under 100 m | Statistical | Equilibrium craters 2 to 128 m with fresh and degraded profiles, plus fractal roughness scaled to the measured roughness of the DEM around the site |
| Rocks | Statistical | Golombek and Rapp size law, abundance scaled from LRO Diviner rock abundance at the site (within 60 degrees of the equator), the Chang'e 3 value elsewhere |
| Sun and Earth | Computed | JPL DE421 seen from the landing point, live on your clock |

The ground is nested: 168 m posts to the horizon, 8 m posts for 4 km around the landing point, and a 1.5 m patch 480 m across under the rover. Drive more than 150 m from the patch center and the ground ahead is surveyed again, so the fine detail follows the rover anywhere in the 4 km field. Land at the same point again and the ground is the same.

### Mini map

While driving, a map under the power panel shows the ground around the rover as shaded relief from the same three grids, 400 m, 4 km or 40 km across (click it, or use the buttons, to zoom): the rover and its track, the lander, hardware already on the Moon, NASA's artifact boundaries, the IAU named craters as circles, and the sun and Earth at their azimuths on the edge. Under it is the name of the crater the rover is in, linked to its entry in the USGS Gazetteer of Planetary Nomenclature, or **No name** with the nearest named crater. Crater rims are the Gazetteer's center and diameter. On a phone it sits under the battery; tap it to zoom. While exploring, the risk watch folds to one line under the map; click it for the full list.

### Who landed where

The **Landings** button marks 57 spacecraft that reached the surface from 1959 to 2025, every soft landing in that time and the best known impacts and crashes, colored by country: United States, Soviet Union, Russia, China, India, Japan, Europe and Israel. No country owns any part of the Moon (the 1967 Outer Space Treaty rules out national claims), so the layer shows where each nation has landed or struck rather than territory. Positions are from the NSSDC list of lunar artifacts, imaged by LROC. Any of them can be searched and landed at.

### Apollo heritage

Land at an Apollo site and the hardware is there: the descent stage, the flag (Apollo 11's lying where the ascent engine blew it over; LRO saw the flags of Apollo 12, 16 and 17 still standing in 2012), bootprint trails, the Lunar Roving Vehicle where the crews of Apollo 15 to 17 parked it to film the liftoff, with its tracks, the laser reflectors that observatories still range to (Apollo 11, 14 and 15), Apollo 12's walk to Surveyor 3, and at Apollo 16 the family photo Charlie Duke left on the ground. Other landers inside the 4 km field get a marker. The hardware is solid.

The rover also follows NASA's Recommendations to Space Faring Entities (2011): it starts outside the 75 m artifact boundary around Apollo 11 and the 225 m boundary around Apollo 17 (both drawn on the ground), and says when you cross them or come within 3 m of a descent stage. It does not stop you: the point is to look. Lander positions are LROC's; flags, trails, rovers and reflectors are placed approximately.

## Test your own rover

The rover is a set of numbers, not a fixed model. **Edit or load a design** on the title screen (or **edit the design** on an Explore briefing) opens every parameter the sim uses, each with its source and the Prism value beside it:

| Group | What you set |
| --- | --- |
| Body | mass, chassis size, ground clearance, center of gravity height, stowed height |
| Wheels and mobility | wheel diameter and width, track, wheelbase, speeds, turn rate, gearhead torque, drive power, rolling resistance, traction, rock friction |
| Solar | cells per panel, cell size, efficiency, dust allowance, regulator efficiency |
| Battery | cell count and energy, series string, depth of discharge, charge and discharge efficiency, temperature limits, return, shed and critical levels |
| Loads | computer, watchdog, network, radio receive and transmit, charge controller, power boards, distribution loss, cameras, lights, hibernate |
| Science | drill power and peak, instruments, analysis, depth and rates, data volume, downlink rate |
| Thermal | heat capacity, MLI, heat pipes, radiator area and coating, thermostatic switch, backup cooler, heaters |

The checks update as you type: weight, usable battery, bus voltage, panel output clean and dusty, parked and drilling loads, recharge time, hours in a PSR at the drilling load with a 30 percent reserve, lunar night margin, design torque margin on a 12 degree slope, step height, tip angles and ground pressure. **Apply and drive** loads it into the mission and Explore. **Copy share link** puts the whole design in the link (only what differs from Prism), **Save design file** writes it as JSON, **Load design file** reads one back, and **Back to Prism** restores the Prism values.

What the sim does with it: the wheels, body and panels are rescaled to the design; traction, slip, stall, climbing and belly strikes use its numbers; power is itemized loads plus distribution loss against the array through the regulator, into a battery with real energy, losses, depth of discharge and charge temperature limits; the warm box is one thermal node with MLI, heat pipes to a radiator, a thermostatic switch, a backup cooler and heaters.

## Soil, tracks and rocks

The wheels press real tracks into the regolith. A physics core written in Rust and built to WebAssembly (`assets/core.json`, loaded by `core.js`) runs a soil contact model under the rover: every 2 cm of soil carries the Bekker and Wong pressure for its sinkage, shears by Janosi and Hanamoto, and keeps its plastic sinkage as the track, with the pushed out soil heaped into berms beside it. The rover rides at the static sinkage the soil predicts for its wheel load (about 16 mm for Prism on Lunar Sourcebook soil, inside the 10 to 20 mm that Lunokhod, Yutu and Yutu-2 tracks suggest for that load).

Rocks within a couple of metres of the rover become rigid bodies with the same shape that is drawn, 2400 kg/m³, sitting in their own pits. A wheel that climbs one presses it into the soil; one in front of a wheel gets shoved or knocked loose. Moved rocks stay where they end up, and the wheels feel them there.

Tracks are drawn from the soil itself (`tracks.js`): the terrain shader bends its normals with the deformation, darkens pressed soil the way rover tracks look dark in orbital images, and ray marches toward the sun through the deformation, so at the pole's low sun the ruts and berms shade each other. Sunlight across the terrain was already ray marched to the horizon for every vertex.

## Solar wings

Each panel hangs on two pin hinges at a rear corner and is swung by its own screw actuator: a gearmotor beside a 1 mm lead screw, pinned to the body 250 mm forward of and 150 mm inboard of the hinge, pushing a lug 100 mm out along the panel (`wings.js`). The pin to pin length runs from 212 mm stowed to 354 mm at 90 deg, and the drawn actuator turns about its body pin while its nut tube slides out, so the wing's angle always comes from the screw. One motor runs at a time: the left wing opens, then the right, about 40 s each. The rover will not drive until both STOWED switches are made.

A dust brush rides rails above and below the cells. B sends it out from the hinge edge with its soft strip on the glass and brings it back lifted. Dust is kept in 5 mm strips along each panel, so a brushed column shows clean while the rest stays grey. The cells are taken as eight strings of 16 along the panel with a bypass diode per string, so a panel follows its dirtiest column, and the brush shades the column it is over while it moves. The sim shows why the stroke length matters: 1,240 mm leaves the last 35 mm of cells unswept.

## Light

The sun's glare only shows as much as its disc can be seen from the camera, traced over the terrain, so a sun behind a ridge or below the horizon does not shine through the ground. Past the edge of the terrain the Moon is carried on as a sphere, so a sun below the horizon does not light far rims either. Full light picks the highest sun that actually reaches the rover where it stands, not just the highest sun in the sky.

## Controls

W A S D drive, Space hold, E panels, B brush the panels, L lights, R drill, Q front or rear camera, C view (ops), G guide, P power, K save run log (CSV), 1 to 4 time rate, F full light or real time, N back to now. The Home button at the top goes back to the home screen.

Exploring: M back to the globe, [ and ] move the sun a day, { and } five days.

On a phone: the pad drives the rover, drag to look around, pinch to zoom, tap the battery panel for the power budget; when exploring, the pad adds the sun a day back or on and the globe. On Android the run goes full screen and sideways; on iPhone, Share then Add to Home Screen opens it full screen like an app.

## Data

Lunaserv (ASU) for the global DEM, WAC and NAC imagery and Diviner rock abundance; JMARS (ASU) for the LOLA 5 m site DEM used by the mission; JPL DE421 with skyfield for the ephemeris; IAU Gazetteer of Planetary Nomenclature for the names; NASA Goddard Space Flight Center Scientific Visualization Studio (Blue Marble Next Generation by Reto Stockli, NASA Earth Observatory) for the Earth; NSSDC list of lunar artifacts and LROC for spacecraft positions; NASA's Recommendations to Space Faring Entities: How to Protect and Preserve the Historic and Scientific Value of U.S. Government Lunar Artifacts (July 20, 2011) for the heritage boundaries.

## License

Code: MIT, see LICENSE. Data and imagery keep their own terms: the NASA, USGS and ASU products credited above, and three.js (MIT).
