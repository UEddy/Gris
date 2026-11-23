// Remotion settings for the Gris demo. REMOTION_BROWSER points at a local Chromium headless shell when the machine
// has one (it saves Remotion downloading its own).
import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setCodec('h264');
Config.setCrf(20);
if (process.env.REMOTION_BROWSER) Config.setBrowserExecutable(process.env.REMOTION_BROWSER);
