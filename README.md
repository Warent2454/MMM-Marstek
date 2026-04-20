# MMM-Marstek

A [MagicMirror²](https://magicmirror.builders/) module to display real-time status of your **Marstek Venus E** (or Venus C) home battery system using the local UDP API.

No cloud account or internet connection required — communicates directly with the battery on your local network.

![MagicMirror²](https://img.shields.io/badge/MagicMirror²-Module-blue)
![License](https://img.shields.io/badge/license-MIT-green)

## Features

- **Battery SOC** with color-coded bar (green / orange / red)
- **Charge state** — Charging, Discharging, Idle, or Passive
- **Battery charge/discharge power** — estimated from energy balance when not directly reported
- **Solar / PV power** production
- **Grid import / export** power
- **Battery temperature**
- **Operating mode** (if supported by firmware)
- **Capacity** — remaining vs. total in kWh
- **Lifetime energy counters** — total solar, grid import, grid export, load
- **CT / energy meter** — 3-phase power from CT clamps
- **Device info** — model name and firmware version
- **Multi-language** — English, Dutch, German, French
- **Zero dependencies** — uses only Node.js built-in `dgram` module
- **Graceful fallbacks** — handles firmware quirks and missing API responses

## Prerequisites

- Your Marstek battery must be connected to your **local WiFi network**.
- The **Local API / Open API** must be enabled on the battery.
- You can use the [Marstek Venus Monitor](https://rweijnen.github.io/marstek-venus-monitor/latest/) tool to enable it.
- The battery communicates over **UDP port 30000** (default).
- Your MagicMirror and battery must be on the **same network**.

## Installation

```bash
cd ~/MagicMirror/modules
git clone https://github.com/Warent2454/MMM-Marstek.git
```

No `npm install` needed — this module has zero external dependencies.

## Configuration

Add the module to the `modules` array in your `config/config.js`:

### Minimal configuration

```js
{
    module: "MMM-Marstek",
    position: "top_right",
    config: {
        ip: "192.168.1.100",  // REQUIRED: IP address of your Marstek battery
    }
},
```

### Full configuration with all options

```js
{
    module: "MMM-Marstek",
    position: "top_right",
    config: {
        ip: "192.168.1.100",      // REQUIRED: IP address of your Marstek battery
        port: 30000,              // UDP port (default: 30000)
        updateInterval: 60000,    // Update interval in ms (default: 60 seconds)
        fetchTimeout: 10000,      // Timeout per UDP command in ms (default: 10 seconds)
        maxWidth: "500px",        // Maximum width of the module
        showBatteryBar: true,     // Show visual SOC bar
        showPower: true,          // Show battery charge/discharge power
        showSolar: true,          // Show solar/PV power
        showGrid: true,           // Show grid import/export power
        showTemperature: true,    // Show battery temperature
        showMode: true,           // Show operating mode
        showEnergy: true,         // Show lifetime energy counters
        showCT: false,            // Show CT/energy meter data (requires CT connected)
        showDeviceInfo: false,    // Show model & firmware in footer
    }
},
```

### Configuration options

| Option | Type | Default | Description |
|---|---|---|---|
| `ip` | `string` | `null` | **Required.** IP address of your Marstek battery. |
| `port` | `number` | `30000` | UDP port used by the Marstek API. |
| `updateInterval` | `number` | `60000` | How often to poll the battery (in ms). |
| `fetchTimeout` | `number` | `10000` | Timeout for each UDP command (in ms). |
| `maxWidth` | `string` | `"500px"` | Maximum width of the module. |
| `showBatteryBar` | `boolean` | `true` | Show a visual bar representing the SOC percentage. |
| `showPower` | `boolean` | `true` | Show battery charge/discharge power (W). |
| `showSolar` | `boolean` | `true` | Show solar/PV power (W). |
| `showGrid` | `boolean` | `true` | Show grid import or export power (W). |
| `showTemperature` | `boolean` | `true` | Show battery temperature (°C). |
| `showMode` | `boolean` | `true` | Show the current operating mode. |
| `showEnergy` | `boolean` | `true` | Show lifetime energy counters (kWh). |
| `showCT` | `boolean` | `false` | Show CT clamp / energy meter data. |
| `showDeviceInfo` | `boolean` | `false` | Show model name and firmware version in footer. |

## Data displayed

| Field | Source | Description |
|---|---|---|
| **Battery SOC** | `ES.GetStatus` | State of charge (%) with color-coded bar |
| **Status** | `ES.GetStatus` / `Bat.GetStatus` | Charging, Discharging, Idle, or Passive |
| **Power** | `ES.GetStatus` | Battery charge or discharge power (W) |
| **Solar** | `ES.GetStatus` | Current solar/PV production (W) |
| **Grid** | `ES.GetStatus` | Grid import or export (W) |
| **Temperature** | `Bat.GetStatus` | Battery pack temperature (°C) |
| **Mode** | `ES.GetMode` | Operating mode (Auto, AI, Manual, etc.) |
| **Capacity** | `ES.GetStatus` | Remaining vs. total capacity (kWh) |
| **Energy Totals** | `ES.GetStatus` | Lifetime solar, grid import/export, load (kWh) |
| **CT Power** | `EM.GetStatus` | Energy meter / CT clamp 3-phase power (W) |

## How it works

The module communicates with the battery over **UDP port 30000** using a JSON-RPC protocol. It sends the following commands sequentially (with 1-second delays between each):

| Command | Data |
|---|---|
| `ES.GetStatus` | SOC, capacity, solar power, grid power, battery power, energy counters |
| `Bat.GetStatus` | Temperature, charge/discharge flags, rated capacity |
| `ES.GetMode` | Operating mode, SOC (fallback), CT data (fallback) |
| `Marstek.GetDevice` | Model name, firmware version, MAC addresses |
| `EM.GetStatus` | CT clamp 3-phase power data (only when `showCT` is enabled) |

## Finding your battery's IP address

You can find the IP address of your battery by:

1. Checking your router's DHCP client list
2. Using a network scanner like [Fing](https://www.fing.com/)
3. Checking the Marstek app under device settings

It is recommended to assign a **static IP** to your battery via your router's DHCP reservation settings.

## Testing

A standalone test script is included to verify connectivity before deploying to MagicMirror:

```bash
cd ~/MagicMirror/modules/MMM-Marstek
node test.js 192.168.1.100
```

This tests all API commands and prints the results, including raw JSON responses.

## Compatibility

| Device | Status |
|---|---|
| Marstek Venus E | ✅ Tested |
| Marstek Venus C | ✅ Should work (same API) |
| Other Marstek models | ❓ May work — contributions welcome |

### Firmware notes

Some firmware versions (e.g. FW 148) may not respond to all commands. The module handles timeouts gracefully:

- If `bat_power` is missing from `ES.GetStatus` → power is estimated from `pv_power - ongrid_power`
- If `Bat.GetStatus` times out → temperature unavailable; state derived from estimated power
- If `ES.GetMode` times out → operating mode is hidden; SOC falls back to `ES.GetStatus`
- If no power data is available at all → state shows as "Passive"
- `ES.GetStatus` and `EM.GetStatus` are the most reliable across firmware versions

## Translations

| Language | Code |
|---|---|
| English | `en` |
| Dutch | `nl` |
| German | `de` |
| French | `fr` |

The language is set by the MagicMirror² `language` configuration.

## Notes

- **Do not poll faster than every 60 seconds** — the Marstek API can become unresponsive with aggressive polling.
- The module uses the same local UDP API as the [ha-marstek-local-api](https://github.com/jaapp/ha-marstek-local-api) Home Assistant integration.
- Based on the **Marstek Device Open API Rev 2.0** specification.

## Publishing to GitHub

If you want to publish this module to GitHub so others can use it:

### 1. Create a GitHub repository

1. Go to [github.com/new](https://github.com/new)
2. Set the repository name to `MMM-Marstek`
3. Set it to **Public**
4. Do **not** initialize with a README (you already have one)
5. Click **Create repository**

### 2. Push the code

```bash
cd ~/MMM-Marstek
git init
git add .
git commit -m "Initial release of MMM-Marstek"
git branch -M main
git remote add origin https://github.com/Warent2454/MMM-Marstek.git
git push -u origin main
```

### 3. Add a screenshot

Take a screenshot of the module running on your MagicMirror, save it as `screenshot.png` in the repository root, and add this to the README below the badges:

```markdown
![Screenshot](screenshot.png)
```

### 4. Register on the MagicMirror module list (optional)

To make your module discoverable by other MagicMirror users:

1. Go to the [MagicMirror 3rd Party Modules wiki](https://github.com/MagicMirrorOrg/MagicMirror/wiki/3rd-Party-Modules)
2. Edit the wiki page and add your module under the appropriate category (e.g. **Energy / Home Automation**)

## License

MIT

## Acknowledgments

- [MagicMirror²](https://magicmirror.builders/) platform
- Module structure inspired by [MMM-MyHomeWizard](https://github.com/htilburgs/MMM-MyHomeWizard)
- API protocol based on the [Marstek Device Open API](https://www.marstek.com/) specification
- UDP protocol details from the [Home Assistant Marstek integration](https://github.com/MarstekEnergy/ha_marstek)
