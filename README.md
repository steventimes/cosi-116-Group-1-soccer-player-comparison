# Player activity comparison

Player activity comparison is an interactive football visualization for fans and students who want to compare where two players passed or shot during a tournament.

- Choose a player and competition for each side of the comparison.
- Draw a rectangle or a freehand selection on either pitch to compare actions in the same area.
- Read passing and shooting rates alongside the individual actions behind them.

The maps show recorded events. They cover part of each player’s career and do not track movement between actions. Providers record events differently. Check the coverage shown for each sample before comparing raw totals. [Data sources and definitions](app/data/README.md)

## Requirements

| Requirement | What it does |
| --- | --- |
| Python 3 | Serves the project files locally |
| A current Chrome browser | Displays the charts and handles selections |
| Internet access | Loads match data from the original providers |

## Local setup

From the repository root, start the server:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000> in Chrome and choose two tournament samples.
