'use strict';

/**
 * Update Readiness Architecture (Stage 7).
 *
 * Security policy:
 * - Does NOT automatically download or execute updates from unverified sources.
 * - Requires HTTPS and signed release metadata before future auto-update rollout.
 * - Documents Windows code-signing certificate requirements and SmartScreen warnings.
 */
const UPDATE_CONFIG = Object.freeze({
  currentVersion: '1.0.0',
  channel: 'manual-verified-only',
  autoUpdateEnabled: false,
  autoDownload: false,
  autoInstallOnAppQuit: false,
  configuredFeedUrl: null,
  verificationRequirements: [
    'HTTPS feed hosted on an officially verified repository or domain',
    'Authenticode OV/EV code-signing certificate matching publisher identity',
    'SHA-512 checksum verification of installer payload prior to execution',
    'Explicit user confirmation before downloading or installing updates',
  ],
  smartScreenNotice:
    'Unsigned Windows installers trigger Microsoft Defender SmartScreen ("Windows protected your PC"). Obtain an OV or EV code-signing certificate (or Azure Trusted Signing) before broad public distribution.',
});

function createUpdateManager(currentVersion = '1.0.0') {
  return {
    getStatus() {
      return {
        ...UPDATE_CONFIG,
        currentVersion,
        checkedAt: new Date().toISOString(),
        updateAvailable: false,
        message:
          'Automatic updates from unverified sources are disabled. Check the official signed release page manually for new versions.',
      };
    },
    async checkForUpdates() {
      return this.getStatus();
    },
  };
}

module.exports = {
  UPDATE_CONFIG,
  createUpdateManager,
};
