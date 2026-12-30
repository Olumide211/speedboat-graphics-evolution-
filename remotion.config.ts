import { Config } from '@remotion/cli/config';

// Software-GL friendly settings for headless rendering (no GPU in the sandbox).
Config.setChromiumOpenGlRenderer('swangle');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(96);
Config.setOverwriteOutput(true);
Config.setConcurrency(1);
