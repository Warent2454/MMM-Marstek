/**
 * MMM-Marstek Test Script
 * Tests UDP connectivity to your Marstek battery and displays the data.
 *
 * Usage: node test.js [ip] [port]
 *   e.g. node test.js 192.168.1.197 30000
 */

const dgram = require("dgram");

const HOST = process.argv[2] || "192.168.1.197";
const PORT = parseInt(process.argv[3], 10) || 30000;
const TIMEOUT = 10000;

let msgIdCounter = 0;

function sendUdpCommand(host, port, method, params, timeout) {
    return new Promise((resolve, reject) => {
        const client = dgram.createSocket("udp4");
        const msgId = ++msgIdCounter;
        const payload = JSON.stringify({
            id: msgId,
            method: method,
            params: params || { id: 0 },
        });

        let timer = null;
        let resolved = false;

        const cleanup = () => {
            if (timer) clearTimeout(timer);
            try { client.close(); } catch (_) { /* ignore */ }
        };

        client.on("message", (data) => {
            if (resolved) return;
            try {
                const msg = JSON.parse(data.toString());
                if (msg.id === msgId) {
                    resolved = true;
                    cleanup();
                    if (msg.error) {
                        reject(new Error(`API error ${msg.error.code}: ${msg.error.message}`));
                    } else {
                        resolve(msg.result || null);
                    }
                }
            } catch (_) { /* ignore */ }
        });

        client.on("error", (err) => {
            if (!resolved) {
                resolved = true;
                cleanup();
                reject(err);
            }
        });

        timer = setTimeout(() => {
            if (!resolved) {
                resolved = true;
                cleanup();
                reject(new Error(`Timeout after ${timeout}ms`));
            }
        }, timeout);

        client.send(payload, 0, payload.length, port, host, (err) => {
            if (err && !resolved) {
                resolved = true;
                cleanup();
                reject(err);
            }
        });
    });
}

