# Last Warm Room

Draw your home, cut the power, and see how long it stays warm. The app picks the room you should all move into and tells you what to do first.

In the sample 1980s house, with four people and -10 °C outside, the study drops below 12 °C after about 6 hours if nobody does anything. Follow the five steps and it lasts about 43.

## What you can do

- Start from a sample home or draw your own rooms, windows and doors.
- Set the age of the building, how many people live there and the temperature outside, or load the real forecast for your town.
- Cut the power and watch each room cool down in thermal camera colours. Drag the timeline to any hour.
- Tick the steps one by one. Each one shows up in the model and adds hours.
- Print a one-page card for the fridge, since your phone may be flat by then.
- Copy a link that contains your whole home. There is no account and no server.

After the first visit it also opens without internet.

## How the numbers work

Each room has two temperatures: the air, and the heavier things that hold heat (plaster, floor, furniture). Heat leaves through walls, windows, roof, floor and drafts, and moves between rooms through walls and doorways. Every resting person adds 75 W. The code is in [src/model.js](src/model.js).

I compared it with RMI's study [Hours of Safety in Cold Weather](https://rmi.org/resources/hours-of-safety-in-cold-weather/), which simulated how long homes take to drop below 40 °F (4.4 °C):

| Home | This model, -10 °C outside | RMI |
|---|---|---|
| 1950s | 7 h | 8 h |
| 1980s | 18 h | 23 h |
| 2009 code | 33 h | 45 h |
| Passive house | 111 h | 152 h |

The weather and floor plans are different, so this only shows that the model is in the right range and tends to be cautious. Run `node scripts/compare.mjs` to print it yourself.

For flats it assumes the neighbours above and below are as warm as you are. It leaves out sunshine, wind and how well your own windows really close. Treat the hours as an estimate, and leave early if you have somewhere warm to go.

## Run it

```
npm install
npm run dev
npm test
```

## Built with

[Three.js](https://threejs.org) (MIT), [Vite](https://vite.dev) (MIT), the [Overpass](https://overpassfont.org) typeface (SIL OFL) and forecasts from [Open-Meteo](https://open-meteo.com) (CC BY 4.0).
