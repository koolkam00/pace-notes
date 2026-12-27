'use strict';
/**
 * Which Chromium the scripts that open pages start. PLAYWRIGHT_CHROMIUM_PATH names one; without it Playwright starts the
 * build it was made for. A Claude cloud session comes with a Chromium of another build and installs none, so it is named
 * here. Requiring this file is all a script does; every launch reads the variable.
 */
const fs = require('node:fs');

const CLOUD_SESSION = '/opt/pw-browsers/chromium';
if (!process.env.PLAYWRIGHT_CHROMIUM_PATH && fs.existsSync(CLOUD_SESSION)) process.env.PLAYWRIGHT_CHROMIUM_PATH = CLOUD_SESSION;
