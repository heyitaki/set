export const AuthenticationToken = {
  getAuthenticationTokenIOS: jest.fn(async () => ({ authenticationToken: "facebook-token" })),
};
export const LoginManager = { logInWithPermissions: jest.fn(async () => ({ isCancelled: false })) };
export const Settings = { initializeSDK: jest.fn() };
