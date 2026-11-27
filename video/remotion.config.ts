// Remotion settings for the Gris demo. REMOTION_BROWSER points at a local Chromium headless shell when the machine
// has one (it saves Remotion downloading its own).
import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setCodec('h264');
// The demo uses CRF 20. The launch film sets a fixed bitrate instead (X asks for at least 5,000 kbps), and Remotion
// takes one or the other, so launch/render.sh sets GRIS_FIXED_BITRATE=1.
if (!process.env.GRIS_FIXED_BITRATE) Config.setCrf(20);
if (process.env.REMOTION_BROWSER) Config.setBrowserExecutable(process.env.REMOTION_BROWSER);
