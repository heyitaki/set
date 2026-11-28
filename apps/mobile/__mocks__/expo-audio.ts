// expo-audio's native player class is missing under jest.
export const createAudioPlayer = () => ({
  addListener: jest.fn(),
  pause: jest.fn(),
  play: jest.fn(),
  seekTo: jest.fn(async () => {}),
});
export const setAudioModeAsync = jest.fn(async () => {});
