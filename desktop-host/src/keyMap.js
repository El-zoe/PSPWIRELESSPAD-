/**
 * Strict allowlist mapping portable key names to Windows Virtual-Key codes (VK_*).
 * Used by mappingConfig validation and the native Win32 SendInput helper.
 */
export const KEY_DEFINITIONS = Object.freeze({
  // Letters
  KeyA: { vk: 0x41, label: 'A', extended: false },
  KeyB: { vk: 0x42, label: 'B', extended: false },
  KeyC: { vk: 0x43, label: 'C', extended: false },
  KeyD: { vk: 0x44, label: 'D', extended: false },
  KeyE: { vk: 0x45, label: 'E', extended: false },
  KeyF: { vk: 0x46, label: 'F', extended: false },
  KeyG: { vk: 0x47, label: 'G', extended: false },
  KeyH: { vk: 0x48, label: 'H', extended: false },
  KeyI: { vk: 0x49, label: 'I', extended: false },
  KeyJ: { vk: 0x4a, label: 'J', extended: false },
  KeyK: { vk: 0x4b, label: 'K', extended: false },
  KeyL: { vk: 0x4c, label: 'L', extended: false },
  KeyM: { vk: 0x4d, label: 'M', extended: false },
  KeyN: { vk: 0x4e, label: 'N', extended: false },
  KeyO: { vk: 0x4f, label: 'O', extended: false },
  KeyP: { vk: 0x50, label: 'P', extended: false },
  KeyQ: { vk: 0x51, label: 'Q', extended: false },
  KeyR: { vk: 0x52, label: 'R', extended: false },
  KeyS: { vk: 0x53, label: 'S', extended: false },
  KeyT: { vk: 0x54, label: 'T', extended: false },
  KeyU: { vk: 0x55, label: 'U', extended: false },
  KeyV: { vk: 0x56, label: 'V', extended: false },
  KeyW: { vk: 0x57, label: 'W', extended: false },
  KeyX: { vk: 0x58, label: 'X', extended: false },
  KeyY: { vk: 0x59, label: 'Y', extended: false },
  KeyZ: { vk: 0x5a, label: 'Z', extended: false },

  // Digits
  Digit0: { vk: 0x30, label: '0', extended: false },
  Digit1: { vk: 0x31, label: '1', extended: false },
  Digit2: { vk: 0x32, label: '2', extended: false },
  Digit3: { vk: 0x33, label: '3', extended: false },
  Digit4: { vk: 0x34, label: '4', extended: false },
  Digit5: { vk: 0x35, label: '5', extended: false },
  Digit6: { vk: 0x36, label: '6', extended: false },
  Digit7: { vk: 0x37, label: '7', extended: false },
  Digit8: { vk: 0x38, label: '8', extended: false },
  Digit9: { vk: 0x39, label: '9', extended: false },

  // Navigation & Arrow keys (extended scan codes on Windows)
  ArrowUp: { vk: 0x26, label: 'Up Arrow', extended: true },
  ArrowDown: { vk: 0x28, label: 'Down Arrow', extended: true },
  ArrowLeft: { vk: 0x25, label: 'Left Arrow', extended: true },
  ArrowRight: { vk: 0x27, label: 'Right Arrow', extended: true },
  Home: { vk: 0x24, label: 'Home', extended: true },
  End: { vk: 0x23, label: 'End', extended: true },
  PageUp: { vk: 0x21, label: 'Page Up', extended: true },
  PageDown: { vk: 0x22, label: 'Page Down', extended: true },
  Insert: { vk: 0x2d, label: 'Insert', extended: true },
  Delete: { vk: 0x2e, label: 'Delete', extended: true },

  // Common action & modifier keys
  Enter: { vk: 0x0d, label: 'Enter', extended: false },
  Space: { vk: 0x20, label: 'Space', extended: false },
  Backspace: { vk: 0x08, label: 'Backspace', extended: false },
  Tab: { vk: 0x09, label: 'Tab', extended: false },
  Escape: { vk: 0x1b, label: 'Esc', extended: false },
  ShiftLeft: { vk: 0xa0, label: 'Left Shift', extended: false },
  ShiftRight: { vk: 0xa1, label: 'Right Shift', extended: true },
  ControlLeft: { vk: 0xa2, label: 'Left Ctrl', extended: false },
  ControlRight: { vk: 0xa3, label: 'Right Ctrl', extended: true },
  AltLeft: { vk: 0xa4, label: 'Left Alt', extended: false },
  AltRight: { vk: 0xa5, label: 'Right Alt', extended: true },

  // Punctuation
  Semicolon: { vk: 0xba, label: ';', extended: false },
  Comma: { vk: 0xbc, label: ',', extended: false },
  Period: { vk: 0xbe, label: '.', extended: false },
  Slash: { vk: 0xbf, label: '/', extended: false },
  BracketLeft: { vk: 0xdb, label: '[', extended: false },
  BracketRight: { vk: 0xdd, label: ']', extended: false },
  Quote: { vk: 0xde, label: "'", extended: false },

  // Function keys
  F1: { vk: 0x70, label: 'F1', extended: false },
  F2: { vk: 0x71, label: 'F2', extended: false },
  F3: { vk: 0x72, label: 'F3', extended: false },
  F4: { vk: 0x73, label: 'F4', extended: false },
  F5: { vk: 0x74, label: 'F5', extended: false },
  F6: { vk: 0x75, label: 'F6', extended: false },
  F7: { vk: 0x76, label: 'F7', extended: false },
  F8: { vk: 0x77, label: 'F8', extended: false },
  F9: { vk: 0x78, label: 'F9', extended: false },
  F10: { vk: 0x79, label: 'F10', extended: false },
  F11: { vk: 0x7a, label: 'F11', extended: false },
  F12: { vk: 0x7b, label: 'F12', extended: false },
});

export const ALL_MAPPING_INPUTS = Object.freeze([
  'UP',
  'DOWN',
  'LEFT',
  'RIGHT',
  'TRIANGLE',
  'CIRCLE',
  'CROSS',
  'SQUARE',
  'L',
  'R',
  'START',
  'SELECT',
  'ANALOG_UP',
  'ANALOG_DOWN',
  'ANALOG_LEFT',
  'ANALOG_RIGHT',
]);

export function resolveKeyDefinition(keyName) {
  if (typeof keyName !== 'string') return null;
  return KEY_DEFINITIONS[keyName] || null;
}

export function getSupportedKeyNames() {
  return Object.keys(KEY_DEFINITIONS);
}
