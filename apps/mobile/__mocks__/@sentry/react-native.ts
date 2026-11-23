// The SDK ships ESM that jest cannot load; the app only calls init (req 40).
export const init = jest.fn();
