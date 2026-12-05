![Last Warm Room: a knitted floor plan in cold blues, with one orange room where a family sits by a tent](docs/banner.jpg)

# Last Warm Room

Draw your home, cut the power, and find out which room to keep warm and what to do first.

[![Live demo](https://img.shields.io/badge/live_demo-open-0b7a55)](https://aivietnam-aio-felixdoit.github.io/last-warm-room/)
[![Video](https://img.shields.io/badge/video-watch-e5533d?logo=youtube&logoColor=white)](https://youtu.be/3rOmaO5EDDc)
![Three.js](https://img.shields.io/badge/three.js-14212b?logo=threedotjs)
![Made for Dev Winter of Creativity](https://img.shields.io/badge/hackathon-Dev_Winter_of_Creativity-1d3a8f)

[![The power goes out, the house turns from orange to blue, and five steps keep one room warm](docs/demo.gif)](https://youtu.be/3rOmaO5EDDc)

## Why

When the heating stops in winter, the usual advice is to close the doors and stay in one room. But which room? And is it worth hanging a blanket on the window, or should you do something else first?

It depends on the home, so the app works it out for yours. In the sample 1980s house, with four people and -10 °C outside, the study drops below 12 °C after about 6 hours if nobody does anything. Follow the five steps and it lasts about 43.

## What you can do

- Cut the power and watch each room cool down in thermal camera colours. Drag the timeline to any hour.
- Tick the steps one by one. Each one shows up in the model and adds hours.
- Start from a sample home, or draw your own rooms, windows and doors.
- Set the temperature outside, or load the real forecast for your town.
- Print a one-page card for the fridge, since your phone may be flat by then.
- Copy a link that contains your whole home. There is no account and no server.

After the first visit it also opens without internet.

| Draw your own home | Use the real forecast |
|---|---|
| ![Floor plan editor](docs/draw.jpg) | ![An old flat in Yakutsk during an outage](docs/forecast.jpg) |

<details>
<summary>The fridge card</summary>

![Printed plan with the floor plan and five steps](docs/card.jpg)

</details>

## Run it

You need Node.js 22.12 or newer.

```
git clone https://github.com/AIVIETNAM-AIO-felixdoit/last-warm-room.git
cd last-warm-room
npm install
npm run dev
```

`npm test` runs the tests for the heat model.

## How the numbers work

Each room has two temperatures: the air, and the heavier things that hold heat (plaster, floor, furniture). Heat leaves through walls, windows, roof, floor and drafts, and moves between rooms through walls and doorways. Every resting person adds 75 W. The code is in [src/model.js](src/model.js).

To find the plan, the app tries every room with enough floor space, then adds the steps one at a time, always taking the one that helps most.

I compared the model with RMI's study [Hours of Safety in Cold Weather](https://rmi.org/resources/hours-of-safety-in-cold-weather/), which simulated how long homes take to drop below 40 °F (4.4 °C):

| Home | This model, -10 °C outside | RMI |
|---|---|---|
| 1950s | 7 h | 8 h |
| 1980s | 18 h | 23 h |
| 2009 code | 33 h | 45 h |
| Passive house | 111 h | 152 h |

The weather and floor plans are different, so this only shows that the model is in the right range and tends to be cautious. Run `node scripts/compare.mjs` to print it yourself.

## What it leaves out

Sunshine, wind, and how well your own windows really close. For flats it assumes the neighbours above and below are as warm as you are. Treat the hours as an estimate, and leave early if you have somewhere warm to go.

Never run a generator, charcoal or a camp stove indoors. The fumes can kill.

## Built with

[Three.js](https://threejs.org) (MIT), [Vite](https://vite.dev) (MIT), the [Overpass](https://overpassfont.org) typeface (SIL OFL) and forecasts from [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
