// Metro resolves bundled audio to an asset id.
declare module "*.wav" {
  const asset: number;
  export default asset;
}
