import os from 'node:os';

function classifyInterface(name, address) {
  const lower = name.toLowerCase();
  if (address.startsWith('192.168.43.') || address.startsWith('192.168.42.')) {
    return 'Android Hotspot / USB Tether';
  }
  if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) {
    return 'Wi-Fi';
  }
  if (lower.includes('ethernet') || lower.includes('eth')) {
    return 'Ethernet';
  }
  if (lower.includes('hotspot') || lower.includes('rndis') || lower.includes('tether')) {
    return 'Hotspot / Tether';
  }
  if (address.startsWith('172.') || address.startsWith('10.') || address.startsWith('192.168.')) {
    return 'Local Network';
  }
  return 'Network';
}

/**
 * Enumerates active IPv4 addresses so the user knows which IP to enter on Android
 * when connected over home Wi-Fi or an Android mobile hotspot.
 */
export function getNetworkAddresses(port) {
  const interfaces = os.networkInterfaces();
  const list = [];

  for (const [name, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family !== 'IPv4' || info.internal) continue;
      // Skip link-local APIPA addresses (169.254.x.x)
      if (info.address.startsWith('169.254.')) continue;
      list.push({
        name,
        address: info.address,
        category: classifyInterface(name, info.address),
        httpUrl: `http://${info.address}:${port}`,
        wsUrl: `ws://${info.address}:${port}/ws`,
      });
    }
  }

  return list;
}
