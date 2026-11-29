import { Config } from '@remotion/cli/config';

// WebGL in headless Chrome on CI runners (no GPU) -> software rendering.
Config.setChromiumOpenGlRenderer('swangle');
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(90);
Config.setCodec('h264');
Config.setCrf(20);
