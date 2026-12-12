// The environment for a Chromium launch that draws with SwiftShader. In the cloud container,
// /opt/pw-browsers/chromium is a wrapper script that drops --use-angle=swiftshader unless
// CHROMIUM_KEEP_GL_SWITCHES=1. Without that switch, Chromium 158 leaves a WebGL canvas undrawn in a
// box the size of an opaque fixed panel, at the canvas's top left. Every golden was made with the
// switch in force. Elsewhere the variable does nothing.
export const GL_ENV = { ...process.env, CHROMIUM_KEEP_GL_SWITCHES: '1' };
