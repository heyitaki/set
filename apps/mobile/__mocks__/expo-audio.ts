// expo-audio's native player class is missing under jest.
export const createAudioPlayer = () => ({ play: jest.fn(), seekTo: jest.fn(async () => {}) });