async function runTest() {
    console.log("=".repeat(60));
    console.log(`  MMM-Marstek Connection Test`);
    console.log(`  Target: ${HOST}:${PORT}`);
    console.log("=".repeat(60));
    console.log();

    const commands = [
        { name: "Device Info",    method: "Marstek.GetDevice",  params: { ble_mac: "0" } },
        { name: "Battery Status", method: "Bat.GetStatus",      params: { id: 0 } },
        { name: "Energy System",  method: "ES.GetStatus",       params: { id: 0 } },
        { name: "Operating Mode", method: "ES.GetMode",         params: { id: 0 } },
        { name: "Energy Meter",   method: "EM.GetStatus",       params: { id: 0 } },
    ];

    let successCount = 0;
    const results = {};

    for (const cmd of commands) {
        process.stdout.write(`  ${cmd.name.padEnd(20)} ... `);
        try {
            const result = await sendUdpCommand(HOST, PORT, cmd.method, cmd.params, TIMEOUT);
            results[cmd.name] = result;
            console.log("\x1b[32mOK\x1b[0m");
            successCount++;
        } catch (err) {
            results[cmd.name] = null;
            console.log(`\x1b[31mFAILED\x1b[0m (${err.message})`);
        }
    }

    console.log();
    console.log("-".repeat(60));
    console.log(`  Result: ${successCount}/${commands.length} commands succeeded`);
    console.log("-".repeat(60));
    console.log();

    // Pretty-print results
    if (results["Device Info"]) {
        const d = results["Device Info"];
        console.log("  DEVICE INFO");
        console.log(`    Model:    ${d.device || "?"}`);
        console.log(`    Firmware: ${d.ver || "?"}`);
        console.log(`    BLE MAC:  ${d.ble_mac || "?"}`);
        console.log(`    WiFi MAC: ${d.wifi_mac || "?"}`);
        console.log();
    }

    if (results["Battery Status"]) {
        const b = results["Battery Status"];
        console.log("  BATTERY STATUS (Bat.GetStatus)");
        console.log(`    SOC:              ${b.soc !== undefined ? b.soc + "%" : "?"}`);
        console.log(`    Temperature:      ${b.bat_temp !== undefined ? b.bat_temp + " °C" : "?"}`);
        console.log(`    Remaining Cap:    ${b.bat_capacity !== undefined ? b.bat_capacity + " Wh" : "?"}`);
        console.log(`    Rated Capacity:   ${b.rated_capacity !== undefined ? b.rated_capacity + " Wh" : "?"}`);
        console.log(`    Charge Flag:      ${b.charg_flag !== undefined ? b.charg_flag : "?"}`);
        console.log(`    Discharge Flag:   ${b.dischrg_flag !== undefined ? b.dischrg_flag : "?"}`);
        console.log();
    }

    if (results["Energy System"]) {
        const e = results["Energy System"];
        console.log("  ENERGY SYSTEM (ES.GetStatus)");
        console.log(`    Battery SOC:   ${e.bat_soc !== undefined ? e.bat_soc + "%" : "?"}`);
        console.log(`    Battery Cap:   ${e.bat_cap !== undefined ? e.bat_cap + " Wh" : "?"}`);
        console.log(`    Battery Power: ${e.bat_power !== undefined ? e.bat_power + " W" : "(not reported)"}`);
        console.log(`    Solar Power:   ${e.pv_power !== undefined ? e.pv_power + " W" : "?"}`);
        console.log(`    Grid Power:    ${e.ongrid_power !== undefined ? e.ongrid_power + " W" : "?"}`);
        console.log(`    Off-grid:      ${e.offgrid_power !== undefined ? e.offgrid_power + " W" : "?"}`);
        if (e.total_pv_energy !== undefined)
            console.log(`    Total Solar:   ${(e.total_pv_energy / 1000).toFixed(1)} kWh`);
        if (e.total_grid_input_energy !== undefined)
            console.log(`    Total Import:  ${(e.total_grid_input_energy / 1000).toFixed(1)} kWh`);
        if (e.total_grid_output_energy !== undefined)
            console.log(`    Total Export:  ${(e.total_grid_output_energy / 1000).toFixed(1)} kWh`);
        if (e.total_load_energy !== undefined)
            console.log(`    Total Load:    ${(e.total_load_energy / 1000).toFixed(1)} kWh`);
        console.log();
    }

    if (results["Operating Mode"]) {
        const m = results["Operating Mode"];
        console.log("  OPERATING MODE (ES.GetMode)");
        console.log(`    Mode:      ${m.mode || "?"}`);
        console.log(`    SOC:       ${m.bat_soc !== undefined ? m.bat_soc + "%" : "?"}`);
        console.log(`    Grid:      ${m.ongrid_power !== undefined ? m.ongrid_power + " W" : "?"}`);
        console.log(`    CT State:  ${m.ct_state !== undefined ? (m.ct_state ? "Connected" : "Not connected") : "?"}`);
        if (m.total_power !== undefined)
            console.log(`    CT Total:  ${m.total_power} W`);
        console.log();
    }

    if (results["Energy Meter"]) {
        const em = results["Energy Meter"];
        console.log("  ENERGY METER (EM.GetStatus)");
        console.log(`    CT State: ${em.ct_state !== undefined ? (em.ct_state ? "Connected" : "Not connected") : "?"}`);
        console.log(`    Phase A:  ${em.a_power !== undefined ? em.a_power + " W" : "?"}`);
        console.log(`    Phase B:  ${em.b_power !== undefined ? em.b_power + " W" : "?"}`);
        console.log(`    Phase C:  ${em.c_power !== undefined ? em.c_power + " W" : "?"}`);
        console.log(`    Total:    ${em.total_power !== undefined ? em.total_power + " W" : "?"}`);
        console.log();
    }

    // Dump raw JSON for debugging
    console.log("=".repeat(60));
    console.log("  RAW API RESPONSES");
    console.log("=".repeat(60));
    for (const [name, data] of Object.entries(results)) {
        console.log(`\n  --- ${name} ---`);
        if (data) {
            console.log(JSON.stringify(data, null, 2));
        } else {
            console.log("  (no data)");
        }
    }

    console.log();
    if (successCount > 0) {
        console.log("\x1b[32m  ✓ Your battery is reachable! The module should work.\x1b[0m");
    } else {
        console.log("\x1b[31m  ✗ Could not reach battery. Check:\x1b[0m");
        console.log("    - Is the Local API / Open API enabled on the battery?");
        console.log("    - Is the IP address correct?");
        console.log("    - Are you on the same network?");
        console.log("    - Is UDP port 30000 accessible?");
    }
    console.log();
}

runTest().catch(console.error);
