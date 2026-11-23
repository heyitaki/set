export const GoogleSignin = {
  configure: jest.fn(),
  signIn: jest.fn(async () => ({ type: "success", data: { idToken: "google-id-token" } })),
};
