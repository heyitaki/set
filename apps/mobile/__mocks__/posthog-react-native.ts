// Stand-in for the PostHog client (req 39); the app only captures, identifies, and resets.
export default class PostHog {
  capture = jest.fn();
  identify = jest.fn();
  reset = jest.fn();
}
